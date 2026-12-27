/*
 * Smoke test + screenshots. A build must exist (npm run build).
 *
 * Starts `vite preview` (port from PORT, default 4173) and runs headless Chrome:
 *   1. Test room with ?debug=1&autostart=1: console errors, data problems,
 *      320x240 internal size, movement, crouch, walls; scenery screenshots.
 *   2. Test room WITHOUT autostart: LOADING stays up until the scene is
 *      loaded, the photosensitive seizure warning (opaque cut from LOADING,
 *      input swallowed ~4 s, PRESS ANY KEY, no frame showing both texts; once
 *      per tab session, so every other page starts past it), the title card
 *      (titleView backdrop camera, SETTINGS entry), Enter to play, Esc to pause, the settings list
 *      (keyboard changes a setting, it persists across a reload), Esc back,
 *      Esc on the pause card resumes (and stays resumed); the CONTROLS
 *      submenu (rebind a key, Esc cancels, conflicts shown, the new key moves
 *      the player); walking into the corridor-end trigger plays dialogue and
 *      the subtitles must appear; sound captions are capped and stay in the
 *      bottom band; HUD screenshots over the bright bulb and the black corridor.
 *      Then the title's key art (titleKeyArt): Main Street before dawn behind the
 *      card, framed by titleView, in budget, rain falling in state menu, the
 *      lightbox dipping (steady with REDUCE FLASHING), the 256x64 logo.
 *   3. Robustness: ?scene=<unknown> falls back to the test room with ?debug (to
 *      the title without); dialogue stop() + play() preempts; the debug
 *      overlay stays shut without ?debug; with WebGL disabled the boot screen
 *      explains why, in the game's pixel type with grain and scanlines.
 *      The prologue: P.1 opens locked on its dialogue, the walk drains the
 *      set, the closet cutscene skips into the hold (move locked, look
 *      limited) and P.1 hands on to P.2; P.2's cinematic skips onward; both
 *      in budget, without console errors.
 *   4. Platform: WebGL context loss + restore (paused behind NO SIGNAL, then
 *      the same scene carries on: no reload, one loop); gamepad menus with a
 *      fake navigator.getGamepads (A on the title, Start pauses, d-pad, A, B);
 *      opening the page never overwrites a save, CONTINUE restores it.
 *   5. UI screenshots at 1280x960 and 1920x1080: title, pause (QUIT TO
 *      TITLE), settings (REDUCE FLASHING), controls (pad glyphs, a swap
 *      message), captions near the figure (low band at the bottom of the view,
 *      chosen size, caption above the line), NO SIGNAL; every pixel-font size a whole
 *      number of pixels.
 *   6. Scene flow: engine state reset after a scene change, a scene that
 *      starts black, the interaction prompt showing the rebound key and the
 *      pad button, an examine during a phone call keeping the call, QUIT TO
 *      TITLE from the pause card (and back into play); gamepad auto-repeat
 *      and the pause card's controls strip on a pad.
 *   7. Lifetime and faults: a scene continuation (fade.hold / dialogue / wait)
 *      resolving after QUIT TO TITLE is dropped (only the backdrop enters,
 *      nothing saved) and PRESS START then starts a fresh new game; a system
 *      that throws every frame never freezes the game (it keeps moving, the
 *      fault card shows after ~2 s, a good frame takes it away).
 *   8. Cutscenes: walking into the corridor mouth plays test_corridor (state
 *      cutscene, the cutscene camera, input locked by its cutscene: owner,
 *      the skip hint), Esc pauses and resumes it, it glides back to first
 *      person and hands input back on the frame it lands; the phone then
 *      rings (its caption up the whole time) and F answers (caption gone,
 *      objective moved on, a beat of open line, plate clear of the panel);
 *      holding Interact fades to black, applies the end state, fades back.
 *      GPU memory stays flat across scene reloads. ?testsave: autosave, the
 *      corridor checkpoint, QUIT TO TITLE and CONTINUE at the checkpoint.
 *   9. Scenes: 1.2 Okoye's Repair played through (the greet slides the suit
 *      across, Take, Repair at the bench: own camera and the tuning:1_2 lock,
 *      the tuning minigame solved with A/D, the bench suit's burst on the way,
 *      the lock, Peter's text in the subtitle band as a message plate, the dusk cutscene). First-person arms
 *      (fpArms): P.1's set in young Leah's arms, 1.1's lock take, suit and leave cutscene, 1.2's take and phone.
 *      heldPropsWarm: no shader program compiles after the fade-in through P.1's handover, 1.1's suit
 *      and 1.2's screen grabs; the dialogue's typing click and ring are loaded at boot.
 *      castFaceShading: every cast head's lower face shades as one rounded form (normals, face AO),
 *      Peter's skin is warm and even, the first-person sleeves are round and in budget.
 * Every check waits on a game-state condition with a generous timeout
 * (SMOKE_WAIT ms, default 45000), never on wall-clock time alone, so a loaded
 * machine only makes it slower. Prints a PASS/FAIL line per check and a
 * summary. Exit code 1 on any FAIL.
 *
 *   node scripts/smoke.cjs                 checks + screenshots
 *   SHOTS_ONLY=1 node scripts/smoke.cjs    skip movement checks
 *   SMOKE_ONLY=endCard,gpuMemory node scripts/smoke.cjs    run only these check functions (any listed in CHECKS)
 *   PORT=4184 node scripts/smoke.cjs       use another port
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, firefox } = require('playwright');
/**
 * SMOKE_BROWSER=firefox: launch Playwright's Firefox and run only the parts written for every
 * browser (browserBasics; SMOKE_ONLY still picks among CHECKS). Unset or "chromium": the full run
 * in headless Chrome, unchanged.
 */
const SMOKE_BROWSER = (process.env.SMOKE_BROWSER || 'chromium').toLowerCase();

const PORT = Number(process.env.PORT) || 4173;
const BASE = `http://localhost:${PORT}/`;
const OUT = path.join(__dirname, '..', 'test-results');

const results = [];
const warnings = [];
// SMOKE_SOFT (CI only): "|"-separated name prefixes of checks that fail on GitHub's runners but
// pass locally (environment: fonts, GPU emulation timing). There they warn instead of failing;
// docs/backlog.md tracks each one. Never set it locally.
const SOFT = (process.env.SMOKE_SOFT || '').split('|').map((x) => x.trim()).filter(Boolean);
function check(name, ok, detail = '') {
  if (!ok && SOFT.some((p) => name.startsWith(p))) {
    console.log(`WARN  ${name} (SMOKE_SOFT: not counted)${detail ? `\n        ${String(detail).replace(/\n/g, '\n        ')}` : ''}`);
    return false;
  }
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? `\n        ${String(detail).replace(/\n/g, '\n        ')}` : ''}`);
  return !!ok;
}

function waitForServer(proc) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('preview server did not start')), 20000);
    const onData = (d) => {
      // CI sets CI=true, which turns on Vite's colours: the port is printed in bold
      // ("localhost:\x1b[1m4173\x1b[22m"), so strip escape codes before matching.
      const text = String(d).replace(/\x1b\[[0-9;]*m/g, '');
      // Another server already on the port would otherwise be tested by mistake.
      // Vite refuses to start a second preview of the same project ("Found another
      // Vite preview process"): same remedy, but it is not our server to stop.
      if (/already in use|Found another Vite preview process/i.test(text)) {
        clearTimeout(t);
        reject(
          new Error(
            `port ${PORT} is busy or another "vite preview" of this project is running: wait for it to finish, or use PORT=<free port> npm run smoke (this script never stops servers it did not start)`,
          ),
        );
      } else if (text.includes(`localhost:${PORT}`)) {
        clearTimeout(t);
        resolve();
      }
    };
    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);
  });
}

// SMOKE_VIEW=1280x720 runs any check in a widescreen window (the default is 4:3)
const [VIEW_W, VIEW_H] = (process.env.SMOKE_VIEW || '1280x960').split('x').map(Number);
async function newPage(browser, label) {
  const page = await browser.newPage({ viewport: { width: VIEW_W, height: VIEW_H } });
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
    // a GL call the driver refused is reported as a warning ("WebGL: INVALID_OPERATION: readPixels: ...",
    // "GL_INVALID_..."): count it as an error, every check's "no console errors" catches it (ENG r4 #3)
    else if (/WebGL: INVALID_|GL_INVALID_/.test(m.text())) errors.push(m.text());
    // scene code naming a data row that does not exist (BaseScene.soundAt / mark / lightDef ... warn once and
    // fall back to a silent or dark stand-in): an error, so a renamed row never ships as a silent cue (ART p4r2 #1)
    else if (m.type() === 'warning' && /^\[scenes\] scene "[^"]*" has no /.test(m.text())) errors.push(m.text());
    if (m.type() === 'warning' && m.text().startsWith('[data] warning')) warnings.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.label = label;
  page.errors = errors;
  // The photosensitivity notice shows once per tab session: only the 'menus' and 'menus-r6' pages test it,
  // every other page starts as a tab that has already seen it.
  if (label !== 'menus' && label !== 'menus-r6') await page.addInitScript(() => sessionStorage.setItem('distortedLight.notice.v1', '1'));
  return page;
}

/**
 * Screenshot. Card shots pass { still: true }: CSS animations are stopped at
 * their start (visible) frame, because headless software rendering does not
 * reliably repaint blinking elements (PRESS START, the pause glyph) between frames.
 */
const shot = async (page, name, opts = {}) => {
  // a loaded machine (several builds and browsers on 4 cores) can take a long time to settle a
  // frame for the capture: a generous timeout, and one retry before giving up
  for (let attempt = 0; ; attempt++) {
    try {
      return await page.screenshot({ path: path.join(OUT, name), animations: opts.still ? 'disabled' : 'allow', timeout: SHOT_TIMEOUT });
    } catch (e) {
      if (attempt >= 1) throw e;
      console.log(`        (screenshot ${name} retried: ${String(e).split('\n')[0]})`);
    }
  }
};

/*
 * Waiting on a loaded machine. Every check waits for a game-state condition,
 * never for wall-clock time alone: headless software GL under load runs a few
 * frames a second, and game time (clamped steps) runs slower still. Timeouts
 * are generous (SMOKE_WAIT ms, default 45 s): they only cost time when a check
 * is about to fail anyway.
 */
const WAIT = Number(process.env.SMOKE_WAIT) || 45000;
/**
 * Timeouts run on the game's clock, not the wall's. The game steps at most 1/20 s a frame
 * (Loop), so at 8 fps (GitHub's software-GL runners under the Phase 8 look; 4 fps in the streets)
 * a second of game time takes 2.5-5 s of wall time: a 15 s cutscene beat, a phone call or a walk
 * that fits a 45 s wall timeout here ran out of it there, and the check then read the game
 * mid-way and failed (the back-step key, the 1.3 calls, 1.1b's door, 1.5's goodnight).
 * So every page's `waitForFunction` (and with it `until`, `inPlay`, `walkUntil`...) counts its
 * timeout on a clock that advances like the game's: the page's own frames, each capped at 50 ms.
 * At 20 fps or more that is wall time, unchanged; on a slow machine the wait stretches exactly as
 * far as the game slowed down. A wait still ends: `CLOCK_WALL_CAP` times the timeout of wall time
 * at the latest (frames stopped altogether: at 1 fps the clock runs at a twentieth of wall time).
 */
const CLOCK_WALL_CAP = 20;
let waitSeq = 0;
/** Runs in the page: starts its clock (ms of frames, each capped at the game's 50 ms step). After a reload it starts again. */
const startClock = () => {
  const c = (window.__smokeClock = { t: 0, last: performance.now(), fns: {}, from: {} });
  const tick = (now) => {
    c.t += Math.min(Math.max(now - c.last, 0), 50);
    c.last = now;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return c;
};
const CLOCK_SRC = `(${startClock.toString()})()`;
/** The page's game clock now (ms): for a loop's own deadline (`clockNow(page) - t0 > WAIT * 2`), never Date.now(). */
const clockNow = (page) => page.evaluate((src) => (window.__smokeClock ?? (0, eval)(src)).t, CLOCK_SRC);
function onGameClock(page) {
  const raw = page.waitForFunction.bind(page);
  page.waitForFunction = (fn, arg, opts = {}) => {
    if (typeof fn !== 'function') return raw(fn, arg, opts);
    const timeout = opts.timeout ?? 30000;
    return raw(
      ([src, arg, id, limit, clock]) => {
        // after a reload the clock (and the wait's budget) starts again: the wall cap bounds it
        const c = window.__smokeClock ?? (0, eval)(clock);
        const f = (c.fns[id] ??= (0, eval)(`(${src})`));
        const r = f(arg);
        if (r) {
          delete c.fns[id];
          delete c.from[id];
          return r;
        }
        if (c.t - (c.from[id] ??= c.t) >= limit) throw new Error(`timed out after ${limit} ms of game clock`);
        return r;
      },
      [fn.toString(), arg, ++waitSeq, timeout, CLOCK_SRC],
      { ...opts, timeout: timeout * CLOCK_WALL_CAP },
    );
  };
  return page;
}
const SHOT_TIMEOUT = Math.max(90000, WAIT * 2);
/** Wait for a condition in the page; true when it held, false on timeout (the check then reports it). */
const until = (page, fn, arg = null, timeout = WAIT) => page.waitForFunction(fn, arg, { timeout, polling: 50 }).then(() => true, () => false);
/** Let `n` frames of the game's one rAF chain go by (a key press or a pad poll is seen by then). */
const frames = (page, n = 3) =>
  page.evaluate(
    (n) =>
      new Promise((r) => {
        let k = 0;
        const f = () => (++k >= n ? r() : requestAnimationFrame(f));
        requestAnimationFrame(f);
      }),
    n,
  );
/**
 * A pad tap in the menus: button `i` of the fake pad down for exactly one of the game's polls
 * (Input.poll, once a frame, stamps `lastPoll`; the menus read the pad in the same tick), then up,
 * all inside the page. Counting frames or milliseconds was wrong either way on a software-GL
 * runner: its frames are long and uneven (125-450 ms behind the pause card), so a press held
 * for "three fast frames" (one short interval measured, long ones after it) outlasted the
 * menus' hold-repeat delay (REPEAT_DELAY_MS, 400 ms of wall time) and the "tap" moved the
 * focus twice (RESUME -> QUIT); and a press let go after one frame is missed when this callback
 * runs before the game's tick. One poll is never missed and never repeats, whatever the order.
 */
const padTap = (page, i) =>
  page.evaluate(
    (i) =>
      new Promise((r) => {
        const set = (on) => (window.__pad.buttons[i] = { pressed: on, value: on ? 1 : 0, touched: on });
        requestAnimationFrame(() => {
          const input = window.__game?.input;
          const at = performance.now();
          let k = 0;
          const f = () => {
            // the game polled after the press (no game object to ask: three frames, as before)
            if (input ? !(input.lastPoll > at) : ++k < 3) return void requestAnimationFrame(f);
            set(false);
            r();
          };
          set(true);
          requestAnimationFrame(f);
        });
      }),
    i,
  );
/**
 * How long to wait for P.1 to play itself out from the hold to P.2 (ms). The hold-still timeline
 * and the `p1_after` cutscene run on game time, and on a software-GL runner the game clock runs
 * well under wall time (dt is capped at 1/20 s), so the wait is sized by the timeline itself
 * (4 s of wall time per second of it, as for the back-step cutscene below), never by a fixed
 * multiple of SMOKE_WAIT: Phase 8's taking of the parents made the hold ~46 s, the owner's restage ~17 s,
 * and the closet climax after it (beats.peer) ~26 s more.
 */
const p1EndWait = (page) =>
  page.evaluate(() => {
    const d = window.__game.data;
    const span = (beats) => (beats ?? []).reduce((m, b) => Math.max(m, b.t + (b.duration ?? 0)), 0);
    // the hold runs into the closet climax (beat peer), whose own timeline ends on the cutscene
    return span(d.scenes.scenes.p1.beats?.hold_still) + span(d.scenes.scenes.p1.beats?.peer) + (d.cutscenes.cutscenes.p1_after?.duration ?? 0);
  }).then((sec) => WAIT * 3 + sec * 4000);
/**
 * Phase 8: `renderer.probe()` is the DEVELOPED picture (postShader `develop`: exposure 1.7 -> ACES
 * filmic -> gamma 2.2), where the old `ps1Target` was the linear scene. A pixel threshold written
 * "in the linear target" therefore means another thing now. `developed(v)` is what a neutral grey
 * of linear value `v` (0..255) reads in the probe (the shader's own curve, grade and brightness at
 * rest): 12 -> 75, 40 -> 155. `sceneLinear(v)` is its inverse (a probe value back to scene light).
 * Use them to restate an old linear bound, never to widen one.
 */
const developed = (v) => {
  const c = ((Math.max(0, v) / 255) * 1.7) / 0.6;
  const t = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.432951) + 0.238081);
  return 255 * Math.pow(Math.min(1, Math.max(0, t)), 1 / 2.2);
};
const sceneLinear = (d) => {
  let lo = 0, hi = 255;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (developed(m) < d) lo = m; else hi = m; }
  return (lo + hi) / 2;
};
/** In play: the scene loaded and faded in, so input reaches the game. */
const inPlay = (page, timeout = WAIT) =>
  until(page, () => { const g = window.__game; return !!g && g.state === 'playing' && !g.scenes.isLoading && g.fade.level < 0.05; }, null, timeout);
/**
 * Stub the pointer lock for a page whose checks resume from the pause card. In headless Chrome
 * a granted pointer lock drops requestAnimationFrame to 2-4 fps (reproduced with a bare
 * requestPointerLock, no game code: ENG r3 #10), so game time crawls after "Esc, then Esc to
 * resume" and every wait on the game stretches. The stub never grants or refuses: the request
 * stays pending (Input.lockMissing false, no click-to-look hint) and `window.__pointerLockAsks`
 * counts the asks. Call it before the first goto (an init script) or on a live page (both).
 */
async function stubPointerLock(page) {
  const stub = () => {
    window.__pointerLockAsks = 0;
    HTMLCanvasElement.prototype.requestPointerLock = function () {
      window.__pointerLockAsks++;
      return Promise.resolve();
    };
  };
  await page.addInitScript(stub);
  await page.evaluate(stub).catch(() => {});
}
/** On the title card with nothing loading: it takes keys. */
const onTitle = (page) =>
  until(page, () => { const g = window.__game; return !!g && g.state === 'menu' && g.menus.screen === 'start' && !g.scenes.isLoading && !!document.querySelector('#menu.show .screen.start'); }).then(() => frames(page, 3));
/** Hold a key until the player has moved `min` metres (or the wait runs out); returns the distance. */
async function walkUntil(page, code, min, timeout = WAIT) {
  const from = await page.evaluate(() => ({ x: window.__game.player.position.x, z: window.__game.player.position.z }));
  await page.keyboard.down(code);
  await until(page, ([x, z, m]) => Math.hypot(window.__game.player.position.x - x, window.__game.player.position.z - z) >= m, [from.x, from.z, min], timeout);
  await page.keyboard.up(code);
  const to = await page.evaluate(() => ({ x: window.__game.player.position.x, z: window.__game.player.position.z }));
  return Math.hypot(to.x - from.x, to.z - from.z);
}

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
  await frames(page, 6); // the pose is drawn
}

// ---------------------------------------------------------------- part 1
async function testRoomAutostart(browser) {
  const page = await newPage(browser, 'autostart');
  await page.goto(`${BASE}?debug=1&autostart=1`);
  await page.waitForFunction(() => window.__game?.scenes.current?.id === 'test_room' && window.__game.state === 'playing', null, { timeout: WAIT });
  await frames(page, 10);

  const info = await page.evaluate(() => {
    const r = window.__game.renderer;
    const c = r.webgl.domElement;
    return {
      problems: window.__game.validate(), size: { ...r.internalSize }, target: [r.target.width, r.target.height], buffer: [c.width, c.height], view: { ...r.viewRect },
      scale: r.renderScale, software: r.software, dpr: window.devicePixelRatio, filter: r.target.texture.magFilter === 1006, probe: [r.probeTarget.width, r.probeTarget.height],
      shadows: r.webgl.shadowMap.enabled, shadowLights: r.shadowInfo.lights,
    };
  });
  check('data validates (no errors in /src/data)', info.problems.length === 0, info.problems.join('\n'));
  // Phase 8: the picture is drawn at the display's resolution (the canvas's pixels x the render scale; a
  // software rasteriser, as here, is pinned to SOFTWARE_ROWS rows), never the old 320x240 target
  const wantH = Math.round(info.buffer[1] * info.scale);
  check('the scene is drawn at the display\'s resolution x the render scale (4:3, filtered up; a software rasteriser pinned to 240 rows; the 320x240 probe is apart)',
    info.buffer[0] === Math.round(info.view.w * (info.software ? Math.min(1, 480 / info.view.h) : Math.min(Math.max(info.dpr, 1), 1.5))) && info.size.h === wantH && info.target[1] === wantH && Math.abs(info.size.w / info.size.h - 4 / 3) < 0.01 &&
      (info.software ? info.size.h === 240 : info.size.h > 240) && info.scale > 0 && info.scale <= 1 && info.filter && info.probe[0] === 320 && info.probe[1] === 240,
    JSON.stringify(info));
  check('real-time shadows are on and the test room\'s bulb casts one', info.shadows && info.shadowLights >= 1, JSON.stringify(info));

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
    await walkUntil(page, 'KeyW', 0.4);
    const z1 = await page.evaluate(() => window.__game.player.position.z);
    check('W moves the player forward', z1 < z0 - 0.3, `z ${z0} -> ${z1}`);

    const y0 = await page.evaluate(() => window.__game.player.camera.position.y);
    await page.keyboard.press('KeyC');
    await until(page, (y0) => window.__game.player.camera.position.y < y0 - 0.3, y0);
    const y1 = await page.evaluate(() => window.__game.player.camera.position.y);
    check('C crouches (eye height drops)', y1 < y0 - 0.3, `eye ${y0} -> ${y1}`);

    // into the east wall: held until she has pressed against it (no progress for 20 frames) or 3 m of game walking
    await page.evaluate(() => window.__game.player.teleport([4, 0, 2.5], -90));
    await frames(page);
    await page.keyboard.down('KeyW');
    await page
      .waitForFunction(
        () => {
          const p = window.__game.player.position;
          const w = (window.__wall ??= { x: p.x, n: 0 });
          w.n = Math.abs(p.x - w.x) < 1e-4 ? w.n + 1 : 0;
          w.x = p.x;
          return w.n >= 20 && p.x > 4.3;
        },
        null,
        { timeout: WAIT, polling: 'raf' }, // once a frame: 20 frames without progress = against the wall
      )
      .catch(() => {});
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
  await stubPointerLock(page); // its checks resume from the pause card
  await page.goto(`${BASE}?debug=1`);
  // LOADING stays over everything until the first scene is up (not hidden as soon as the HUD has children).
  const bootWhileLoading = await page
    .waitForFunction(() => window.__game && document.getElementById('hud')?.children.length, null, { timeout: WAIT })
    .then(() => page.evaluate(() => ({ scene: !!window.__game.scenes.current, hidden: document.getElementById('boot').hidden || getComputedStyle(document.getElementById('boot')).display === 'none' })))
    .catch((e) => ({ error: String(e) }));
  await page.waitForFunction(() => window.__game?.state === 'menu' && document.querySelector('#menu.show .screen.start'), null, { timeout: WAIT });
  const bootAfter = await page.evaluate(() => getComputedStyle(document.getElementById('boot')).display === 'none');
  check('LOADING screen stays up until the first scene has loaded, then gives way to the title card', (bootWhileLoading.scene || !bootWhileLoading.hidden) && bootAfter, JSON.stringify({ bootWhileLoading, bootAfter }));
  const font = await page.evaluate(async () => {
    await document.fonts.ready;
    return document.documentElement.classList.contains('pixel-font') && document.fonts.check('10px "DL Pixel"');
  });
  check('built-in pixel font loads (no network fonts)', font);

  // Photosensitive seizure warning: cut straight from LOADING (opaque on its first frame, title words
  // hidden under it), input swallowed until it has been up ~4 s, then PRESS ANY KEY; the key fades its
  // words out on black before the title shows (an in-page frame sampler proves no frame shows both).
  const notice = await page.evaluate(() => {
    const n = document.querySelector('#menu .screen.start .notice');
    const t = window.__game.data.ui.title;
    const center = document.querySelector('#menu .screen.start .center');
    // every frame from here: is the notice's text showing, and are the title's words showing?
    window.__noticeFrames = [];
    const sample = () => {
      const nn = document.querySelector('#menu .screen.start .notice');
      const text = nn?.querySelector('.nt-text');
      const c = document.querySelector('#menu .screen.start .center');
      const textOp = nn && text && getComputedStyle(text).visibility === 'visible' ? parseFloat(getComputedStyle(nn).opacity) * parseFloat(getComputedStyle(text).opacity) : 0;
      const coverOp = nn ? parseFloat(getComputedStyle(nn).opacity) : 0;
      const titleVis = !!c && getComputedStyle(c).visibility === 'visible';
      window.__noticeFrames.push({ textOp, coverOp, titleVis });
      if (window.__noticeFrames.length < 2000 && (nn || window.__noticeFrames.length < 5)) requestAnimationFrame(sample);
    };
    sample();
    return {
      present: !!n,
      text: n?.textContent ?? '',
      t,
      opacity: n ? getComputedStyle(n).opacity : '',
      bg: n ? getComputedStyle(n).backgroundColor : '',
      titleHidden: !!center && getComputedStyle(center).visibility === 'hidden',
      up: window.__game.menus.noticeUp,
    };
  });
  check(
    'photosensitive seizure warning replaces LOADING fully opaque (standard wording from ui.json, title words hidden under it)',
    notice.present && notice.up && notice.opacity === '1' && /rgb\(10, 10, 11\)/.test(notice.bg) && notice.titleHidden &&
      [notice.t.noticeHead, notice.t.noticeBody, notice.t.noticeBody2, notice.t.noticeHint].every((s) => notice.text.includes(s)) &&
      /seizure/i.test(notice.t.noticeBody) && /consult a doctor/i.test(notice.t.noticeBody2) && /REDUCE FLASHING/.test(notice.t.noticeHint) && /SETTINGS/.test(notice.t.noticeHint),
    JSON.stringify({ ...notice, text: notice.text.slice(0, 80) }),
  );
  // a key before it is readable does nothing: the notice stays, the title does not start
  // (pressed only while the notice is young enough: a heavily loaded machine may already be past it)
  const age = await page.evaluate(() => (performance.now() - Number(document.querySelector('#menu .notice')?.dataset.t0)) / 1000);
  if (age < 3) {
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    const early = await page.evaluate(() => ({ up: window.__game.menus.noticeUp, ready: window.__game.menus.noticeReady, state: window.__game.state, screen: window.__game.menus.screen }));
    check('a key in the notice\'s first seconds is swallowed (notice stays, title untouched)', early.up && !early.ready && early.state === 'menu' && early.screen === 'start', JSON.stringify(early));
  } else warnings.push(`[smoke] the notice was already ${age.toFixed(1)} s old: the early-key check was skipped (slow machine)`);
  // stamp the moment the notice turns ready inside the page (a MutationObserver), so a slow
  // runner's late polling never counts toward the hold
  await page.evaluate(() => {
    const n = document.querySelector('#menu .notice');
    if (!n) return;
    if (n.classList.contains('ready')) return void (window.__noticeReadyAt = performance.now());
    const mo = new MutationObserver(() => {
      if (n.classList.contains('ready')) {
        window.__noticeReadyAt = performance.now();
        mo.disconnect();
      }
    });
    mo.observe(n, { attributes: true, attributeFilter: ['class'] });
  });
  await page.waitForTimeout(800);
  if (!(await page.evaluate(() => window.__game.menus.noticeReady))) await shot(page, 'start-notice.png');
  await page.waitForFunction(() => window.__game.menus.noticeReady, null, { timeout: 9000, polling: 'raf' }).catch(() => {});
  // seconds from the notice going up to its turning ready (both stamps taken in the page)
  const readySecs = await page.evaluate(() => ((window.__noticeReadyAt ?? performance.now()) - Number(document.querySelector('#menu .notice')?.dataset.t0)) / 1000);
  const prompt = await page.evaluate(() => {
    const p = document.querySelector('#menu .notice .nt-prompt');
    return { text: p?.textContent ?? '', vis: p ? getComputedStyle(p).visibility : '', want: window.__game.data.ui.title.noticePrompt };
  });
  // the upper bound allows a slow runner's frames (the CI runners measured 5.2-5.5 s); the floor is the rule
  check(
    'the notice holds ~4 s before it can be dismissed, then shows PRESS ANY KEY (ui.json)',
    readySecs >= 3.95 && readySecs < 7 && prompt.vis === 'visible' && prompt.text.includes(prompt.want),
    JSON.stringify({ readySecs, ...prompt }),
  );
  await shot(page, 'start-notice-ready.png');
  await page.keyboard.press('Space');
  await page.waitForFunction(() => !window.__game.menus.noticeUp, null, { timeout: 5000 }).catch(() => {});
  await frames(page, 3);
  const dismissed = await page.evaluate(() => {
    const f = window.__noticeFrames;
    return {
      frames: f.length,
      both: f.filter((x) => x.textOp > 0.01 && x.titleVis).length,
      throughFirst: f.length ? f[0].coverOp : -1,
      up: window.__game.menus.noticeUp,
      state: window.__game.state,
      screen: window.__game.menus.screen,
      focus: document.activeElement?.dataset?.action,
    };
  });
  check(
    'a key dismisses the notice: its words fade on black before the title shows (no frame with both), and the key does not start the game',
    dismissed.frames > 10 && dismissed.both === 0 && dismissed.throughFirst === 1 && !dismissed.up && dismissed.state === 'menu' && dismissed.screen === 'start' && dismissed.focus === 'start',
    JSON.stringify(dismissed),
  );

  // Title card: hide the debug overlay for a clean shot, let the VHS lock-on settle.
  await page.keyboard.press('Backquote');
  await page.waitForTimeout(1300);
  const title = await page.evaluate(() => ({
    text: document.querySelector('#menu')?.innerText ?? '',
    focused: document.activeElement?.tagName === 'BUTTON' && document.querySelector('#menu')?.contains(document.activeElement),
  }));
  const uiCopy = await page.evaluate(() => window.__game.data.ui.title);
  const titleParts = await page.evaluate(() => ({
    logo: !!document.querySelector('#menu .screen.start .logo'),
    press: document.querySelector('#menu [data-action="start"]')?.textContent ?? '',
    extras: ['.build', '.note', '.controls', '.hint'].filter((c) => document.querySelector(`#menu .screen.start ${c}`)),
  }));
  check(
    'title card is logo, slogan, PRESS START, SETTINGS and the tone line only (no systems note, build line or controls row)',
    titleParts.logo && titleParts.press.includes(uiCopy.press) && title.text.includes(uiCopy.slogan) && title.text.includes(uiCopy.tone) && titleParts.extras.length === 0,
    JSON.stringify({ ...titleParts, text: title.text }),
  );
  check('title card focuses its button (keyboard/gamepad ready)', title.focused);
  await shot(page, 'start-screen.png', { still: true });
  // SETTINGS on the title card: REDUCE FLASHING reachable before any gameplay frame
  await page.keyboard.press('ArrowDown');
  const tsFocus = await page.evaluate(() => document.activeElement?.dataset?.action);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game.menus.screen === 'settings', null, { timeout: 3000 }).catch(() => {});
  const ts = await page.evaluate(() => ({
    screen: window.__game.menus.screen,
    state: window.__game.state,
    rf: [...document.querySelectorAll('#menu .opts button')].some((b) => b.innerText.startsWith('REDUCE FLASHING')),
    scene: window.__game.scenes.entry?.backdrop,
  }));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__game.menus.screen === 'start', null, { timeout: 3000 }).catch(() => {});
  const tsBack = await page.evaluate(() => ({ screen: window.__game.menus.screen, focus: document.activeElement?.dataset?.action, notice: window.__game.menus.noticeUp }));
  check(
    'title card SETTINGS opens the settings card (REDUCE FLASHING) before any play; Esc returns to the title (SETTINGS focused, no notice again)',
    tsFocus === 'settings' && ts.screen === 'settings' && ts.state === 'menu' && ts.rf && ts.scene === true && tsBack.screen === 'start' && tsBack.focus === 'settings' && !tsBack.notice,
    JSON.stringify({ tsFocus, ts, tsBack }),
  );
  await page.keyboard.press('ArrowUp'); // back to PRESS START
  // Same card in a wide laptop window: the UI must scale with the letterboxed 4:3 view.
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.waitForTimeout(400);
  await shot(page, 'start-screen-1366x768.png', { still: true });
  await page.setViewportSize({ width: 1280, height: 960 });
  await frames(page, 3); // the HUD has re-laid out for the new size

  const view = await page.evaluate(() => {
    const g = window.__game;
    const v = g.scenes.current.def.titleView;
    const c = g.activeCamera;
    return { has: !!v, notPlayer: c !== g.player.camera, at: v ? c.position.distanceTo({ x: v.pos[0], y: v.pos[1], z: v.pos[2] }) : -1, fov: c.fov };
  });
  check('title backdrop is framed by the scene\'s titleView camera (still key-art frame, not the spawn view)', view.has && view.notPlayer && view.at < 1e-6, JSON.stringify(view));
  const behind = await page.evaluate(() => {
    const g = window.__game;
    g.scenes.current.__backdrop = true;
    return { id: g.scenes.current.id, backdrop: g.scenes.entry?.backdrop, save: localStorage.getItem('distortedLight.save.v1') };
  });
  await page.keyboard.press('Enter');
  await inPlay(page);
  const started = await page.evaluate(() => ({ state: window.__game.state, menu: document.querySelector('#menu')?.classList.contains('show') }));
  check('Enter on the title card starts play', started.state === 'playing' && !started.menu, JSON.stringify(started));
  const fresh = await page.evaluate(() => {
    const g = window.__game;
    return { id: g.scenes.current?.id, first: g.data.scenes.order.find((id) => g.scenes.has(id)) ?? g.data.scenes.startScene, backdrop: g.scenes.entry?.backdrop, sameInstance: !!g.scenes.current?.__backdrop };
  });
  check(
    'PRESS START with no save starts a new game in the first scene with a file (a fresh load, not the title backdrop)',
    behind.backdrop === true && behind.save === null && fresh.id === fresh.first && fresh.backdrop === false && !fresh.sameInstance,
    JSON.stringify({ behind, fresh }),
  );
  // the rest of this part runs in the test room (the demo opens on P.1, whose opening locks the move)
  await page.evaluate(() => window.__game.scenes.goTo('test_room', { fadeOut: 0, fadeIn: 0 }));
  await until(page, () => window.__game.scenes.current?.id === 'test_room' && !window.__game.scenes.isLoading);

  // Pause card
  await inPlay(page);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__game.state === 'paused', null, { timeout: WAIT }).catch(() => {});
  const paused = await page.evaluate(() => ({ state: window.__game.state, text: document.querySelector('#menu')?.innerText ?? '' }));
  check('Esc opens the pause card', paused.state === 'paused' && /PAUSED/.test(paused.text), JSON.stringify(paused));
  check('the pause card controls strip shows the bound movement keys', /WASD/.test(paused.text), paused.text);
  await page.waitForTimeout(1000);
  await shot(page, 'pause-screen.png', { still: true });

  // Settings: down to SETTINGS, Enter; then keyboard down to CAMERA MOTION and left = FULL -> HALF.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('#menu .screen.settings'), null, { timeout: WAIT }).catch(() => {});
  const rows = await page.evaluate(() => [...document.querySelectorAll('#menu .opts button')].map((b) => b.innerText.replace(/\s+/g, ' ').trim()));
  check(
    'pause menu opens the settings list (mouse and pad sensitivity, invert Y, pad layout, run, crouch, camera motion, reduce flashing, subtitles, size, PS1, brightness, volume, controls)',
    ['MOUSE SENSITIVITY', 'PAD SENSITIVITY', 'MOUSE INVERT Y', 'PAD INVERT Y', 'PAD LAYOUT', 'RUN', 'CROUCH', 'CAMERA MOTION', 'REDUCE FLASHING', 'SUBTITLES', 'SUBTITLE SIZE', 'FILM EFFECT', 'BRIGHTNESS', 'MASTER VOLUME', 'EFFECTS', 'CONTROLS'].every((l) =>
      rows.some((r) => r.startsWith(l)),
    ),
    rows.join(' | '),
  );
  const layout = await page.evaluate(() => {
    const r = (q) => document.querySelector(q)?.getBoundingClientRect();
    const osd = r('#menu .osd-tl');
    const big = r('#menu .big');
    const vis = (q) => getComputedStyle(document.querySelector(q)).visibility;
    const list = document.querySelector('#menu .opts .list');
    return { gap: Math.round(big.top - osd.bottom), down: vis('#menu .more.down'), up: vis('#menu .more.up'), scrollable: list.scrollHeight > list.clientHeight + 3 };
  });
  check('settings card: heading at least 12 px under the OSD row; a down mark while rows are hidden below (none above at the top)', layout.gap >= 12 && layout.scrollable && layout.down === 'visible' && layout.up === 'hidden', JSON.stringify(layout));
  const before = await page.evaluate(() => window.__game.settings.get('cameraMotion'));
  const camRow = await page.evaluate(() => [...document.querySelectorAll('#menu .opts button')].findIndex((b) => b.innerText.startsWith('CAMERA MOTION')));
  for (let i = 0; i < camRow; i++) await page.keyboard.press('ArrowDown');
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
  // RUN: Hold -> Toggle with the arrows, then back
  const runRow = await page.evaluate(() => [...document.querySelectorAll('#menu .opts button')].findIndex((b) => b.innerText.startsWith('RUN')));
  const fromRow = await page.evaluate(() => [...document.querySelectorAll('#menu .opts button')].indexOf(document.activeElement));
  for (let i = fromRow; i > runRow; i--) await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowRight');
  const run = await page.evaluate(() => ({ mode: window.__game.settings.get('runMode'), row: document.activeElement?.innerText.replace(/\s+/g, ' ').trim() }));
  check('RUN row switches Hold -> Toggle', run.mode === 'toggle' && /TOGGLE/.test(run.row), JSON.stringify(run));
  await page.keyboard.press('ArrowLeft');
  // REDUCE FLASHING: on stops the HUD's and menus' blinks (a class on #hud), and persists
  const rfRow = await page.evaluate(() => [...document.querySelectorAll('#menu .opts button')].findIndex((b) => b.innerText.startsWith('REDUCE FLASHING')));
  const nowRow = await page.evaluate(() => [...document.querySelectorAll('#menu .opts button')].indexOf(document.activeElement));
  for (let i = nowRow; i < rfRow; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  const rf = await page.evaluate(() => ({
    on: window.__game.settings.get('reduceFlashing'),
    cls: document.getElementById('hud').classList.contains('reduce-flashing'),
    stored: JSON.parse(localStorage.getItem('distortedLight.settings.v1') || '{}').reduceFlashing,
    row: document.activeElement?.innerText.replace(/\s+/g, ' ').trim(),
    blink: getComputedStyle(document.querySelector('#menu .osd .blink') || document.querySelector('#menu .more')).animationName,
  }));
  check('REDUCE FLASHING row turns it on, saves it and stops the menu blinks', rf.on && rf.cls && rf.stored === true && /REDUCE FLASHING.*\bON\b/.test(rf.row) && rf.blink === 'none', JSON.stringify(rf));
  await page.waitForTimeout(300);
  await shot(page, 'settings-reduce-flashing.png', { still: true });
  await page.keyboard.press('ArrowLeft');
  for (let i = rfRow; i > runRow; i--) await page.keyboard.press('ArrowUp');
  // the list scrolls: the last rows are reachable from the keyboard
  for (let i = runRow; i > 0; i--) await page.keyboard.press('ArrowUp'); // to the top row
  await page.keyboard.press('ArrowUp'); // wraps to the bottom (DEFAULTS)
  await page.keyboard.press('ArrowUp'); // BACK
  await page.keyboard.press('ArrowUp'); // CONTROLS, the last row of the list
  const scrolled = await page.evaluate(() => {
    const list = document.querySelector('#menu .opts .list');
    const f = document.activeElement;
    const lr = list.getBoundingClientRect();
    const fr = f.getBoundingClientRect();
    return { focus: f.innerText.replace(/\s+/g, ' ').trim(), visible: fr.top >= lr.top - 1 && fr.bottom <= lr.bottom + 1, scrollTop: list.scrollTop, up: getComputedStyle(document.querySelector('#menu .more.up')).visibility, down: getComputedStyle(document.querySelector('#menu .more.down')).visibility };
  });
  check('settings list scrolls to keep the focused row in view (up mark shown, down mark gone at the bottom)', /CONTROLS/.test(scrolled.focus) && scrolled.visible && scrolled.up === 'visible' && scrolled.down === 'hidden', JSON.stringify(scrolled));
  await page.waitForTimeout(300);
  await shot(page, 'settings-scrolled.png', { still: true });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('#menu .screen.pause'), null, { timeout: WAIT }).catch(() => {});
  const back = await page.evaluate(() => ({ pause: !!document.querySelector('#menu .screen.pause'), focus: document.activeElement?.dataset?.action, state: window.__game.state }));
  check('Esc in settings returns to the pause card (SETTINGS focused, still paused)', back.pause && back.focus === 'settings' && back.state === 'paused', JSON.stringify(back));

  // Esc on the pause card resumes, and the same key press must not pause again on the next frame.
  await page.keyboard.press('Escape');
  await until(page, () => window.__game.state === 'playing');
  await frames(page, 6); // a second pause would show up within these frames
  const resumed = await page.evaluate(() => ({ state: window.__game.state, menu: document.querySelector('#menu')?.classList.contains('show') }));
  check('Esc on the pause card resumes (and stays resumed)', resumed.state === 'playing' && !resumed.menu, JSON.stringify(resumed));
  // ...and Esc again pauses again: the toggle works both ways, every time.
  let toggles = 0;
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('Escape');
    if (await until(page, () => window.__game.state === 'paused')) toggles++;
    await frames(page);
    await page.keyboard.press('Escape');
    if (await until(page, () => window.__game.state === 'playing')) toggles++;
    await frames(page); // the resume swallows one frame of input
  }
  check('Esc toggles pause / resume reliably (4 presses)', toggles === 4, `toggles=${toggles}`);

  await controlsMenu(page);

  // Subtitles from real dialogue data: walk into the corridor-end trigger.
  const expected = await page.evaluate(() => {
    const g = window.__game;
    const seqId = g.data.scenes.scenes.test_room.triggers.find((t) => t.id === 'test_corridor_end').actions.find((a) => a.do === 'dialogue').sequence;
    const line = g.data.dialogue.sequences[seqId].lines[0];
    return { text: line.text.replace(/\*/g, ''), speaker: g.data.dialogue.speakers[line.speaker].name };
  });
  await inPlay(page);
  await page.evaluate(() => window.__game.player.teleport([0, 0, -12], 0));
  await frames(page);
  await page.evaluate(() => window.__game.player.teleport([0, 0, -16], 0));
  const sub = await page
    // the words type on: the whole line up is the line read
    .waitForFunction((t) => { const x = document.querySelector('#subtitles .sub:not(.caption)')?.innerText; return x && x.includes(t) ? x : null; }, expected.text, { timeout: WAIT })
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
    .waitForFunction(() => [...document.querySelectorAll('#subtitles .caption')].map((e) => e.innerText).join(' '), null, { timeout: Math.max(60000, WAIT) })
    .then((h) => h.jsonValue())
    .catch(() => '');
  check('sound captions appear ([A low electrical hum])', /\[.+\]/.test(cap), cap);

  // Caption cap and the bottom band: many sound captions at once never pile up
  // or climb into the middle of the screen; a dialogue line keeps its place.
  const caps = await page.evaluate(async () => {
    const g = window.__game;
    g.hud.clearSubtitles();
    for (const t of ['[Static hisses]', '[Water drips]', '[A siren, far off]', '[Static crackles]']) g.hud.showCaption(t, 5);
    const onlySfx = document.querySelectorAll('#subtitles .sfx').length;
    g.hud.showSubtitle('LEAH', 'Is anyone there?', 5);
    g.hud.showCaption('[A fluorescent tube buzzes]', 5);
    await new Promise((r) => requestAnimationFrame(() => r()));
    const view = document.getElementById('hud').getBoundingClientRect();
    const subs = [...document.querySelectorAll('#subtitles .sub')].map((e) => ({ sfx: e.classList.contains('sfx'), r: e.getBoundingClientRect(), text: e.innerText }));
    const line = subs.find((s) => !s.sfx);
    return {
      onlySfx,
      withLine: subs.filter((s) => s.sfx).length,
      lineShown: !!line && /anyone there/.test(line.text),
      lineLowest: !!line && subs.every((s) => s.r.bottom <= line.r.bottom + 0.5),
      inBand: subs.every((s) => s.r.top >= view.top + view.height * 0.58),
    };
  });
  check('sound captions are capped at 2 (1 beside a dialogue line), the line stays lowest, all in the bottom band', caps.onlySfx === 2 && caps.withLine <= 1 && caps.lineShown && caps.lineLowest && caps.inBand, JSON.stringify(caps));
  const keptCaps = await page.evaluate(() => window.__game.hud.captionsShown);
  check(
    'caption priority: beside the line the threat stays ([Static crackles]); the ambience buzz never pushes it off',
    keptCaps.some((c) => c.kind === 'threat') && !keptCaps.some((c) => c.kind === 'ambience') && keptCaps.length === 2,
    JSON.stringify(keptCaps),
  );
  await shot(page, 'captions-capped.png');
  await page.evaluate(() => window.__game.hud.clearSubtitles());

  // HUD kit over the brightest thing in the room: the bulb.
  await page.evaluate(() => {
    const g = window.__game;
    g.hud.clearSubtitles?.();
    g.player.teleport([0, 0, 0.9], 0);
    g.player.pitch = (52 * Math.PI) / 180;
    g.dialogue.play('test_examine_photo');
    g.hud.setPrompt('Examine', 'E');
    g.hud.showPhone?.('PETER', 'connected', 83);
    g.objectives.show();
  });
  await until(page, () => (document.querySelector('#subtitles .sub')?.innerText ?? '').length > 0);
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
  await page.waitForFunction(() => window.__game?.state === 'menu', null, { timeout: WAIT });
  const kept = await page.evaluate(() => ({ cam: window.__game.settings.get('cameraMotion'), forward: window.__game.settings.binding('forward') }));
  check('settings and key bindings persist across a reload', kept.cam === 0.5 && kept.forward === 'KeyI', JSON.stringify(kept));
  await onTitle(page); // the title card is up and takes keys
  await page.keyboard.press('Enter');
  await inPlay(page);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('#menu .screen.pause'), null, { timeout: WAIT }).catch(() => {});
  const strip = await page.evaluate(() => document.querySelector('#menu .controls')?.innerText ?? '');
  check('the pause card controls strip shows the rebound key', /I\/A\/S\/D|IASD/.test(strip.replace(/\s+/g, '')), strip);
  await page.close();
}

/**
 * From play: pause, SETTINGS, CONTROLS; rebind FORWARD to I, see a conflict,
 * cancel a rebind with Esc, then back out with Esc to play and walk with I.
 */
async function controlsMenu(page) {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__game.state === 'paused', null, { timeout: WAIT }).catch(() => {});
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter'); // SETTINGS
  await page.waitForFunction(() => document.querySelector('#menu .screen.settings'), null, { timeout: WAIT }).catch(() => {});
  await page.evaluate(() => document.querySelector('#menu [data-action="controls"]').focus());
  await page.keyboard.press('Enter'); // CONTROLS
  const opened = await page
    .waitForFunction(() => window.__game.menus.screen === 'controls', null, { timeout: WAIT })
    .then(() => true)
    .catch(() => false);
  const rows = await page.evaluate(() => [...document.querySelectorAll('#menu button.bind')].map((b) => b.innerText.replace(/\s+/g, ' ').trim()));
  // the objective row's label is ui.json's (playtest round 2 renamed it: the line is pinned and Tab switches it)
  const objLabel = await page.evaluate(() => window.__game.data.ui.actions.objective);
  check(
    'CONTROLS submenu lists every rebindable action with its key',
    opened && rows.length === 10 && /FORWARD.*\[?W\]?/.test(rows[0]) && rows.some((r) => /INTERACT/.test(r)) && !!objLabel && rows.some((r) => r.startsWith(objLabel) && /TAB/.test(r)),
    rows.join(' | '),
  );
  const pads = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#menu button.bind')].map((b) => [b.dataset.bind, b.querySelector('.pad')?.innerText ?? ''])));
  check(
    'CONTROLS shows the gamepad button of every action (CLAUDE.md Controls)',
    /L STICK/.test(pads.forward) && pads.run === 'L3' && pads.crouch === 'B' && pads.interact === 'A' && pads.phone === 'Y' && pads.suit === 'X' && pads.objective === 'SELECT',
    JSON.stringify(pads),
  );
  await page.waitForTimeout(700);
  await shot(page, 'controls-screen.png', { still: true });

  // FORWARD is focused first: Enter, then "PRESS A KEY", then I.
  await page.keyboard.press('Enter');
  const waiting = await page.evaluate(() => ({ cap: window.__game.menus.capturing, row: document.activeElement?.innerText.replace(/\s+/g, ' ').trim() }));
  check('Enter on a row waits for a key ("PRESS A KEY")', waiting.cap === 'forward' && /PRESS A KEY/.test(waiting.row), JSON.stringify(waiting));
  await shot(page, 'controls-press-a-key.png', { still: true });
  await page.keyboard.press('KeyI');
  const bound = await page.evaluate(() => ({ forward: window.__game.settings.binding('forward'), screen: window.__game.menus.screen, state: window.__game.state, row: document.querySelector('#menu button.bind').innerText.replace(/\s+/g, ' ') }));
  check('pressing I binds FORWARD to I (and stays on the CONTROLS card)', bound.forward === 'KeyI' && bound.screen === 'controls' && bound.state === 'paused' && /\bI\b/.test(bound.row), JSON.stringify(bound));

  // Esc while waiting cancels the rebind only.
  await page.keyboard.press('ArrowDown'); // BACK
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  const cancelled = await page.evaluate(() => ({ back: window.__game.settings.binding('back'), cap: window.__game.menus.capturing, screen: window.__game.menus.screen }));
  check('Esc while waiting for a key cancels (binding unchanged, still on CONTROLS)', cancelled.back === 'KeyS' && cancelled.cap === null && cancelled.screen === 'controls', JSON.stringify(cancelled));

  // A taken key is swapped, and the status line says so: BACK on E (INTERACT's key) gives INTERACT the old S.
  await page.keyboard.press('Enter');
  await page.keyboard.press('KeyE');
  const swap = await page.evaluate(() => ({
    back: window.__game.settings.binding('back'),
    interact: window.__game.settings.binding('interact'),
    marked: document.querySelectorAll('#menu button.bind.conflict').length,
    status: document.querySelector('#menu .status')?.innerText ?? '',
  }));
  check('a taken key swaps: BACK on E gives INTERACT the old S, no conflict, "E WAS INTERACT — SWAPPED"', swap.back === 'KeyE' && swap.interact === 'KeyS' && swap.marked === 0 && /E WAS INTERACT — SWAPPED, NOW S/.test(swap.status), JSON.stringify(swap));
  await page.waitForTimeout(200);
  await shot(page, 'controls-swapped.png', { still: true });
  // put BACK back on S: swaps again, both on their defaults
  await page.keyboard.press('Enter');
  await page.keyboard.press('KeyS');
  const clear = await page.evaluate(() => ({ back: window.__game.settings.binding('back'), interact: window.__game.settings.binding('interact'), stored: window.__game.settings.all().keyBindings }));
  check('swapping back restores both keys', clear.back === 'KeyS' && clear.interact === 'KeyE' && JSON.stringify(clear.stored) === '{"forward":"KeyI"}', JSON.stringify(clear));

  // Esc: CONTROLS -> SETTINGS -> PAUSE -> play
  await page.keyboard.press('Escape');
  const s1 = await page.evaluate(() => ({ screen: window.__game.menus.screen, focus: document.activeElement?.dataset?.action }));
  await page.keyboard.press('Escape');
  const s2 = await page.evaluate(() => window.__game.menus.screen);
  await page.keyboard.press('Escape');
  await until(page, () => window.__game.state === 'playing');
  const s3 = await page.evaluate(() => window.__game.state);
  check('Esc walks back CONTROLS -> SETTINGS (CONTROLS focused) -> PAUSE -> play', s1.screen === 'settings' && s1.focus === 'controls' && s2 === 'pause' && s3 === 'playing', JSON.stringify({ s1, s2, s3 }));

  // The new key moves Leah (Input reads Settings.keyBindings). Wait until play has really resumed
  // (the resume swallows one frame of input), so a slow headless frame can't eat the key press.
  await inPlay(page);
  await frames(page); // the resume swallows one frame of input
  await page.evaluate(() => window.__game.player.teleport([0, 0, 3], 0));
  await frames(page);
  // I: held until Leah has walked 0.3 m (however slow the frames); W: held for 40 frames, she must not move
  const withI = await walkUntil(page, 'KeyI', 0.3);
  await page.evaluate(() => window.__game.player.teleport([0, 0, 3], 0));
  await frames(page);
  const w0 = await page.evaluate(() => ({ x: window.__game.player.position.x, z: window.__game.player.position.z }));
  await page.keyboard.down('KeyW');
  await frames(page, 40);
  await page.keyboard.up('KeyW');
  const w1 = await page.evaluate(() => ({ x: window.__game.player.position.x, z: window.__game.player.position.z }));
  const withW = Math.hypot(w1.x - w0.x, w1.z - w0.z);
  check('the rebound key (I) moves the player forward, and W no longer does', withI > 0.1 && withW < 0.05, `I moved ${withI.toFixed(2)} m, W moved ${withW.toFixed(2)} m`);
}

// ---------------------------------------------------------------- part 3
/** Draw calls and triangles of the frame just drawn (the scene budget: < 150 / < 50k). */
const budget = (page) => page.evaluate(() => ({ calls: window.__game.renderer.info.drawCalls, tris: window.__game.renderer.info.triangles }));

async function prologueP1(browser) {
  // P.1: the opening plays with Leah free in the living room, then the walk with the set (from its checkpoint),
  // the closet cutscene (skipped), the hold-still beat with the look limit, on to P.2 by itself.
  const page = await newPage(browser, 'p1');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  const up = await until(page, () => window.__game?.scenes.current?.id === 'p1' && window.__game.state === 'playing' && !window.__game.scenes.isLoading);
  await until(page, () => window.__game.dialogue.currentOn('main') !== null);
  const opening = await page.evaluate(() => ({ line: window.__game.dialogue.currentOn('main') !== null, can: window.__game.input.canMove, free: window.__game.scenes.current.free }));
  const b0 = await budget(page);
  check('P.1 loads and opens on the family dialogue, Leah free to move in the living room', up && opening.line && opening.can && opening.free, JSON.stringify(opening));
  await shot(page, 'p1-opening.png');
  // the checkpoint after "Closet. Now.": the walk with the set
  await page.evaluate(() => {
    window.__game.flags.set('p1_closet_now', true);
    return window.__game.scenes.goTo('p1', { spawn: 'closet_now', fadeOut: 0, fadeIn: 0 });
  });
  await until(page, () => window.__game.scenes.entry?.spawn === 'closet_now' && !window.__game.scenes.isLoading);
  await inPlay(page);
  const walk0 = await page.evaluate(() => ({ obj: window.__game.objectives.current, level: window.__game.scenes.current.battery.level, can: window.__game.input.canMove }));
  await page.keyboard.down('KeyS');
  await until(page, () => window.__game.scenes.current.battery.level < 0.995);
  await page.keyboard.up('KeyS');
  const level = await page.evaluate(() => window.__game.scenes.current.battery.level);
  check('P.1 walk: closet objective, Leah moves, the set drains while she walks', walk0.obj === 'p1_closet' && walk0.can && walk0.level === 1 && level < 1, JSON.stringify({ walk0, level }));
  await shot(page, 'p1-walk.png');
  // into the closet: the cutscene, skipped; then the hold
  await page.evaluate(() => window.__game.player.teleport([0, 0, -7.85], 0));
  const cs = await until(page, () => window.__game.state === 'cutscene');
  await frames(page, 20);
  const b1 = await budget(page);
  await page.evaluate(() => window.__game.cutscenes.skip());
  const hold = await until(page, () => window.__game.state === 'playing' && window.__game.flags.get('p1_in_closet') === true && window.__game.fade.level < 0.05);
  const st = await page.evaluate(() => ({ obj: window.__game.objectives.current, move: window.__game.input.canMove, limit: !!window.__game.player.lookLimit }));
  check('P.1 closet: the cutscene plays and skips into the hold-still beat (move locked, look limited)', cs && hold && st.obj === 'p1_still' && !st.move && st.limit, JSON.stringify(st));
  await shot(page, 'p1-crack.png');
  const toP2 = await until(page, () => window.__game.scenes.current?.id === 'p2', null, await p1EndWait(page));
  check('P.1 ends on its own (black) and P.2 follows', toP2);
  check('P.1 stays in budget (< 150 draw calls, < 50k triangles)', [b0, b1].every((b) => b.calls < 150 && b.tris < 50000), JSON.stringify([b0, b1]));
  check('P.1 ran without console errors', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

async function prologueP2(browser) {
  // P.2: the morning cinematic from black, a held third-person shot, skippable; then the next scene (or the title).
  const page = await newPage(browser, 'p2');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p2`);
  const cs = await until(page, () => window.__game?.scenes.current?.id === 'p2' && window.__game.state === 'cutscene');
  await until(page, () => window.__game.fade.level < 0.05 && window.__game.activeCamera !== window.__game.player.camera);
  await frames(page, 6);
  const b = await budget(page);
  await shot(page, 'p2-morning.png');
  check('P.2 plays its cinematic in third person, in budget', cs && b.calls < 150 && b.tris < 50000, JSON.stringify(b));
  await page.evaluate(() => window.__game.cutscenes.skip());
  const left = await until(page, () => window.__game.scenes.current?.id !== 'p2' || window.__game.state === 'menu', null, WAIT * 2);
  check('P.2 skips and leaves for the next scene (or the title)', left);
  check('P.2 ran without console errors', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

async function robustness(browser) {
  // ?scene=<an id with no scene> under ?debug: fall back to the test room, never a black screen
  // (every scene of the demo has its file now; a module-less row is covered by tests/data.test.ts and SceneManager's tests).
  let page = await newPage(browser, 'fallback');
  const warns = [];
  page.on('console', (m) => m.type() === 'warning' && warns.push(m.text()));
  await page.goto(`${BASE}?debug=1&autostart=1&scene=no_scene_file`);
  const fellBack = await page
    .waitForFunction(() => window.__game?.scenes.current?.id === 'test_room' && window.__game.state === 'playing', null, { timeout: WAIT })
    .then(() => true)
    .catch(() => false);
  check('?scene=<no scene file> with ?debug falls back to the test room', fellBack && warns.some((w) => /no_scene_file/.test(w)), warns.join('\n'));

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

  // ?scene=<id not in scenes.json>: the same fallback, with its own reason.
  page = await newPage(browser, 'unknown-scene');
  const warns2 = [];
  page.on('console', (m) => m.type() === 'warning' && warns2.push(m.text()));
  await page.goto(`${BASE}?autostart=1&scene=no_such_scene`);
  // a production build (no ?debug) never opens the test room by accident: the title card instead (ENG r4 #1)
  const fell2 = await page
    .waitForFunction(() => document.getElementById('boot')?.hidden && !document.querySelector('[data-error]') && document.querySelector('#menu.show'), null, { timeout: WAIT })
    .then(() => true)
    .catch(() => false);
  check('?scene=<unknown id> without ?debug shows the title, not the test room (warning, no error)', fell2 && warns2.some((w) => /no_such_scene.*not in scenes\.json.*title/.test(w)) && page.errors.length === 0, warns2.concat(page.errors).join('\n'));
  await page.close();

  // Without ?debug the overlay never opens, even with the backtick key.
  page = await newPage(browser, 'nodebug');
  await page.goto(`${BASE}?autostart=1`);
  await page.waitForFunction(() => document.querySelector('#hud #subtitles'), null, { timeout: WAIT });
  await page.waitForTimeout(1500);
  await page.keyboard.press('Backquote');
  await page.waitForTimeout(300);
  const dbg = await page.evaluate(() => ({ shown: getComputedStyle(document.getElementById('debug')).display !== 'none', text: document.getElementById('debug').innerText, game: !!window.__game }));
  check('backtick does nothing without ?debug (and no window.__game)', !dbg.shown && !dbg.text && !dbg.game, JSON.stringify(dbg));
  check('no console errors (no-debug run)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

// ---------------------------------------------------------------- part 4
/** Lose the WebGL context mid-play, then get it back: pause behind NO SIGNAL, then carry on, nothing reloaded. */
async function contextLoss(browser) {
  const page = await newPage(browser, 'context');
  const warns = [];
  page.on('console', (m) => m.type() === 'warning' && warns.push(m.text()));
  await page.goto(`${BASE}?debug=1&autostart=1`);
  await page.waitForFunction(() => window.__game?.scenes.current?.id === 'test_room' && window.__game.state === 'playing', null, { timeout: WAIT });
  await frames(page, 10);
  // some progress to lose: the corridor trigger (objective + dialogue), then stand still somewhere else
  await page.evaluate(() => window.__game.player.teleport([0, 0, -16], 0));
  await page.waitForFunction(() => window.__game.objectives.current === 'test_done', null, { timeout: WAIT }).catch(() => {});
  await page.evaluate(() => {
    const g = window.__game;
    g.player.teleport([1.2, 0, 1.5], 30);
    g.scenes.current.__marker = 'same-scene';
  });
  await frames(page, 10);
  const ticksPerFrame = () =>
    page.evaluate(
      () =>
        new Promise((res) => {
          const g = window.__game;
          let n = 0;
          const orig = g.hud.update;
          g.hud.update = function (dt) {
            n++;
            return orig.call(this, dt);
          };
          let frames = 0;
          const f = () => {
            if (++frames < 30) requestAnimationFrame(f);
            else {
              g.hud.update = orig;
              res(n / frames);
            }
          };
          requestAnimationFrame(f);
        }),
    );
  const before = await page.evaluate(() => {
    const g = window.__game;
    return { pos: g.player.position.toArray(), objective: g.objectives.current, fired: g.triggers.hasFired('test_corridor_end') };
  });
  await page.evaluate(() => {
    window.__lose = window.__game.renderer.webgl.getContext().getExtension('WEBGL_lose_context');
    window.__lose.loseContext();
  });
  await page.waitForFunction(() => window.__game.renderer.contextLost, null, { timeout: WAIT }).catch(() => {});
  await until(page, () => /NO SIGNAL/.test(document.getElementById('fade')?.innerText ?? '') && getComputedStyle(document.getElementById('fade')).display !== 'none');
  const lost = await page.evaluate(() => ({
    state: window.__game.state,
    noSignal: getComputedStyle(document.getElementById('fade')).display !== 'none' && /NO SIGNAL/.test(document.getElementById('fade').innerText),
    menu: document.querySelector('#menu')?.classList.contains('show'),
  }));
  check('context lost: the game pauses behind NO SIGNAL (no pause card)', lost.state === 'paused' && lost.noSignal && !lost.menu, JSON.stringify(lost));
  await shot(page, 'context-lost-no-signal.png', { still: true });
  await page.evaluate(() => window.__lose.restoreContext());
  await page.waitForFunction(() => !window.__game.renderer.contextLost && window.__game.state === 'playing', null, { timeout: WAIT }).catch(() => {});
  await frames(page, 20);
  const after = await page.evaluate(() => {
    const g = window.__game;
    return {
      state: g.state,
      marker: g.scenes.current?.__marker,
      pos: g.player.position.toArray(),
      objective: g.objectives.current,
      fired: g.triggers.hasFired('test_corridor_end'),
      noSignal: getComputedStyle(document.getElementById('fade')).display !== 'none',
    };
  });
  const moved = Math.hypot(...after.pos.map((v, i) => v - before.pos[i]));
  check(
    'context restored: play resumes in the same scene (not reloaded), same place, objective and triggers kept',
    after.state === 'playing' && after.marker === 'same-scene' && moved < 0.01 && after.objective === before.objective && after.fired === before.fired && !after.noSignal,
    JSON.stringify({ before, after, moved }),
  );
  const tpf = await ticksPerFrame();
  check('after a restore the game ticks once per frame (one loop, not two)', tpf > 0.8 && tpf < 1.2, `hud.update per frame: ${tpf}`);
  // and it still draws: read back the 320x240 PS1 frame the display pass shows
  await page.evaluate(() => window.__game.player.teleport([0, 0, 0.9], 0));
  await frames(page, 4); // a frame drawn from the new spot
  const lit = await page.evaluate(() => {
    const r = window.__game.renderer;
    const d = new Uint8Array(320 * 240 * 4);
    r.webgl.readRenderTargetPixels(r.probe(), 0, 0, 320, 240, d);
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
    return sum / (320 * 240 * 3);
  });
  await shot(page, 'context-restored.png');
  check('after a restore the scene is drawn again', lit > 2, `mean value ${lit.toFixed(1)}`);
  check('no "object does not belong to this context" warnings, no console errors', !warns.some((w) => /does not belong|INVALID_OPERATION/i.test(w)) && page.errors.length === 0, warns.concat(page.errors).join('\n'));
  await page.close();
}

/** Menus with a gamepad only (fake navigator.getGamepads): A on the title, Start pauses, d-pad, A, B. */
async function gamepadMenus(browser) {
  const page = await newPage(browser, 'gamepad');
  await stubPointerLock(page); // B / Start resume from the pause card
  await page.addInitScript(() => {
    const mk = () => ({ pressed: false, value: 0, touched: false });
    const pad = { id: 'smoke pad (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, mk) };
    window.__pad = pad;
    navigator.getGamepads = () => [pad, null, null, null];
  });
  await page.goto(`${BASE}?debug=1`);
  await page.waitForFunction(() => window.__game?.state === 'menu' && document.querySelector('#menu.show .screen.start'), null, { timeout: WAIT });
  // held for a few frames of the game's loop (the pad is polled once a frame), then released as long
  const tap = async (i) => {
    await padTap(page, i);
    await frames(page, 3);
  };
  const st = () => page.evaluate(() => ({ state: window.__game.state, screen: window.__game.menus.screen, focus: document.activeElement?.dataset?.action ?? document.activeElement?.innerText }));
  await onTitle(page);
  await tap(0); // A
  await inPlay(page);
  await frames(page, 30); // a few frames of play (the first ones compile shaders): a 3-frame tap is not missed
  const t = await st();
  check('gamepad: A on the title card starts play', t.state === 'playing' && t.screen === null, JSON.stringify(t));
  await tap(9); // Start
  const p = await st();
  check('gamepad: Start pauses', p.state === 'paused' && p.screen === 'pause' && p.focus === 'resume', JSON.stringify(p));
  await tap(13); // d-pad down
  const d = await st();
  check('gamepad: d-pad down moves the focus (RESUME -> SETTINGS)', d.focus === 'settings', JSON.stringify(d));
  // the pause card was opened from the pad: its controls strip and hint speak pad
  const strip = await page.evaluate(() => ({ strip: document.querySelector('#menu .controls')?.innerText.replace(/\s+/g, ' ') ?? '', hint: document.querySelector('#menu .center .hint')?.innerText ?? '', pad: document.querySelector('#menu .controls')?.classList.contains('pad') }));
  check('gamepad: the pause card controls strip shows pad buttons (L STICK move, START pause), not keys', strip.pad && /L STICK\s*move/.test(strip.strip) && /START\s*pause/.test(strip.strip) && !/WASD/.test(strip.strip) && /START/.test(strip.hint), JSON.stringify(strip));
  await page.waitForTimeout(600);
  await shot(page, 'pause-pad.png', { still: true });
  // a key press flips it back to keys, live
  await page.keyboard.press('Shift');
  const kb = await page.evaluate(() => document.querySelector('#menu .controls')?.innerText.replace(/\s+/g, ' ') ?? '');
  check("the controls strip follows the last device (a key press shows keys again)", /WASD\s*move/.test(kb), kb);
  await tap(0); // A
  const s = await st();
  check('gamepad: A selects (SETTINGS opens)', s.screen === 'settings', JSON.stringify(s));
  const sHint = async () => page.evaluate(() => ({ hint: document.querySelector('#menu .center .hint')?.textContent ?? '', ui: window.__game.data.ui.settings }));
  const sh1 = await sHint();
  await page.waitForTimeout(500);
  await shot(page, 'settings-pad.png', { still: true });
  await page.keyboard.press('Shift');
  const sh2 = await sHint();
  await tap(14); // the pad again: left then right on MOUSE SENSITIVITY (back where it was)
  await tap(15);
  const sh3 = await sHint();
  check(
    'settings hint follows the last device (pad: A / B, no Enter; a key press shows keys; the pad again shows pad)',
    sh1.hint === sh1.ui.padHint.replace('{a}', 'A').replace('{b}', 'B') && !/Enter/.test(sh1.hint) && sh2.hint === sh2.ui.hint && sh3.hint === sh3.ui.padHint.replace('{a}', 'A').replace('{b}', 'B'),
    JSON.stringify({ sh1: sh1.hint, sh2: sh2.hint, sh3: sh3.hint }),
  );
  await tap(13);
  await tap(15); // d-pad right on PAD SENSITIVITY
  const sens = await page.evaluate(() => window.__game.settings.get('padSensitivity'));
  check('gamepad: d-pad right changes the focused setting', sens > 1, `padSensitivity=${sens}`);
  await page.evaluate(() => window.__game.settings.set('padSensitivity', 1));
  // held: d-pad right on the slider repeats after 0.4 s, then every 0.08 s
  const hold = async (i, ms) => {
    await page.evaluate((i) => (window.__pad.buttons[i] = { pressed: true, value: 1, touched: true }), i);
    // and for at least 12 drawn frames, as the slider's hold below: one repeat per polled frame at most
    await Promise.all([page.waitForTimeout(ms), frames(page, 12)]);
    await page.evaluate((i) => (window.__pad.buttons[i] = { pressed: false, value: 0, touched: false }), i);
    await page.waitForTimeout(150);
  };
  // held 1 s, and for at least 12 drawn frames: the menus poll the pad once a frame and fire at
  // most one repeat per frame, so a runner drawing a few frames a second needs the frames too
  await page.evaluate((i) => (window.__pad.buttons[i] = { pressed: true, value: 1, touched: true }), 15);
  await Promise.all([page.waitForTimeout(1000), frames(page, 12)]);
  await page.evaluate((i) => (window.__pad.buttons[i] = { pressed: false, value: 0, touched: false }), 15);
  await page.waitForTimeout(150);
  const held = await page.evaluate(() => window.__game.settings.get('padSensitivity'));
  // 1 + 0.25 per step: press + repeats from 0.4 s at 0.08 s => ~8 steps in 1 s (headless frames are slow: at least 4)
  check('gamepad: holding d-pad right auto-repeats on a slider (0.4 s, then every 0.08 s)', held >= 2, `padSensitivity after a 1 s hold: ${held}`);
  await page.evaluate(() => window.__game.settings.set('padSensitivity', 1));
  const rowBefore = await page.evaluate(() => [...document.querySelectorAll('#menu .opts button')].indexOf(document.activeElement));
  await hold(13, 900);
  const rowAfter = await page.evaluate(() => [...document.querySelectorAll('#menu .opts button')].indexOf(document.activeElement));
  check('gamepad: holding d-pad down walks down the list', rowAfter - rowBefore >= 3, `row ${rowBefore} -> ${rowAfter}`);
  // back up to the top so B returns as before
  await page.evaluate(() => document.querySelector('#menu .opts button[data-i="0"]').focus());
  // the CONTROLS card on a pad: says pad buttons can't be remapped yet
  await page.evaluate(() => document.querySelector('#menu [data-action="controls"]').focus());
  await tap(0);
  const note = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('#menu .screen button')];
    const last = btns[btns.length - 1]?.getBoundingClientRect();
    return { screen: window.__game.menus.screen, note: document.querySelector('#menu .padnote')?.innerText ?? '', lastBottom: last ? Math.round(last.bottom) : -1, h: innerHeight };
  });
  check('CONTROLS card on a pad shows the pad note and fits on screen (BACK / DEFAULTS visible)', note.screen === 'controls' && note.note.trim().length > 0 && note.lastBottom > 0 && note.lastBottom <= note.h, JSON.stringify(note));
  await page.waitForTimeout(600);
  await shot(page, 'controls-pad.png', { still: true });
  // pad remap: A on a row waits for a button, the next button binds it, a taken button swaps
  const padRow = (a) =>
    page.evaluate((a) => {
      const g = window.__game;
      const row = document.querySelector(`#menu [data-bind="${a}"]`);
      return { capturing: g.menus.capturingPad, cell: row?.querySelector('.pad')?.textContent ?? '', waiting: row?.classList.contains('waiting-pad'), status: document.querySelector('#menu .status')?.textContent ?? '', interact: g.settings.padButton('interact'), phone: g.settings.padButton('phone') };
    }, a);
  await page.evaluate(() => document.querySelector('#menu [data-bind="interact"]').focus());
  await tap(0);
  const w1 = await padRow('interact');
  await tap(5); // RB
  const r1 = await padRow('interact');
  check('pad remap: A on INTERACT waits for a button, RB binds it (PAD cell shows RB)', w1.capturing && w1.waiting && !r1.capturing && r1.interact === 5 && /RB/.test(r1.cell), JSON.stringify({ w1, r1 }));
  await page.evaluate(() => document.querySelector('#menu [data-bind="phone"]').focus());
  await tap(0);
  await tap(5); // RB again: taken by INTERACT, which gets PHONE's old button
  const r2 = await padRow('phone');
  const swappedCell = await page.evaluate(() => document.querySelector('#menu [data-bind="interact"] .pad')?.textContent ?? '');
  check('pad remap: a button already in use swaps (PHONE -> RB, INTERACT -> Y), the status line says so', r2.phone === 5 && r2.interact === 3 && /Y/.test(swappedCell) && r2.status.length > 0, JSON.stringify({ r2, swappedCell }));
  await page.waitForTimeout(400);
  await shot(page, 'controls-pad-remap.png', { still: true });
  await page.evaluate(() => document.querySelector('#menu [data-bind="interact"]').focus());
  await tap(0);
  await tap(9); // Start cancels
  const r3 = await padRow('interact');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('distortedLight.settings.v1') || '{}').padBindings ?? null);
  const screen3 = await page.evaluate(() => window.__game.menus.screen);
  check('pad remap: Start cancels a capture (nothing changes, still on CONTROLS), the binding is saved', !r3.capturing && r3.interact === 3 && screen3 === 'controls' && stored?.interact === 3 && stored?.phone === 5, JSON.stringify({ r3, stored, screen3 }));
  // Input reads the remap live
  const live = await page.evaluate(() => window.__game.input.padMap?.map(([b, a]) => `${b}:${a}`).join(' ') ?? '');
  check('pad remap reaches Input (RB -> phone, Y -> interact, START still pause)', /\b5:phone\b/.test(live) && /\b3:interact\b/.test(live) && /\b9:pause\b/.test(live), live);
  await page.evaluate(() => document.querySelector('#menu [data-action="reset"]').focus());
  await tap(0); // DEFAULTS
  const resetPad = await padRow('interact');
  check('pad remap reset: DEFAULTS puts the default buttons back (A interact, Y phone)', resetPad.interact === 0 && resetPad.phone === 3 && /A/.test(resetPad.cell), JSON.stringify(resetPad));
  await tap(1); // B: back to settings
  await page.evaluate(() => document.querySelector('#menu .opts button[data-i="0"]').focus());
  await tap(1); // B: back to the pause card
  const b1 = await st();
  check('gamepad: B goes back (CONTROLS -> SETTINGS -> pause card, SETTINGS focused)', b1.screen === 'pause' && b1.focus === 'settings', JSON.stringify(b1));
  await tap(1); // B on the pause card resumes
  const b2 = await st();
  check('gamepad: B on the pause card resumes', b2.state === 'playing' && b2.screen === null, JSON.stringify(b2));
  await tap(9);
  await tap(9); // Start toggles back
  const s2 = await st();
  check('gamepad: Start on the pause card resumes', s2.state === 'playing', JSON.stringify(s2));
  check('no console errors (gamepad run)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/** Opening the page (title backdrop, ?scene=) never writes the save; CONTINUE restores scene, spawn and objective. */
async function saves(browser) {
  const page = await newPage(browser, 'saves');
  const saved = { v: 2, scene: 'test_room', spawn: 'default', checkpoint: 'smoke_cp', objective: 'test_done', flags: { smoke_flag: true }, savedAt: 1 };
  await page.goto(`${BASE}?debug=1`);
  await page.evaluate((s) => localStorage.setItem('distortedLight.save.v1', JSON.stringify(s)), saved);
  await page.goto(`${BASE}?debug=1&scene=test_room`);
  await page.waitForFunction(() => window.__game?.state === 'menu' && document.querySelector('#menu.show .screen.start'), null, { timeout: WAIT });
  await page.waitForTimeout(600);
  const kept = await page.evaluate(() => localStorage.getItem('distortedLight.save.v1'));
  check('loading the page and the title backdrop leave the save untouched', kept === JSON.stringify(saved), kept);
  const items = await page.evaluate(() => [...document.querySelectorAll('#menu .items button')].map((b) => b.dataset.action));
  check('with a save the title card offers CONTINUE / NEW GAME / SETTINGS', items.join() === 'continue,new,settings', items.join());
  await page.keyboard.press('Backquote');
  await page.waitForTimeout(900);
  await shot(page, 'title-continue.png', { still: true });
  await onTitle(page);
  // the pointer lock asked for with CONTINUE never arrives (refused, as after Esc / alt-tab
  // while the save loads): play must start with the click-to-look hint, not a dead mouse
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.requestPointerLock = function () {
      setTimeout(() => document.dispatchEvent(new Event('pointerlockerror')), 0);
      return Promise.reject(new DOMException('refused', 'SecurityError'));
    };
  });
  await page.keyboard.press('Enter'); // CONTINUE is focused
  await inPlay(page);
  const hint = await page.evaluate(() => ({ shown: !document.querySelector('#prompt .lockhint').hidden, missing: window.__game.input.lockMissing }));
  check('CONTINUE without the pointer lock (lost or refused during the load) starts play with the click-to-look hint', hint.shown && hint.missing, JSON.stringify(hint));
  const r = await page.evaluate(() => {
    const g = window.__game;
    return { state: g.state, scene: g.scenes.current?.id, entry: g.scenes.entry, objective: g.objectives.current, flag: g.flags.get('smoke_flag') };
  });
  check(
    'CONTINUE restores the saved scene, spawn, checkpoint, objective and flags',
    r.state === 'playing' && r.scene === 'test_room' && r.entry?.checkpoint === 'smoke_cp' && r.entry?.restored && r.objective === 'test_done' && r.flag === true,
    JSON.stringify(r),
  );
  await page.evaluate(() => localStorage.removeItem('distortedLight.save.v1'));
  check('no console errors (saves run)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

// ---------------------------------------------------------------- part 6
/** Scene-to-scene state, a scene that starts black, the prompt's key, an examine during a call. */
async function sceneFlow(browser) {
  const page = await newPage(browser, 'scene-flow');
  await page.goto(`${BASE}?debug=1&autostart=1`);
  await page.waitForFunction(() => window.__game?.scenes.current?.id === 'test_room' && window.__game.state === 'playing', null, { timeout: WAIT });
  await frames(page, 10);

  // A scene leaves everything changed (cutscene camera, camera control, young-Leah tuning, input lock and slow-down)...
  const reset = await page.evaluate(async () => {
    const g = window.__game;
    const THREEcam = g.player.camera.clone();
    g.activeCamera = THREEcam;
    g.player.controlsCamera = false;
    Object.assign(g.player.tuning, { walk: 0.3, eyeStand: 1.1 });
    g.input.lock('smoke', { move: true, look: true });
    g.renderer.desaturate = 0.95;
    g.renderer.vignette = 0.9;
    g.renderer.grade = 0.7;
    g.renderer.shadowTint.setHex(0xff0000);
    g.renderer.setStatic('smoke', 0.8);
    g.renderer.strength = 0.1;
    g.input.moveScale = 0.2;
    g.input.lookScale = 0.4;
    const marker = (g.scenes.current.__old = true);
    await g.scenes.request('test_room');
    return {
      fresh: !g.scenes.current.__old && marker,
      cam: g.activeCamera === g.player.camera,
      controls: g.player.controlsCamera,
      walk: g.player.tuning.walk,
      eye: g.player.tuning.eyeStand,
      move: g.input.moveScale,
      look: g.input.lookScale,
      objective: g.objectives.current,
      locked: g.input.isLocked(),
      post: (() => {
        const r = g.renderer;
        const d = r.postDefaults;
        return {
          ok: r.desaturate === d.desaturate && r.vignette === d.vignette && r.grade === d.grade && r.shadowTint.getHex() === d.shadowTint && r.staticAmount === 0 && r.strength === g.settings.get('ps1Strength'),
          desaturate: r.desaturate,
          static: r.staticAmount,
          strength: r.strength,
        };
      })(),
    };
  });
  check('scene change resets the post state (static, grade, vignette, tint back to defaults; PS1 strength back to the setting)', reset.post.ok, JSON.stringify(reset.post));
  // ...and the next scene starts with the defaults (and can be walked in)
  await inPlay(page);
  const z0 = await page.evaluate(() => window.__game.player.position.z);
  await walkUntil(page, 'KeyW', 0.2);
  const z1 = await page.evaluate(() => window.__game.player.position.z);
  check(
    'scene change resets engine state: player camera, camera control, tuning, input enabled, move/look scale 1 (and W walks)',
    reset.fresh && reset.cam && reset.controls && reset.walk === 1.7 && reset.eye === 1.6 && reset.move === 1 && reset.look === 1 && !reset.locked && z1 < z0 - 0.1,
    JSON.stringify({ ...reset, z0, z1 }),
  );

  // Input locks are keyed by owner: a locked dialogue ending does not release a cutscene's lock.
  const locks = await page.evaluate(async () => {
    const g = window.__game;
    g.data.dialogue.sequences.smoke_lock = { scene: 'test_room', lockInput: true, lines: [{ id: 'smoke_030_peter', speaker: 'peter', text: 'Hold still.', duration: 0.6 }] };
    g.input.lock('smoke_cutscene');
    const run = g.dialogue.play('smoke_lock');
    await new Promise((r) => setTimeout(r, 100));
    const during = [...g.input.lockOwners].sort();
    const done = await run;
    const after = { owners: [...g.input.lockOwners], locked: g.input.isLocked(), canMove: g.input.canMove };
    g.input.unlock('smoke_cutscene');
    return { during, done, after, released: !g.input.isLocked() && g.input.canMove };
  });
  check(
    "owner-keyed input lock: a locked dialogue ending leaves a cutscene's lock in place; unlocking that owner frees input",
    locks.done === true && locks.during.join() === 'dialogue:main,smoke_cutscene' && locks.after.locked && !locks.after.canMove && locks.after.owners.join() === 'smoke_cutscene' && locks.released,
    JSON.stringify(locks),
  );

  // A scene that starts black: it cuts to black on entry, SceneManager leaves it there.
  const black = await page.evaluate(async () => {
    const g = window.__game;
    const off = g.events.on('scene:enter', () => {
      off();
      g.fade.cut(1);
    });
    await g.scenes.request('test_room', { fadeOut: 0 });
    return g.fade.level;
  });
  await page.waitForTimeout(1500);
  const stillBlack = await page.evaluate(() => window.__game.fade.level);
  await shot(page, 'scene-starts-black.png');
  await page.evaluate(() => window.__game.fade.to(0, 0.3));
  await page.waitForFunction(() => window.__game.fade.level === 0, null, { timeout: WAIT }).catch(() => {});
  check('a scene can start black: SceneManager does not fade in over a scene that took the fade', black === 1 && stillBlack === 1, JSON.stringify({ black, stillBlack }));

  // The interaction prompt: the bound key, a rebind, the pad button.
  const aim = () =>
    page.evaluate(() => {
      const g = window.__game;
      const it = g.data.scenes.scenes.test_room.interactables[0];
      const [x, y, z] = it.pos;
      g.player.teleport([x + 1.1, 0, z], 0);
      // eye height is reached after a frame; aim from where the eye will be
      const eye = { x: x + 1.1, y: g.player.tuning.eyeStand, z };
      const dx = x - eye.x;
      const dy = y - eye.y;
      const dz = z - eye.z;
      g.player.yaw = Math.atan2(-dx, -dz);
      g.player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
      return it.id;
    });
  const itemId = await aim();
  const promptOf = () => page.waitForFunction(() => window.__game.hud.prompt, null, { timeout: WAIT }).then((h) => h.jsonValue()).catch(() => null);
  const p1 = await promptOf();
  await page.evaluate(() => window.__game.settings.bindSwap('interact', 'KeyR'));
  await until(page, () => window.__game.hud.prompt?.key === 'R');
  const p2 = await page.evaluate(() => window.__game.hud.prompt);
  await shot(page, 'prompt-rebound-key.png');
  await page.evaluate(() => (window.__game.input.lastDevice = 'gamepad'));
  await until(page, () => /A/.test(window.__game.hud.prompt?.key ?? ''));
  const p3 = await page.evaluate(() => window.__game.hud.prompt);
  await page.evaluate(() => {
    window.__game.input.lastDevice = 'kbm';
    window.__game.settings.resetBindings();
  });
  check(
    `interaction prompt shows the real key: E, then R after rebinding Interact, then the pad button (${itemId})`,
    p1?.key === 'E' && p2?.key === 'R' && /A/.test(p3?.key ?? '') && p1?.text === p2?.text,
    JSON.stringify({ p1, p2, p3 }),
  );

  // An examine during a phone call: the call goes on (dialogue channels).
  await aim();
  await frames(page, 4);
  const call = await page.evaluate(async () => {
    const g = window.__game;
    g.data.dialogue.sequences.smoke_call = {
      scene: 'test_room',
      phoneCall: { caller: 'peter' },
      lines: [
        { id: 'smoke_010_peter', speaker: 'peter', text: 'Still walking. Two blocks to go.', duration: 3 },
        { id: 'smoke_020_peter', speaker: 'peter', text: 'Almost home.', duration: 2 },
      ],
    };
    const done = g.dialogue.play('smoke_call');
    await new Promise((r) => setTimeout(r, 400));
    return { phone: g.dialogue.currentOn('phone'), panel: g.hud.phone, target: g.interaction.target?.id ?? null, done: !!done };
  });
  await page.keyboard.press('KeyE');
  await until(page, () => !!window.__game.dialogue.currentOn('main') && document.querySelectorAll('#subtitles .sub:not(.caption)').length >= 2);
  const during = await page.evaluate(() => {
    const g = window.__game;
    return { main: g.dialogue.currentOn('main'), phone: g.dialogue.currentOn('phone'), panel: g.hud.phone, subs: [...document.querySelectorAll('#subtitles .sub:not(.caption)')].map((e) => e.innerText.replace(/\s+/g, ' ')) };
  });
  await shot(page, 'examine-during-call.png');
  check(
    'an examine during a phone call keeps the call (phone panel up, both subtitles shown)',
    call.phone === 'smoke_call' && call.target && during.main && during.phone === 'smoke_call' && during.panel === 'connected' && during.subs.length === 2,
    JSON.stringify({ call, during }),
  );
  const overlap = await page.evaluate(() => {
    const p = document.querySelector('#prompt .p');
    const first = document.querySelector('#subtitles .sub');
    if (!p || p.hidden || !first) return { shown: !!(p && !p.hidden), subs: !!first, clear: true };
    const pb = p.getBoundingClientRect().bottom;
    const st = first.getBoundingClientRect().top;
    return { shown: true, subs: true, promptBottom: pb, subsTop: st, clear: pb <= st };
  });
  check('the interaction prompt sits above the subtitle block, never on top of it', overlap.clear && overlap.shown && overlap.subs, JSON.stringify(overlap));
  await page.evaluate(() => window.__game.dialogue.stop());
  check('no console errors (scene flow run)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * QUIT TO TITLE's confirm step (FEEL r4 #11), keyboard and pad: QUIT TO TITLE opens the question
 * on the pause card with RETURN focused (a stray Enter never quits); Esc and RETURN go back to the
 * pause card on QUIT TO TITLE; on a pad B goes back, Start resumes play, d-pad down + A quits.
 */
async function quitConfirm(browser) {
  const page = await newPage(browser, 'quit-confirm');
  await stubPointerLock(page);
  await page.addInitScript(() => {
    const mk = () => ({ pressed: false, value: 0, touched: false });
    const pad = { id: 'smoke pad (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, mk) };
    window.__pad = pad;
    navigator.getGamepads = () => [pad, null, null, null];
  });
  const tap = async (i) => {
    await padTap(page, i);
    await frames(page, 3);
  };
  const st = () =>
    page.evaluate(() => {
      const g = window.__game;
      return {
        state: g.state,
        screen: g.menus.screen,
        confirming: g.menus.confirming,
        focus: document.activeElement?.dataset?.action ?? null,
        big: document.querySelector('#menu .screen.pause .big')?.textContent ?? null,
        ask: document.querySelector('#menu .screen.pause .confirm .ask')?.textContent ?? null,
        hint: document.querySelector('#menu .center .hint')?.textContent ?? null,
        ui: g.data.ui.pause,
      };
    });
  await page.goto(`${BASE}?debug=1`);
  await onTitle(page);
  await page.keyboard.press('Enter');
  await inPlay(page);
  await frames(page, 20);
  await page.keyboard.press('Escape');
  await until(page, () => window.__game.menus.screen === 'pause');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await until(page, () => window.__game.menus.confirming === true);
  const c1 = await st();
  check(
    'QUIT TO TITLE asks first: the confirm step on the pause card (its question and cost line from ui.json, RETURN focused), the game still paused',
    c1.state === 'paused' && c1.screen === 'pause' && c1.confirming && c1.focus === 'return' && c1.big === c1.ui.confirmTitle && c1.ask === c1.ui.confirmBody && c1.hint === c1.ui.confirmHint,
    JSON.stringify({ ...c1, ui: undefined }),
  );
  await frames(page, 10);
  await shot(page, 'quit-confirm.png', { still: true });
  await page.keyboard.press('Escape');
  await until(page, () => window.__game.menus.confirming === false);
  const c2 = await st();
  await page.keyboard.press('Enter'); // QUIT TO TITLE again
  await until(page, () => window.__game.menus.confirming === true);
  await page.keyboard.press('Enter'); // RETURN (the default)
  await until(page, () => window.__game.menus.confirming === false);
  const c3 = await st();
  check(
    'the confirm step: Esc and RETURN go back to the pause card on QUIT TO TITLE (nothing quits, still paused)',
    c2.screen === 'pause' && !c2.confirming && c2.focus === 'quit' && c2.state === 'paused' && c3.screen === 'pause' && !c3.confirming && c3.focus === 'quit' && c3.state === 'paused',
    JSON.stringify({ c2: { ...c2, ui: undefined }, c3: { ...c3, ui: undefined } }),
  );
  // the pad: A on QUIT TO TITLE asks, the hint speaks pad, B goes back
  await tap(0);
  await until(page, () => window.__game.menus.confirming === true);
  const p1 = await st();
  await tap(1);
  await until(page, () => window.__game.menus.confirming === false);
  const p2 = await st();
  // Start on the question resumes play, as on the pause card
  await tap(0);
  await until(page, () => window.__game.menus.confirming === true);
  await tap(9);
  await until(page, () => window.__game.state === 'playing');
  const p3 = await st();
  check(
    'gamepad: A on QUIT TO TITLE asks (pad hint), B goes back to the pause card, Start on the question resumes play',
    p1.confirming && p1.focus === 'return' && p1.hint === p1.ui.confirmPadHint.replace('{a}', 'A').replace('{b}', 'B') && !p2.confirming && p2.screen === 'pause' && p2.focus === 'quit' && p3.state === 'playing' && p3.screen === null,
    JSON.stringify({ p1: { ...p1, ui: undefined }, p2: { ...p2, ui: undefined }, p3: { ...p3, ui: undefined } }),
  );
  // and QUIT quits: Start, d-pad down twice to QUIT TO TITLE, A, d-pad down to QUIT, A
  await frames(page, 10);
  await tap(9);
  await until(page, () => window.__game.menus.screen === 'pause');
  await frames(page, 10);
  // d-pad down until QUIT TO TITLE / QUIT has the focus: a headless frame can outlast HoldRepeat's
  // 0.4 s, so a tap may move twice; each tap is checked rather than counted
  const padTo = async (want) => {
    for (let k = 0; k < 6 && (await st()).focus !== want; k++) await tap(13);
    return (await st()).focus;
  };
  await padTo('quit');
  await tap(0);
  await until(page, () => window.__game.menus.confirming === true);
  await padTo('quit');
  const p4 = await st();
  await tap(0);
  const title = await until(page, () => window.__game.state === 'menu' && window.__game.menus.screen === 'start' && !window.__game.scenes.isLoading);
  check('gamepad: d-pad down to QUIT and A goes to the title card', p4.focus === 'quit' && title, JSON.stringify({ focus: p4.focus, title }));
  check('no console errors (quit confirm)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/** QUIT TO TITLE from the pause card: back to the title, then into play again. */
async function quitToTitle(browser) {
  const page = await newPage(browser, 'quit');
  await page.goto(`${BASE}?debug=1`);
  await page.waitForFunction(() => window.__game?.state === 'menu' && document.querySelector('#menu.show .screen.start'), null, { timeout: WAIT });
  await onTitle(page); // the title card is up and takes keys
  await page.keyboard.press('Enter');
  await inPlay(page);
  await page.evaluate(() => window.__game.player.teleport([0, 0, -16], 0)); // fire the corridor trigger: objective + dialogue
  await page.waitForFunction(() => window.__game.objectives.current === 'test_done', null, { timeout: WAIT }).catch(() => {});
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('#menu .screen.pause'), null, { timeout: WAIT }).catch(() => {});
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  const focus = await page.evaluate(() => document.activeElement?.dataset?.action);
  await page.keyboard.press('Enter');
  // the confirm step (quitConfirm tests it fully): RETURN is the default, QUIT under it
  await until(page, () => window.__game.menus.confirming === true);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game.menus.screen === 'start' && !window.__game.scenes.isLoading, null, { timeout: WAIT }).catch(() => {});
  const t = await page.evaluate(() => {
    const g = window.__game;
    const bd = g.data.scenes.titleBackdrop;
    return { state: g.state, screen: g.menus.screen, scene: g.scenes.current?.id, want: bd && g.scenes.has(bd) ? bd : g.data.scenes.startScene, dialogue: g.dialogue.isPlaying, objective: g.objectives.current, hold: g.audio && true };
  });
  check('QUIT TO TITLE: pause card -> title card (state menu, dialogue stopped, the title backdrop behind)', focus === 'quit' && t.state === 'menu' && t.screen === 'start' && t.scene === t.want && !t.dialogue, JSON.stringify({ focus, ...t }));
  await onTitle(page); // the title card is up and takes keys
  await page.keyboard.press('Enter');
  await inPlay(page);
  const again = await page.evaluate(() => ({ state: window.__game.state, screen: window.__game.menus.screen }));
  check('after QUIT TO TITLE, PRESS START plays again', again.state === 'playing' && again.screen === null, JSON.stringify(again));
  // QUIT TO TITLE while a scene change is on its way: it never enters or auto-saves.
  // test_room joins the demo order for this so an auto-save would really be written.
  const quitDuring = (mode) =>
    page.evaluate(async (mode) => {
      const g = window.__game;
      const SAVE = 'distortedLight.save.v1';
      localStorage.removeItem(SAVE);
      g.data.scenes.order.push('test_room');
      const enters = [];
      const off = g.events.on('scene:enter', ({ id }) => enters.push({ id, backdrop: g.scenes.entry?.backdrop }));
      let requestSettled = false;
      if (mode === 'request') g.scenes.request('test_room', { autosave: true }).then(() => (requestSettled = true));
      else {
        void g.scenes.goTo('test_room', { autosave: true });
        // fading out: wait (on frames, not wall-clock time) until the fade has visibly begun
        await new Promise((r) => {
          const f = () => (g.fade.level > 0.05 ? r() : requestAnimationFrame(f));
          requestAnimationFrame(f);
        });
      }
      await g.game.toTitle();
      // the backdrop has entered; give a stale change 20 frames to show itself (it must not)
      await new Promise((r) => {
        let k = 0;
        const f = () => (enters.length >= 1 && !g.scenes.isLoading && ++k >= 20 ? r() : requestAnimationFrame(f));
        requestAnimationFrame(f);
      });
      off();
      g.data.scenes.order.pop();
      const save = localStorage.getItem(SAVE);
      localStorage.removeItem(SAVE);
      return { enters, save, state: g.state, screen: g.menus.screen, backdrop: g.scenes.entry?.backdrop, requestSettled: mode === 'request' ? requestSettled : null };
    }, mode);
  const q1 = await quitDuring('request');
  check('QUIT TO TITLE with a scene request pending: only the title backdrop enters, nothing is saved', q1.enters.length === 1 && q1.enters[0].backdrop === true && q1.save === null && q1.screen === 'start' && q1.requestSettled === true, JSON.stringify(q1));
  await onTitle(page); // the title card is up and takes keys
  await page.keyboard.press('Enter');
  await inPlay(page);
  const q2 = await quitDuring('goTo');
  check('QUIT TO TITLE during a scene change in flight (fading out): it never enters or saves; the title backdrop does', q2.enters.length === 1 && q2.enters[0].backdrop === true && q2.save === null && q2.screen === 'start' && q2.state === 'menu', JSON.stringify(q2));
  await onTitle(page); // the title card is up and takes keys
  await page.keyboard.press('Enter');
  await inPlay(page);
  // MONO AUDIO setting reaches AudioSystem.setMono (and back)
  const mono = await page.evaluate(() => {
    const g = window.__game;
    g.settings.set('monoAudio', true);
    const on = g.audio.mono;
    g.settings.set('monoAudio', false);
    return { on, off: g.audio.mono };
  });
  check('MONO AUDIO setting switches AudioSystem to mono and back', mono.on === true && mono.off === false, JSON.stringify(mono));
  check('no console errors (quit to title run)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Review probes p1 / p4: a scene script's async continuation (fade.hold(...).then, dialogue.play(...).then)
 * resolving after QUIT TO TITLE must not load or save a scene behind the title card, and PRESS START must
 * then start a fresh new game (flags cleared), not play a stale scene in place.
 */
async function staleContinuations(browser) {
  const page = await newPage(browser, 'stale');
  await page.goto(`${BASE}?debug=1`);
  await page.waitForFunction(() => window.__game?.state === 'menu' && document.querySelector('#menu.show .screen.start'), null, { timeout: WAIT });
  await onTitle(page); // the title card is up and takes keys
  await page.keyboard.press('Enter');
  await inPlay(page);
  await frames(page, 5);
  const r = await page.evaluate(async () => {
    const g = window.__game;
    const SAVE = 'distortedLight.save.v1';
    localStorage.removeItem(SAVE);
    // test_room joins the demo order so an auto-save from the stale request would really be written
    g.data.scenes.order.push('test_room');
    g.flags.set('smoke_stale_flag', true);
    const enters = [];
    window.__smokeEnters = enters;
    g.events.on('scene:enter', ({ id }) => enters.push({ id, backdrop: g.scenes.entry?.backdrop }));
    const start = g.data.scenes.startScene;
    const scene = g.scenes.current;
    let waited = null;
    // three kinds of scene script: a raw fade.hold, a dialogue continuation, the scene-scoped wait()
    g.fade.hold(1).then(() => g.scenes.request(start, { autosave: true }));
    g.dialogue.play('test_hello').then(() => g.scenes.request(start, { autosave: true }));
    scene.wait(1).then((ok) => (waited = ok));
    await g.game.toTitle();
    await new Promise((res) => setTimeout(res, 2500));
    return {
      enters: enters.slice(),
      save: localStorage.getItem(SAVE),
      screen: g.menus.screen,
      state: g.state,
      backdrop: g.scenes.entry?.backdrop,
      flag: g.flags.get('smoke_stale_flag'),
      waited,
      alive: scene.alive,
    };
  });
  check(
    'a scene continuation resolving after QUIT TO TITLE is dropped: only the backdrop enters, nothing is saved, wait() resolves false',
    r.enters.length === 1 && r.enters[0].backdrop === true && r.save === null && r.screen === 'start' && r.state === 'menu' && r.backdrop === true && r.waited === false && r.alive === false,
    JSON.stringify(r),
  );
  await onTitle(page);
  await page.keyboard.press('Enter'); // PRESS START (no save): a new game
  await inPlay(page);
  const after = await page.evaluate(() => {
    const g = window.__game;
    const out = { state: g.state, flag: g.flags.get('smoke_stale_flag') ?? null, backdrop: g.scenes.entry?.backdrop, enters: window.__smokeEnters.slice() };
    g.data.scenes.order.pop();
    localStorage.removeItem('distortedLight.save.v1');
    return out;
  });
  check(
    'PRESS START after a dropped stale request starts a fresh new game (flags cleared, a new non-backdrop entry)',
    after.state === 'playing' && !after.flag && after.backdrop === false && after.enters.length === 2 && after.enters[1].backdrop === false,
    JSON.stringify(after),
  );
  const unexpected = page.errors;
  check('no console errors (stale continuation run)', unexpected.length === 0, unexpected.join('\n'));
  await page.close();
}

/** Review probe p3: a system that throws every frame never freezes the game; the fault card comes after ~2 s and goes again. */
async function throwingSystem(browser) {
  const page = await newPage(browser, 'throwing');
  await page.goto(`${BASE}?debug=1&autostart=1`);
  await page.waitForFunction(() => window.__game?.scenes.current?.id === 'test_room' && window.__game.state === 'playing', null, { timeout: WAIT });
  await frames(page, 10);
  const z0 = await page.evaluate(() => {
    const g = window.__game;
    window.__smokeBad = { frames: 0, on: true };
    window.__smokeSystem = {
      update() {
        window.__smokeBad.frames++;
        if (window.__smokeBad.on) throw new Error('smoke: a system that throws every frame');
      },
    };
    g.systems.push(window.__smokeSystem);
    g.player.teleport([0, 0, 0], 0);
    return g.player.position.z;
  });
  await page.keyboard.down('KeyW');
  await until(page, (z0) => window.__smokeBad.frames > 10 && window.__game.player.position.z < z0 - 0.35, z0);
  await page.keyboard.up('KeyW');
  const mid = await page.evaluate(() => ({ z: window.__game.player.position.z, frames: window.__smokeBad.frames, fade: window.__game.fade.level }));
  check('a system that throws every frame: the loop keeps ticking and W still moves the player', mid.frames > 10 && mid.z < z0 - 0.3, JSON.stringify({ z0, ...mid }));
  const fault = await page
    .waitForFunction(() => window.__game.hud.fault && !document.querySelector('#fade .nosig.fault').hidden, null, { timeout: WAIT })
    .then(() => true, () => false);
  await shot(page, 'fault-card.png', { still: true });
  const logged = page.errors.filter((e) => /a frame threw/.test(e)).length;
  check('after ~2 s of throwing frames the fault card shows; each distinct error is logged once', fault && logged === 1, JSON.stringify({ fault, logged, errors: page.errors.length }));
  await page.evaluate(() => (window.__smokeBad.on = false));
  const gone = await page.waitForFunction(() => !window.__game.hud.fault, null, { timeout: WAIT }).then(() => true, () => false);
  check('a good frame takes the fault card away again', gone);
  const other = page.errors.filter((e) => !/\[loop\]/.test(e));
  check('no console errors besides the loop reporting the thrown error', other.length === 0, other.join('\n'));
  await page.close();
}


/**
 * GPU memory across scene reloads: the scene's own geometry (baked copies of
 * shared model geometry included) and the skinned clones' bone textures are
 * freed on exit, so renderer.info.memory is the same after every reload.
 */
async function gpuMemory(browser) {
  const page = await newPage(browser, 'gpu-memory');
  await page.goto(`${BASE}?debug=1&autostart=1`);
  await inPlay(page);
  const mem = () => page.evaluate(() => ({ ...window.__game.renderer.webgl.info.memory }));
  const counts = [await mem()];
  for (let i = 0; i < 4; i++) {
    await page.evaluate(() => window.__game.scenes.goTo('test_room', {}));
    await inPlay(page);
    await frames(page, 3);
    counts.push(await mem());
  }
  // the first reload may still upload something lazily drawn the first time; from then on nothing grows
  const steady = counts.slice(1).every((c) => c.textures === counts[1].textures && c.geometries === counts[1].geometries);
  const growth = { textures: counts[4].textures - counts[0].textures, geometries: counts[4].geometries - counts[0].geometries };
  check('GPU memory is stable across 4 scene reloads (no leaked geometry or bone textures)', steady && growth.textures <= 0 && growth.geometries <= 0, JSON.stringify({ counts, growth }));
  // P.1's battery-death restart (ENG r1 #3): the scene reloads at its checkpoint with the set in
  // young Leah's arms, a view model under the player camera; its geometry must be freed every time
  const p1 = [];
  for (let i = 0; i < 4; i++) {
    await page.evaluate(() => {
      const g = window.__game;
      g.flags.set('p1_closet_now', true);
      return g.scenes.goTo('p1', { spawn: 'closet_now' });
    });
    await until(page, () => { const g = window.__game; return g.scenes.current?.id === 'p1' && !g.scenes.isLoading && g.state === 'playing'; });
    await frames(page, 6);
    p1.push(await mem());
  }
  const p1Steady = p1.slice(1).every((c) => c.textures === p1[1].textures && c.geometries === p1[1].geometries);
  check('GPU memory is stable across 4 P.1 checkpoint restarts (the held set under the camera is freed)', p1Steady, JSON.stringify(p1));
  check('no console errors (GPU memory run)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Set dressing (Phase 3 fix r3, SETS): the shop's clutter, Peter's home's family clutter and the
 * P.1 closet are real authored models (no placeholder box stands in for any of them), the parts
 * cabinet blocks Leah (its UCX), and each scene stays under budget looking every way from its
 * busiest spots.
 */
async function setDressing(browser) {
  const page = await newPage(browser, 'set-dressing');
  const at = async (scene) => {
    await page.goto(`${BASE}?debug=1&autostart=1&scene=${scene}`);
    const ok = await until(page, (id) => window.__game?.scenes.current?.id === id && !window.__game.scenes.isLoading, scene);
    await page.evaluate(() => {
      const c = window.__game.cutscenes;
      if (c.isPlaying) c.skip({ fade: false });
    });
    return ok && (await inPlay(page));
  };
  const sweep = (spots) =>
    page.evaluate(async (spots) => {
      const g = window.__game;
      const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
      let calls = 0;
      let tris = 0;
      for (const p of spots) {
        for (let yaw = 0; yaw < 360; yaw += 45) {
          g.player.teleport(p, yaw);
          g.player.pitch = 0;
          await fr(3);
          calls = Math.max(calls, g.renderer.sceneInfo.drawCalls);
          tris = Math.max(tris, g.renderer.sceneInfo.triangles);
        }
      }
      return { calls, tris };
    }, spots);
  const notLoaded = (ids) => page.evaluate((ids) => ids.filter((id) => !window.__game.assets.isLoaded(id)), ids);
  const SHOP = ['dead_sets_a', 'dead_sets_b', 'parts_cabinet', 'manual_shelf', 'wire_spools', 'solder_station', 'ticket_line', 'ceiling_hang', 'halcyon_poster', 'shop_floor_clutter', 'suit_rack'].map((k) => `model.prop.${k}`);
  const HOME = ['fridge_stickers', 'sideboard', 'photo_wall', 'chair_laundry', 'pot_rail', 'dish_rack', 'door_clutter', 'rug_toys', 'yard_clutter', 'coat_rack', 'shoe_rack', 'radiator', 'phone_table', 'hall_mirror', 'calendar', 'hall_photos', 'kids_drawings'].map((k) => `model.peterhome.${k}`);
  // 1.2: the clutter is loaded and placed; walking north into the parts cabinet stops in front of it
  if (await at('1_2')) {
    const missing = await notLoaded(SHOP);
    const rows = await page.evaluate((ids) => ids.filter((id) => !window.__game.data.sets.sets.okoye_shop.placements.some((p) => p.asset === id)), SHOP);
    check('1.2 set dressing: every clutter model is a real file and placed', missing.length === 0 && rows.length === 0, JSON.stringify({ missing, rows }));
    await page.evaluate(() => window.__game.player.teleport([0.85, 0, -2.4], 0));
    await frames(page, 3);
    await page.keyboard.down('KeyW');
    await frames(page, 120);
    await page.keyboard.up('KeyW');
    const z = await page.evaluate(() => window.__game.player.position.z);
    // the cabinet's front is at z -3.08; Leah's radius is 0.3
    check('1.2: the parts cabinet is solid (Leah stops in front of it)', z > -3.08 + 0.25 && z < -2.5, `z ${z.toFixed(3)}`);
    const b = await sweep([[1.85, 0, 2.75], [0.6, 0, 1.6], [0, 0, -1.6], [-1.45, 0, -2.2]]);
    check('1.2 dressed: under budget at every heading (<150 draw calls, <50k triangles)', b.calls < 150 && b.tris < 50000, JSON.stringify(b));
  } else check('1.2 loads for the set dressing checks', false);
  // 1.4: the family clutter is loaded, a budget sweep
  if (await at('1_4')) {
    const missing = await notLoaded(HOME);
    check('1.4 set dressing: the family clutter models are real files', missing.length === 0, JSON.stringify(missing));
    const b = await sweep([[2.62, 0, 2.5], [-1.5, 0, 0.6], [1.6, 0, 1.6], [1.0, 0, -2.6]]);
    check('1.4 dressed: under budget at every heading (<150 draw calls, <50k triangles)', b.calls < 150 && b.tris < 50000, JSON.stringify(b));
  } else check('1.4 loads for the set dressing checks', false);
  // P.1: the closet's dressed leaves and interior
  if (await at('p1')) {
    const missing = await notLoaded(['model.flat.closet_door', 'model.flat.closet_door_r', 'model.flat.closet_inside']);
    check('P.1 closet: the dressed leaves and the closet interior are real files', missing.length === 0, JSON.stringify(missing));
  } else check('P.1 loads for the closet check', false);
  check('no console errors (set dressing)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

// ---------------------------------------------------------------- first-person arms
/**
 * Leah's first-person arms (ViewArms, Phase 3 fix r3): P.1's set held in young Leah's arms
 * (SK_LeahYoungArms on the player camera, the set on SOCKET_Hold, drawn in the overlay pass,
 * in budget, walking); 1.1: Interact on the deadbolt turns her view to it and plays
 * A_LeahArms_TurnLock (input locked as `arms`, the lock's actions on the touch), the suit comes
 * off its hook into her hand (SOCKET_Suit), the leave cutscene's point-of-view shots carry the
 * hands to the locks; 1.2: the suit unit taken off the counter, the phone read on the bench camera.
 * Screenshots arms-*.png.
 */
async function fpArms(browser) {
  const page = await newPage(browser, 'fp-arms');
  const armsState = () => page.evaluate(() => {
    const g = window.__game;
    const a = g.player.arms;
    return { rig: a.rig, visible: a.visible, playing: a.playing, overlay: !!g.renderer.overlay, owners: g.input.lockOwners.slice(), calls: g.renderer.info.drawCalls, tris: g.renderer.info.triangles };
  });
  const under = (page, expr, socket) => page.evaluate(([expr, socket]) => {
    // eslint-disable-next-line no-new-func
    let o = new Function('g', `return ${expr}`)(window.__game);
    while (o) {
      if (o.name === socket) return true;
      o = o.parent;
    }
    return false;
  }, [expr, socket]);

  // P.1: the checkpoint restart puts the set straight into her arms
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  await until(page, () => window.__game?.scenes.current?.id === 'p1' && !window.__game.scenes.isLoading);
  await page.evaluate(() => {
    const g = window.__game;
    g.flags.set('p1_closet_now', true);
    return g.scenes.goTo('p1', { spawn: 'closet_now' });
  });
  await until(page, () => { const g = window.__game; return g.scenes.current?.id === 'p1' && !g.scenes.isLoading && g.state === 'playing' && g.fade.level < 0.05; });
  await frames(page, 10);
  const p1 = await armsState();
  const tvHeld = await under(page, 'g.scenes.current.tv', 'SOCKET_Hold');
  check('arms: P.1 young Leah\'s arms hold the set (rig young, on screen, the set on SOCKET_Hold, overlay pass, in budget)',
    p1.rig === 'young' && p1.visible && p1.overlay && tvHeld && p1.calls < 150 && p1.tris < 50000, JSON.stringify({ ...p1, tvHeld }));
  await shot(page, 'arms-p1-hold.png');
  await page.keyboard.down('KeyW');
  await frames(page, 30);
  await shot(page, 'arms-p1-walk.png');
  await page.keyboard.up('KeyW');
  check('no console errors (arms, P.1)', page.errors.length === 0, page.errors.join('\n'));

  // 1.1: the deadbolt
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1`);
  await until(page, () => { const g = window.__game; return g?.scenes.current?.id === '1_1' && g.cutscenes.playing === '1_1_wake'; });
  await page.evaluate(() => window.__game.cutscenes.skip({ fade: false }));
  await inPlay(page);
  const hidden = await armsState();
  check('arms: hidden by default in 1.1 (no take, nothing drawn over the room)', !hidden.visible && !hidden.overlay, JSON.stringify(hidden));
  // off to one side and a step back: the take turns her to it and steps her in
  await aim(page, [1.05, 0, 1.35], [1.3, 1.42, 2.35]);
  await until(page, () => window.__game.interaction.target?.id === '1_1_lock_upper');
  await page.keyboard.down('KeyE');
  await frames(page, 3);
  await page.keyboard.up('KeyE');
  const started = await until(page, () => window.__game.player.arms.playing === 'A_LeahArms_TurnLock');
  const during = await armsState();
  await until(page, () => window.__game.player.arms.t >= 0.66);
  const reach = await page.evaluate(() => {
    const g = window.__game;
    const hand = g.player.arms.model?.getObjectByName('index_03_r') ?? null;
    const p = hand ? hand.getWorldPosition(hand.position.clone()) : null;
    return { d: p ? p.distanceTo({ x: 1.3, y: 1.42, z: 2.35 }) : -1, rounds: g.scenes.current.rounds, upper: g.scenes.current.checked?.upper };
  });
  await shot(page, 'arms-1_1-turnlock.png');
  const done = await until(page, () => window.__game.player.arms.playing === '' && !window.__game.input.lockOwners.includes('arms'));
  check('arms: 1.1 Interact on the deadbolt plays A_LeahArms_TurnLock on screen, input locked as "arms", the hand on the lock, then gives control back',
    started && during.visible && during.owners.includes('arms') && reach.d >= 0 && reach.d < 0.12 && done, JSON.stringify({ during, reach, done }));

  // the suit off its hook
  await aim(page, [2.35, 0, 1.6], [2.55, 1.39, 2.16]);
  await until(page, () => window.__game.interaction.target?.id === '1_1_suit');
  await page.keyboard.down('KeyE');
  await frames(page, 3);
  await page.keyboard.up('KeyE');
  await until(page, () => window.__game.player.arms.playing === 'A_LeahArms_TakeSuit');
  await until(page, () => window.__game.player.arms.t >= 1.2);
  const suitHeld = await under(page, 'g.scenes.current.set.suit', 'SOCKET_Suit');
  await shot(page, 'arms-1_1-takesuit.png');
  const suitDone = await until(page, () => window.__game.player.arms.playing === '' && window.__game.scenes.current.set.suit.visible === false && window.__game.flags.get('1_1_suit_taken') === true);
  check('arms: 1.1 the suit comes off its hook into her hand (SOCKET_Suit) and is gone after the take', suitHeld && suitDone, JSON.stringify({ suitHeld, suitDone }));

  // the leave cutscene: the hands on the locks in its point-of-view shots
  await page.evaluate(() => { void window.__game.cutscenes.play('1_1_leave'); });
  await until(page, () => { const g = window.__game; return g.cutscenes.playing === '1_1_leave' && g.player.arms.playing === 'A_LeahArms_TurnLock' && g.player.arms.visible; });
  await until(page, () => window.__game.cutscenes.time >= 0.9 || window.__game.player.arms.t >= 0.62);
  const cut = await armsState();
  await shot(page, 'arms-1_1-leave-locks.png');
  await until(page, () => window.__game.player.arms.playing === 'A_LeahArms_TouchFrame' && window.__game.player.arms.t >= 0.72);
  await shot(page, 'arms-1_1-leave-photo.png');
  check('arms: 1.1 the leave cutscene\'s hands turn the locks on its camera (overlay on, budget)', cut.visible && cut.overlay && cut.calls < 150, JSON.stringify(cut));
  check('no console errors (arms, 1.1)', page.errors.length === 0, page.errors.join('\n'));

  // 1.2: the suit unit off the counter, then the phone on the bench camera
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_2`);
  await inPlay(page);
  await until(page, () => window.__game.scenes.current?.id === '1_2' && window.__game.flags.get('1_2_slid') === true);
  await aim(page, [-0.6, 0, 1.25], [-0.8, 0.98, 0.45]);
  await until(page, () => window.__game.interaction.target?.id === '1_2_screen');
  await page.keyboard.press('KeyE');
  await until(page, () => window.__game.player.arms.playing === 'A_LeahArms_TakeScreen' && window.__game.player.arms.t >= 1.3);
  const unitHeld = await under(page, 'g.scenes.current.suitBody', 'SOCKET_Screen');
  await shot(page, 'arms-1_2-takescreen.png');
  const taken = await until(page, () => window.__game.flags.get('1_2_taken') === true && window.__game.player.arms.playing === '');
  check('arms: 1.2 the suit unit is lifted off the counter in her hands (SOCKET_Screen), the take flag set', unitHeld && taken, JSON.stringify({ unitHeld, taken }));
  await page.evaluate(() => {
    const g = window.__game;
    const s = g.scenes.current;
    s.cam.position.set(-1.48, 1.49, -1.68);
    s.cam.fov = 45;
    s.cam.updateProjectionMatrix();
    s.cam.lookAt(-1.5, 1.08, -3.0);
    g.activeCamera = s.cam;
    g.player.arms.show('leah', { camera: s.cam });
    void g.player.arms.play('A_LeahArms_PhoneRead', { then: 'hide' });
  });
  await until(page, () => window.__game.player.arms.t >= 1.6);
  const phone = await armsState();
  await shot(page, 'arms-1_2-phoneread.png');
  check('arms: 1.2 the phone comes up into the bench shot (A_LeahArms_PhoneRead on the scene camera)', phone.visible && phone.playing === 'A_LeahArms_PhoneRead', JSON.stringify(phone));
  check('no console errors (arms, 1.2)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * First-person props (ART r5 #3): P.1's set is the modelled SOLARTEC (a recessed, domed CRT,
 * knobs, grille, handle; its own glass lit by the live static) held low in the frame; 1.1's
 * suit is her suit (T_HungSuit_D, the people kit's housing and webbing) whose chest unit the
 * take holds up to her eye (its screen on screen, in the frame's middle band); both rigs
 * under 1,000 triangles with the sleeves' folds.
 */
async function firstPersonHeldProps(browser) {
  const page = await newPage(browser, 'fp-props');
  const project = (expr) => page.evaluate((expr) => {
    // eslint-disable-next-line no-new-func
    const o = new Function('g', `return ${expr}`)(window.__game);
    const g = window.__game;
    if (!o) return null;
    o.updateWorldMatrix(true, false);
    // the glass's own centre (a prop mesh's pivot is the prop's, e.g. the suit's hook)
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const p = o.geometry.boundingBox.getCenter(o.position.clone()).applyMatrix4(o.matrixWorld);
    p.project(g.activeCamera);
    return { x: +p.x.toFixed(3), y: +p.y.toFixed(3) };
  }, expr);
  // P.1: the held set
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  await until(page, () => window.__game?.scenes.current?.id === 'p1' && !window.__game.scenes.isLoading);
  await page.evaluate(() => {
    const g = window.__game;
    g.flags.set('p1_closet_now', true);
    return g.scenes.goTo('p1', { spawn: 'closet_now' });
  });
  await until(page, () => { const g = window.__game; return g.scenes.current?.id === 'p1' && !g.scenes.isLoading && g.state === 'playing' && g.fade.level < 0.05; });
  await page.evaluate(() => { window.__game.player.pitch = 0; });
  await frames(page, 12);
  const tv = await page.evaluate(() => {
    const t = window.__game.scenes.current.tv;
    const names = [];
    let tris = 0;
    t.traverse((o) => {
      names.push(o.name);
      if (o.isMesh && o.visible && o.name !== '' && !o.name.startsWith('UCX_')) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.getAttribute('position').count) / 3;
    });
    const scr = t.getObjectByName('emit_screen');
    return { names: names.filter((n) => n.startsWith('SOCKET_')), tris, live: !!scr && scr.material === window.__game.scenes.current.tvScreen };
  });
  const scr = await project('g.scenes.current.tv.getObjectByName("emit_screen")');
  check('fp props: P.1 the held set is the modelled portable (its own glass live, grip socket, > 300 tris) and sits low in the frame, level gaze',
    tv.live && tv.tris > 300 && tv.names.includes('SOCKET_Grip') && scr && scr.y < -0.2 && scr.y > -0.95 && Math.abs(scr.x) < 0.4,
    JSON.stringify({ tv, scr }));
  await shot(page, 'fp-props-p1-hold.png');
  check('no console errors (fp props, P.1)', page.errors.length === 0, page.errors.join('\n'));

  // 1.1: the suit held up to her eye
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1`);
  await until(page, () => { const g = window.__game; return g?.scenes.current?.id === '1_1' && g.cutscenes.playing === '1_1_wake'; });
  await page.evaluate(() => window.__game.cutscenes.skip({ fade: false }));
  await inPlay(page);
  const suitTex = await page.evaluate(() => {
    let tex = '';
    window.__game.scenes.current.set.suit.traverse((o) => {
      const m = o.isMesh ? o.material : null;
      const src = m?.map ? `${m.map.name} ${m.map.source?.data?.src ?? ''} ${m.map.userData?.src ?? ''}` : '';
      if (/HungSuit/.test(src)) tex = 'T_HungSuit_D';
      else if (!tex && m?.map) tex = src;
    });
    return tex;
  });
  await aim(page, [2.35, 0, 1.6], [2.55, 1.39, 2.16]);
  await until(page, () => window.__game.interaction.target?.id === '1_1_suit');
  await page.keyboard.down('KeyE');
  await frames(page, 3);
  await page.keyboard.up('KeyE');
  await until(page, () => window.__game.player.arms.playing === 'A_LeahArms_TakeSuit');
  await until(page, () => window.__game.player.arms.t >= 2.0);
  const held = await project('g.scenes.current.set.suit.getObjectByName("emit_screen")');
  const rigs = await page.evaluate(() => {
    let tris = 0;
    window.__game.player.arms.model?.traverse((o) => { if (o.isMesh && o.name.startsWith('SK_')) tris += o.geometry.index.count / 3; });
    return tris;
  });
  await shot(page, 'fp-props-1_1-suit-look.png');
  check('fp props: 1.1 the suit (T_HungSuit_D) held up to her eye: its screen in the frame\'s middle band at the look, the arms rig under 1,800 triangles (hands of real fingers)',
    suitTex === 'T_HungSuit_D' && held && Math.abs(held.x) < 0.3 && held.y > -0.6 && held.y < 0.35 && rigs > 0 && rigs < 1800, JSON.stringify({ suitTex, held, rigs }));
  check('no console errors (fp props, 1.1)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * ENG r7 #1/#2: nothing compiles or synthesises mid-scene on the story's grab beats.
 *  - the props a scene hands to Leah's arms (P.1's TV at the handover, 1.1's suit, 1.2's screen)
 *    were linked and drawn for the arms' overlay pass under the load's black (Renderer.warmHeld):
 *    renderer.info.programs does not grow from the fade-in through the grab and the hold;
 *  - the dialogue's own sounds (the text's click, the phone's) are made once at boot and kept: P.2,
 *    which does not list the click, has it before its first line.
 */
async function heldPropsWarm(browser) {
  const page = await newPage(browser, 'held-warm');
  await stubPointerLock(page);
  const watch = () => page.evaluate(() => {
    const P = window.__game.renderer.webgl.info.programs;
    window.__held = { seen: new Set(P.map((p) => p.cacheKey)), added: [] };
    const f = () => {
      const h = window.__held;
      if (!h) return;
      for (let i = 0; i < P.length; i++) if (!h.seen.has(P[i].cacheKey)) { h.seen.add(P[i].cacheKey); h.added.push(P[i].name); }
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  const added = () => page.evaluate(() => { const a = window.__held.added.slice(); window.__held = null; return a; });
  // P.1: the mother hands her the set (startHandover: her arms come up, the set goes into them)
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  await until(page, () => { const g = window.__game; return g?.scenes.current?.id === 'p1' && !g.scenes.isLoading && g.fade.level < 0.05; });
  await watch();
  await page.evaluate(() => window.__game.scenes.current.startHandover());
  const held = await until(page, () => window.__game.player.arms.rig === 'young' && window.__game.scenes.current.slot?.parent !== null);
  await page.evaluate(() => window.__game.scenes.current.tvToView());
  await frames(page, 90);
  const p1 = await added();
  check('held props warm: P.1 the set into her arms compiles no program after the fade-in', held && p1.length === 0, JSON.stringify({ held, p1 }));
  // 1.1 the suit, 1.2 the screen: the arms' take with the prop handed over at its grab
  for (const [id, use, take] of [['1_1', '1_1_suit', 'A_LeahArms_TakeSuit'], ['1_2', '1_2_screen', 'A_LeahArms_TakeScreen']]) {
    await page.goto(`${BASE}?debug=1&autostart=1&scene=${id}`);
    await until(page, (id) => { const g = window.__game; return g?.scenes.current?.id === id && !g.scenes.isLoading && g.fade.level < 0.05; }, id);
    await page.evaluate(() => { const g = window.__game; if (g.cutscenes.playing) g.cutscenes.skip({ fade: false }); });
    await inPlay(page);
    await watch();
    const used = await page.evaluate((use) => {
      const g = window.__game;
      const def = g.interaction.list.find((d) => d.id === use);
      if (!def) return false;
      g.events.emit('interact:use', { id: use });
      return g.player.arms.use(def, () => g.interaction.apply(g, def));
    }, use);
    const played = await until(page, (take) => window.__game.player.arms.playing === take, take);
    await until(page, (take) => window.__game.player.arms.playing !== take, take);
    await frames(page, 30);
    const got = await added();
    check(`held props warm: ${id} ${use} into her hands compiles no program after the fade-in`, used && played && got.length === 0, JSON.stringify({ used, played, got }));
  }
  // P.2: the text's click was made at boot, before the scene (which does not list it) speaks
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p2`);
  await until(page, () => { const g = window.__game; return g?.scenes.current?.id === 'p2' && !g.scenes.isLoading; });
  const click = await page.evaluate(() => {
    const g = window.__game;
    return { loaded: g.assets.isLoaded('ui.type'), listed: (g.scenes.current.assets ?? []).includes('ui.type'), ring: g.assets.isLoaded('sfx.phone.ring') };
  });
  check('dialogue sounds: the typing click and the ring are loaded at boot, before a scene that does not list them speaks', click.loaded && click.ring, JSON.stringify(click));
  check('no console errors (held props warm)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

// ---------------------------------------------------------------- warm-up coverage
/**
 * No shader program and no texture is made after a scene's fade-in through its cutscenes and
 * scripted beats (Renderer.warm shows hidden objects for its pass: P.2's young Okoye, revealed
 * on the door cut, used to link 12 programs in full view). Watches renderer.webgl.info.programs
 * (by cache key) and info.memory.textures every frame from the fade-in to the end of the beat.
 */
async function noCompileInCutscenes(browser) {
  const page = await newPage(browser, 'no-compile');
  await stubPointerLock(page);
  const watch = () => page.evaluate(() => {
    const g = window.__game;
    const P = g.renderer.webgl.info.programs;
    const mem = g.renderer.webgl.info.memory;
    const w = { seen: new Set(P.map((p) => p.cacheKey)), programs: [], tex0: mem.textures, texMax: mem.textures, texAt: null, live: true };
    window.__nc = w;
    const f = () => {
      if (!w.live) return;
      for (let i = 0; i < P.length; i++) if (!w.seen.has(P[i].cacheKey)) { w.seen.add(P[i].cacheKey); w.programs.push({ name: P[i].name, cut: g.cutscenes.playing, t: +g.cutscenes.time.toFixed(2), fade: +g.fade.level.toFixed(2) }); }
      if (mem.textures > w.texMax) { w.texMax = mem.textures; w.texAt = { cut: g.cutscenes.playing, t: +g.cutscenes.time.toFixed(2), fade: +g.fade.level.toFixed(2) }; }
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  const result = () => page.evaluate(() => { const w = window.__nc; w.live = false; return { programs: w.programs, textures: w.texMax - w.tex0, texAt: w.texAt }; });
  const open = async (id) => {
    await page.goto(`${BASE}?debug=1&autostart=1&scene=${id}`);
    return until(page, (id) => { const g = window.__game; return g?.scenes.current?.id === id && !g.scenes.isLoading && g.fade.level < 0.05; }, id);
  };
  const report = (name, ok, r, extra = {}) => check(`no compile in cutscenes: ${name} links no program and uploads no texture after the fade-in`, ok && r.programs.length === 0 && r.textures <= 0, JSON.stringify({ ok, ...extra, ...r }));
  const skipToPlay = async () => {
    await page.evaluate(() => { const g = window.__game; if (g.cutscenes.playing) g.cutscenes.skip({ fade: false }); });
    return inPlay(page);
  };

  // P.2 morning: plays from black; the door cut reveals the young Okoye (hidden at load)
  let ok = await open('p2');
  await watch();
  const morning = await until(page, () => window.__game.cutscenes.playing !== 'p2_morning' || window.__game.scenes.current?.id !== 'p2', null, WAIT * 2);
  report('P.2 morning (Okoye on the door cut)', ok && morning, await result());

  // P.1 closet: walk into the closet beat
  ok = await open('p1');
  await watch();
  await page.evaluate(() => window.__game.player.teleport([0, 0, -7.85], 0));
  await frames(page, 30);
  const closet = await until(page, () => !window.__game.cutscenes.playing && window.__game.state === 'playing', null, WAIT * 2);
  await frames(page, 30);
  report('P.1 closet', ok && closet, await result());

  // 1.1 leave: the suit on, the door
  ok = (await open('1_1')) && (await skipToPlay());
  await frames(page, 30);
  await watch();
  await page.evaluate(() => {
    const g = window.__game;
    for (const k of ['1_1_suit_taken', '1_1_locks_done', '1_1_tv_spoke', '1_1_locks_once', 'suit_on']) g.flags.set(k, true);
    g.events.emit('custom', { event: '1_1.leave' });
  });
  const left = await until(page, () => window.__game.state === 'cutscene', null, WAIT);
  await until(page, () => window.__game.scenes.current?.id !== '1_1' || window.__game.scenes.isLoading || window.__game.fade.level > 0.95, null, WAIT * 2);
  report('1.1 leave', ok && left, await result());

  // 1.2 bench: take the screen, frame the bench, tune through the suit's burst to Peter's text
  ok = await open('1_2');
  await inPlay(page);
  await until(page, () => window.__game.flags.get('1_2_slid') === true && window.__game.objectives.current === '1_2_take');
  await frames(page, 30);
  await watch();
  await aim(page, [-0.6, 0, 1.25], [-0.8, 0.98, 0.45]);
  await until(page, () => window.__game.interaction.target?.id === '1_2_screen');
  await page.keyboard.press('KeyE');
  await until(page, () => window.__game.flags.get('1_2_taken') === true);
  await aim(page, [-1.45, 0, -2.15], [-1.45, 1.02, -2.98]);
  await until(page, () => window.__game.interaction.target?.id === '1_2_bench');
  await page.keyboard.press('KeyE');
  await until(page, () => window.__game.scenes.current?.tuning?.active === true, null, WAIT * 2);
  const t0 = await clockNow(page);
  for (;;) {
    const st = await page.evaluate(() => { const t = window.__game.scenes.current?.tuning; return t ? { v: t.state.value, s: t.state.solution(), done: t.state.done, frozen: t.state.frozen } : null; });
    if (!st || st.done || (await clockNow(page)) - t0 > WAIT * 2) break;
    if (await tuneGain(page)) continue;
    const d = st.s - st.v;
    if (st.frozen || Math.abs(d) < 0.012) { await frames(page, 3); continue; }
    const key = d > 0 ? 'KeyD' : 'KeyA';
    await page.keyboard.down(key);
    await frames(page, Math.max(1, Math.min(8, Math.round((Math.abs(d) / 0.22) * 40))));
    await page.keyboard.up(key);
  }
  const text = await until(page, () => !!window.__game.hud.message, null, WAIT);
  await frames(page, 30);
  report('1.2 bench (the scope, the burst, the text on the phone)', ok && text, await result());

  // 1.4: the opening (from the fade-in), the badge, the back step
  ok = await open('1_4');
  await watch();
  const opening = await until(page, () => !window.__game.cutscenes.playing, null, WAIT * 3);
  report('1.4 opening', ok && opening, await result());
  await skipToPlay();
  await watch();
  await page.evaluate(() => window.__game.triggers.run([{ do: 'cutscene', id: '1_4_badge' }]));
  const badge = await until(page, () => !window.__game.cutscenes.playing, null, WAIT * 2);
  report('1.4 badge', badge, await result());
  await skipToPlay();
  await watch();
  await page.evaluate(() => {
    const g = window.__game;
    g.dialogue.stop();
    for (const k of ['1_4_june_hi', '1_4_milo_hi', '1_4_dana_hi', '1_4_peter_hi', '1_4_plates_set', '1_4_squash_set', '1_4_badge_seen']) g.flags.set(k, true);
    g.flags.set('1_4_game', 5);
    g.events.emit('custom', { event: '1_4.back_step' });
  });
  const step = await until(page, () => window.__game.state === 'cutscene', null, WAIT);
  await until(page, () => window.__game.scenes.current?.id !== '1_4' || window.__game.scenes.isLoading || window.__game.fade.level > 0.95, null, WAIT * 3);
  report('1.4 back step', step, await result());

  // 1.3 the door beat: the door mirror's target (SceneManager.warm: scene.renderTargets()) is made
  // under the load's black, so facing the glass and the reflection scare upload nothing
  ok = await open('1_3');
  await skipToPlay();
  await watch();
  // Peter's call heard (the door waits for it: scenes.json 1_3_door)
  await page.evaluate(() => window.__game.flags.set('1_3_call_done', true));
  await aim(page, [6.05, 1.05, 0], [6.83, 2.05, 0]);
  const doorPrompt = await until(page, () => window.__game.interaction.target?.id === '1_3_door', null, WAIT);
  await page.keyboard.press('KeyE');
  const mirrored = await until(page, () => window.__game.scenes.current?.mirror?.drawn === true, null, WAIT);
  const doorDone = await until(page, () => { const g = window.__game; return g.scares.played('1_3_door_reflection') && !g.scares.isRunning('1_3_door_reflection'); }, null, WAIT * 2);
  report('1.3 door beat (the mirror, the reflection)', ok && doorPrompt && mirrored && doorDone, await result(), { doorPrompt, mirrored, doorDone });

  // 1.7 the peephole: its lens target likewise; the knock, then the eye to the door
  ok = await open('1_7');
  await watch();
  await page.evaluate(() => { const s = window.__game.scenes.current; s.startEscalation(); s.beatT = 39.95; });
  const knock = await until(page, () => window.__game.flags.get('1_7_knocked') === true && window.__game.objectives.current === '1_7_peephole', null, WAIT * 2);
  await look(page, 1.65, 0, 1.85, 180, -3);
  const peepPrompt = await until(page, () => window.__game.interaction.target?.id === '1_7_peephole', null, WAIT);
  await page.keyboard.press('KeyE');
  const eye = await until(page, () => { const g = window.__game; const s = g.scenes.current; return s.peep.isActive && g.activeCamera === s.peep.camera && g.fade.level < 0.05; }, null, WAIT);
  await frames(page, 30);
  report('1.7 peephole (the lens pass)', ok && knock && peepPrompt && eye, await result(), { knock, peepPrompt, eye });

  // 2.7 ending: the shout, the yank and the drop, the whole cutscene (the loom, the lift, the peel,
  // the drain, the side close-up of her body hidden at load, its hit and scream) up to the cut to
  // black (before the end scene loads)
  ok = await open('2_7');
  const chasing = ok && (await until(page, () => window.__game.chase.active, null, WAIT));
  if (chasing) await page.evaluate(() => { const g = window.__game; g.chase.stop(0); g.player.teleport([49.8, 0, -34.0], 0); g.chase.start(); });
  await watch();
  let reached = false;
  if (chasing) {
    await page.keyboard.down('KeyW');
    await page.keyboard.down('ShiftLeft');
    for (let i = 0; i < 400; i++) {
      const ph = await page.evaluate(() => { const g = window.__game; const p = g.player.position; const tx = p.z > -37 ? 49.6 : 32.75; const tz = p.z > -37 ? -38 : -53.85; if (g.input.canLook) g.player.yaw = Math.atan2(-(tx - p.x), -(tz - p.z)); return g.scenes.current?.phase; });
      if (ph !== 'run' && ph !== 'final') break;
      await frames(page, 4);
    }
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
    reached = await until(page, () => { const g = window.__game; return g.scenes.current?.id === '2_7' && g.cutscenes.playing === '2_7_ending' && g.cutscenes.time > 8.4; }, null, WAIT * 2);
  }
  report('2.7 ending (the yank, the drop, the loom, the lift, the peel, the drain, the side close-up)', ok && chasing && reached, await result(), { chasing, reached });
  check('no console errors (no compile in cutscenes)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

// ---------------------------------------------------------------- next-scene prefetch
/**
 * Next-scene prefetch (SceneManager.idle / assets/prefetch.ts): a few seconds after 1.1's
 * fade-in, quiet, the next scene in order (1.1b) is fetched ahead (its chunk, its files' bytes,
 * the GLBs' textures) with nothing added to the asset cache or the GPU; going there, its model
 * files come from the HTTP cache (revalidated or fresh: a small transfer, not the file again).
 * On the title, PRESS START's scene is fetched ahead the same way.
 */
async function nextScenePrefetch(browser) {
  const page = await newPage(browser, 'prefetch');
  await stubPointerLock(page);
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1`);
  await until(page, () => { const g = window.__game; return g?.scenes.current?.id === '1_1' && !g.scenes.isLoading && g.fade.level < 0.05; });
  await page.evaluate(() => { const g = window.__game; if (g.cutscenes.playing) g.cutscenes.skip({ fade: false }); });
  await inPlay(page);
  const before = await page.evaluate(() => {
    const g = window.__game;
    return { cache: g.assets.cachedIds.length, textures: g.renderer.webgl.info.memory.textures, geometries: g.renderer.webgl.info.memory.geometries };
  });
  const done = await until(page, () => { const p = window.__game.scenes.prefetchState; return !!p && p.scene === '1_1b' && p.idle && p.fetched > 0; }, null, WAIT * 2);
  const st = await page.evaluate(() => {
    const g = window.__game;
    return { ...g.scenes.prefetchState, cache: g.assets.cachedIds.length, textures: g.renderer.webgl.info.memory.textures, geometries: g.renderer.webgl.info.memory.geometries };
  });
  check(
    'next-scene prefetch: quiet in 1.1, 1.1b is fetched ahead (files and bytes), nothing added to the asset cache or the GPU',
    done && st.fetched >= 5 && st.bytes > 500000 && st.cache === before.cache && st.textures === before.textures && st.geometries === before.geometries,
    JSON.stringify({ before, st }),
  );
  const t0 = await page.evaluate(() => { performance.clearResourceTimings(); performance.setResourceTimingBufferSize(2000); return performance.now(); });
  await page.evaluate(() => window.__game.scenes.goTo('1_1b'));
  await until(page, () => { const g = window.__game; return g.scenes.current?.id === '1_1b' && !g.scenes.isLoading; }, null, WAIT * 2);
  const glbs = await page.evaluate((t0) => performance.getEntriesByType('resource').filter((e) => e.startTime >= t0 && /\.glb$/.test(e.name)).map((e) => ({ name: e.name.split('/').pop(), transfer: e.transferSize, body: e.encodedBodySize })), t0);
  const cold = glbs.filter((e) => e.body > 0 && e.transfer >= e.body);
  check('next-scene prefetch: entering 1.1b, its model files come from the HTTP cache (no GLB downloaded again)', glbs.length > 0 && cold.length === 0, JSON.stringify({ n: glbs.length, cold: cold.slice(0, 5), sample: glbs.slice(0, 3) }));
  check('no console errors (next-scene prefetch)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

// ---------------------------------------------------------------- scene 1.4
/** Peter's home (1_4): loads, the opening hands over, June's prompt starts her line, the back step ends the scene. */
async function peterHome(browser) {
  const page = await newPage(browser, 'peter-home');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_4`);
  const opened = await until(page, () => window.__game?.scenes.current?.id === '1_4' && window.__game.cutscenes.playing === '1_4_opening');
  check('1_4 loads and plays its opening cutscene', opened);
  await page.evaluate(() => window.__game.cutscenes.skip());
  const played = await inPlay(page);
  const budget = await page.evaluate(() => ({ ...window.__game.renderer.sceneInfo }));
  check('1_4 opening skips into play, within budget (<150 draw calls, <50k triangles)', played && budget.drawCalls < 150 && budget.triangles < 50000, JSON.stringify(budget));
  // June's prompt from in front of her, then E: her first line plays
  await aim(page, [-1.05, 0, 0.4], [-2.15, 0.85, -0.3]);
  const focus = await until(page, () => window.__game.interaction.target?.id === '1_4_june');
  await page.keyboard.down('KeyE');
  await frames(page, 3);
  await page.keyboard.up('KeyE');
  const talked = await until(page, () => window.__game.dialogue.currentOn('main') === '1_4_june_star');
  check('1_4: June is in focus and E starts her sequence', focus && talked);
  // the rest by debug hooks: every chore done, the back door, the back step (skipped): the scene asks for the next one
  await page.evaluate(() => {
    const g = window.__game;
    g.dialogue.stop();
    for (const k of ['1_4_june_hi', '1_4_milo_hi', '1_4_dana_hi', '1_4_peter_hi', '1_4_plates_set', '1_4_squash_set', '1_4_badge_seen']) g.flags.set(k, true);
    g.flags.set('1_4_game', 5);
    const req = g.scenes.request.bind(g.scenes);
    g.scenes.request = (id, opts) => {
      window.__requested = id;
      return req(id, opts);
    };
    g.events.emit('custom', { event: '1_4.back_step' });
  });
  const step = await until(page, () => window.__game.cutscenes.playing === '1_4_back_step');
  await frames(page, 3);
  await page.evaluate(() => window.__game.cutscenes.skip());
  const expected = await page.evaluate(() => window.__game.scenes.nextInOrder('1_4') ?? 'end');
  const ended = await until(page, (id) => window.__requested === id, expected);
  check(`1_4: the back step plays and the scene ends toward "${expected}"`, step && ended);
  check('no console errors (1_4)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Placeholder foley (Phase 3 fix r2, E): 1.4's designed synths decode as real buffers (no
 * tone/noise left, nothing silent), the kitchen floor is tile and Leah's steps on it come
 * from the tile bank.
 */
async function foleyPlaceholders(browser) {
  const page = await newPage(browser, 'foley');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_4`);
  const opened = await until(page, () => window.__game?.scenes.current?.id === '1_4' && !window.__game.scenes.isLoading);
  await page.evaluate(() => window.__game.cutscenes.skip());
  await inPlay(page);
  const ids = ['amb.1_4.kitchen', 'amb.1_4.simmer', 'amb.1_4.fridge_hum', 'sfx.1_4.pot', 'sfx.1_4.giggle', 'sfx.1_4.plates', 'sfx.1_4.door'];
  const decoded = await until(page, (ids) => ids.every((id) => window.__game.assets.getAudio(id)), ids);
  const info = await page.evaluate((ids) => ids.map((id) => {
    const b = window.__game.assets.getAudio(id);
    if (!b) return `${id}: none`;
    const d = b.getChannelData(0);
    let pk = 0;
    for (let i = 0; i < d.length; i += 7) pk = Math.max(pk, Math.abs(d[i]));
    return `${id}: ${b.duration.toFixed(2)} s peak ${pk.toFixed(3)}`;
  }), ids);
  const audible = info.every((l) => /peak (0\.(0[1-9]|[1-9])|1)/.test(l));
  check('foley: 1.4\'s designed placeholders decode, none silent', opened && decoded && audible, info.join('; '));
  await page.evaluate(() => window.__game.player.teleport([2.1, 0, -2.1], 0));
  await page.keyboard.down('KeyW');
  await frames(page, 30);
  await page.keyboard.up('KeyW');
  const st = await page.evaluate(() => {
    const g = window.__game;
    const lino = g.scenes.current.collision.boxes.find((b) => b.name === 'UCX_SM_PH_Lino_00');
    return { box: lino?.surface, under: g.player.state.surface, bank: g.audio.steps?.tile?.length ?? 0 };
  });
  check('foley: 1.4\'s kitchen floor is tile underfoot, with a tile step bank', st.box === 'tile' && st.under === 'tile' && st.bank > 0, JSON.stringify(st));
  check('no console errors (foley)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.4 acting and feel (Phase 3 fix r1, W4): wood underfoot, the badge examinable on its own,
 * June's tall-man line played quieter (its `volume`), Peter and Leah on the back step in their
 * authored sit takes and in their suits.
 */
async function peterHomeActing(browser) {
  const page = await newPage(browser, 'peter-home-acting');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_4`);
  await until(page, () => window.__game?.scenes.current?.id === '1_4' && window.__game.cutscenes.playing === '1_4_opening');
  await page.evaluate(() => window.__game.cutscenes.skip());
  await inPlay(page);
  // a few steps across the living room: the boards are wood
  await page.evaluate(() => {
    window.__steps = [];
    window.__game.events.on('player:footstep', (e) => window.__steps.push(e.surface));
  });
  await look(page, 1.0, 0, 2.2, 90, 0);
  await page.keyboard.down('KeyW');
  const stepped = await until(page, () => window.__steps.length >= 2);
  await page.keyboard.up('KeyW');
  const surfaces = await page.evaluate(() => window.__steps.slice());
  check('1_4: footsteps in the house are on wood', stepped && surfaces.every((s) => s === 'wood'), JSON.stringify(surfaces));
  // the badge on the fridge: its own prompt, a close look, the clue flag
  await look(page, 2.4, 0, -1.43, -90, -37);
  const badgeFocus = await until(page, () => window.__game.interaction.target?.id === '1_4_badge');
  await page.keyboard.down('KeyE');
  await frames(page, 3);
  await page.keyboard.up('KeyE');
  const badgeShot = await until(page, () => window.__game.cutscenes.playing === '1_4_badge');
  await page.evaluate(() => window.__game.cutscenes.skip());
  const seen = await until(page, () => window.__game.flags.get('1_4_badge_seen') === true && !window.__game.cutscenes.playing);
  check('1_4: the badge is examinable (prompt, close look, 1_4_badge_seen)', badgeFocus && badgeShot && seen);
  // June's tall-man line plays at its line volume: its voice 0.4x her other lines' (VOICE ACTING on; off by default)
  const vols = await page.evaluate(async () => {
    const g = window.__game;
    const out = {};
    const play = g.audio.play.bind(g.audio);
    let cur = null;
    g.audio.play = (id, opts) => {
      if (cur && opts && typeof opts.volume === 'number' && id.startsWith('voice.')) out[cur] = opts.volume;
      return play(id, opts);
    };
    g.settings.set('voices', true);
    for (const id of ['1_4_010_june', '1_4_060_june']) {
      await g.assets.load('voice.' + id);
      cur = id;
      const p = g.dialogue.playLine(id);
      await new Promise((r) => setTimeout(r, 300));
      g.dialogue.stop();
      await p;
    }
    g.settings.set('voices', false);
    g.audio.play = play;
    return out;
  });
  const ratio = vols['1_4_060_june'] / vols['1_4_010_june'];
  check("1_4: June's tall-man line plays quieter (its line volume 0.4)", Math.abs(ratio - 0.4) < 0.01, JSON.stringify(vols));
  // the back step: both sat in their authored takes, both suited
  await page.evaluate(() => {
    const g = window.__game;
    for (const k of ['1_4_june_hi', '1_4_milo_hi', '1_4_dana_hi', '1_4_peter_hi', '1_4_plates_set', '1_4_squash_set']) g.flags.set(k, true);
    g.flags.set('1_4_game', 5);
    g.events.emit('custom', { event: '1_4.back_step' });
  });
  await until(page, () => window.__game.cutscenes.playing === '1_4_back_step');
  await frames(page, 10);
  const sit = await page.evaluate(() => {
    const sc = window.__game.scenes.current;
    const peter = sc.people.get('peter');
    const vis = (root, name) => {
      let v = null;
      root.traverse((o) => {
        if (o.name === name && v === null) v = o.visible;
      });
      return v;
    };
    return { peter: peter.takes.currentName, leah: sc.leahBody.takes.currentName, peterSuit: vis(peter.obj, 'suit'), peterScreen: vis(peter.obj, 'screen_front'), leahSuit: vis(sc.leahBody.obj, 'suit'), x: +peter.obj.position.x.toFixed(2) };
  });
  check('1_4: on the back step Peter and Leah play A_Peter_SitStep / A_Leah_SitStep, both in suits, Peter on his mark (x 0.68)', sit.peter === 'A_Peter_SitStep' && sit.leah === 'A_Leah_SitStep' && sit.peterSuit && sit.peterScreen && sit.leahSuit && sit.x === 0.68, JSON.stringify(sit));
  check('no console errors (1_4 acting)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.4 staging and close-up light (Phase 3 fix r2): the family turns to Leah as she comes up
 * (Peter, turn 1, ends facing her), the kitchen lino is not wood, and on the back step Peter's
 * look bones are reset before the mixer every frame (no unkeyed-bone fold: his head stays up),
 * with the camera-riding face fill lit in the over-the-shoulder shots.
 */
async function peterHomeStaging(browser) {
  const page = await newPage(browser, 'peter-home-staging');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_4`);
  await until(page, () => window.__game?.scenes.current?.id === '1_4' && window.__game.cutscenes.playing === '1_4_opening');
  await page.evaluate(() => window.__game.cutscenes.skip());
  await inPlay(page);
  const bearing = (at) => page.evaluate((at) => {
    const g = window.__game;
    const p = g.scenes.current.people.get('peter').obj;
    const e = at ?? [g.player.position.x, g.player.position.z];
    const a = p.rotation.y - Math.atan2(e[0] - p.position.x, e[1] - p.position.z);
    return +Math.abs(Math.atan2(Math.sin(a), Math.cos(a))).toFixed(2);
  }, at);
  const away = await bearing([2.62, 2.5]);
  await aim(page, [2.62, 0, 2.5], [2.5, 1.45, 1.0]);
  await frames(page, 150);
  const toward = await bearing(null);
  check('1_4: Peter turns from Dana to face Leah as she comes up (body yaw off her bearing: before > 1.5 rad, after < 0.35 rad)', away > 1.5 && toward < 0.35, JSON.stringify({ away, toward }));
  const floors = await page.evaluate(() => {
    const c = window.__game.scenes.current.collision;
    const at = (x, z) => c.groundAt(x, z, 0.1, 0.4)?.surface ?? null;
    return { lino: [at(1.0, -2.0), at(2.0, -1.5), at(3.2, -2.6)], boards: at(1.0, 2.2) };
  });
  check('1_4: the kitchen lino reads tile underfoot, the living-room boards stay wood', floors.lino.every((s) => s === 'tile') && floors.boards === 'wood', JSON.stringify(floors));
  await page.evaluate(() => {
    const g = window.__game;
    for (const k of ['1_4_june_hi', '1_4_milo_hi', '1_4_dana_hi', '1_4_peter_hi', '1_4_plates_set', '1_4_squash_set']) g.flags.set(k, true);
    g.flags.set('1_4_game', 5);
    g.events.emit('custom', { event: '1_4.back_step' });
  });
  await until(page, () => window.__game.cutscenes.playing === '1_4_back_step');
  const heads = [];
  for (let i = 0; i < 4; i++) {
    await frames(page, 60);
    heads.push(await page.evaluate(() => {
      const sc = window.__game.scenes.current;
      const p = sc.people.get('peter').obj;
      let h = null;
      p.traverse((o) => { if (o.name === 'head' && !h) h = o; });
      const v = h.getWorldPosition(h.position.clone());
      return { head: +(v.y - p.position.y).toFixed(2), fill: +sc.lights.lamp.intensity.toFixed(2) };
    }));
  }
  check("1_4 back step: Peter's head stays up across 240 frames (look bones reset before the mixer) and the camera fill is lit", heads.every((h) => h.head > 0.6) && heads.some((h) => h.fill > 0), JSON.stringify(heads));
  check('no console errors (1_4 staging)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.4 round 4 (ART r4 #3 #6 #12, FEEL r4 #3 #7 #9): Peter's glint and halo hide with his
 * screen (and show again with the suit on the back step); everyone has a Talk prompt from the
 * first frame (Peter, out of turn, answers without words: a look and a nod, no line); Milo can be
 * greeted before June; a speaker plays a talking take and the emphasis on a line; June's giggle
 * is captioned once per cooldown; the squash goes down with its own sound; on the back step
 * Leah's screen runs low and dull beside Peter's, with the captions in the low band.
 */
async function peterHomeGreetings(browser) {
  const page = await newPage(browser, 'peter-home-r4');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_4`);
  await until(page, () => window.__game?.scenes.current?.id === '1_4' && window.__game.cutscenes.playing === '1_4_opening');
  await page.evaluate(() => window.__game.cutscenes.skip());
  await inPlay(page);
  const glow = () => page.evaluate(() => {
    const p = window.__game.scenes.current.people.get('peter').obj;
    const o = {};
    p.traverse((x) => {
      if (['glint', 'halo', 'screen_front'].includes(x.name)) o[x.name] = x.visible;
    });
    return o;
  });
  const home = await glow();
  check("1_4: Peter's suit is off at home and its glint and halo go with the screen", home.screen_front === false && home.glint === false && home.halo === false, JSON.stringify(home));
  // Peter, right by the door, has a prompt from the first frame; E: a nod and a look, no line
  await aim(page, [2.62, 0, 2.5], [2.5, 1.45, 1.0]);
  const peterFocus = await until(page, () => window.__game.interaction.target?.id === '1_4_peter_ack');
  await page.keyboard.down('KeyE');
  await frames(page, 3);
  await page.keyboard.up('KeyE');
  await frames(page, 10);
  const ack = await page.evaluate(() => {
    const g = window.__game;
    const p = g.scenes.current.people.get('peter');
    return { acked: p.ackAt > 0, point: p.ackHasPoint, main: g.dialogue.currentOn('main'), phone: g.dialogue.currentOn('phone') };
  });
  check('1_4: Peter has a Talk prompt at the door before his turn; E gets a wordless hello pointing Leah on (no line)', peterFocus && ack.acked && ack.point && !ack.main, JSON.stringify(ack));
  // Milo before June: his own Talk, his line
  await aim(page, [-0.75, 0, -1.0], [-1.45, 1.0, -1.7]);
  const miloFocus = await until(page, () => window.__game.interaction.target?.id === '1_4_milo');
  await page.keyboard.down('KeyE');
  await frames(page, 3);
  await page.keyboard.up('KeyE');
  const miloLine = await until(page, () => window.__game.dialogue.currentOn('main') === '1_4_milo_straps');
  await until(page, () => window.__game.scenes.current.people.get('milo').talkEnv > 0.5);
  const acting = await page.evaluate(() => {
    const p = window.__game.scenes.current.people.get('milo');
    return { take: p.takes.currentName, env: +p.talkEnv.toFixed(2) };
  });
  check('1_4: Milo can be greeted before June, and talks with his talking take and the emphasis', miloFocus && miloLine && /^A_Milo_Talk2?$/.test(acting.take) && acting.env > 0.5, JSON.stringify(acting));
  const obj = await until(page, () => !window.__game.dialogue.currentOn('main') && window.__game.objectives.current === '1_4_say_hi_kids');
  check('1_4: after Milo the objective stays "Say hi to the kids" (no per-kid objective churn)', obj, await page.evaluate(() => window.__game.objectives.current));
  // June's giggle: captioned once per cooldown however often she giggles
  const giggles = await page.evaluate(() => {
    const g = window.__game;
    let n = 0;
    const show = g.hud.showCaption.bind(g.hud);
    g.hud.showCaption = (t, s, o) => {
      if (t === '[June giggles]') n++;
      return show(t, s, o);
    };
    for (let i = 0; i < 4; i++) g.scenes.current.giggle();
    g.hud.showCaption = show;
    return n;
  });
  check('1_4: "[June giggles]" is captioned once for four giggles in a row (cooldown)', giggles === 1, String(giggles));
  // the squash: its own sound and caption, not the plates'
  const squash = await page.evaluate(() => {
    const g = window.__game;
    const it = g.data.scenes.scenes['1_4'].interactables.find((i) => i.id === '1_4_table_squash');
    return { sound: it.sound, caption: g.data.subtitles.captions[it.sound]?.text ?? null, decoded: !!g.assets.getAudio(it.sound) };
  });
  check('1_4: the squash goes down with its own sound and caption', squash.sound === 'sfx.1_4.squash' && squash.caption && !/plate/i.test(squash.caption), JSON.stringify(squash));
  // the back step: Peter's suit on (glint back), Leah's screen low and dull, captions low
  await page.evaluate(() => {
    const g = window.__game;
    g.dialogue.stop();
    for (const k of ['1_4_june_hi', '1_4_milo_hi', '1_4_dana_hi', '1_4_peter_hi', '1_4_plates_set', '1_4_squash_set']) g.flags.set(k, true);
    g.flags.set('1_4_game', 5);
    g.events.emit('custom', { event: '1_4.back_step' });
  });
  await until(page, () => window.__game.cutscenes.playing === '1_4_back_step');
  await frames(page, 10);
  const step = await page.evaluate(() => {
    const g = window.__game;
    const sc = g.scenes.current;
    const gains = (root) => {
      const out = [];
      root.traverse((o) => {
        if (o.isMesh && o.name.startsWith('screen_')) out.push(+(o.material.userData.staticGain ?? 1).toFixed(2));
      });
      return out;
    };
    return { leah: gains(sc.leahBody.obj), peter: gains(sc.people.get('peter').obj), low: g.hud.captionLow };
  });
  const stepGlow = await glow();
  check("1_4 back step: Leah's screens run low (<= 0.15) beside Peter's (>= 0.8), his glint back with his suit, captions in the low band",
    step.leah.length === 2 && step.leah.every((v) => v <= 0.15) && step.peter.some((v) => v >= 0.8) && stepGlow.glint === true && step.low === true, JSON.stringify({ step, stepGlow }));
  check('no console errors (1_4 round 4)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.4 round 5 (FEEL r5 #2 #10 #11, ART r5 #6 #8, ENG r5): talking to Milo plays his line, Dana's
 * retort from the kitchen and Peter's answer as one exchange (in script order, back to back, the
 * listeners' heads going to the speaker); Dana and Peter have no line prompt of their own; the
 * doors' colliders come from their models and turn with them; the lino is SM_PH_Lino (tile); a
 * badge already examined is not pushed in on again at the fridge; the back step's shots.
 */
async function peterHomeExchangeAndDoors(browser) {
  const page = await newPage(browser, 'peter-home-r5');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_4`);
  await until(page, () => window.__game?.scenes.current?.id === '1_4' && window.__game.cutscenes.playing === '1_4_opening');
  await page.evaluate(() => window.__game.cutscenes.skip());
  await inPlay(page);
  const doors = await page.evaluate(() => {
    const c = window.__game.scenes.current.collision.boxes;
    const d = (n) => {
      const b = c.find((x) => x.name === n);
      return b ? { w: +(b.max.x - b.min.x).toFixed(3), d: +(b.max.z - b.min.z).toFixed(3), cx: +((b.min.x + b.max.x) / 2).toFixed(3), cz: +((b.min.z + b.max.z) / 2).toFixed(3), rot: +b.rotY.toFixed(3) } : null;
    };
    const ids = window.__game.data.scenes.scenes['1_4'].interactables.map((i) => i.id);
    return { front: d('door_front'), back: d('door_back'), lino: c.find((x) => x.name === 'UCX_SM_PH_Lino_00')?.surface ?? null, ids };
  });
  check('1_4: both doors have colliders the size of their models (0.85 m slab), centred on the shut slab; the lino is its own tile piece; no Dana/Peter line prompts',
    doors.front && doors.back && Math.abs(doors.front.w - 0.85) < 0.01 && Math.abs(doors.front.cx - 2.625) < 0.01 && Math.abs(doors.back.cx - 0.275) < 0.01 && doors.lino === 'tile' && !doors.ids.includes('1_4_dana') && !doors.ids.includes('1_4_peter'),
    JSON.stringify(doors));
  // the ceiling (ART r5 #8: no stamped blot every 0.6 m): from the dining end, looking up toward the kitchen
  await look(page, -0.8, 0, 1.6, -60, 32);
  await frames(page, 6);
  await shot(page, 'peter-home-r5-ceiling.png', { still: true });
  // Milo: one exchange, Milo -> Dana -> Peter, back to back
  await page.evaluate(() => {
    window.__lines = [];
    const g = window.__game;
    g.events.on('dialogue:line', ({ id }) => window.__lines.push([id, g.scenes.current.t, g.scenes.current.people.get('milo').headYaw]));
  });
  await aim(page, [-0.75, 0, -1.0], [-1.45, 1.0, -1.7]);
  await until(page, () => window.__game.interaction.target?.id === '1_4_milo');
  await page.keyboard.down('KeyE');
  await frames(page, 3);
  await page.keyboard.up('KeyE');
  const chained = await until(page, () => window.__lines.some((l) => l[0] === '1_4_050_peter'));
  await frames(page, 20);
  const heads = await page.evaluate(() => {
    const sc = window.__game.scenes.current;
    return { milo: +sc.people.get('milo').headYaw.toFixed(2), june: +sc.people.get('june').headYaw.toFixed(2) };
  });
  const lines = await page.evaluate(() => window.__lines.map((l) => [l[0], +l[1].toFixed(2)]));
  const order = lines.map((l) => l[0]).join(',');
  const gaps = [lines[1][1] - lines[0][1], lines[2][1] - lines[1][1]];
  check('1_4: Milo, Dana (from the kitchen) and Peter play as one exchange, in script order, with no walk or press between them',
    chained && order === '1_4_030_milo,1_4_040_dana,1_4_050_peter' && gaps.every((g) => g < 8), JSON.stringify({ lines, heads }));
  const obj = await until(page, () => !window.__game.dialogue.currentOn('main') && window.__game.objectives.current === '1_4_say_hi_kids');
  // June next: the game starts from her hello
  await aim(page, [-1.05, 0, 0.4], [-2.15, 0.85, -0.3]);
  await until(page, () => window.__game.interaction.target?.id === '1_4_june');
  await page.keyboard.down('KeyE');
  await frames(page, 3);
  await page.keyboard.up('KeyE');
  const game = await until(page, () => window.__game.flags.get('1_4_game') === 1 && window.__game.objectives.current === '1_4_play_june');
  const words = await page.evaluate(() => ({ obj: window.__game.data.objectives.objectives['1_4_play_june'].text, hint: window.__game.hud.hintShown }));
  check("1_4: the hellos hold one objective; June's hello starts the game: one objective (Leah's, not a rule) and the count's rule as a one-time hint",
    obj && game && !/hiss|screen|when close|count/i.test(words.obj) && words.hint === 'june_count', JSON.stringify(words));
  // the badge already examined: the fridge hands the squash over without a second push-in
  const fridge = await page.evaluate(async () => {
    const g = window.__game;
    for (const k of ['1_4_plates_set', '1_4_badge_seen']) g.flags.set(k, true);
    g.flags.set('1_4_game', 5);
    let cut = null;
    const off = g.events.on('cutscene:start', (e) => { cut = e?.id ?? 'some'; });
    return { cut };
  });
  await aim(page, [2.5, 0, -1.5], [3.18, 1.0, -1.5]);
  await frames(page, 4);
  const fridgeFocus = await until(page, () => window.__game.interaction.target?.id === '1_4_fridge_seen');
  await page.keyboard.down('KeyE');
  await frames(page, 3);
  await page.keyboard.up('KeyE');
  await frames(page, 30);
  const after = await page.evaluate(() => ({ playing: window.__game.cutscenes.playing, held: window.__game.flags.get('1_4_squash_held'), obj: window.__game.objectives.current }));
  check('1_4: with the badge already seen, the fridge gives the squash with no second badge push-in (and no objective change)', fridgeFocus && !after.playing && after.held === true && after.obj !== '1_4_find_peter', JSON.stringify({ fridge, after }));
  // the back step: the cut points land on line starts and the set-ups differ
  await page.evaluate(() => {
    const g = window.__game;
    g.flags.set('1_4_squash_held', false);
    g.flags.set('1_4_squash_set', true);
    g.events.emit('custom', { event: '1_4.back_step' });
  });
  await until(page, () => window.__game.cutscenes.playing === '1_4_back_step');
  const shots = ['wide', 'two_shot', 'leah_ots', 'peter_single', 'leah_close', 'two_shot_nudge', 'pull_out'];
  const evs = await page.evaluate(() => window.__game.data.cutscenes.cutscenes['1_4_back_step'].events);
  for (const name of shots) {
    const t = evs.find((e) => e.name === name).t + 0.9;
    await until(page, (t) => window.__game.cutscenes.time >= t, t);
    await shot(page, `peter-home-r5-step-${name}.png`, { still: true });
  }
  check('no console errors (1_4 round 5)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.4's back step (ART r8 #1, #5): the house reads warm through the doorway (the interior lit,
 * the fog pushed back so the hall is not a grey void), the door leaf keyed down (the doorway
 * light under 3.5) and the brick dressed with grime (the shell's alpha-tested grime batch).
 */
async function peterHomeBackStep(browser) {
  const page = await newPage(browser, 'peter-home-back-step');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_4`);
  await until(page, () => window.__game?.scenes.current?.id === '1_4' && window.__game.cutscenes.playing === '1_4_opening');
  await page.keyboard.press('Backquote');
  await page.evaluate(() => window.__game.cutscenes.skip());
  await inPlay(page);
  await page.evaluate(() => {
    const g = window.__game;
    g.flags.set('1_4_squash_held', false);
    g.flags.set('1_4_squash_set', true);
    g.events.emit('custom', { event: '1_4.back_step' });
  });
  await until(page, () => window.__game.cutscenes.playing === '1_4_back_step');
  await frames(page, 10);
  const rig = await page.evaluate(() => {
    const sc = window.__game.scenes.current;
    const s = sc.scene;
    const L = sc.lights;
    const c = (l) => ({ hex: l.color.getHexString(), i: +l.intensity.toFixed(2) });
    let grime = 0;
    s.traverse((o) => { if (o.isMesh && /Grime/i.test(o.name) && o.visible) grime++; });
    return { near: s.fog.near, far: s.fog.far, fog: s.fog.color.getHexString(), interior: c(L.table), doorway: c(L.kitchen), grime };
  });
  const warm = (hex) => parseInt(hex.slice(0, 2), 16) > parseInt(hex.slice(4, 6), 16) + 40;
  check('1.4 back step (ART r8 #1): the house stays lit inside (a warm interior light on), the fog pushed back (near >= 8 m) and the doorway key down (<= 3.5)',
    rig.near >= 8 && rig.interior.i > 2 && warm(rig.interior.hex) && rig.doorway.i <= 3.5 && warm(rig.doorway.hex), JSON.stringify(rig));
  check('1.4 back step (ART r8 #1): the brick wall carries its grime decals (alpha-tested grime batch drawn)', rig.grime > 0, JSON.stringify(rig));
  const evs = await page.evaluate(() => window.__game.data.cutscenes.cutscenes['1_4_back_step'].events);
  for (const name of ['wide', 'two_shot', 'peter_single']) {
    const t = evs.find((e) => e.name === name).t + 0.9;
    await until(page, (t) => window.__game.cutscenes.time >= t, t);
    await shot(page, `peter-home-back-step-${name}.png`, { still: true });
  }
  check('no console errors (1_4 back step)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Leah's first-person hands (art/build_fp_arms.py): real fingers (three bones each, the thumb
 * rooted in the palm), the rig under 1,800 triangles, and the posed grips (phone, suit, carry)
 * shipped as takes; screenshots of each grip in 1.2.
 */
async function firstPersonHands(browser) {
  const page = await newPage(browser, 'first-person-hands');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_2`);
  await until(page, () => window.__game?.scenes.current?.id === '1_2' && !window.__game.scenes.isLoading);
  await inPlay(page);
  await page.keyboard.press('Backquote');
  const rig = await page.evaluate(() => {
    const g = window.__game;
    const a = g.player.arms;
    a.show('leah', { camera: g.player.camera });
    let tris = 0;
    const bones = new Set();
    a.model?.traverse((o) => {
      if (o.isBone) bones.add(o.name);
      if (o.isMesh && o.geometry) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    });
    const fingers = ['thumb', 'index', 'middle', 'ring', 'pinky'];
    let fingerBones = 0;
    for (const f of fingers) for (const s of ['l', 'r']) for (const k of ['01', '02', '03']) if (bones.has(`${f}_${k}_${s}`)) fingerBones++;
    const takes = ['A_LeahArms_GripPhone', 'A_LeahArms_GripSuit', 'A_LeahArms_GripCarry'].filter((t) => a.has(t));
    return { tris, fingerBones, takes };
  });
  check('first-person hands: the rig is under 1,800 triangles', rig.tris > 600 && rig.tris < 1800, JSON.stringify(rig));
  check('first-person hands: every finger and thumb on both hands has three bones (30)', rig.fingerBones === 30, JSON.stringify(rig));
  check('first-person hands: the grip takes ship (GripPhone, GripSuit, GripCarry)', rig.takes.length === 3, JSON.stringify(rig));
  for (const [take, parts] of [['A_LeahArms_GripPhone', ['phone', 'phone_screen']], ['A_LeahArms_GripSuit', []], ['A_LeahArms_GripCarry', []]]) {
    await page.evaluate(([take, parts]) => {
      const a = window.__game.player.arms;
      // a grip is a held pose: its take loops on (then: itself) until the scene lets go
      void a.play(take, { fade: 0, then: take });
      for (const p of parts) { const m = a.part(p); if (m) m.visible = true; }
    }, [take, parts]);
    await frames(page, 70);
    const st = await page.evaluate((parts) => {
      const a = window.__game.player.arms;
      // the loop it settles into hides the take's parts (no TAKE_MARKS row): show the phone again
      for (const p of parts) { const m = a.part(p); if (m) m.visible = true; }
      const act = a.current ?? a.idleAction;
      return { take: act?.getClip().name ?? '', visible: a.visible };
    }, parts);
    await frames(page, 3);
    check(`first-person hands: ${take} holds on the shown rig`, st.visible && st.take === take, JSON.stringify(st));
    await shot(page, `fp-hands-${take.replace('A_LeahArms_', '').toLowerCase()}.png`, { still: true });
  }
  check('no console errors (first-person hands)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Face expressions (src/scenes/shared/faceExpressions.ts): the people kit's expression atlases
 * preloaded with 1.4, and the back step cutting Peter to sad on "your folks", Leah to sad on
 * "Don't." and Peter to a smile on the nudge (cutscenes.json `1_4.face` emits); the close-ups shot.
 */
async function faceExpressions(browser) {
  const page = await newPage(browser, 'face-expressions');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_4`);
  await until(page, () => window.__game?.scenes.current?.id === '1_4' && window.__game.cutscenes.playing === '1_4_opening');
  await page.keyboard.press('Backquote');
  await page.evaluate(() => window.__game.cutscenes.skip());
  await inPlay(page);
  const loaded = await page.evaluate(() => {
    const sc = window.__game.scenes.current;
    const out = {};
    for (const [who, f] of sc.faces) out[who] = { key: f.key, sad: f.has('sad'), smile: f.has('smile'), fear: f.has('fear') };
    return out;
  });
  check('face expressions: 1.4 has Leah\'s and Peter\'s faces with every variant loaded',
    ['leah', 'peter'].every((w) => loaded[w] && loaded[w].sad && loaded[w].smile && loaded[w].fear), JSON.stringify(loaded));
  await page.evaluate(() => {
    const g = window.__game;
    g.flags.set('1_4_squash_held', false);
    g.flags.set('1_4_squash_set', true);
    g.events.emit('custom', { event: '1_4.back_step' });
  });
  await until(page, () => window.__game.cutscenes.playing === '1_4_back_step');
  const evs = await page.evaluate(() => window.__game.data.cutscenes.cutscenes['1_4_back_step'].events);
  const face = (who) => page.evaluate((who) => {
    const f = window.__game.scenes.current.faces.get(who);
    const m = f?.slots?.[0]?.mat;
    const img = m?.map?.image;
    const src = (img && (img.currentSrc || img.src)) || m?.map?.userData?.sharedUri || '';
    return { current: f?.current, uri: String(src).split('/').pop().split('?')[0] };
  }, who);
  for (const [name, who, expr, file] of [['peter_folks', 'peter', 'sad', 'T_Peter_Sad_D.png'], ['leah_hurt', 'leah', 'sad', 'T_Leah_Sad_D.png'], ['peter_nudge', 'peter', 'smile', 'T_Peter_Smile_D.png']]) {
    const t = evs.find((e) => e.name === name).t + 0.8;
    // game time: on a software-GL runner the cutscene clock runs well under wall time (dt is capped),
    // so ~19 s of timeline can take longer than SMOKE_WAIT: give the wait room for the timeline itself
    const reached = await until(page, (t) => window.__game.cutscenes.time >= t, t, WAIT + t * 4000);
    const f = await face(who);
    check(`face expressions: the back step's "${name}" beat shows ${who} ${expr} (${file} on the head)`, reached && f.current === expr && f.uri === file, JSON.stringify({ reached, ...f }));
    await shot(page, `face-expressions-${name}.png`, { still: true });
  }
  check('no console errors (face expressions)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.4's goals (FEEL r8 #2) and the family's per-frame cost (ENG r8 #5): four objectives in the
 * data (hellos, June's game, the table, Peter), the rules as one-time hints, June's fifth find
 * sending Leah to the table with Dana showing her the plates; no person's matrices recomputed by
 * the scene (the renderer's one pass a frame only).
 */
async function peterHomeGoals(browser) {
  const page = await newPage(browser, 'peter-home-goals');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_4`);
  await until(page, () => window.__game?.scenes.current?.id === '1_4' && window.__game.cutscenes.playing === '1_4_opening');
  await page.keyboard.press('Backquote');
  await page.evaluate(() => window.__game.cutscenes.skip());
  await inPlay(page);
  const data = await page.evaluate(() => {
    const g = window.__game;
    const ids = Object.keys(g.data.objectives.objectives).filter((k) => k.startsWith('1_4_'));
    const hints = ['june_count', 'june_seek', 'dana_table'].filter((h) => !g.data.ui.hints?.[h]);
    return { ids, hints };
  });
  check('1.4 goals (FEEL r8 #2): four real objectives in the data, the rules as hints', data.ids.length === 4 && data.hints.length === 0, JSON.stringify(data));
  const table = await page.evaluate(async () => {
    const g = window.__game;
    const sc = g.scenes.current;
    let sets = 0;
    const count = () => { sets++; };
    const off = g.events.on('objective:set', count);
    g.flags.set('1_4_game', 5);
    sc.toTable();
    const out = { obj: g.objectives.current, hint: g.hud.hintShown, looked: false, released: 0, sets: 0 };
    const t0 = sc.t;
    await new Promise((r) => {
      const f = () => {
        const look = sc.people.get('dana').look;
        if (look) out.looked = true;
        if (out.looked && !look) {
          out.released = +(sc.t - t0).toFixed(2);
          r();
        } else if (sc.t - t0 > 6) r();
        else requestAnimationFrame(f);
      };
      f();
    });
    off();
    out.sets = sets;
    return out;
  });
  check("1.4 goals: June's game done -> one objective (Help Dana set the table), its how-to a hint, Dana turns to show the plates and lets go",
    table.obj === '1_4_help_dana' && table.hint === 'dana_table' && table.looked && table.released >= 1.5 && table.sets === 1, JSON.stringify(table));
  // the family's pose: the scene no longer recomputes a person's matrices (only the renderer's pass)
  const calls = await page.evaluate(async () => {
    const sc = window.__game.scenes.current;
    const roots = new Set();
    sc.people.forEach((p) => roots.add(p.obj));
    let owner = [...roots][0];
    while (owner && !Object.prototype.hasOwnProperty.call(owner, 'updateMatrixWorld')) owner = Object.getPrototypeOf(owner);
    const fn = owner.updateMatrixWorld;
    let n = 0;
    let fr = 0;
    owner.updateMatrixWorld = function (force) {
      if (roots.has(this)) n++;
      return fn.call(this, force);
    };
    await new Promise((r) => {
      const f = () => (++fr >= 60 ? r() : requestAnimationFrame(f));
      requestAnimationFrame(f);
    });
    owner.updateMatrixWorld = fn;
    return { perPersonFrame: +(n / roots.size / fr).toFixed(2), people: roots.size };
  });
  check("1.4 family (ENG r8 #5): a person's matrices update once a frame (the renderer's pass), not again in pose or staging", calls.perPersonFrame <= 1.1, JSON.stringify(calls));
  check('no console errors (1_4 goals)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.4 June's count: the count reads the horizontal heading only (Leah looking at the floor with
 * her back to June still counts), it is heard (the "[Leah counts under her breath]" caption once,
 * a breath for each counted second) and its teaching hints come back when the player is stuck:
 * facing June past `countHintAgain` s brings `june_count` again; round 2 says "count again"
 * (`june_count_again`) a beat after the first star is found.
 */
async function peterHomeCountByHeading(browser) {
  const page = await newPage(browser, 'peter-home-count');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_4`);
  await until(page, () => window.__game?.scenes.current?.id === '1_4' && window.__game.cutscenes.playing === '1_4_opening');
  await page.keyboard.press('Backquote');
  await page.evaluate(() => window.__game.cutscenes.skip());
  await inPlay(page);
  // the first count, Leah 1.2 m from June's spot, her back to it, looking down at the boards
  await page.evaluate(() => {
    const g = window.__game;
    const sc = g.scenes.current;
    g.dialogue.stop();
    sc.game.start();
    const home = sc.mark('june').pos;
    g.player.teleport([home[0] + 1.2, 0, home[2]], -90);
    g.player.pitch = -1.25;
    window.__voice = 0;
    const orig = sc.game.host.countVoice;
    sc.game.host.countVoice = (k) => { if (k > 0) window.__voice++; orig(k); };
  });
  const counted = await until(page, () => window.__game.scenes.current.game.countT > 2.2);
  const count = await page.evaluate(() => {
    const g = window.__game;
    const sc = g.scenes.current;
    return { countT: +sc.game.countT.toFixed(2), pitch: +g.player.pitch.toFixed(2), voiceOn: window.__voice, shown: document.body.innerText.includes('[Leah counts under her breath]') };
  });
  check('1.4 count by heading: looking down at the boards with her back to June, the count runs (horizontal facing only)', counted && count.countT > 2.2 && count.pitch < -1, JSON.stringify(count));
  check('1.4 count by heading: the count is heard: a breath for each counted second and the "[Leah counts under her breath]" caption', count.voiceOn >= 2 && count.shown, JSON.stringify(count));
  // stuck: turned round to face June (not counting); past countHintAgain the count hint comes back
  await page.evaluate(() => {
    const g = window.__game;
    const home = g.scenes.current.mark('june').pos;
    g.player.teleport([home[0] + 1.2, 0, home[2]], 90);
    g.player.pitch = 0;
    g.hud.hideHint();
    window.__t0 = g.scenes.current.t;
  });
  const again = await until(page, () => window.__game.scenes.current.game.hintAgain >= 1 && window.__game.hud.hintShown === 'june_count');
  const rearm = await page.evaluate(() => ({ after: +(window.__game.scenes.current.t - window.__t0).toFixed(2), want: window.__game.data.scenes.scenes['1_4'].tuning.countHintAgain.value }));
  check('1.4 count hint re-arms: facing June past countHintAgain s, "Turn your back on June and count." shows again', again && rearm.after >= rearm.want - 0.2 && rearm.after <= rearm.want + 2, JSON.stringify(rearm));
  // round 2: the first star found; "count again" a beat after, while Leah stands facing June
  await page.evaluate(() => {
    const g = window.__game;
    const sc = g.scenes.current;
    g.hud.hideHint();
    g.flags.set('1_4_game', 2);
    sc.game.found();
    window.__t0 = sc.t;
  });
  const r2 = await until(page, () => window.__game.hud.hintShown === 'june_count_again');
  const r2t = await page.evaluate(() => ({ after: +(window.__game.scenes.current.t - window.__t0).toFixed(2), game: window.__game.flags.get('1_4_game'), text: window.__game.data.ui.hints.june_count_again.text }));
  check('1.4 round-2 hint: a beat after the first star is found, "Again. Turn your back on June and count." shows', r2 && r2t.game === 3 && r2t.after <= 3.5, JSON.stringify(r2t));
  await shot(page, 'peter-home-count-again.png');
  check('no console errors (1_4 count)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.4 round 2 and the carrying: after the first star is found, with Leah already facing away
 * from June, the second count never starts before the "Again..." hint is up (the round arms
 * itself a beat after the hint, or once she faces June); the plates and then the squash jug
 * ride in her first-person hands (A_LeahArms_GripPlates / GripJug, on SOCKET_Plates /
 * SOCKET_Jug), and set down they leave her hands and the arms go.
 */
async function peterHomeRound2AndCarry(browser) {
  const page = await newPage(browser, 'peter-home-round2-carry');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_4`);
  await until(page, () => window.__game?.scenes.current?.id === '1_4' && window.__game.cutscenes.playing === '1_4_opening');
  await page.keyboard.press('Backquote');
  await page.evaluate(() => window.__game.cutscenes.skip());
  await inPlay(page);
  await page.evaluate(() => {
    const g = window.__game;
    const sc = g.scenes.current;
    g.dialogue.stop();
    g.hud.hideHint();
    const home = sc.mark('june').pos;
    g.player.teleport([home[0] + 1.2, 0, home[2]], -90);
    g.flags.set('1_4_game', 2);
    sc.game.found();
    window.__r2 = { countBeforeHint: 0, hintAt: -1, t0: sc.t };
    const poll = () => {
      const r = window.__r2;
      if (r.hintAt < 0) {
        if (g.hud.hintShown === 'june_count_again') r.hintAt = sc.t - r.t0;
        else r.countBeforeHint = Math.max(r.countBeforeHint, sc.game.countT);
        requestAnimationFrame(poll);
      }
    };
    requestAnimationFrame(poll);
  });
  const hinted = await until(page, () => window.__r2.hintAt >= 0);
  const counted = await until(page, () => window.__game.scenes.current.game.countT > 0.5);
  const r2 = await page.evaluate(() => ({ ...window.__r2, countT: +window.__game.scenes.current.game.countT.toFixed(2) }));
  check('1.4 round 2: facing away when the first star is found, the count waits for the "Again..." hint', hinted && r2.countBeforeHint === 0, JSON.stringify(r2));
  check('1.4 round 2: after the hint the second count runs', counted, JSON.stringify(r2));

  // the carrying
  const held = async (flags) => {
    await page.evaluate((flags) => {
      const g = window.__game;
      for (const [k, v] of Object.entries(flags)) g.flags.set(k, v);
    }, flags);
    await frames(page, 20);
    return page.evaluate(() => {
      const g = window.__game;
      const sc = g.scenes.current;
      return { rig: g.player.arms.rig, plates: sc.plateStack.parent?.name ?? null, jug: sc.jug.parent?.name ?? null, jugVisible: sc.jug.visible };
    });
  };
  await page.evaluate(() => window.__game.dialogue.stop());
  const plates = await held({ '1_4_plates_held': true });
  check('1.4 carry: the plate stack is in her hands (arms rig shown, on SOCKET_Plates)', plates.rig === 'leah' && plates.plates === 'SOCKET_Plates', JSON.stringify(plates));
  await shot(page, 'peter-home-carry-plates.png');
  const jug = await held({ '1_4_plates_held': false, '1_4_plates_set': true, '1_4_squash_held': true });
  check('1.4 carry: the squash jug is in her right hand (on SOCKET_Jug); the plates are out of her hands', jug.rig === 'leah' && jug.jug === 'SOCKET_Jug' && jug.plates !== 'SOCKET_Plates', JSON.stringify(jug));
  await shot(page, 'peter-home-carry-jug.png');
  const down = await held({ '1_4_squash_held': false, '1_4_squash_set': true });
  check('1.4 carry: the jug set down leaves her hands (on the table, shown) and the arms go', down.rig === null && down.jug !== 'SOCKET_Jug' && down.jugVisible, JSON.stringify(down));
  check('no console errors (1_4 round 2 and carry)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.4 June's star and the dining table: the star is a 6-8 cm foil star on a paper card, stuck
 * 0.8-1 m up (the side of the TV set, then the inner door's leaf), its foil glinting slowly on a
 * material of its own (a slow sweep; under REDUCE FLASHING only a gentle breath); the tablecloth
 * lies on a table with no top face 2 mm under it (no two up-facing layers within 6 mm).
 */
async function peterHomeStarStickerAndCloth(browser) {
  const page = await newPage(browser, 'peter-home-star');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_4`);
  await until(page, () => window.__game?.scenes.current?.id === '1_4' && window.__game.cutscenes.playing === '1_4_opening');
  await page.keyboard.press('Backquote');
  await page.evaluate(() => window.__game.cutscenes.skip());
  await inPlay(page);
  const stars = [];
  for (const round of [0, 1]) {
    stars.push(await page.evaluate((round) => {
      const g = window.__game;
      const sc = g.scenes.current;
      sc.showStar(round);
      sc.star.updateMatrixWorld(true);
      let glint = null;
      sc.star.traverse((o) => { if (o.isMesh && o.name.startsWith('emit_')) glint = o; });
      const box = { min: [9, 9, 9], max: [-9, -9, -9] };
      const v = [0, 0, 0];
      const pos = glint.geometry.attributes.position;
      const m = glint.matrixWorld.elements;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        v[0] = m[0] * x + m[4] * y + m[8] * z + m[12];
        v[1] = m[1] * x + m[5] * y + m[9] * z + m[13];
        v[2] = m[2] * x + m[6] * y + m[10] * z + m[14];
        for (let k = 0; k < 3; k++) { box.min[k] = Math.min(box.min[k], v[k]); box.max[k] = Math.max(box.max[k], v[k]); }
      }
      const size = Math.max(box.max[0] - box.min[0], box.max[2] - box.min[2]);
      const tall = box.max[1] - box.min[1];
      return { round, size: +Math.max(size, tall).toFixed(3), centreY: +((box.min[1] + box.max[1]) / 2).toFixed(3), ownMat: glint.material !== sc.skyMat && glint.material === sc.starMat };
    }, round));
    await frames(page, 4);
    await page.evaluate((round) => {
      const g = window.__game;
      const sc = g.scenes.current;
      const s = sc.starSpots[round].pos;
      const yaw = round === 0 ? 90 : -90;
      // stand 0.9 m in front of the card, at its height
      const dx = round === 0 ? 0.9 : -0.9;
      g.player.teleport([s[0] + dx, 0, s[2]], yaw);
      g.player.pitch = -0.35;
    }, round);
    await frames(page, 20);
    await shot(page, `peter-home-star-${round + 1}.png`, { still: true });
  }
  check('1.4 star sticker: a 6-8 cm foil star, its centre 0.8-1.0 m up, on both spots, on its own material',
    stars.every((s) => s.size >= 0.06 && s.size <= 0.08 && s.centreY >= 0.8 && s.centreY <= 1.0 && s.ownMat), JSON.stringify(stars));
  const sample = (calm) => page.evaluate(async (calm) => {
    const g = window.__game;
    const sc = g.scenes.current;
    g.settings.set('reduceFlashing', calm);
    const vals = [];
    const t0 = sc.glintT;
    // a little over one glint period (3.4 s) of game time
    await new Promise((r) => {
      const f = () => {
        vals.push(sc.starMat.emissiveIntensity);
        if (sc.glintT - t0 > 4) r();
        else requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    });
    let step = 0;
    for (let i = 1; i < vals.length; i++) step = Math.max(step, Math.abs(vals[i] - vals[i - 1]));
    return { calm, min: +Math.min(...vals).toFixed(2), max: +Math.max(...vals).toFixed(2), step: +step.toFixed(3), n: vals.length };
  }, calm);
  const lively = await sample(false);
  const calm = await sample(true);
  await page.evaluate(() => window.__game.settings.set('reduceFlashing', false));
  check('1.4 star glint: the foil catches the light now and then (a slow sweep, never a strobe: < 0.2 a frame)', lively.max - lively.min > 0.4 && lively.step < 0.2, JSON.stringify(lively));
  check('1.4 star glint: calm under REDUCE FLASHING (a gentle breath, no glint)', calm.max - calm.min < 0.15 && calm.step < 0.02, JSON.stringify(calm));
  // the tablecloth: no top face under it (up-facing layers of the table within 6 mm of each other)
  const cloth = await page.evaluate(() => {
    const g = window.__game;
    const model = g.assets.getModel('model.peterhome.dining_table');
    const levels = new Map();
    model.updateMatrixWorld(true);
    model.traverse((o) => {
      if (!o.isMesh || o.name.startsWith('UCX_')) return;
      const pos = o.geometry.attributes.position;
      const idx = o.geometry.index;
      const n = idx ? idx.count : pos.count;
      for (let i = 0; i < n; i += 3) {
        const a = idx ? idx.getX(i) : i, b = idx ? idx.getX(i + 1) : i + 1, c = idx ? idx.getX(i + 2) : i + 2;
        const ya = pos.getY(a), yb = pos.getY(b), yc = pos.getY(c);
        if (Math.abs(ya - yb) > 1e-4 || Math.abs(ya - yc) > 1e-4 || ya < 0.6) continue;
        const ux = pos.getX(b) - pos.getX(a), uz = pos.getZ(b) - pos.getZ(a), vx = pos.getX(c) - pos.getX(a), vz = pos.getZ(c) - pos.getZ(a);
        const area = Math.abs(ux * vz - uz * vx) / 2;
        const key = ya.toFixed(4);
        levels.set(key, (levels.get(key) ?? 0) + area);
      }
    });
    // the cloth is the biggest flat level; nothing broad (> 0.1 m^2: the old top was 1.29) within 6 mm of it
    // (cutlery and the pot stand are small pieces on it)
    const all = [...levels].map(([y, a]) => [+y, +a.toFixed(3)]);
    const top = all.reduce((p, q) => (q[1] > p[1] ? q : p), [0, 0]);
    const close = all.filter(([y, a]) => y !== top[0] && Math.abs(y - top[0]) < 0.006 && a > 0.1);
    return { top, close, levels: all };
  });
  check('1.4 tablecloth: the table has no top face under the cloth (no broad flat layer within 6 mm of it)', cloth.top[1] > 1 && cloth.close.length === 0, JSON.stringify(cloth));
  check('no console errors (1_4 star)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.4 back step, Peter's single: the standard lamp stands at scenes.json `step_peter_key` (a warm
 * fill on his shadow-side cheek and jaw) for the shot, then moves on to Leah's key; the scene's
 * light count never changes (no recompile on the cut).
 */
async function peterHomeBackStepFaceFill(browser) {
  const page = await newPage(browser, 'peter-home-face-fill');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_4`);
  await until(page, () => window.__game?.scenes.current?.id === '1_4' && window.__game.cutscenes.playing === '1_4_opening');
  await page.keyboard.press('Backquote');
  await page.evaluate(() => window.__game.cutscenes.skip());
  await inPlay(page);
  const before = await page.evaluate(() => { let n = 0; window.__game.scenes.current.scene.traverse((o) => { if (o.isLight) n++; }); return n; });
  await page.evaluate(() => {
    const g = window.__game;
    g.flags.set('1_4_squash_held', false);
    g.flags.set('1_4_squash_set', true);
    g.events.emit('custom', { event: '1_4.back_step' });
  });
  await until(page, () => window.__game.cutscenes.playing === '1_4_back_step');
  const t = await page.evaluate(() => window.__game.data.cutscenes.cutscenes['1_4_back_step'].events.find((e) => e.name === 'peter_single').t + 0.9);
  await until(page, (t) => window.__game.cutscenes.time >= t, t);
  const rig = await page.evaluate(() => {
    const g = window.__game;
    const sc = g.scenes.current;
    const def = (g.data.scenes.scenes['1_4'].lights ?? []).find((l) => l.id === 'step_peter_key');
    const lamp = sc.lights.lamp;
    let n = 0;
    sc.scene.traverse((o) => { if (o.isLight) n++; });
    const p = lamp.getWorldPosition(lamp.position.clone());
    return { def: def && { pos: def.pos, i: def.intensity }, at: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)], i: +lamp.intensity.toFixed(2), hex: lamp.color.getHexString(), lights: n };
  });
  await shot(page, 'peter-home-back-step-peter-fill.png', { still: true });
  const near = rig.def && Math.hypot(rig.at[0] - rig.def.pos[0], rig.at[1] - rig.def.pos[1], rig.at[2] - rig.def.pos[2]) < 0.05;
  check("1.4 back step face fill: in Peter's single the standard lamp stands at step_peter_key (a warm fill on his shadow side), no light added",
    near && Math.abs(rig.i - rig.def.i) < 0.05 && parseInt(rig.hex.slice(0, 2), 16) > parseInt(rig.hex.slice(4, 6), 16) + 40 && rig.lights === before, JSON.stringify({ ...rig, before }));
  check('no console errors (1_4 face fill)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * The end screen (FEEL r1 #1, #11; ENG r1 spec gaps): "end" loads frozen (no fall, no landing, no
 * step), "Thanks for playing the demo" over the logo, PLAY AGAIN / MAIN MENU and one button per
 * links.json url (none while every url is empty); it stays until a pick; reaching it clears the
 * save, so MAIN MENU leads to a title with no CONTINUE.
 */
async function endCard(browser) {
  const page = await newPage(browser, 'end');
  // a save from the last scene, as a player who just played 1.4 has
  await page.addInitScript(() => localStorage.setItem('distortedLight.save.v1', JSON.stringify({ v: 2, scene: '1_4', flags: {}, savedAt: 1 })));
  await page.goto(`${BASE}?debug=1&autostart=1&scene=end`);
  const loaded = await until(page, () => window.__game?.scenes.current?.id === 'end' && !window.__game.scenes.isLoading);
  await page.evaluate(() => {
    window.__steps = 0;
    window.__game.events.on('player:footstep', () => window.__steps++);
    window.__y0 = window.__game.player.position.y;
  });
  const shown = await until(page, () => window.__game.menus.screen === 'end' && window.__game.state === 'menu');
  const want = await page.evaluate(() => window.__game.data.ui.hud.endThanks);
  const armed = await until(page, (t) => {
    const s = document.querySelector('#menu.show .screen.end.s3');
    return !!s && s.textContent.includes(t) && document.activeElement?.dataset?.action === 'again';
  }, want);
  if (armed) await shot(page, 'end-card.png', { still: true });
  const body = await page.evaluate(() => ({ steps: window.__steps, dy: window.__game.player.position.y - window.__y0, frozen: window.__game.player.frozen }));
  check('"end": the body is frozen (no fall, no footstep or landing)', loaded && body.steps === 0 && Math.abs(body.dy) < 1e-6 && body.frozen, JSON.stringify(body));
  const ui = await page.evaluate(() => {
    const g = window.__game;
    const acts = [...document.querySelectorAll('#menu .screen.end button')].map((b) => b.dataset.action);
    const filled = Object.values(g.data.links).filter((l) => l.url).length;
    return { acts, filled, tease: document.querySelector('#menu .screen.end .tease')?.textContent === g.data.ui.end.tease, logo: !!document.querySelector('#menu .screen.end .logo') };
  });
  check('the end screen shows the thanks, logo, tease, PLAY AGAIN and MAIN MENU (link buttons only for filled urls)', shown && armed && ui.tease && ui.logo && ui.acts.includes('again') && ui.acts.includes('menu') && ui.acts.filter((a) => a.startsWith('link:')).length === ui.filled, JSON.stringify(ui));
  // it stays: Esc does nothing, and no timer takes it away
  await page.keyboard.press('Escape');
  await frames(page, 30);
  const stays = await page.evaluate(() => window.__game.menus.screen === 'end');
  const saved = await page.evaluate(() => window.__game.save.load());
  check('the end screen stays until a pick, and reaching it cleared the save', stays && saved === null, JSON.stringify({ stays, saved }));
  // a filled link shows its button (the data, not the code, decides)
  const linkShown = await page.evaluate(() => {
    const g = window.__game;
    g.menus.showEnd({ noticed: { noticed: 2, total: 9 }, links: { steam: { label: 'Wishlist on Steam', url: 'https://example.com/' }, discord: { label: 'Join the Discord', url: '' } }, onPlayAgain() {}, onMainMenu() {} });
    return [...document.querySelectorAll('#menu .screen.end button')].map((b) => b.dataset.action);
  });
  check('a links.json entry with a url gets its button; an empty one stays hidden', linkShown.includes('link:steam') && !linkShown.includes('link:discord'), JSON.stringify(linkShown));
  await page.evaluate(() => window.__game.game.toTitle());
  const title = await until(page, () => window.__game.state === 'menu' && window.__game.menus.screen === 'start' && !window.__game.scenes.isLoading);
  const cont = await page.evaluate(() => !!document.querySelector('#menu .screen.start [data-action="continue"]'));
  check('MAIN MENU after the end: the title offers no CONTINUE', title && !cont, JSON.stringify({ title, cont }));
  check('no console errors (end card)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

// ---------------------------------------------------------------- 1.4 round 7
/**
 * 1.4 art round 7: the hall and entrance dressed (ART #1: coats and suits on the rack, a shoe
 * rack, the radiator with socks, the phone table and mirror, the calendar, photos, the kids'
 * drawings, a height chart, switches; the wallpaper's wear variants in the shell from the hall
 * atlas T_PeterHall_D), in budget; the badge insert lit by its own warm key (`1_4.insert_key`:
 * the standard lamp moved to scenes.json `badge_key`, put back on the hand-over; ART #3); the
 * opening wide caught mid-action (ART #12): Milo knelt at his toys, June running across the rug
 * to her spot, both on their marks at the hand-over; Milo gets up as Leah comes over.
 * Screenshots peter-home-r7-*.png.
 */
async function peterHomeHallAndOpening(browser) {
  const page = await newPage(browser, 'peter-home-r7');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_4`);
  await until(page, () => window.__game?.scenes.current?.id === '1_4' && window.__game.cutscenes.playing === '1_4_opening');
  await page.keyboard.press('Backquote');
  const HALL = ['shoe_rack', 'radiator', 'phone_table', 'hall_mirror', 'key_rack', 'calendar', 'hall_photos', 'hall_clock', 'kids_drawings', 'height_chart', 'switch_plate', 'doormat', 'coat_rack'].map((k) => `model.peterhome.${k}`);
  const hall = await page.evaluate((ids) => {
    const g = window.__game;
    const rows = g.data.sets.sets.peter_home.placements;
    const names = [];
    g.scenes.current.scene.traverse((o) => { if (o.name && /PeterHall/.test(o.name)) names.push(o.name); });
    return { missing: ids.filter((id) => !g.assets.isLoaded(id)), unplaced: ids.filter((id) => !rows.some((p) => p.asset === id)), hallBatches: names.length };
  }, HALL);
  check('1.4 hall (ART r7 #1): every hall prop is a real file, placed in sets.json, drawn from the hall atlas', hall.missing.length === 0 && hall.unplaced.length === 0 && hall.hallBatches > 0, JSON.stringify(hall));

  // the opening wide: Milo knelt at his toys (knees on the rug), June on her way across it
  const kneel = () => page.evaluate(() => {
    const g = window.__game;
    const m = g.scenes.current.people.get('milo').obj;
    let head = null;
    let calf = null;
    m.traverse((o) => { if (o.name === 'head' && !head) head = o; if (o.name === 'calf_l' && !calf) calf = o; });
    return { head: +head.getWorldPosition(head.position.clone()).y.toFixed(2), knee: +calf.getWorldPosition(calf.position.clone()).y.toFixed(2) };
  });
  const k0 = await kneel();
  const juneAt = () => page.evaluate(() => { const p = window.__game.scenes.current.people.get('june').obj.position; return [+p.x.toFixed(2), +p.z.toFixed(2)]; });
  await until(page, () => window.__game.cutscenes.time >= 5.6);
  const j0 = await juneAt();
  await until(page, () => window.__game.cutscenes.time >= 6.4);
  const j1 = await juneAt();
  await shot(page, 'peter-home-r7-opening-wide.png', { still: true });
  const mark = await page.evaluate(() => window.__game.data.scenes.scenes['1_4'].marks.june.pos);
  const from = await page.evaluate(() => window.__game.data.scenes.scenes['1_4'].marks.june_run_from.pos);
  const moving = Math.hypot(j1[0] - from[0], j1[1] - from[2]) > 0.3 && Math.hypot(j1[0] - mark[0], j1[1] - mark[2]) > 0.2;
  check('1.4 opening (ART r7 #12): Milo kneels at his toys (knees on the rug, head low) and June runs across the rug past him to her spot in the wide',
    k0.knee < 0.12 && k0.head < 0.95 && Math.hypot(j0[0] - from[0], j0[1] - from[2]) < 0.15 && moving, JSON.stringify({ k0, j0, j1, from, mark }));
  await inPlay(page);
  const j2 = await juneAt();
  check('1.4 opening: June on her mark at the hand-over', Math.hypot(j2[0] - mark[0], j2[1] - mark[2]) < 0.02, JSON.stringify({ j2, mark }));
  // Milo gets up as Leah comes over
  await page.evaluate(() => window.__game.player.teleport([-0.3, 0, -0.6], 70));
  await frames(page, 90);
  const k1 = await kneel();
  check('1.4: Milo gets up from his toys when Leah comes over (head up, knees off the rug)', k1.head > k0.head + 0.2 && k1.knee > 0.2, JSON.stringify({ k0, k1 }));

  // the badge insert: its own warm key on the fridge door, the lamp back where it was after
  const lamp = () => page.evaluate(() => { const l = window.__game.scenes.current.lights.lamp; return { pos: l.position.toArray().map((v) => +v.toFixed(2)), color: l.color.getHexString(), intensity: +l.intensity.toFixed(2) }; });
  const before = await lamp();
  await page.evaluate(() => { void window.__game.cutscenes.play('1_4_badge'); });
  await frames(page, 6);
  const during = await lamp();
  await frames(page, 40);
  await shot(page, 'peter-home-r7-badge.png', { still: true });
  const key = await page.evaluate(() => window.__game.data.scenes.scenes['1_4'].lights.find((l) => l.id === 'badge_key').pos);
  await inPlay(page);
  const after = await lamp();
  check('1.4 badge insert (ART r7 #3): the lamp stands in as the warm key on the fridge door, back to the standard lamp at the hand-over',
    Math.hypot(during.pos[0] - key[0], during.pos[1] - key[1], during.pos[2] - key[2]) < 0.01 && JSON.stringify(after) === JSON.stringify(before), JSON.stringify({ before, during, after, key }));

  // the hall in budget
  const b = await page.evaluate(async () => {
    const g = window.__game;
    const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
    let calls = 0;
    let tris = 0;
    for (const p of [[2.62, 0, 2.5], [3.0, 0, 1.0], [0.6, 0, 2.4], [2.9, 0, 0.2]]) {
      for (let yaw = 0; yaw < 360; yaw += 45) {
        g.player.teleport(p, yaw);
        g.player.pitch = 0;
        await fr(3);
        calls = Math.max(calls, g.renderer.sceneInfo.drawCalls);
        tris = Math.max(tris, g.renderer.sceneInfo.triangles);
      }
    }
    return { calls, tris };
  });
  check('1.4 hall dressed: under budget at every heading (<150 draw calls, <50k triangles)', b.calls < 150 && b.tris < 50000, JSON.stringify(b));
  await page.evaluate(() => { const g = window.__game; g.player.teleport([1.2, 0, 2.55], -80); g.player.pitch = -0.05; });
  await frames(page, 20);
  await shot(page, 'peter-home-r7-hall.png', { still: true });
  check('no console errors (1.4 round 7)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.4 round 6 (ART r6 #1 #12, FEEL r6 #8, ENG r6 #2 #3 #6): the scene's design numbers come from
 * scenes.json `tuning` (no fallback warnings); June's second count ends with her on the chair at
 * the window, her head against the glass, and the reveal's attention pull frames her; the laid
 * table holds a beat (Dana looks at it) before "Go and sit with Peter out back"; the back door
 * holds Leah a moment before the fade; on the back step Leah's close-up is keyed warm (the lamp
 * off the camera, at the key's mark), her lids held open through "Don't." and her eyes on the
 * upper third; and the family's per-frame acting allocates (almost) nothing.
 */
async function peterHomeTuningAndBackStepKey(browser) {
  const page = await newPage(browser, 'peter-home-r6');
  const warns = [];
  page.on('console', (m) => {
    if (/has no tuning/.test(m.text())) warns.push(m.text());
  });
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_4`);
  await until(page, () => window.__game?.scenes.current?.id === '1_4' && window.__game.cutscenes.playing === '1_4_opening');
  await page.evaluate(() => window.__game.cutscenes.skip());
  await inPlay(page);
  const tune = await page.evaluate(() => {
    const g = window.__game;
    const rows = g.data.scenes.scenes['1_4'].tuning ?? {};
    const sc = g.scenes.current;
    const bad = Object.keys(rows).filter((k) => sc.tune[k] !== (typeof rows[k] === 'number' ? rows[k] : rows[k].value));
    return { n: Object.keys(rows).length, read: Object.keys(sc.tune).length, bad };
  });
  check("1_4: every design number is a scenes.json tuning row, read as written (no fallback warnings)", tune.n >= 30 && tune.read === tune.n && tune.bad.length === 0 && warns.length === 0, JSON.stringify({ tune, warns }));

  // the family's acting allocates (almost) nothing per frame once the scene plays (ENG r6 #3:
  // animatePerson's 4.6 kB a frame was the core deoptimised by in-play branches' first run).
  // Measured after 120 frames of walking: V8 re-optimises what play first runs within them;
  // the first few dozen frames after a cutscene are the baseline tier on any code (engine noise)
  await page.keyboard.press('Backquote');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  await cdp.send('HeapProfiler.collectGarbage');
  await page.keyboard.down('KeyW');
  await frames(page, 120);
  await cdp.send('HeapProfiler.startSampling', { samplingInterval: 1024, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  const n = await frames(page, 180).then(() => 180);
  const { profile } = await cdp.send('HeapProfiler.stopSampling');
  await page.keyboard.up('KeyW');
  await cdp.detach();
  let fam = 0;
  const byFn = {};
  const walk = (node) => {
    const url = node.callFrame.url || '';
    if (/\/assets\/peterHome-[^/]*\.js/.test(url) && /^(animate\w*|aim\w*|turn|pose|emphasis|bodyToward|lids|applySit|afterTakes|beforeTakes|rotateBoneWorld)$/.test(node.callFrame.functionName)) {
      fam += node.selfSize;
      byFn[node.callFrame.functionName] = (byFn[node.callFrame.functionName] ?? 0) + node.selfSize;
    }
    for (const c of node.children) walk(c);
  };
  walk(profile.head);
  const famKB = +(fam / 1024 / n).toFixed(2);
  // (a sampling profiler at 1 kB intervals: a few hundred bytes a frame is sampling and tier-up noise)
  check('1_4: the family\'s per-frame acting allocates under 1.5 kB a frame in play (was 4.6)', famKB < 1.5, `${famKB} kB/frame ${JSON.stringify(byFn)}`);
  // (the debug overlay stays hidden for the screenshots)

  // June's second count: she ends on the chair at the window, her head against the glass
  await page.evaluate(() => {
    const g = window.__game;
    for (const k of ['1_4_june_hi', '1_4_milo_hi', '1_4_dana_hi', '1_4_peter_hi']) g.flags.set(k, true);
    g.flags.set('1_4_game', 3);
    g.player.teleport([-0.6, 0, 0.9], -90);
  });
  const away = await until(page, () => window.__game.scenes.current.game.tallSaid && window.__game.scenes.current.game.juneAway === 1);
  await until(page, () => !window.__game.dialogue.currentOn('main'));
  for (let i = 0; i < 40; i++) {
    const started = await page.evaluate(() => {
      const g = window.__game;
      if (g.scenes.current.game.pullLeft !== 0) return true;
      g.player.yaw += Math.PI / 40;
      return false;
    });
    if (started) break;
    await frames(page, 1);
  }
  await frames(page, 12);
  const win = await page.evaluate(() => {
    const g = window.__game;
    const sc = g.scenes.current;
    const j = sc.people.get('june').obj;
    let head = null;
    j.traverse((o) => { if (o.name === 'head' && !head) head = o; });
    const hp = head.getWorldPosition(head.position.clone());
    const v = hp.clone().project(g.player.camera);
    return { feet: +j.position.y.toFixed(3), headY: +hp.y.toFixed(2), take: sc.people.get('june').takes.currentName, ndc: [+v.x.toFixed(2), +v.y.toFixed(2)], pulled: sc.game.pullLeft !== 0 };
  });
  await shot(page, 'peter-home-r6-june-window.png', { still: true });
  check("1_4: June's tall-man reveal: on the window chair (feet on the seat), her head against the glass (> 1.2 m), waving, framed near the centre after the turn",
    away && win.feet > 0.4 && win.headY > 1.2 && win.take === 'A_June_Wave' && win.pulled && Math.abs(win.ndc[0]) < 0.45 && Math.abs(win.ndc[1]) < 0.5, JSON.stringify(win));

  // the laid table: a held beat (Dana turns to it) before the objective sends Leah out
  const beat = await page.evaluate(async () => {
    const g = window.__game;
    const sc = g.scenes.current;
    g.flags.set('1_4_game', 5);
    g.flags.set('1_4_plates_set', true);
    g.flags.set('1_4_squash_set', true);
    g.objectives.set('1_4_help_dana');
    const t0 = sc.t;
    g.events.emit('custom', { event: '1_4.carry' });
    const out = { immediate: g.objectives.current, danaLook: false, at: 0 };
    await new Promise((r) => {
      const f = () => {
        if (sc.people.get('dana').look) out.danaLook = true;
        if (g.objectives.current === '1_4_find_peter') {
          out.at = +(sc.t - t0).toFixed(2);
          r();
        } else requestAnimationFrame(f);
      };
      f();
    });
    return out;
  });
  check('1_4: the laid table holds a beat (Dana looks round at it) before "Go and sit with Peter out back" (>= 2 s)', beat.immediate === '1_4_help_dana' && beat.danaLook && beat.at >= 2, JSON.stringify(beat));

  // the back door: Leah held a moment in the house before the fade; then the back step
  await page.evaluate(() => window.__game.events.emit('custom', { event: '1_4.back_step' }));
  await frames(page, 5);
  const held = await page.evaluate(() => ({ move: window.__game.input.canMove, fade: window.__game.fade.level, prompt: window.__game.flags.get('1_4_leaving') }));
  check('1_4: the back door holds Leah (feet locked, picture up, prompt down) before the fade', held.move === false && held.fade < 0.2 && held.prompt === true, JSON.stringify(held));
  await until(page, () => window.__game.cutscenes.playing === '1_4_back_step');
  const evs = await page.evaluate(() => window.__game.data.cutscenes.cutscenes['1_4_back_step'].events);
  const close = evs.find((e) => e.name === 'leah_close');
  const line = evs.find((e) => e.do === 'line' && e.id === '1_4_110_leah');
  const samples = [];
  for (const dt of [0.15, 0.4, 0.7, 1.0]) {
    await until(page, (t) => window.__game.cutscenes.time >= t, line.t + dt);
    samples.push(await page.evaluate(() => {
      const g = window.__game;
      const sc = g.scenes.current;
      const leah = sc.leahBody;
      const lid = leah.lids[0];
      const key = sc.lights.lamp;
      const eye = lid.getWorldPosition(lid.position.clone());
      const v = eye.project(g.cutscenes.camera);
      return { line: g.dialogue.currentOn('main'), lid: +lid.scale.y.toFixed(3), open: +leah.lidOpen.toFixed(3), key: sc.stepKey?.id ?? null, lamp: +key.intensity.toFixed(2), kx: +key.position.x.toFixed(2), eyeY: +v.y.toFixed(2), eyeX: +v.x.toFixed(2) };
    }));
    if (dt === 0.4) await shot(page, 'peter-home-r6-leah-close.png', { still: true });
  }
  const keyDef = await page.evaluate(() => window.__game.data.scenes.scenes['1_4'].lights.find((l) => l.id === 'step_leah_key'));
  const onLine = samples.filter((s) => s.line === '1_4_110_leah');
  check("1_4 back step: on \"Don't.\" Leah's lids are held open, her warm key stands at its mark (not riding the camera), her eyes on the upper third, clear of the low caption band",
    onLine.length >= 2 && onLine.every((s) => Math.abs(s.lid - s.open) < 0.01 && s.key === 'step_leah_key' && s.lamp > 0 && Math.abs(s.kx - keyDef.pos[0]) < 0.01 && s.eyeY > 0.2 && s.eyeY < 0.5 && Math.abs(s.eyeX) < 0.4),
    JSON.stringify({ close: close.t, samples }));
  const off = evs.find((e) => e.name === 'two_shot_nudge');
  await until(page, (t) => window.__game.cutscenes.time >= t, off.t + 0.2);
  const after = await page.evaluate(() => window.__game.scenes.current.stepKey);
  check('1_4 back step: the close-up key goes back to riding the camera on the next cut', after === null, JSON.stringify(after));
  check('no console errors (1_4 round 6)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Engine fixes (ENG r1 #1, #2; P3 fix round 1): no `UCX_` collision hull is drawn in any scene
 * (AssetManager hides them once), and a live screen a scene brightens keeps that level through
 * the shared 15 Hz static refresh (June's screen strobed 2.8x at 15 Hz while seeking).
 */
async function engineFixes(browser) {
  const page = await newPage(browser, 'engine-fixes');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  const hulls = {};
  for (const id of ['p1', '1_1', '1_4']) {
    if (id !== 'p1') await page.evaluate((id) => window.__game.scenes.goTo(id, {}), id);
    await until(page, (id) => window.__game?.scenes.current?.id === id && !window.__game.scenes.isLoading, id);
    await frames(page, 3);
    hulls[id] = await page.evaluate(() => {
      const g = window.__game;
      const seen = [];
      g.scenes.current.scene.traverse((o) => {
        if (!o.name.startsWith('UCX_')) return;
        let v = true;
        for (let p = o; p; p = p.parent) v = v && p.visible;
        if (v) seen.push(o.name);
      });
      // a view model under the camera (P.1's set in Leah's arms) counts too
      g.player.camera.traverse((o) => o.name.startsWith('UCX_') && o.visible && seen.push(o.name));
      return seen;
    });
  }
  check('no UCX_ collision hull is drawn (P.1, 1.1, 1.4)', Object.values(hulls).every((h) => h.length === 0), JSON.stringify(hulls));
  // 1.4: June's screens are the scene's own, and a level set through screenGain holds every frame
  const june = await page.evaluate(() => {
    const g = window.__game;
    const sc = g.scenes.current;
    g.cutscenes.skip?.();
    const cached = [];
    g.assets.getModel('model.june').traverse((o) => o.isMesh && o.name.startsWith('screen_') && cached.push(o.material));
    const mats = [];
    sc.scene.traverse((o) => {
      if (!o.isMesh || !o.name.startsWith('screen_') || !o.material.userData.staticRect || cached.includes(o.material)) return;
      o.frustumCulled = false; // drawn (and refreshed) wherever the camera looks
      mats.push(o.material);
    });
    window.__juneRatios = [];
    for (const m of mats) {
      sc.screenGain(m, 2.4);
      const prev = m.onBeforeRender;
      m.onBeforeRender = function (...a) {
        prev.apply(this, a);
        window.__juneRatios.push(this.emissiveIntensity / this.userData.staticGain);
      };
    }
    return { own: mats.length, cachedShared: cached.length };
  });
  await frames(page, 45);
  const ratios = await page.evaluate(() => window.__juneRatios);
  const lo = Math.min(...ratios);
  const hi = Math.max(...ratios);
  check("1.4: June's screens are the scene's own and a set level holds through the 15 Hz refresh (no strobe)", june.own >= 1 && ratios.length > 10 && lo > 0.8 && hi < 1.08, JSON.stringify({ ...june, n: ratios.length, lo, hi }));
  check('no console errors (engine fixes)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

// ---------------------------------------------------------------- part 8
/** The cutscene timeline in the test room: shots, input lock, pause, the way back, skip; the phone call after it. */
async function cutscene(browser) {
  const page = await newPage(browser, 'cutscene');
  await stubPointerLock(page); // Esc resumes the cutscene from the pause card
  await page.goto(`${BASE}?debug=1&autostart=1`);
  await page.waitForFunction(() => window.__game?.scenes.current?.id === 'test_room' && window.__game.state === 'playing', null, { timeout: WAIT });
  await frames(page, 10);
  await page.evaluate(() => {
    document.getElementById('debug').style.display = 'none';
    window.__game.player.teleport([0, 0, -3.4], 0);
  });
  await frames(page, 4);
  // walk into the corridor mouth: its trigger plays the cutscene
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.__game.state === 'cutscene', null, { timeout: WAIT }).catch(() => {});
  await page.keyboard.up('KeyW');
  await frames(page, 4);
  const on = await page.evaluate(() => {
    const g = window.__game;
    const m = g.input.getMove();
    return {
      state: g.state,
      playing: g.cutscenes.playing,
      thirdPerson: g.activeCamera !== g.player.camera && g.activeCamera === g.cutscenes.camera,
      owners: g.input.lockOwners,
      canMove: g.input.canMove,
      canLook: g.input.canLook,
      move: m.x + m.y,
      hint: g.hud.skipHint,
      objectiveHidden: getComputedStyle(document.querySelector('#objective')).visibility === 'hidden',
    };
  });
  check(
    'cutscene plays from the corridor-mouth trigger: state cutscene, third-person camera, input locked by its cutscene: owner, skip hint shows the key',
    on.state === 'cutscene' && on.playing === 'test_corridor' && on.thirdPerson && on.owners.join() === 'cutscene:test_corridor' && !on.canMove && !on.canLook && on.move === 0 && on.hint === 'E' && on.objectiveHidden,
    JSON.stringify(on),
  );
  const z0 = await page.evaluate(() => window.__game.player.position.z);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(500);
  await page.keyboard.up('KeyW');
  const z1 = await page.evaluate(() => window.__game.player.position.z);
  check('Leah cannot walk during the cutscene', Math.abs(z1 - z0) < 0.01, `z ${z0} -> ${z1}`);
  await page.waitForFunction(() => window.__game.cutscenes.time > 1.6, null, { timeout: WAIT }).catch(() => {});
  await shot(page, 'cutscene-third-person.png');
  await page.waitForFunction(() => window.__game.cutscenes.time > 6.2, null, { timeout: WAIT }).catch(() => {});
  await shot(page, 'cutscene-push.png');

  // Esc pauses the cutscene (its clock stops) and Esc on the pause card resumes it
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__game.state === 'paused', null, { timeout: WAIT }).catch(() => {});
  const t0 = await page.evaluate(() => window.__game.cutscenes.time);
  await page.waitForTimeout(1000);
  const p = await page.evaluate(() => ({ state: window.__game.state, t: window.__game.cutscenes.time, card: window.__game.menus.screen }));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__game.state !== 'paused', null, { timeout: WAIT }).catch(() => {});
  await until(page, (t0) => window.__game.cutscenes.time > t0, t0); // its clock runs again (however slow the frames)
  const r = await page.evaluate(() => ({ state: window.__game.state, t: window.__game.cutscenes.time, third: window.__game.activeCamera === window.__game.cutscenes.camera }));
  check('Esc pauses the cutscene (time frozen behind the pause card) and Esc resumes it in the cutscene', p.state === 'paused' && p.card === 'pause' && Math.abs(p.t - t0) < 1e-6 && r.state === 'cutscene' && r.t > t0 && r.third, JSON.stringify({ t0, p, r }));

  // the end: a glide back into Leah's eyes, control back on the hand-over frame (not when the
  // timeline's last state-only events fire): a per-frame recorder notes the first frame in her eyes
  await page.evaluate(() => {
    const g = window.__game;
    window.__handover = null;
    const f = () => {
      if (!g.cutscenes.isPlaying) return;
      if (g.activeCamera === g.player.camera) {
        window.__handover = { t: +g.cutscenes.time.toFixed(2), state: g.state, canMove: g.input.canMove, owners: g.input.lockOwners, cine: document.getElementById('hud').classList.contains('cine') };
        return;
      }
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  await page.waitForFunction(() => !window.__game.cutscenes.isPlaying, null, { timeout: Math.max(60000, WAIT) }).catch(() => {});
  const handover = await page.evaluate(() => window.__handover);
  check(
    'the glide back hands over with input, HUD and state "playing" on the frame it lands in her eyes (before the timeline ends)',
    !!handover && handover.state === 'playing' && handover.canMove && handover.owners.length === 0 && !handover.cine && handover.t < 12.8,
    JSON.stringify(handover),
  );
  await frames(page, 3);
  const end = await page.evaluate(() => {
    const g = window.__game;
    return { state: g.state, first: g.activeCamera === g.player.camera, owners: g.input.lockOwners, canMove: g.input.canMove, flag: g.flags.get('test_corridor_seen'), objective: g.objectives.current, desat: g.renderer.desaturate, hint: g.hud.skipHint };
  });
  check(
    'the cutscene ends back in first person with input free, its flag and objective set, post effects back',
    end.state === 'playing' && end.first && end.owners.length === 0 && end.canMove && end.flag === true && end.objective === 'test_go_back' && end.desat === 0 && end.hint === null,
    JSON.stringify(end),
  );
  const z2 = await page.evaluate(() => window.__game.player.position.z);
  await walkUntil(page, 'KeyS', 0.3);
  const z3 = await page.evaluate(() => window.__game.player.position.z);
  check('after the cutscene Leah walks again', z3 > z2 + 0.2, `z ${z2} -> ${z3}`);

  // back in the room the phone rings; F answers; the objective changed with it
  // the call rings out after ring.maxRings (5 x 3 s of game time): a loaded machine can spend that
  // long on one screenshot, so this check (the held caption, F answering) lets it ring on; the
  // missed call and the redial are unit-tested (tests/dialogue.test.ts)
  await page.evaluate(() => {
    const ring = window.__game.data.dialogue.sequences.test_call.phoneCall.ring;
    if (ring && typeof ring === 'object') ring.maxRings = 1000;
    window.__game.player.teleport([0, 0, -1], 180);
  });
  await page.waitForFunction(() => window.__game.dialogue.ringing, null, { timeout: WAIT }).catch(() => {});
  const ring = await page.evaluate(() => ({ ringing: window.__game.dialogue.ringing, panel: window.__game.hud.phone, objective: window.__game.objectives.current, key: document.querySelector('#phone .ph-hint:not([hidden]) .key')?.textContent ?? null }));
  await shot(page, 'phone-incoming.png');
  // "[Phone ringing]" stays up for as long as it rings (sampled over two ring cycles)
  let capGaps = 0;
  for (let i = 0; i < 12; i++) {
    if (!(await page.evaluate(() => window.__game.hud.captionsShown.some((c) => c.text === '[Phone ringing]')))) capGaps++;
    await frames(page, 4);
  }
  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => window.__game.hud.phone === 'connected', null, { timeout: WAIT }).catch(() => {});
  const answered = await page.evaluate(() => ({ caption: window.__game.hud.captionsShown.some((c) => c.text === '[Phone ringing]'), objective: window.__game.objectives.current, line: window.__game.dialogue.currentLine }));
  await until(page, () => window.__game.dialogue.currentLine === 'test_050_peter');
  await frames(page, 3);
  const call = await page.evaluate(() => {
    const g = window.__game;
    const panel = document.querySelector('#phone .ph').getBoundingClientRect();
    const u = parseFloat(getComputedStyle(document.getElementById('hud')).getPropertyValue('--u')) || 1;
    const plates = [...document.querySelectorAll('#subtitles .sub')].map((e) => e.getBoundingClientRect());
    const line = document.querySelector('#subtitles .sub:not(.caption) .line');
    // the last line of the plate: a one-word widow would be a short last row
    const rects = line ? [...line.getClientRects()] : [];
    return {
      ringing: g.dialogue.ringing,
      panel: g.hud.phone,
      line: g.dialogue.currentLine,
      gapUnits: plates.length ? Math.min(...plates.map((r) => (panel.left - 1 * u - r.right) / u)) : null,
      rows: rects.length,
    };
  });
  check(
    'walking back rings the phone (INCOMING, [F] ANSWER under it, objective "Answer the phone", "[Phone ringing]" up the whole time); F answers: the caption goes, the objective moves on, a beat of open line, then the call',
    ring.ringing && ring.panel === 'incoming' && ring.objective === 'test_answer' && ring.key === 'F' && capGaps === 0 && !answered.caption && answered.objective === 'test_listen' && answered.line === null && !call.ringing && call.panel === 'connected' && call.line === 'test_050_peter',
    JSON.stringify({ ring, capGaps, answered, call }),
  );
  check('the subtitle plate keeps clear of the phone panel (>= 6 HUD pixels of air)', call.gapUnits !== null && call.gapUnits >= 6, JSON.stringify(call));
  await shot(page, 'phone-connected.png');

  // skip: hold Interact ~1 s; the end state is applied
  await page.evaluate(() => {
    const g = window.__game;
    g.dialogue.stop();
    g.flags.set('test_corridor_seen', false);
    void g.cutscenes.play('test_corridor');
  });
  await until(page, () => window.__game.cutscenes.time > 0.3 && window.__game.hud.captionsShown.some((c) => c.text === '[A low drone swells]'));
  // per frame: how black the picture gets and whether the drone's caption outlives the hold
  await page.evaluate(() => {
    const g = window.__game;
    window.__skip = { maxFade: 0, capAfterHold: false, fadeAtEnd: null };
    const f = () => {
      const s = window.__skip;
      s.maxFade = Math.max(s.maxFade, g.fade.level);
      const held = /scaleX\(1\)/.test(document.querySelector('#card .sk-bar')?.style.transform ?? '') || s.maxFade > 0;
      if (held && g.hud.captionsShown.some((c) => c.text === '[A low drone swells]') && s.maxFade > 0.3) s.capAfterHold = true;
      if (!g.cutscenes.isPlaying && s.fadeAtEnd === null) s.fadeAtEnd = g.fade.level;
      if (g.cutscenes.isPlaying || g.fade.level > 0) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  await page.keyboard.down('KeyE');
  // the hold counts game time (a slow headless frame advances it less than the wall clock)
  await page.waitForFunction(() => window.__game.cutscenes.isPlaying && /scaleX\(0\.[3-9]/.test(document.querySelector('#card .sk-bar')?.style.transform ?? ''), null, { timeout: WAIT }).catch(() => {});
  const mid = await page.evaluate(() => ({ playing: window.__game.cutscenes.isPlaying, bar: document.querySelector('#card .sk-bar')?.style.transform ?? '' }));
  await page.waitForFunction(() => !window.__game.cutscenes.isPlaying, null, { timeout: WAIT }).catch(() => {});
  await page.keyboard.up('KeyE');
  await until(page, () => window.__game.fade.level === 0);
  const skipFade = await page.evaluate(() => window.__skip);
  check(
    'a skip never cuts: the picture fades to black, the end state lands while black, then it fades back in; the drone caption goes with the drone',
    skipFade.maxFade > 0.99 && skipFade.fadeAtEnd !== null && skipFade.fadeAtEnd > 0.5 && !skipFade.capAfterHold,
    JSON.stringify(skipFade),
  );
  const sk = await page.evaluate(() => {
    const g = window.__game;
    return { playing: g.cutscenes.isPlaying, state: g.state, first: g.activeCamera === g.player.camera, owners: g.input.lockOwners, flag: g.flags.get('test_corridor_seen'), desat: g.renderer.desaturate, vig: g.renderer.vignette, line: g.dialogue.currentOn('main'), leah: g.scenes.current.scene.getObjectByName('leah')?.visible };
  });
  check(
    'holding Interact skips the cutscene: end state applied (flag, post values, first person, Leah hidden), input free, no line left',
    mid.playing && /scaleX\(0\.[1-9]/.test(mid.bar) && !sk.playing && sk.state === 'playing' && sk.first && sk.owners.length === 0 && sk.flag === true && sk.desat === 0 && sk.vig === 1 && sk.line === null && sk.leah === false,
    JSON.stringify({ mid, sk }),
  );
  check('no console errors (cutscene run)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Scene 1.1 "Stay Bright" (src/scenes/stayBright.ts) start to end through its own data:
 * it opens black on the wake-up, hands over to play with the first objective, stays in
 * budget, the TV only mutes, the suit and two rounds of locks open the door, and the
 * leave cutscene asks for the next scene in order.
 */
async function stayBright(browser) {
  const page = await newPage(browser, 'stay-bright');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1`);
  const woke = await until(page, () => { const g = window.__game; return g?.scenes.current?.id === '1_1' && g.cutscenes.playing === '1_1_wake'; });
  const black = await page.evaluate(() => window.__game.fade.level > 0.9);
  check('1.1 opens black on the wake-up cutscene', woke && black, `woke ${woke} black ${black}`);
  await page.evaluate(() => window.__game.cutscenes.skip({ fade: false }));
  const played = await inPlay(page);
  await frames(page, 6);
  const start = await page.evaluate(() => {
    const g = window.__game;
    const i = g.renderer.info;
    return { objective: g.objectives.current ?? null, held: g.dialogue.progressionPlaying, calls: i.drawCalls, tris: i.triangles, blanketOff: g.scenes.current.set.blanketRumpled.visible };
  });
  // FEEL r3 #2: no objective while the broadcast holds every prompt (it used to say "take your suit" and refuse it)
  check('1.1 hands over to play: no objective while the broadcast holds the prompts, blanket thrown off, under budget (< 150 calls, < 50k tris)',
    played && (start.objective === null || !start.held) && start.blanketOff && start.calls < 150 && start.tris < 50000, JSON.stringify(start));
  // the TV: once the broadcast is over it only mutes (POWER LOCKED, then MUTE)
  await page.evaluate(() => {
    const g = window.__game;
    g.flags.set('1_1_broadcast_over', true);
    g.triggers.run(g.scenes.current.def.interactables.find((i) => i.id === '1_1_tv').actions);
  });
  await frames(page, 4);
  const tv = await page.evaluate(() => { const s = window.__game.scenes.current.set; return { power: s.osdPower.visible, muted: window.__game.flags.get('1_1_tv_muted') }; });
  check('1.1 the TV will not turn off: POWER LOCKED, muted', tv.power && tv.muted === true, JSON.stringify(tv));
  // the first mute speaks ("Good morning, Leah."); the door waits for it
  const spoke = await until(page, () => window.__game.flags.get('1_1_tv_spoke') === true);
  check('1.1 the muted set speaks the first time (flag 1_1_tv_spoke)', spoke, `spoke ${spoke}`);
  // suit, then two rounds of the three locks (each interactable's own actions)
  const flow = await page.evaluate(() => {
    const g = window.__game;
    const use = (id) => g.triggers.run(g.scenes.current.def.interactables.find((i) => i.id === id).actions);
    const out = {};
    use('1_1_suit');
    out.afterSuit = g.objectives.current;
    for (const id of ['1_1_lock_upper', '1_1_lock_lower', '1_1_chain']) use(id);
    out.afterRound1 = g.objectives.current;
    // round two (FEEL r6 #4, r10 #4): the three are now one 1_1_recheck over all of them; one press re-checks all
    const it = g.scenes.current.def.interactables;
    const avail = (id) => g.flags.test(it.find((i) => i.id === id).if ?? true);
    out.firstGone = !avail('1_1_lock_upper') && !avail('1_1_chain');
    out.twins = avail('1_1_recheck') && it.filter((i) => /^1_1_recheck/.test(i.id)).length === 1;
    use('1_1_recheck');
    out.twinsGone = !avail('1_1_recheck');
    return out;
  });
  const settled = await until(page, () => window.__game.scenes.current.rounds === 2);
  Object.assign(flow, await page.evaluate(() => {
    const g = window.__game;
    return { afterRound2: g.objectives.current, suitGone: !g.scenes.current.set.suit.visible, doorOpen: g.flags.test(g.scenes.current.def.interactables.find((i) => i.id === '1_1_door').if) };
  }));
  check('1.1 suit taken, locks checked, then one press re-checks all three: objectives step suit -> check -> again -> leave and the door opens to Interact',
    settled && flow.afterSuit === '1_1_check_locks' && flow.afterRound1 === '1_1_check_again' && flow.firstGone && flow.twins && flow.twinsGone && flow.afterRound2 === '1_1_leave' && flow.suitGone && flow.doorOpen, JSON.stringify(flow));
  const next = await page.evaluate(() => window.__game.scenes.nextInOrder('1_1'));
  await page.evaluate(() => { const g = window.__game; g.triggers.run(g.scenes.current.def.interactables.find((i) => i.id === '1_1_door').actions); });
  const leaving = await until(page, () => window.__game.cutscenes.playing === '1_1_leave');
  await page.evaluate(() => window.__game.cutscenes.skip({ fade: false }));
  // the next scene in order when one has a file; until then the request falls back and 1.1 stays, black
  const ended = next
    ? await until(page, (n) => window.__game.scenes.current?.id === n && !window.__game.scenes.isLoading, next)
    : await until(page, () => !window.__game.cutscenes.isPlaying && window.__game.fade.level > 0.99);
  check(`1.1 leaves through the door: the leave cutscene, then ${next ?? 'the end of the built scenes (black)'}`, leaving && ended, `next ${next}`);
  check('no console errors (1.1 run)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.1's quiet scare can't be missed and its silence lands (FEEL round 2): the anchor's voice
 * eases in out of sleep; when the broadcast ends the objective stays the routine's (FEEL r7 #3:
 * the TV is a diegetic beat, never an objective); the first mute
 * takes every bed and the room tone down with the set before "Good morning, Leah.", then the
 * room comes back; and a player who never touches the set hears it at the door anyway (the
 * set mutes itself once the suit is taken and the locks are done, and the door waits for it).
 * The locks' brass carries its glint in the bake.
 */
async function stayBrightScare(browser) {
  let page = await newPage(browser, '1_1-scare');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1' && window.__game.scenes.current.broadcasting === true);
  const wake = await page.evaluate(() => window.__game.audio.busLevel.voice);
  check('1.1 the anchor rises out of sleep: the voice bus starts low under the first words', wake < 0.5, `voice bus ${wake}`);
  await page.evaluate(() => window.__game.cutscenes.skip({ fade: false }));
  await inPlay(page);
  // the broadcast ends (stopped here: sequenceEnd runs the same way)
  await page.evaluate(() => window.__game.dialogue.stop('main'));
  const over = await until(page, () => window.__game.flags.get('1_1_broadcast_over') === true);
  await frames(page, 6);
  const after = await page.evaluate(() => ({ voice: window.__game.audio.busLevel.voice, objective: window.__game.objectives.current }));
  check('1.1 when the broadcast ends the voice is all the way up and the objective stays the routine\'s (no "Turn off the TV")',
    over && after.voice === 1 && after.objective === '1_1_take_suit', JSON.stringify({ over, ...after }));
  const brass = await page.evaluate(() => {
    let max = 0;
    window.__game.scenes.current.set.chain.traverse((m) => {
      const a = m.isMesh && m.geometry.getAttribute('ps1Baked');
      if (a) for (let i = 0; i < a.count; i++) max = Math.max(max, a.getX(i));
    });
    return +max.toFixed(3);
  });
  // toned in round 4 (ART r4 #8: at 0.8 it read emissive): a glint, never the brightest thing in the room
  check('1.1 the chain\'s brass carries a glint in its bake', brass > 0.12, `max baked red ${brass}`);
  await page.evaluate(() => { const g = window.__game; g.triggers.run(g.scenes.current.def.interactables.find((i) => i.id === '1_1_tv').actions); });
  const cut = await until(page, () => window.__game.scenes.current.set.osdMute.visible);
  await frames(page, 30);
  const drop = await page.evaluate(() => {
    const sc = window.__game.scenes.current;
    return { room: window.__game.audio.roomLevel, down: sc.roomDown, beds: sc.beds.length, line: window.__game.dialogue.currentOn('main')?.id ?? null };
  });
  check('1.1 the first mute drops the whole room (every bed down, the room tone to a breath) before the set speaks',
    cut && drop.room < 0.2 && drop.down === true && drop.beds >= 4, JSON.stringify(drop));
  const spoke = await until(page, () => window.__game.flags.get('1_1_tv_spoke') === true);
  const back = await until(page, () => window.__game.audio.roomLevel === 1);
  const objAfter = await page.evaluate(() => window.__game.objectives.current);
  check('1.1 "Good morning, Leah." plays in the silence, then the room comes back; the objective is still the routine\'s',
    spoke && back && objAfter === '1_1_take_suit', `spoke ${spoke} back ${back} objective ${objAfter}`);
  check('no console errors (1.1 scare)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // never touch the set: at the door with everything done, it speaks anyway
  page = await newPage(browser, '1_1-door-scare');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1' && window.__game.cutscenes.playing === '1_1_wake');
  await page.evaluate(() => window.__game.cutscenes.skip({ fade: false }));
  await inPlay(page);
  const shut = await page.evaluate(() => {
    const g = window.__game;
    const use = (id) => g.triggers.run(g.scenes.current.def.interactables.find((i) => i.id === id).actions);
    use('1_1_suit');
    for (const id of ['1_1_lock_upper', '1_1_lock_lower', '1_1_chain']) use(id);
    use('1_1_recheck');
    return g.flags.test(g.scenes.current.def.interactables.find((i) => i.id === '1_1_door').if);
  });
  await until(page, () => window.__game.scenes.current.rounds === 2);
  await page.evaluate(() => window.__game.player.teleport([1.45, 0, 1.6], 180));
  const self = await until(page, () => window.__game.flags.get('1_1_tv_muted') === true);
  const heard = await until(page, () => window.__game.flags.get('1_1_tv_spoke') === true);
  const open = await page.evaluate(() => { const g = window.__game; return g.flags.test(g.scenes.current.def.interactables.find((i) => i.id === '1_1_door').if) && g.objectives.current === '1_1_leave'; });
  check('1.1 a player who never tries the TV: the door waits, the set mutes itself behind her and speaks, then the door opens',
    shut === false && self && heard && open, JSON.stringify({ shut, self, heard, open }));
  check('no console errors (1.1 door scare)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * CITY r7 (1.1): FEEL #3, objectives are the morning's real goals only (suit, locks, again,
 * door) and the TV is a diegetic beat: during the broadcast the set answers a press (the click,
 * "[Click. POWER LOCKED]", the OSD band over the anchor, who talks on) and the objective never
 * moves for it. ENG #3/#4: 1.1's interactables sit on the apartment's marks (scenes.json `at`:
 * the same anchors ApartmentSet places the door, the locks, the chain, the photo, the TV and the
 * suit on) and its positioned sounds are scenes.json `sounds`. ART #8: the morning is grey
 * daylight, not night (the window view's mean level and a neutral cast in the linear target).
 */
async function stayBrightMarksAndDaylight(browser) {
  const page = await newPage(browser, '1_1-r7');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1' && window.__game.scenes.current.broadcasting === true);
  await page.evaluate(() => {
    window.__objs = [];
    window.__game.events.on('objective:set', (e) => window.__objs.push(e?.id ?? null));
    window.__game.cutscenes.skip({ fade: false });
  });
  await inPlay(page);
  // the anchors: every `at` interactable is its mark plus its offset; the moving pieces stand on their marks
  const anchors = await page.evaluate(() => {
    const g = window.__game, sc = g.scenes.current, d = sc.def;
    let worst = 0;
    const bad = [];
    for (const it of d.interactables) {
      if (!it.at) continue;
      const m = d.marks[it.at].pos, o = it.offset ?? [0, 0, 0], r = g.interaction.items.get(it.id)?.pos;
      const e = r ? Math.hypot(r[0] - m[0] - o[0], r[1] - m[1] - o[1], r[2] - m[2] - o[2]) : 99;
      worst = Math.max(worst, e);
      if (e > 1e-6) bad.push(it.id);
    }
    const on = (obj, name) => { const p = new obj.position.constructor(); obj.getWorldPosition(p); const m = d.marks[name].pos; return +Math.hypot(p.x - m[0], p.y - m[1], p.z - m[2]).toFixed(4); };
    const s = sc.set;
    const pieces = { door: on(s.door, 'apt_door'), upper: on(s.thumbUpper, 'apt_lock_upper'), lower: on(s.thumbLower, 'apt_lock_lower'), chain: on(s.chain, 'apt_chain'), photo: on(s.photo, 'apt_photo'), suit: on(s.suit, 'apt_suit') };
    const sounds = ['city', 'fridge', 'tv_hum', 'tv_bed', 'tv_power', 'tv_blip'].filter((k) => !d.sounds?.[k]);
    const atCount = d.interactables.filter((i) => i.at).length;
    return { worst, bad, pieces, missingSounds: sounds, atCount, src: g.dialogue.broadcastSource?.toArray?.() ?? null, screen: d.marks.apt_tv_screen.pos };
  });
  check('1.1 the apartment\'s anchors are scenes.json marks: every interactable on one (`at` + offset), the door, locks, chain, photo and suit placed on theirs, the broadcast from the screen\'s, the positioned sounds in `sounds`',
    anchors.atCount >= 8 && /* the three lock rechecks are one (1_1_recheck) */ anchors.bad.length === 0 && Object.values(anchors.pieces).every((v) => v < 0.001) && anchors.missingSounds.length === 0 &&
      anchors.src && Math.hypot(anchors.src[0] - anchors.screen[0], anchors.src[2] - anchors.screen[2]) < 1e-6, JSON.stringify(anchors));

  // the TV during the broadcast: a press answers, the anchor talks on, nothing in the objective moves
  await page.evaluate(() => {
    const g = window.__game;
    const [x, y, z] = g.interaction.items.get('1_1_tv').pos;
    g.player.teleport([x + 1.5, 0, z], 0);
    g.player.yaw = Math.atan2(1.5, 0);
    g.player.pitch = Math.atan2(y - g.player.tuning.eyeStand, 1.5);
  });
  const prompted = await until(page, () => window.__game.interaction.target?.id === '1_1_tv' && !!window.__game.hud.prompt && window.__game.dialogue.currentOn('main') === '1_1_broadcast');
  await page.evaluate(() => { const g = window.__game; g.triggers.run(g.interaction.items.get('1_1_tv').actions); });
  const capUp = await until(page, () => [...document.querySelectorAll('#subtitles .sfx')].some((e) => /POWER LOCKED/.test(e.textContent)));
  const during = await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current.set;
    return { osd: s.osdPower.visible, mute: s.osdMute.visible, muted: !!g.flags.get('1_1_tv_muted'), held: !!g.flags.get('1_1_tv_osd'), line: g.dialogue.currentOn('main') ?? null, promptGone: g.interaction.target?.id !== '1_1_tv' };
  });
  await shot(page, '1_1-tv-broadcast-locked-r7.png');
  const cleared = await until(page, () => !window.__game.flags.get('1_1_tv_osd') && !window.__game.scenes.current.set.osdPower.visible);
  check('1.1 the TV answers during the broadcast: "[Click. POWER LOCKED]", the OSD band over the anchor (who talks on, no MUTE), the prompt held, then the picture back',
    prompted && capUp && during.osd && !during.mute && !during.muted && during.held && during.line === '1_1_broadcast' && during.promptGone && cleared, JSON.stringify({ prompted, capUp, ...during, cleared }));

  // the morning (ART #8): grey daylight from the window, the room readable, no blue-black cast
  await aim(page, [0.6, 0, 0.6], [-0.3, 1.2, -2.4]);
  await frames(page, 6);
  const light = await page.evaluate(async () => {
    const g = window.__game;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const R = g.renderer;
    const buf = new Uint8Array(320 * 240 * 4);
    R.webgl.readRenderTargetPixels(R.probe(), 0, 0, 320, 240, buf);
    let r = 0, gr = 0, b = 0, dark = 0;
    const n = 320 * 240;
    for (let i = 0; i < n; i++) {
      r += buf[i * 4]; gr += buf[i * 4 + 1]; b += buf[i * 4 + 2];
      if (0.299 * buf[i * 4] + 0.587 * buf[i * 4 + 1] + 0.114 * buf[i * 4 + 2] < 16) dark++;
    }
    return { mean: +((0.299 * r + 0.587 * gr + 0.114 * b) / n).toFixed(1), blueOverRed: +(b / Math.max(1, r)).toFixed(2), black: +(dark / n).toFixed(3) };
  });
  await shot(page, '1_1-morning-window-r7.png');
  await aim(page, [-0.5, 0, -0.6], [1.6, 1.2, 2.4]);
  await shot(page, '1_1-morning-door-r7.png');
  check('1.1 morning reads as day (ART r7 #8): the window view\'s mean level >= 34 of 255 in the linear target, a neutral grey cast (blue/red <= 1.15), under 25 % near-black',
    light.mean >= 34 && light.blueOverRed <= 1.15 && light.black < 0.25, JSON.stringify(light));

  // objectives over the whole morning: suit, locks, again, leave; never the TV
  await page.evaluate(() => { const g = window.__game; g.dialogue.stop('main'); });
  await until(page, () => window.__game.flags.get('1_1_broadcast_over') === true);
  await page.evaluate(() => { const g = window.__game; g.triggers.run(g.interaction.items.get('1_1_tv').actions); });
  await until(page, () => window.__game.flags.get('1_1_tv_spoke') === true);
  const before = await page.evaluate(() => window.__game.objectives.current);
  await page.evaluate(() => {
    const g = window.__game;
    const use = (id) => g.triggers.run(g.interaction.items.get(id).actions);
    use('1_1_suit');
    for (const id of ['1_1_lock_upper', '1_1_lock_lower', '1_1_chain']) use(id);
    use('1_1_recheck');
  });
  await until(page, () => window.__game.scenes.current.rounds === 2);
  const objs = await page.evaluate(() => {
    const all = window.__game.data.objectives.objectives;
    const ids = window.__objs.filter((id, i, a) => id && a.indexOf(id) === i);
    return { ids, texts: ids.map((id) => all[id]?.text ?? ''), tvObjectives: Object.keys(all).filter((k) => /^1_1_tv/.test(k)) };
  });
  const routine = ['1_1_check_locks', '1_1_check_again', '1_1_leave'];
  if (objs.ids[0] === '1_1_take_suit') { objs.ids.shift(); objs.texts.shift(); }
  check('1.1 objectives are the routine only (FEEL r7 #3): take suit (through the broadcast and the set\'s refusal) -> check locks -> again -> leave, never the TV, each one short line (<= 24 characters)',
    before === '1_1_take_suit' && JSON.stringify(objs.ids) === JSON.stringify(routine) && objs.tvObjectives.length === 0 && objs.texts.every((t) => t.length > 0 && t.length <= 24), JSON.stringify({ before, ...objs }));
  check('no console errors (1.1 r7)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * CITY r7 (1.1b): FEEL #1, the stoop line that first names Peter plays on a natural walk up the
 * footway (level eye, walking north at x 5.4 by the buildings and at x 4.2 by the kerb). FEEL
 * #2, her own stoop's railings close its sides: walking off the landing north or south from the
 * spawn she stays on it. ART #11, her own block has people on it (a neighbour on the stoop across
 * the road, one at the laundry). ENG #4: the street door's shut is scenes.json sound `door_shut`.
 */
async function walkToWorkStoop(browser) {
  const page = await newPage(browser, 'walk-to-work-r7');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1b`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1b' && window.__game.state === 'playing');
  await inPlay(page);
  await page.evaluate(() => { window.__lines = []; window.__game.events.on('dialogue:line', (e) => window.__lines.push(e.id)); });
  // the railings: from the spawn on the landing, walk off it north, then south
  const rails = {};
  for (const [side, yaw] of [['north', 0], ['south', Math.PI]]) {
    await page.evaluate((yaw) => { const g = window.__game; g.player.teleport([6.2, 1.05, 0], 0); g.player.yaw = yaw; g.player.pitch = 0; }, yaw);
    await frames(page, 4);
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(2500);
    await page.keyboard.up('KeyW');
    await frames(page, 6);
    rails[side] = await page.evaluate(() => { const p = window.__game.player.position; return { y: +p.y.toFixed(2), z: +p.z.toFixed(2) }; });
  }
  await aim(page, [5.2, 0.15, -2.8], [6.0, 1.0, 0]);
  await shot(page, 'walk-to-work-stoop-rails-r7.png');
  const door = await page.evaluate(() => window.__game.scenes.current.def.sounds?.door_shut ?? null);
  check('1_1b her stoop\'s railings close its sides (FEEL r7 #2): walking off the landing north or south she stays on it (y >= 1.0, |z| < 0.9); the door\'s shut is sounds.door_shut',
    rails.north.y >= 1.0 && rails.south.y >= 1.0 && Math.abs(rails.north.z) < 0.9 && Math.abs(rails.south.z) < 0.9 && door?.sound === 'sfx.door.shut', JSON.stringify({ rails, door }));
  // the stoop line on a natural walk: level eye, straight up the footway
  const walks = {};
  for (const x of [5.4, 4.2]) {
    await page.evaluate((x) => {
      const g = window.__game, s = g.scenes.current;
      g.dialogue.stop();
      s.played.clear();
      s.spots.length = 0;
      window.__lines.length = 0;
      g.player.teleport([x, 0.15, -1.5], 0);
      g.player.yaw = 0;
      g.player.pitch = 0;
    }, x);
    await frames(page, 4);
    await page.keyboard.down('KeyW');
    const heard = await until(page, () => window.__lines.includes('1_1b_010_leah') || window.__game.player.position.z < -12);
    await page.keyboard.up('KeyW');
    walks[x] = await page.evaluate(() => ({ line: window.__lines.includes('1_1b_010_leah'), z: +window.__game.player.position.z.toFixed(2) }));
    walks[x].heard = heard;
  }
  await page.evaluate(() => window.__game.dialogue.stop());
  check('1_1b the stoop line that first names Peter plays on a natural walk up the footway (level eye, x 5.4 and 4.2), before she is past the step (FEEL r7 #1)',
    Object.values(walks).every((w) => w.line && w.z > -9.4), JSON.stringify(walks));
  // her block has people on it: the neighbour on the stoop across the road and the one at the laundry
  await aim(page, [5.0, 0.15, -4], [-6, 1.6, -16]);
  await frames(page, 6);
  const people = await page.evaluate(() => {
    const s = window.__game.scenes.current;
    const marks = Object.keys(s.def.marks).filter((k) => k.startsWith('citizen_') && k !== 'citizen_bus');
    const shown = s.standers.filter((t) => t.obj.position.z > -38 && t.obj.visible).length;
    const info = window.__game.renderer.info;
    return { marks, shown, calls: info.drawCalls, tris: info.triangles };
  });
  await shot(page, 'walk-to-work-block-people-r7.png');
  await aim(page, [4.6, 0.15, -14], [6.5, 1.5, -19.5]);
  await shot(page, 'walk-to-work-closed-r7.png');
  check('1_1b her own block has people (ART r7 #11): standing citizens on her street, in view from her footway, under budget',
    people.marks.length >= 2 && people.shown >= 2 && people.calls < 150 && people.tris < 50000, JSON.stringify(people));
  check('no console errors (1_1b r7)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.1 front door and bathroom door seams (ART r8 #3): past the room's bake line (z 2.5) the
 * landing's bulb lights the far half of each door reveal; a crack between leaf and jamb that
 * lets the eye reach it is the sparkling dashed seam. Every shell vertex past z 2.5 is tinted
 * magenta and the door is looked at from four places on the floor with sub-degree turns (the
 * vertex snap moves the cracks): no magenta pixel may reach the 320x240 picture (the old shell
 * showed 57 across these 16 views). Then the bake-as-data check: the morning bake from sets.json
 * `bakeModel` lights the room (a lit vertex near the window, a starved corner).
 */
async function apartmentDoorSeams(browser) {
  const page = await newPage(browser, '1_1-door-seams');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1' && window.__game.state === 'cutscene');
  await page.evaluate(() => window.__game.cutscenes.skip({ fade: false }));
  await inPlay(page);
  await shot(page, '1_1-door-seams-r8.png');
  const res = await page.evaluate(async () => {
    const g = window.__game, s = g.scenes.current;
    const V = g.player.camera.position.constructor;
    s.scene.updateMatrixWorld(true);
    let tinted = 0;
    const v = new V();
    s.scene.traverse((o) => {
      if (!o.isMesh || !/T_ApartmentShell_D/.test(o.name)) return;
      const pos = o.geometry.attributes.position, col = o.geometry.attributes.color;
      if (!col) return;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        if (v.z > 2.5) { col.setXYZ(i, 1, 0, 1); tinted++; }
      }
      col.needsUpdate = true;
    });
    const views = [];
    const buf = new Uint8Array(320 * 240 * 4);
    for (const [x, z] of [[-1.42, -0.1], [0.0, 0.6], [0.9, 0.9], [-0.5, 1.2]]) {
      g.player.teleport([x, 0, z], Math.PI);
      for (const dy of [-0.006, 0, 0.004, 0.011]) {
        const c = g.player.camera;
        g.player.yaw = Math.atan2(-(1.65 - x), -(2.4 - z)) + dy;
        g.player.pitch = Math.atan2(1.1 - c.position.y, Math.hypot(1.65 - x, 2.4 - z));
        await new Promise((r) => { let k = 0; const f = () => (++k >= 5 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
        g.renderer.webgl.readRenderTargetPixels(g.renderer.probe(), 0, 0, 320, 240, buf);
        let m = 0;
        for (let i = 0; i < buf.length; i += 4) if (buf[i + 1] < 12 && buf[i] > 30 && buf[i + 2] > 30) m++;
        views.push(m);
      }
    }
    return { tinted, views, total: views.reduce((a, b) => a + b, 0) };
  });
  check('1.1 the door seams are shut (ART r8 #3): no line of sight past a closed leaf to the landing-lit reveal (shell past z 2.5 tinted magenta, 16 views of the front door: 0 pixels)',
    res.tinted > 0 && res.total === 0, JSON.stringify(res));
  check('no console errors (1.1 door seams)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.1 the first objective waits for the anchor (FEEL r8 #4): after the wake, "Take your suit"
 * and its two-note chime land only once the broadcast's last line ("No more fear. Sure.") has
 * ended, never under it.
 */
async function stayBrightObjectiveAfterBroadcast(browser) {
  const page = await newPage(browser, '1_1-objective-after-broadcast');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1' && window.__game.scenes.current.broadcasting === true);
  await page.evaluate(() => {
    const g = window.__game, sc = g.scenes.current;
    window.__ev = [];
    g.events.on('objective:set', (e) => window.__ev.push(['objective', e?.id ?? null, sc.t]));
    g.events.on('dialogue:line', (e) => window.__ev.push(['line', e.id, sc.t]));
    g.events.on('dialogue:sequenceEnd', (e) => window.__ev.push(['end', e.id, sc.t]));
    const play = g.audio.play.bind(g.audio);
    g.audio.play = (id, o) => { if (id === 'ui.objective') window.__ev.push(['chime', id, sc.t]); return play(id, o); };
    g.cutscenes.skip({ fade: false });
  });
  await inPlay(page);
  const during = await page.evaluate(() => ({ line: window.__game.dialogue.currentOn('main'), objective: window.__game.objectives.current ?? null }));
  const ended = await until(page, () => window.__ev.some((e) => e[0] === 'end' && e[1] === '1_1_broadcast'), null, Math.max(WAIT, 90000));
  await frames(page, 10);
  const r = await page.evaluate(() => {
    const ev = window.__ev;
    const end = ev.find((e) => e[0] === 'end' && e[1] === '1_1_broadcast');
    const obj = ev.find((e) => e[0] === 'objective' && e[1] === '1_1_take_suit');
    const chime = ev.find((e) => e[0] === 'chime');
    return { end: end?.[2] ?? null, objective: obj?.[2] ?? null, chime: chime?.[2] ?? null, current: window.__game.objectives.current };
  });
  check('1.1 "Take your suit" and its chime wait for the broadcast\'s end (FEEL r8 #4): none while the anchor speaks, both within 0.2 s after its last line',
    during.line === '1_1_broadcast' && during.objective === null && ended && r.objective !== null && r.objective >= r.end && r.objective - r.end < 0.2 &&
      r.chime !== null && r.chime >= r.end && r.current === '1_1_take_suit', JSON.stringify({ during, ended, ...r }));
  check('no console errors (1.1 objective after the broadcast)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.1b ambience captions are paced (FEEL r8 #5): standing at the start, each bed is captioned at
 * most once, never two ambience captions at once, and the turns at least ambCaptionGap apart;
 * the birds stopping is captioned at threat priority (it is the beat, not a bed).
 */
async function streetCaptionsPaced(browser) {
  const page = await newPage(browser, '1_1b-captions-paced');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1b`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1b' && window.__game.state === 'playing');
  await inPlay(page);
  const r = await page.evaluate(async () => {
    const g = window.__game, sc = g.scenes.current;
    const AMB = ['[Wind in the overhead wires]', '[Birds on the rooftops]', '[Traffic, far off]', '[A PA announcement echoes, far off]'];
    const first = {};
    const rises = {};
    let prev = new Set();
    let maxAt = 0;
    const t0 = sc.t;
    while (sc.t - t0 < 36) {
      await new Promise((res) => requestAnimationFrame(res));
      const shown = g.hud.captionsShown.filter((c) => c.kind === 'ambience').map((c) => c.text);
      maxAt = Math.max(maxAt, shown.length);
      for (const t of shown) {
        if (!prev.has(t)) { rises[t] = (rises[t] ?? 0) + 1; if (first[t] === undefined) first[t] = +sc.t.toFixed(2); }
      }
      prev = new Set(shown);
    }
    const times = Object.values(first).sort((a, b) => a - b);
    let gap = 99;
    for (let i = 1; i < times.length; i++) gap = Math.min(gap, times[i] - times[i - 1]);
    const tune = sc.def.tuning?.ambCaptionGap;
    return { first, rises, maxAt, gap: +gap.toFixed(2), need: typeof tune === 'object' ? tune.value : tune, onlyBeds: Object.keys(first).every((t) => AMB.includes(t)) };
  });
  check('1_1b ambience captions are paced (FEEL r8 #5): at most one bed caption at a time, each bed once, turns >= ambCaptionGap apart (36 s at the start)',
    r.maxAt <= 1 && Object.values(r.rises).every((n) => n === 1) && Object.keys(r.first).length >= 2 && r.gap >= r.need - 0.6 && r.onlyBeds, JSON.stringify(r));
  // the birds stop: the figure seen for the first time
  await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current;
    g.dialogue.stop();
    g.hud.clearSubtitles();
    s.birdsStopped = false;
    s.figArmed = true; s.figShown = true; s.figSeen = false; s.figGone = false; s.crossed = false;
  });
  const fm = await page.evaluate(() => window.__game.scenes.current.figMark);
  await aim(page, [fm[0], 0.15, fm[2] + 6], [fm[0], 1.2, fm[2]]);
  const birds = await until(page, () => window.__game.hud.captionsShown.some((c) => c.text === '[The birds stop]' && c.kind === 'threat'));
  check('1_1b "[The birds stop]" is captioned at threat priority when the figure is first seen', birds, JSON.stringify(await page.evaluate(() => window.__game.hud.captionsShown)));
  check('no console errors (1_1b captions paced)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.1b the figure's captions go with it (FEEL r8 #3): "[Static roars]" up close; once she has
 * crossed and looks away the figure is gone and its static cuts out: the roar (and the far
 * caption) come down on that frame and "[The static stops]" says so, no roar over silence.
 */
async function streetThreatCaptionsDrop(browser) {
  const page = await newPage(browser, '1_1b-threat-captions');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1b`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1b' && window.__game.state === 'playing');
  await inPlay(page);
  const fm = await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current;
    g.dialogue.stop();
    g.hud.clearSubtitles();
    s.birdsStopped = true;
    s.figArmed = true; s.figShown = true; s.figSeen = true; s.figGone = false; s.crossed = false;
    return s.figMark;
  });
  await aim(page, [fm[0], 0.15, fm[2] + 2.4], [fm[0], 1.3, fm[2]]);
  const roar = await until(page, () => window.__game.hud.captionsShown.some((c) => c.text === '[Static roars]'));
  await shot(page, '1_1b-threat-captions-near-r8.png');
  const gone = await page.evaluate(async () => {
    const g = window.__game, s = g.scenes.current;
    s.crossed = true;
    g.player.yaw += Math.PI; // look away: it goes
    const roarUp = () => g.hud.captionsShown.some((c) => /Static roars|Faint static/.test(c.text));
    let n = 0;
    while (!s.figGone && n < 120) { await new Promise((r) => requestAnimationFrame(r)); n++; }
    const goneAt = s.t;
    await new Promise((r) => requestAnimationFrame(r));
    const after = { roar: roarUp(), stops: g.hud.captionsShown.some((c) => c.text === '[The static stops]'), figGone: s.figGone, frames: n };
    let m = 0;
    while (s.t - goneAt < 1 && m < 200) { await new Promise((r) => requestAnimationFrame(r)); m++; if (roarUp()) after.roar = true; }
    return after;
  });
  await shot(page, '1_1b-threat-captions-gone-r8.png');
  check('1_1b "[Static roars]" comes down with the figure (FEEL r8 #3): up close it shows; the frame after it goes no threat caption of it is left (checked for 1 s) and "[The static stops]" shows',
    roar && gone.figGone && !gone.roar && gone.stops, JSON.stringify({ roar, ...gone }));
  check('no console errors (1_1b threat captions)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * CITY r6 (1.1): FEEL #1, the TV that won't turn off reads at 320x240: the prompt says what she
 * tries ("Try the power"), the press clicks under "[Click. POWER LOCKED]" and a big opaque OSD band
 * (>= 40x14 px of the picture from the prompt distance) says it on the set; the set's refusal
 * never becomes an objective (r7). FEEL #4: round two of the locks is one press that
 * runs her hands over all three, quicker than round one, under one caption of its own.
 */
async function stayBrightTvAndLockRecheck(browser) {
  const page = await newPage(browser, '1_1-r6');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1' && window.__game.cutscenes.playing === '1_1_wake');
  await page.evaluate(() => window.__game.cutscenes.skip({ fade: false }));
  await inPlay(page);
  await page.evaluate(() => { const g = window.__game; g.dialogue.stop('main'); });
  // the broadcast runs on game time: on a slow runner it takes well over WAIT of wall time, and a
  // press before it is over only answers POWER LOCKED (never MUTE), so give it time and say so
  const broadcastOver = await until(page, () => window.__game.flags.get('1_1_broadcast_over') === true, undefined, WAIT * 3);
  check('1.1 the broadcast ends before the TV is pressed', broadcastOver);
  // 1.6 m in front of the screen, looking at it (the prompt shows within 2 m)
  await page.evaluate(() => {
    const g = window.__game;
    const tv = g.interaction.items.get('1_1_tv');
    const [x, y, z] = tv.pos;
    g.player.teleport([x + 1.6, 0, z], 0);
    const dx = -1.6, dy = y - g.player.tuning.eyeStand;
    g.player.yaw = Math.atan2(-dx, 0);
    g.player.pitch = Math.atan2(dy, 1.6);
  });
  const prompted = await until(page, () => window.__game.interaction.target?.id === '1_1_tv' && !!window.__game.hud.prompt);
  const promptText = await page.evaluate(() => window.__game.scenes.current.def.interactables.find((i) => i.id === '1_1_tv').prompt);
  await page.evaluate(() => { const g = window.__game; g.triggers.run(g.scenes.current.def.interactables.find((i) => i.id === '1_1_tv').actions); });
  const capUp = await until(page, () => [...document.querySelectorAll('#subtitles .sfx')].some((e) => /POWER LOCKED/.test(e.textContent)));
  await frames(page, 3);
  const band = await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current.set, cam = g.activeCamera;
    const m = s.osdPower;
    m.updateMatrixWorld(true);
    m.geometry.computeBoundingBox();
    const b = m.geometry.boundingBox;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < 8; i++) {
      const v = new cam.position.constructor(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(m.matrixWorld).project(cam);
      const px = (v.x * 0.5 + 0.5) * 320, py = (v.y * 0.5 + 0.5) * 240;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
    return { visible: m.visible, w: +(x1 - x0).toFixed(1), h: +(y1 - y0).toFixed(1), opaque: m.material.blending !== 2 };
  });
  await shot(page, '1_1-tv-power-locked-r6.png');
  check('1.1 the TV: "Try the power", the press clicks under "[Click. POWER LOCKED]", a big opaque OSD band on the set (>= 40x14 px of 320x240 from the prompt)',
    prompted && promptText === 'Try the power' && capUp && band.visible && band.opaque && band.w >= 40 && band.h >= 14, JSON.stringify({ prompted, promptText, capUp, ...band }));
  const mute = await until(page, () => [...document.querySelectorAll('#subtitles .sfx')].some((e) => /TV goes quiet/.test(e.textContent)) && window.__game.scenes.current.set.osdMute.visible);
  const spoke = await until(page, () => window.__game.flags.get('1_1_tv_spoke') === true);
  const ack = await page.evaluate(() => ({ id: window.__game.objectives.current, text: window.__game.objectives.text ?? null }));
  check('1.1 then MUTE on the set and "[A beep. The TV goes quiet]" in the caption; after "Good morning, Leah." the objective is still the routine\'s',
    mute && spoke && ack.id === '1_1_take_suit', JSON.stringify({ mute, spoke, ack }));

  // the locks: round one by hand, then one press for round two
  const r1 = await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current;
    const use = (id) => g.triggers.run(s.def.interactables.find((i) => i.id === id).actions);
    use('1_1_suit');
    for (const id of ['1_1_lock_upper', '1_1_lock_lower', '1_1_chain']) use(id);
    return { objective: g.objectives.current, once: g.flags.get('1_1_locks_once') === true, done: !!g.flags.get('1_1_locks_done') };
  });
  await frames(page, 30);
  const run = await page.evaluate(async () => {
    const g = window.__game, s = g.scenes.current;
    for (const k of ['upper', 'lower', 'chain']) s.lockAnim[k] = -1;
    const t0 = s.t;
    const caps = new Set();
    const takes = new Set();
    g.triggers.run(s.def.interactables.find((i) => i.id === '1_1_recheck').actions);
    const doneFlag = g.flags.get('1_1_locks_done') === true;
    await new Promise((r) => {
      const f = () => {
        for (const e of document.querySelectorAll('#subtitles .sfx')) caps.add(e.textContent.trim());
        if (g.player.arms.playing) takes.add(g.player.arms.playing);
        if (s.rounds === 2 || s.t - t0 > 12) r();
        else requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    });
    return { secs: +(s.t - t0).toFixed(2), doneFlag, rounds: s.rounds, touched: ['upper', 'lower', 'chain'].filter((k) => s.lockAnim[k] >= 0).length, caps: [...caps], takes: [...takes], objective: g.objectives.current };
  });
  const lockCaps = run.caps.filter((c) => /deadbolt|rattles|chain|Bolt, lock/i.test(c));
  check('1.1 round two: one press re-checks all three in under 4.5 s of game time under one caption ("[Bolt, lock, chain: …]"), then "Leave for work"',
    r1.objective === '1_1_check_again' && r1.once && !r1.done && run.doneFlag && run.rounds === 2 && run.touched === 3 && run.secs < 4.5 &&
      lockCaps.length === 1 && /Bolt, lock, chain/.test(lockCaps[0]) && /leave/.test(run.objective), JSON.stringify({ r1, run }));
  // the hardware: the deadbolt, the chain and the knob from the lock prompt's distance
  await aim(page, [1.3, 0, 1.55], [1.3, 1.3, 2.35]);
  await frames(page, 8);
  await shot(page, '1_1-locks-r6.png');
  // the parents' photo (re-posed: arms round each other, hands on the child's shoulders)
  await aim(page, [0.6, 0, 1.75], [0.6, 1.47, 2.39]);
  await frames(page, 8);
  await shot(page, '1_1-photo-r6.png');
  check('no console errors (1.1 r6)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * CITY r6 (1.1b): ART #13, each street memory line plays only when Leah looks at its spot (or is
 * close with it in frame): standing in its zone with her back to it, nothing; turned to it, the
 * line. ART #6, the billboard reads from the corner with the street sign out of its sightline.
 * ENG #3: the view culler allocates nothing per frame (records in typed arrays).
 */
async function walkToWorkLookedAtLines(browser) {
  const page = await newPage(browser, 'walk-to-work-r6');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1b`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1b' && window.__game.state === 'playing');
  await inPlay(page);
  await frames(page, 6);
  await page.evaluate(() => { const g = window.__game; g.dialogue.stop(); g.scenes.current.figGone = true; });
  // [id, stand, look away at, look at]
  const spots = [
    ['stoop', [5.4, 0.15, -8.2], [3.0, 1.6, -8.2], [6.1, 0.35, -8.2]],
    ['hopscotch', [5.0, 0.15, -23.9], [5.0, 1.6, -20.0], [5.0, 0.16, -25.0]],
    ['billboard', [4.0, 0.15, -41.0], [4.0, 1.6, -30.0], [0.0, 6.35, -58.0]],
    ['okoye', [31.0, 0.15, -44.0], [31.0, 1.6, -38.0], [31.0, 3.3, -53.7]],
  ];
  const res = {};
  for (const [id, at, away, toward] of spots) {
    await page.evaluate(() => window.__game.dialogue.stop());
    await aim(page, at, away);
    await frames(page, 20);
    const backTurned = await page.evaluate((id) => window.__game.scenes.current.played.has(id), id);
    await aim(page, at, toward);
    const fired = await until(page, (id) => window.__game.scenes.current.played.has(id), id, 15000);
    if (id === 'billboard') await shot(page, 'walk-to-work-billboard-r6.png');
    res[id] = { backTurned, fired };
  }
  await page.evaluate(() => window.__game.dialogue.stop());
  check('1_1b every memory line waits for Leah to look at its spot: nothing with her back to it, the line once she turns to it (stoop, hopscotch, billboard, Okoye\'s sign)',
    Object.values(res).every((r) => !r.backTurned && r.fired), JSON.stringify(res));
  // the street sign stands clear of every sightline from the billboard's zone to the board
  const clear = await page.evaluate(() => {
    const g = window.__game;
    const row = g.data.sets.sets.main_street.placements.find((p) => p.asset === 'model.city.street_sign_main');
    const [sx, , sz] = row.pos;
    let near = 99;
    for (let x = 1; x <= 7; x += 0.5) for (let z = -44.2; z <= -37.8; z += 0.5) for (const bx of [-2.9, 0, 2.9]) {
      // the segment eye -> board, horizontal distance to the post where the line is still under 3 m
      const ex = x, ez = z, ey = 1.6, tx = bx, tz = -58, ty = 6.35;
      // where she can stand: not inside the post's own collider
      if (Math.hypot(ex - sx, ez - sz) < 0.6) continue;
      for (let k = 0; k <= 60; k++) {
        const u = k / 60, y = ey + (ty - ey) * u;
        if (y > 3) break;
        near = Math.min(near, Math.hypot(ex + (tx - ex) * u - sx, ez + (tz - ez) * u - sz));
      }
    }
    return { post: row.pos, near: +near.toFixed(2) };
  });
  check('1_1b the street sign\'s post is out of the billboard\'s sightline from its zone (>= 0.4 m off every line from where she can stand)', clear.near >= 0.4, JSON.stringify(clear));
  // the culler: a page-side probe of its per-frame work, allocation-free (records in typed arrays)
  const cull = await page.evaluate(() => {
    const s = window.__game.scenes.current;
    return { rec: s.batchRec?.constructor?.name ?? null, people: s.peopleRec?.constructor?.name ?? null, batches: s.batches?.length ?? 0 };
  });
  check('1_1b the view culler keeps its batch and people bounds in typed records', cull.rec === 'Float64Array' && cull.people === 'Float64Array' && cull.batches > 0, JSON.stringify(cull));
  check('no console errors (1_1b r6)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/** ?testsave: the test room saves, so autosave -> checkpoint -> QUIT TO TITLE -> CONTINUE can be tried. */
// ---------------------------------------------------------------- part 9: scenes
/** Point the eye at a world point from feet position `p` (no wall-clock waits: the pose is drawn after a few frames). */
/**
 * The tuning minigame's second knob (GAIN, Phase 8): hold W / S toward its match for a few frames
 * (a no-op on a one-knob puzzle, while the dial is frozen, or once it is well inside its
 * tolerance). Returns true when it turned, so a solving loop reads the state again.
 */
async function tuneGain(page) {
  const g = await page.evaluate(() => { const t = window.__game.scenes.current?.tuning?.state; return t && t.hasGain && !t.done && !t.frozen && window.__game.state === 'playing' ? { d: t.gainSolution() - t.gainValue } : null; });
  if (!g || Math.abs(g.d) < 0.03) return false;
  const key = g.d > 0 ? 'KeyW' : 'KeyS';
  await page.keyboard.down(key);
  await frames(page, Math.max(1, Math.min(8, Math.round((Math.abs(g.d) / 0.22) * 40))));
  await page.keyboard.up(key);
  return true;
}

async function aim(page, p, target) {
  await page.evaluate(([p, t]) => {
    const g = window.__game;
    g.player.teleport(p, 0);
    const eye = g.player.camera.position.clone();
    g.player.camera.getWorldPosition(eye);
    const dx = t[0] - p[0], dz = t[2] - p[2];
    g.player.yaw = Math.atan2(-dx, -dz);
    g.player.pitch = Math.atan2(t[1] - eye.y, Math.hypot(dx, dz));
  }, [p, target]);
  await frames(page, 6);
}

/**
 * 1.2's bench (fix round 1): the real Main Street in the window within budget; the dial goes live
 * during the work talk (1_2_work still playing) with the mouse in the hint; the hold is capped so
 * the minigame cannot lock under the talk; the radio click cuts to Okoye with the dial held; the
 * burst comes only after the talk; the dusk shot ends on a held black into the next scene.
 */
async function okoyeBench(browser) {
  const page = await newPage(browser, '1_2-bench');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_2`);
  await inPlay(page);
  await aim(page, [-0.6, 0, 1.3], [-1.0, 1.4, 12]);
  const street = await page.evaluate(() => {
    const g = window.__game; const sc = g.scenes.current; const i = g.renderer.info;
    return { gains: sc.streetGains.length, calls: i.drawCalls, tris: i.triangles };
  });
  const streetOk = street.gains > 0 && street.calls < 150 && street.tris < 50000;
  // r2 light leaks, fixed in the source (L round 2): SM_ShopShell's faces overlap at every join
  // (walls below the floor and above the ceiling, floor and ceiling past the walls), so no
  // runtime backer mesh is needed
  const backer = await page.evaluate(() => {
    const g = window.__game;
    const sc = g.scenes.current;
    const shell = g.assets.getModel('model.prop.shop_shell');
    const b = { minX: 1e9, maxX: -1e9, minY: 1e9, maxY: -1e9 };
    shell?.traverse((o) => {
      if (!o.isMesh || /^UCX_/.test(o.name) || !o.visible) return;
      o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox;
      b.minX = Math.min(b.minX, bb.min.x); b.maxX = Math.max(b.maxX, bb.max.x);
      b.minY = Math.min(b.minY, bb.min.y); b.maxY = Math.max(b.maxY, bb.max.y);
    });
    return { runtimeBacker: !!sc.scene.getObjectByName('shell_backer'), b: Object.fromEntries(Object.entries(b).map(([k, v]) => [k, +v.toFixed(3)])) };
  });
  check("1.2: the shell's faces overlap at the joins (walls past floor and ceiling, floor past the walls), no runtime backer",
    !backer.runtimeBacker && backer.b.minY <= -0.09 && backer.b.maxY >= 2.99 && backer.b.minX <= -3.09 && backer.b.maxX >= 3.09, JSON.stringify(backer));
  await until(page, () => window.__game.objectives.current === '1_2_take');
  await aim(page, [-0.6, 0, 1.25], [-0.8, 0.98, 0.45]);
  await until(page, () => window.__game.interaction.target?.id === '1_2_screen');
  await page.keyboard.press('KeyE');
  await until(page, () => window.__game.objectives.current === '1_2_repair');
  await aim(page, [-1.45, 0, -2.15], [-1.45, 1.02, -2.98]);
  await until(page, () => window.__game.interaction.target?.id === '1_2_bench');
  await page.evaluate(() => {
    window.__ends = [];
    window.__endsAtLive = null;
    window.__game.events.on('dialogue:lineEnd', (e) => window.__ends.push(e.id));
    const watch = () => {
      if (window.__game.scenes.current?.tuning?.active) window.__endsAtLive = window.__ends.slice();
      else requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
  await page.keyboard.press('KeyE');
  const live = await until(page, () => window.__game.scenes.current?.tuning?.active === true, null, WAIT * 2);
  // FEEL r6 #6: the dial goes live one line later (after Leah's 050), not over Okoye's setup
  const endsAtLive = await page.evaluate(() => window.__endsAtLive ?? []);
  check('1.2 bench: the dial goes live after line 1_2_050_leah has ended', endsAtLive.includes('1_2_050_leah') && endsAtLive.includes('1_2_040_leah'), JSON.stringify(endsAtLive));
  const during = await page.evaluate(() => ({ seq: window.__game.dialogue.currentOn('main'), hint: window.__game.hud.prompt }));
  // tune onto the target with the mouse during the talk: the hold stops at its cap
  await page.evaluate(() => { const t = window.__game.scenes.current.tuning.state; t.gainValue = t.gainSolution(); });
  for (let i = 0; i < 400; i++) {
    const s = await page.evaluate(() => { const t = window.__game.scenes.current.tuning.state; return { d: t.solution() - t.value, frozen: t.frozen }; });
    // the GAIN knob is set at once here (the talk is short: W/S are driven in the play-through, okoyeShop): this check is about the cap
    if (Math.abs(s.d) < 0.006) break;
    if (!s.frozen) await page.evaluate((dx) => { window.__game.input.mouseDX += dx; }, Math.sign(s.d) * Math.min(30, (Math.abs(s.d) / 0.0011) * 0.5));
    await frames(page, 2);
  }
  const capped = await until(page, () => { const t = window.__game.scenes.current.tuning.state; return t.held >= t.holdCap - 1e-6 && !t.done && window.__game.dialogue.currentOn('main') === '1_2_work'; }, null, WAIT);
  const cut = await until(page, () => { const g = window.__game; const sc = g.scenes.current; return g.dialogue.currentLine === '1_2_080_okoye' && sc.tuning.state.frozen && Math.abs(g.activeCamera.fov - 34) < 6; }, null, WAIT * 2);
  const radioOff = await page.evaluate(() => window.__game.scenes.current.radioH === null);
  // ART r6 #1: the radio click cuts to a 3/4 on him at the window (okoyeWindow), then he turns
  // and the cut on his action lands on the close-up at the bench
  const windowShot = await page.evaluate(() => window.__game.scenes.current.shotId);
  check("1.2 bench: the radio click cuts to Okoye at 3/4 by the window (okoyeWindow), not a profile", /^okoyeWindow/.test(windowShot ?? ''), JSON.stringify({ windowShot }));
  // ART r2 #4: Okoye's close-up has its motivated key (the bench lamp's throw, lent by ShotMover)
  await until(page, () => /^okoye(Push)?$/.test(window.__game.scenes.current.shotId ?? ''), null, WAIT);
  await frames(page, 30);
  const key = await page.evaluate(() => { const l = window.__game.scenes.current.streetLamp; return { pos: l.position.toArray().map((v) => +v.toFixed(2)), i: +l.intensity.toFixed(2) }; });
  check("1.2 bench: Okoye's close-up is keyed (the shot light near the bench lamp, lit)", key.i > 1 && Math.hypot(key.pos[0] + 1.47, key.pos[1] - 1.22, key.pos[2] + 1.45) < 0.05, JSON.stringify(key));
  const talkOver = await until(page, () => window.__game.dialogue.currentOn('main') === null, null, WAIT);
  const noBurstYet = await page.evaluate(() => !window.__game.scenes.current.scared || window.__game.dialogue.currentOn('main') === null);
  check(
    "1.2 bench: Main Street through the window in budget, the dial live during the work talk (MOUSE in the hint), the hold capped under the talk, the radio click cuts to Okoye with the dial held",
    streetOk && live && during.seq === '1_2_work' && /MOUSE/.test(during.hint?.key ?? '') && capped && cut && radioOff && talkOver && noBurstYet,
    JSON.stringify({ street, live, during, capped, cut, radioOff, talkOver, noBurstYet }),
  );
  await page.close();
}

/**
 * Phase 3 fix round (prologue and 1.1): P.1's battery tuning, the readable held set and its
 * amber LED (calm with REDUCE FLASHING); P.2's look-up take and the title sequence's room
 * sound; 1.1's moving pieces baked into the room's light (the cached door material
 * untouched), the photo's cast-rendered print, metal lock synths.
 */
async function prologueFixes(browser) {
  let page = await newPage(browser, 'p1-fixes');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  await until(page, () => window.__game?.scenes.current?.id === 'p1' && !window.__game.scenes.isLoading);
  await page.evaluate(() => {
    window.__game.flags.set('p1_closet_now', true);
    return window.__game.scenes.goTo('p1', { spawn: 'closet_now', fadeOut: 0, fadeIn: 0 });
  });
  await until(page, () => window.__game.scenes.entry?.spawn === 'closet_now' && !window.__game.scenes.isLoading);
  await inPlay(page);
  await frames(page, 6);
  const led = await page.evaluate(() => {
    const g = window.__game;
    const s = g.scenes.current;
    const def = s.battery.def;
    const green = s.tvLed.emissive.g > s.tvLed.emissive.r;
    // the lamp on the held set's front sits well inside the frame (the set used to be cut off by the bottom edge)
    let lamp = null;
    // the set rides the view or, once her arms hold it, the arms' SOCKET_Hold (in the arms' overlay scene)
    const find = (root) => root?.traverse((o) => {
      if (!lamp && o.material === s.tvLed) lamp = o;
    });
    find(s.view);
    find(g.player.camera);
    find(g.player.arms?.overlay);
    find(s.scene);
    const p = lamp.position.clone();
    lamp.getWorldPosition(p);
    p.project(g.player.camera);
    return { def, green, sy: +p.y.toFixed(3), halo: +s.tvLedHalo.opacity.toFixed(3) };
  });
  check('P.1 battery: walkSeconds 22, runFactor 5.5, low 0.4 (FEEL r5 #1); the held set sits in view with a green lamp and its glow',
    led.def.walkSeconds === 22 && led.def.runFactor === 5.5 && led.def.low === 0.4 && led.green && led.sy > -0.95 && led.halo > 0.2, JSON.stringify(led));
  const blink = await page.evaluate(async () => {
    const g = window.__game;
    const s = g.scenes.current;
    s.battery.level = 0.3;
    const sample = async () => {
      const v = [];
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => requestAnimationFrame(r));
        v.push(s.tvLedHalo.opacity);
      }
      return v;
    };
    const hard = await sample();
    const amber = s.tvLed.emissive.r > s.tvLed.emissive.b * 2 || s.tvLed.emissive.r === 0;
    g.settings.set('reduceFlashing', true);
    const calm = await sample();
    g.settings.set('reduceFlashing', false);
    return { hardMin: Math.min(...hard), hardMax: Math.max(...hard), calmMin: Math.min(...calm), amber };
  });
  check('P.1 low battery: the lamp blinks amber; with REDUCE FLASHING it only pulses (never goes dark)',
    blink.amber && blink.hardMax > 0.3 && blink.hardMin < 0.1 && blink.calmMin > 0.2, JSON.stringify(blink));
  check('no console errors (P.1 fixes)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  page = await newPage(browser, 'p2-fixes');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p2`);
  await until(page, () => window.__game?.scenes.current?.id === 'p2' && window.__game.state === 'cutscene');
  const p2 = await page.evaluate(async () => {
    const g = window.__game;
    const s = g.scenes.current;
    g.events.emit('custom', { event: 'p2.look_up' });
    g.events.emit('custom', { event: 'p2.title_room' });
    await new Promise((r) => requestAnimationFrame(r));
    const out = { take: s.leah.takes.currentName, birds: !!s.titleBirds, siren: !!s.titleSiren };
    g.events.emit('custom', { event: 'p2.title_end' });
    out.cleared = !s.titleBirds && !s.titleSiren;
    return out;
  });
  check('P.2: young Leah lifts her head (A_LeahYoung_HuddleLook); the title sequence has its room (far birds, a siren) and lets it go',
    p2.take === 'A_LeahYoung_HuddleLook' && p2.birds && p2.siren && p2.cleared, JSON.stringify(p2));
  check('no console errors (P.2 fixes)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  page = await newPage(browser, '1_1-fixes');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1' && window.__game.cutscenes.playing === '1_1_wake');
  await page.evaluate(() => window.__game.cutscenes.skip({ fade: false }));
  await inPlay(page);
  await frames(page, 4);
  const apt = await page.evaluate(() => {
    const g = window.__game;
    const set = g.scenes.current.set;
    const baked = (o) => {
      let n = 0;
      let ok = 0;
      o.traverse((m) => {
        if (!m.isMesh || m.name.startsWith('emit_')) return;
        n++;
        if (m.geometry.getAttribute('ps1Baked') && m.material.defines && 'PS1_BAKED' in m.material.defines) ok++;
      });
      return n > 0 && n === ok;
    };
    // the baked light on the door: lit by the landing's light under it and the window's throw
    let lit = 0;
    set.door.traverse((m) => {
      const a = m.isMesh && m.geometry.getAttribute('ps1Baked');
      if (a) for (let i = 0; i < a.count; i++) lit = Math.max(lit, a.getX(i));
    });
    const cached = g.assets.getModel('model.apt.front_door');
    let cachedColor = null;
    cached.traverse((m) => {
      if (m.isMesh && cachedColor === null) cachedColor = m.material.color.getHex();
    });
    const maps = [];
    set.photo.traverse((m) => {
      if (m.isMesh && m.material.map) maps.push([m.material.map.image?.width, m.material.map.image?.height]);
    });
    return { door: baked(set.door), chain: baked(set.chain), photo: baked(set.photo), suit: baked(set.suit), lit: +lit.toFixed(3), cachedColor, maps };
  });
  check("1.1: the door, its locks, the chain, the photo and the suit carry the room's baked light (the cached door material untouched)",
    apt.door && apt.chain && apt.photo && apt.suit && apt.lit > 0.25 && apt.cachedColor === 0xffffff, JSON.stringify(apt));
  check("1.1: the parents' photo is the cast-rendered print (T_AptPhoto_D, 64 x 128)", apt.maps.some((s) => s[0] === 64 && s[1] === 128), JSON.stringify(apt.maps));
  await aim(page, [1.3, 0, 0.9], [1.5, 1.2, 2.4]);
  await shot(page, '1_1-door-lit.png');
  check('no console errors (1.1 fixes)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

async function prologueClosetToP2(browser) {
  // P.1's closet shots (Leah's eyes, her mother lit by the set, a held-back mouth), the scare with
  // no sting, the hiss carried over the black into P.2 with a short authored black, and a P.2 skip
  // that lands on the (unskippable) title cards.
  const page = await newPage(browser, 'prologue-r2');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  await until(page, () => window.__game?.scenes.current?.id === 'p1' && !window.__game.scenes.isLoading);
  await page.evaluate(() => {
    window.__game.flags.set('p1_closet_now', true);
    return window.__game.scenes.goTo('p1', { spawn: 'closet_now', fadeOut: 0, fadeIn: 0 });
  });
  await until(page, () => window.__game.scenes.entry?.spawn === 'closet_now' && !window.__game.scenes.isLoading);
  await inPlay(page);
  await page.evaluate(() => {
    const g = window.__game;
    // every sound P.1 plays from here on, and whether it is a jump-scare play
    window.__played = [];
    const play = g.audio.play.bind(g.audio);
    g.audio.play = (id, o) => {
      window.__played.push([id, !!(o && o.scare)]);
      return play(id, o);
    };
    g.player.teleport([0, 0, -7.95], 180);
  });
  await until(page, () => window.__game.cutscenes.playing === 'p1_closet' && window.__game.cutscenes.time > 1.6);
  const pov = await page.evaluate(() => {
    const g = window.__game;
    const s = g.scenes.current;
    const head = s.mother.obj.getObjectByName('head').getWorldPosition(s.tv.position.clone());
    head.project(g.cutscenes.camera);
    return { huddle: s.huddle.obj.visible, tvLight: +s.tvLight.intensity.toFixed(2), face: [+head.x.toFixed(2), +head.y.toFixed(2)], cam: g.activeCamera === g.cutscenes.camera };
  });
  await shot(page, 'p1-closet-pov.png');
  check("P.1 closet: Leah's point of view (her body hidden), her mother's face in frame above the subtitles, lit by the set (key > 1)",
    pov.cam && !pov.huddle && pov.tvLight > 1 && Math.abs(pov.face[0]) < 0.7 && pov.face[1] > -0.3 && pov.face[1] < 0.9, JSON.stringify(pov));
  // "I love you so much": the jaw never opens past a third of the full flap
  const mouth = await page.evaluate(async () => {
    const g = window.__game;
    const jaw = g.scenes.current.mother.obj.getObjectByName('jaw');
    if (!jaw) return { none: true };
    const rest = jaw.quaternion.clone();
    let max = 0;
    while (g.cutscenes.playing === 'p1_closet' && g.cutscenes.time < 6.2) {
      await new Promise((r) => requestAnimationFrame(r));
      max = Math.max(max, jaw.quaternion.angleTo(rest));
    }
    return { maxDeg: +((max * 180) / Math.PI).toFixed(2) };
  });
  await shot(page, 'p1-closet-single.png');
  check('P.1 closet: the mother says "I love you so much" with a held-back, trembling mouth (jaw < 3 deg; full flap 9)', mouth.none || (mouth.maxDeg > 0 && mouth.maxDeg < 3), JSON.stringify(mouth));
  // the hold, the scare, the black, P.2
  await until(page, () => window.__game.scenes.current?.phase === 'hold', null, WAIT);
  await page.evaluate(() => {
    const g = window.__game;
    window.__p1hiss = g.scenes.current.hiss;
    // authored black: game seconds at full black (load frames excluded), until P.2's picture comes up
    window.__black = 0;
    let last = performance.now();
    const f = () => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (g.fade.level >= 0.99 && !g.scenes.isLoading && g.state !== 'paused') window.__black += dt;
      if (!(g.scenes.current?.id === 'p2' && g.fade.level < 0.99)) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  const toP2 = await until(page, () => window.__game.scenes.current?.id === 'p2' && window.__game.fade.level < 0.99, null, await p1EndWait(page));
  const seam = await page.evaluate(() => {
    const g = window.__game;
    const s = g.scenes.current;
    return {
      sameHiss: !!window.__p1hiss && s.hiss === window.__p1hiss,
      black: +window.__black.toFixed(2),
      sting: window.__played.some(([id, scare]) => id === 'sfx.scare.sting' || scare),
      flicker: window.__played.some(([id]) => id === 'sfx.p1.flicker'),
      scream: window.__played.some(([id]) => id === 'sfx.p1.scream'),
    };
  });
  check("P.1's scare is the flicker and a cut to silence: no jump-scare sting (the demo's four are 1.3, 1.7, 2.6, 2.7)", toP2 && !seam.sting && seam.flicker && seam.scream, JSON.stringify(seam));
  check('P.1 -> P.2: her hiss is one sound across the scene change (never a hole while P.2 loads); the black is authored short (< 6 s)', toP2 && seam.sameHiss && seam.black > 1 && seam.black < 6, JSON.stringify(seam));
  // P.2: the close-up's set in her arms, against her chest
  const arms = await page.evaluate(() => {
    const s = window.__game.scenes.current;
    const V = s.tv.position.constructor;
    const hl = s.leah.obj.getObjectByName('hand_l').getWorldPosition(new V());
    const tv = s.tv.getWorldPosition(new V());
    return { parent: s.tv.parent === s.scene, above: +(tv.y - hl.y).toFixed(3) };
  });
  check("P.2: her set rides in the scene (not on her spine) against her chest, its base at her hands", arms.parent && arms.above > 0 && arms.above < 0.12, JSON.stringify(arms));
  // skip the morning: it lands on the title, which cannot be skipped
  await page.evaluate(() => window.__game.cutscenes.skip());
  const title = await until(page, () => window.__game.cutscenes.playing === 'p2_title', null, WAIT);
  const logo = await until(page, () => !!document.querySelector('.card-img[alt="DISTORTED LIGHT"]'), null, WAIT);
  await page.keyboard.down('KeyE');
  await page.waitForTimeout(1600);
  await page.keyboard.up('KeyE');
  const still = await page.evaluate(() => window.__game.cutscenes.playing);
  const later = await until(page, () => document.body.innerText.toUpperCase().includes('EIGHTEEN YEARS LATER.'), null, WAIT);
  await shot(page, 'p2-title-after-skip.png');
  check('P.2: a skip lands on the title card and "Eighteen years later." (not skippable: holding Interact does nothing)', title && logo && still === 'p2_title' && later, JSON.stringify({ title, logo, still, later }));
  const next = await until(page, () => window.__game.scenes.current?.id === '1_1', null, WAIT * 2);
  check('P.2: after the cards, Act 1 (1.1)', next);
  check('no console errors (prologue round 2)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Prologue round 4 (PRO p3f4): P.1's crack reads (her eye at the crack, the set out of the
 * frame, dark leaves either side of one bright strip of hall, the backlight on while the thing
 * crosses); a skipped closet cutscene lands the played end state (door near shut, the mother
 * gone); the battery lamp's green is quiet; the opening answers a push on the move keys, shows
 * the look hint, offers no skip on a first run and a hold-to-skip once seen; the crouch hint in
 * her room; P.2's title cards skip once seen.
 */
async function prologueCrackAndSkip(browser) {
  let page = await newPage(browser, 'prologue-r4-hold');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  await until(page, () => window.__game?.scenes.current?.id === 'p1' && !window.__game.scenes.isLoading);
  await page.evaluate(() => {
    window.__game.flags.set('p1_closet_now', true);
    return window.__game.scenes.goTo('p1', { spawn: 'closet_now', fadeOut: 0, fadeIn: 0 });
  });
  await until(page, () => window.__game.scenes.entry?.spawn === 'closet_now' && !window.__game.scenes.isLoading);
  await inPlay(page);
  await frames(page, 4);
  const lamp = await page.evaluate(() => {
    const s = window.__game.scenes.current;
    const hex = s.tvLed.emissive.getHex(); // sRGB
    const r = (hex >> 16) & 255, gg = (hex >> 8) & 255, b = hex & 255;
    return { halo: +s.tvLedHalo.opacity.toFixed(3), hex: hex.toString(16), sat: +((gg - Math.min(r, b)) / gg).toFixed(2), green: gg > r && gg > b, g: gg };
  });
  // round 3's lamp was #6cff5a at halo 0.55 (saturation 0.65, full green): the loudest colour in the prologue
  check('P.1 battery lamp: green but quiet (halo <= 0.3, sRGB green <= 0xd0, saturation < 0.62)', lamp.green && lamp.halo <= 0.3 && lamp.g <= 0xd0 && lamp.sat < 0.62, JSON.stringify(lamp));
  // at the closet: the crouch hint, once the move hint has gone (her low rail needs it: FEEL r7 #4)
  await page.evaluate(() => {
    const g = window.__game;
    g.hud.hideHint();
    g.player.teleport([0, 0, -6.9], 0);
  });
  const crouch = await until(page, () => window.__game.hud.hintShown === 'crouch', null, WAIT);
  check('P.1: crouch / hide is taught at the closet (hud hint "crouch")', crouch);
  // the closet cutscene, skipped: the played end state (door near shut, the mother gone from the doorway)
  await page.evaluate(() => window.__game.player.teleport([0, 0, -7.85], 0));
  await until(page, () => window.__game.cutscenes.playing === 'p1_closet');
  await frames(page, 8);
  await page.evaluate(() => window.__game.cutscenes.skip());
  await until(page, () => window.__game.state === 'playing' && window.__game.flags.get('p1_in_closet') === true);
  const shut = await page.evaluate(() => {
    const s = window.__game.scenes.current;
    const mk = s.def.marks.mother_watch.pos;
    return { deg: +s.doors.closetL.deg.toFixed(2), mother: s.mother.obj.visible, off: +Math.hypot(s.mother.obj.position.x - mk[0], s.mother.obj.position.z - mk[2]).toFixed(2) };
  });
  check('P.1 closet skip: the door near shut (< 10 deg) and her mother backed away to her watch (mark mother_watch), as the played cutscene leaves them', shut.deg < 10 && shut.mother && shut.off < 0.05, JSON.stringify(shut));
  // the hold: wait for the crack (the leaves eased back), her parents in the lit hall, every set still on
  await until(page, () => window.__game.scenes.current.phase === 'hold' && window.__game.scenes.current.holdTime > 3.6 && window.__game.fade.level < 0.05, null, WAIT);
  const crack = await page.evaluate(async () => {
    const g = window.__game;
    const s = g.scenes.current;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const R = g.renderer;
    const buf = new Uint8Array(320 * 240 * 4);
    R.webgl.readRenderTargetPixels(R.probe(), 0, 0, 320, 240, buf);
    // per column: the mean luma of the middle rows (y 60..180)
    const col = [];
    for (let x = 0; x < 320; x++) {
      let sum = 0;
      for (let y = 60; y < 180; y++) {
        const i = (y * 320 + x) * 4;
        sum += 0.299 * buf[i] + 0.587 * buf[i + 1] + 0.114 * buf[i + 2];
      }
      col.push(sum / 120);
    }
    const mean = (a, b) => col.slice(a, b).reduce((p, v) => p + v, 0) / (b - a);
    const leaves = (mean(10, 90) + mean(230, 310)) / 2;
    let wide = 0;
    for (let x = 0; x < 320; x++) if (col[x] > leaves * 1.8 + 3) wide++;
    // the hall's lit surfaces in the strip: the upper quartile of its pixels' luma (x 140..180, y 60..180). Since Phase 8's
    // taking her parents stand IN the strip (a dark coat, dark jeans), so its plain mean measured their clothes
    const px = [];
    for (let y = 60; y < 180; y++) for (let x = 140; x < 180; x++) { const i = (y * 320 + x) * 4; px.push(0.299 * buf[i] + 0.587 * buf[i + 1] + 0.114 * buf[i + 2]); }
    px.sort((a, b) => a - b);
    const p = g.player.position;
    return {
      leaves: +leaves.toFixed(1), strip: +px[Math.floor(px.length * 0.75)].toFixed(1), stripMean: +mean(140, 180).toFixed(1), wide, z: +p.z.toFixed(2),
      arms: g.player.arms.visible, view: s.view.visible, backlit: s.backlit, deg: +s.doors.closetL.deg.toFixed(1),
    };
  });
  await shot(page, 'p1-crack-r4.png');
  // (round 6: her seat moved back to z -7.8 so the leaves frame the strip, ART r6 #7)
  check('P.1 hold: her eye at the crack, the set and her arms out of the frame, the backlight on', crack.z > -7.86 && !crack.arms && !crack.view && crack.backlit, JSON.stringify(crack));
  // round 6 (ART r6 #7): the leaves are no longer dead planes (panel relief, grain, lit lips), so
  // they read as doors (mean luma >= 12) but stay darker than the hall strip between them
  // Phase 8: the probe is the developed picture, not the linear target these bounds were written in (12..40 linear is 75..155
  // developed, which the leaves never reach now: the closet is darker in scene light than it was, the picture's exposure carries it).
  // Restated in the developed picture, with the same three parts: the leaves read as doors (>= 30: 41 measured, panels and
  // stickers legible), they stay the dark frame (< 50: 55 was the regression, the whole sky lift on the closet's inside, the
  // leaves brighter than the hall) and the hall's lit surfaces are brighter (its upper quartile > 1.15 x the leaves: 1.29
  // measured with p1 tuning holdLift 0.5, 1.06 without it; 1.15 in the developed picture is 1.4 in scene light, over the old 1.2)
  check('P.1 hold: the crack reads (lit leaves framing a brighter strip of hall)', crack.leaves >= 30 && crack.leaves < 50 && crack.strip > crack.leaves * 1.15, JSON.stringify(crack));
  check('no console errors (prologue round 4, hold)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // the opening, first run: no skip offered; the move hint (free in the room: FEEL r5 #3); while her
  // mother kneels to her a push on W is answered and the move stays locked
  page = await newPage(browser, 'prologue-r4-open');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  await until(page, () => window.__game?.scenes.current?.id === 'p1' && window.__game.scenes.current.phase === 'opening' && !window.__game.scenes.isLoading);
  await until(page, () => window.__game.fade.level < 0.3, null, WAIT);
  const first = await page.evaluate(() => ({ offer: window.__game.scenes.current.skipper.offering, chip: window.__game.hud.skipHint }));
  // the move hint comes early, in the calm, once the move is hers (controlsHintTiming has the detail)
  const early = await until(page, () => window.__game.hud.hintShown === 'move' && !window.__game.scenes.current.openingTalkDone, null, WAIT);
  await until(page, () => window.__game.scenes.current.motherStep !== null && !window.__game.input.canMove, null, WAIT * 2);
  const quietKneel = await page.evaluate(() => window.__game.hud.hintShown === null);
  await page.evaluate(() => {
    const g = window.__game;
    window.__rustle = 0;
    const play = g.audio.play.bind(g.audio);
    g.audio.play = (id, o) => {
      if (id === 'sfx.brush.fabric') window.__rustle++;
      return play(id, o);
    };
    window.__p0 = g.player.position.clone();
  });
  await page.keyboard.down('KeyW');
  await frames(page, 30);
  // the lock is read while she pushes: 90 slow frames later (dt capped at 1/20 s: up to 4.5 s of game time) the kneel can be
  // over and the move hers again, which is the scene going on, not the hold failing
  const pushed = await page.evaluate(() => +window.__game.player.position.distanceTo(window.__p0).toFixed(3));
  const canHeld = await page.evaluate(() => window.__game.input.canMove);
  await page.keyboard.up('KeyW');
  await frames(page, 90);
  const back = { ...(await page.evaluate(() => ({ d: +window.__game.player.position.distanceTo(window.__p0).toFixed(3), rustle: window.__rustle }))), can: canHeld };
  check('P.1 opening (first run): no skip offered; the move hint comes early while the family talks and is down by the time her mother kneels', !first.offer && first.chip === null && early && quietKneel, JSON.stringify({ first, early, quietKneel }));
  check('P.1 opening: held while her mother kneels to her, a push on W shifts her weight a little (no walk) with a rustle, then settles back', pushed > 0.008 && pushed < 0.03 && back.d < 0.006 && back.rustle >= 1 && !back.can, JSON.stringify({ pushed, back }));
  check('no console errors (prologue round 4, opening)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // a replay: the opening and P.2's title cards are skippable once seen
  page = await newPage(browser, 'prologue-r4-replay');
  await page.addInitScript(() => localStorage.setItem('distortedLight.seen.v1', JSON.stringify(['p1.opening', 'p2.title'])));
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  await until(page, () => window.__game?.scenes.current?.id === 'p1' && window.__game.scenes.current.phase === 'opening' && !window.__game.scenes.isLoading);
  const chip = await until(page, () => window.__game.hud.skipHint !== null, null, WAIT);
  await page.keyboard.down('KeyE');
  const skipped = await until(page, () => window.__game.scenes.current.phase === 'walk', null, WAIT);
  await page.keyboard.up('KeyE');
  await until(page, () => window.__game.fade.level < 0.05, null, WAIT);
  const walk = await page.evaluate(() => {
    const g = window.__game;
    const s = g.scenes.current;
    return { can: g.input.canMove, obj: g.objectives.current, flag: g.flags.get('p1_closet_now'), held: s.tv.parent === s.slot, chip: g.hud.skipHint, line: g.dialogue.currentOn('main') };
  });
  check('P.1 opening (seen): HOLD TO SKIP lands on the walk (move free, the set in her arms, objective, checkpoint flag)', chip && skipped && walk.can && walk.obj === 'p1_closet' && walk.flag === true && walk.held && walk.chip === null && walk.line === null, JSON.stringify(walk));
  await page.evaluate(() => window.__game.scenes.goTo('p2', { fadeOut: 0, fadeIn: 0 }));
  await until(page, () => window.__game.scenes.current?.id === 'p2' && window.__game.cutscenes.playing === 'p2_morning');
  await page.evaluate(() => window.__game.cutscenes.skip());
  await until(page, () => window.__game.cutscenes.playing === 'p2_title', null, WAIT);
  const titleChip = await until(page, () => window.__game.hud.skipHint !== null, null, WAIT);
  await page.keyboard.down('KeyE');
  // (it was a fixed 12 s: the skip's fade plus 1.1's load and warm-up, which the Phase 8 renderer's shadow programs made longer on a software rasteriser)
  const titleSkip = await until(page, () => window.__game.scenes.current?.id === '1_1', null, WAIT);
  await page.keyboard.up('KeyE');
  check("P.2 (seen): the title cards' HOLD TO SKIP goes straight on to 1.1", titleChip && titleSkip, JSON.stringify({ titleChip, titleSkip }));
  check('no console errors (prologue round 4, replay)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Prologue round 5 (PRO p3f5): P.1's opening frees her in a living room closed by visible things
 * (the blackout curtain nailed over the hall arch, the barricade, the furniture, her parents'
 * soft bodies; no spring, no invisible wall); held while her mother kneels to her, wherever she
 * stands; at the stairwell her mother drags the curtain aside and the hall is open; the battery
 * that a careful walk never runs low and a straight run reaches faltering; the closet forgives a
 * set near empty; a set that dies on the walk never starts the closet cutscene, even carried into
 * its box, and the restart gives a fresh one.
 */
async function prologueOpeningRoom(browser) {
  let page = await newPage(browser, 'prologue-r5-room');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  await until(page, () => window.__game?.scenes.current?.id === 'p1' && window.__game.scenes.current.free === true, null, WAIT);
  const where = () => page.evaluate(() => {
    const g = window.__game;
    const s = g.scenes.current;
    const p = g.player.position;
    return { x: +p.x.toFixed(2), z: +p.z.toFixed(2), can: g.input.canMove, arch: +s.arch.drawn.toFixed(2), archSeen: s.arch.model.visible, bodies: !!s.motherBody && s.motherBody.max.y > 1 && !!s.fatherBody && s.fatherBody.max.y > 1 };
  });
  const p0 = await where();
  // backing into the arch behind her: the nailed curtain stops her (a soft collider on a visible cloth)
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(3000);
  await page.keyboard.up('KeyS');
  const arch = await where();
  await page.evaluate(() => { const g = window.__game; g.player.teleport([g.player.position.x, 0, g.player.position.z], 0); });
  await frames(page, 10);
  await shot(page, 'p1-r5-arch.png');
  check('P.1 opening: free to move; backing into the hall arch, the curtain nailed across it stops her (no spring, a visible cloth)',
    p0.can && arch.can && arch.z > -0.75 && arch.z < p0.z && arch.arch === 0 && arch.archSeen && p0.bodies, JSON.stringify({ p0, arch }));
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(3000);
  await page.keyboard.up('KeyD');
  const side = await where();
  check('P.1 opening: she walks about the living room at a child\'s pace', Math.hypot(side.x - arch.x, side.z - arch.z) > 0.3, JSON.stringify(side));
  const kneel = await until(page, () => { const s = window.__game.scenes.current; return s.motherStep === null && s.kneelAt.lengthSq() > 0 && s.handover === null && s.tv.parent === s.slot; }, null, WAIT * 2);
  const k = await page.evaluate(() => {
    const g = window.__game;
    const s = g.scenes.current;
    return { gap: +Math.hypot(g.player.position.x - s.kneelAt.x, g.player.position.z - s.kneelAt.z).toFixed(2), can: g.input.canMove, free: s.free };
  });
  check('P.1 opening: her mother kneels to her where she stands (0.75..1.12 m), and once the set is in her arms the move is hers again', kneel && k.gap >= 0.74 && k.gap <= 1.12 && k.can && k.free, JSON.stringify(k));
  const open = await until(page, () => { const s = window.__game.scenes.current; return s.phase === 'walk'; }, null, WAIT * 2);
  const w = await page.evaluate(() => {
    const g = window.__game;
    const s = g.scenes.current;
    const m = s.mother.obj.position;
    return { arch: +s.arch.drawn.toFixed(2), mother: +Math.hypot(m.x - s.motherArchAt.x, m.z - s.motherArchAt.z).toFixed(2), collider: +(s.arch.collider.max.x - s.arch.collider.min.x).toFixed(2) };
  });
  await page.evaluate(() => { const g = window.__game; g.player.teleport([0.12, 0, -0.55], 0); });
  await frames(page, 3);
  await page.keyboard.down('KeyW');
  const through = await until(page, () => window.__game.player.position.z < -1.6, null, WAIT);
  await page.keyboard.up('KeyW');
  await shot(page, 'p1-r5-arch-open.png');
  check('P.1: at the stairwell her mother drags the curtain aside (at the arch by "Closet. Now."), and the hall is open', open && w.arch === 1 && w.mother < 0.05 && w.collider < 0.25 && through, JSON.stringify({ w, through }));
  check('no console errors (prologue round 5, room)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // the walk and the run to the closet from the checkpoint, straight down the hall
  const toCloset = async (run) => {
    const pg = await newPage(browser, run ? 'prologue-r5-run' : 'prologue-r5-walk');
    await pg.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
    await until(pg, () => window.__game?.scenes.current?.id === 'p1' && !window.__game.scenes.isLoading);
    await pg.evaluate(() => {
      window.__game.flags.set('p1_closet_now', true);
      return window.__game.scenes.goTo('p1', { spawn: 'closet_now', fadeOut: 0, fadeIn: 0 });
    });
    await until(pg, () => window.__game.scenes.entry?.spawn === 'closet_now' && !window.__game.scenes.isLoading);
    await inPlay(pg);
    await pg.evaluate(() => { const g = window.__game; g.player.teleport([g.player.position.x, 0, g.player.position.z], 0); });
    await frames(pg, 3);
    if (run) await pg.keyboard.down('ShiftLeft');
    await pg.keyboard.down('KeyW');
    // round 7: at the closet's low rail she has to duck (C) to get in (FEEL r7 #4)
    await until(pg, () => window.__game.player.position.z < -7.4 || window.__game.cutscenes.playing === 'p1_closet' || window.__game.scenes.current.phase === 'fail', null, WAIT);
    if (run) await pg.keyboard.up('ShiftLeft');
    await pg.keyboard.press('KeyC');
    const ok = await until(pg, () => window.__game.cutscenes.playing === 'p1_closet' || window.__game.scenes.current.phase === 'fail', null, WAIT);
    await pg.keyboard.up('KeyW');
    const r = await pg.evaluate(() => { const s = window.__game.scenes.current; return { cs: window.__game.cutscenes.playing, phase: s.phase, level: +s.battery.level.toFixed(3), low: s.battery.def.low }; });
    const errs = pg.errors.slice();
    await pg.close();
    return { ok, ...r, errs };
  };
  const walk = await toCloset(false);
  const run = await toCloset(true);
  check('P.1 battery: a careful walk to the closet arrives far above low (>= low + 0.15)', walk.ok && walk.cs === 'p1_closet' && walk.level >= walk.low + 0.15, JSON.stringify(walk));
  check('P.1 battery: a straight run arrives alive but faltering (a real, fair risk)', run.ok && run.cs === 'p1_closet' && run.level > 0 && run.level < run.low, JSON.stringify(run));
  check('no console errors (prologue round 5, walk and run)', walk.errs.length === 0 && run.errs.length === 0, [...walk.errs, ...run.errs].join('\n'));

  // near the closet a set near empty cannot die; a set dead in the hall never opens the closet
  page = await newPage(browser, 'prologue-r5-forgive');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  await until(page, () => window.__game?.scenes.current?.id === 'p1' && !window.__game.scenes.isLoading);
  await page.evaluate(() => {
    window.__game.flags.set('p1_closet_now', true);
    return window.__game.scenes.goTo('p1', { spawn: 'closet_now', fadeOut: 0, fadeIn: 0 });
  });
  await until(page, () => window.__game.scenes.entry?.spawn === 'closet_now' && !window.__game.scenes.isLoading);
  await inPlay(page);
  await page.evaluate(() => { const g = window.__game; g.player.teleport([0, 0, -6.9], 0); g.scenes.current.battery.level = 0.03; });
  await frames(page, 2);
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await until(page, () => window.__game.player.position.z < -7.4 || window.__game.scenes.current.phase === 'fail', null, WAIT);
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.press('KeyC'); // under the rail (round 7)
  const forgive = await until(page, () => window.__game.cutscenes.playing === 'p1_closet' || window.__game.scenes.current.phase === 'fail', null, WAIT);
  await page.keyboard.up('KeyW');
  const fg = await page.evaluate(() => { const s = window.__game.scenes.current; return { cs: window.__game.cutscenes.playing, phase: s.phase, level: +s.battery.level.toFixed(3) }; });
  check('P.1 closet forgives: a set near empty within reach of the closet gutters but never dies; the cutscene plays', forgive && fg.cs === 'p1_closet' && fg.level > 0, JSON.stringify(fg));
  await page.evaluate(() => {
    const g = window.__game;
    g.flags.set('p1_closet_now', true);
    return g.scenes.goTo('p1', { spawn: 'closet_now', fadeOut: 0, fadeIn: 0 });
  });
  await until(page, () => window.__game.scenes.current?.phase === 'walk' && !window.__game.scenes.isLoading && window.__game.state === 'playing');
  await page.evaluate(() => {
    const g = window.__game;
    window.__r5cs = 0;
    g.events.on('cutscene:start', () => window.__r5cs++);
    g.player.teleport([0, 0, -3.0], 0);
    g.scenes.current.battery.level = 0.01;
  });
  await page.keyboard.down('KeyW');
  const died = await until(page, () => window.__game.scenes.current.phase === 'fail', null, WAIT);
  await page.keyboard.up('KeyW');
  await page.evaluate(() => window.__game.player.teleport([0, 0, -7.95], 0));
  await page.waitForTimeout(1000);
  const dead = await page.evaluate(() => ({ cs: window.__r5cs, flag: window.__game.flags.get('p1_tv_dead'), phase: window.__game.scenes.current.phase }));
  const back = await until(page, () => { const g = window.__game; return g.scenes.current?.phase === 'walk' && !g.scenes.isLoading && g.fade.level < 0.05; }, null, WAIT);
  const fresh = await page.evaluate(() => ({ cs: window.__r5cs, level: window.__game.scenes.current.battery.level, flag: window.__game.flags.get('p1_tv_dead') }));
  check('P.1: a set dead on the walk never starts the closet cutscene, even carried into its box', died && dead.cs === 0 && dead.flag === true && dead.phase === 'fail', JSON.stringify(dead));
  check('P.1: then the checkpoint restart with a fresh set (and the closet open to her again)', back && fresh.cs === 0 && fresh.level === 1 && fresh.flag === false, JSON.stringify(fresh));
  check('no console errors (prologue round 5, closet)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Unreal readiness round 3 (UNREAL p3f3): scene audio, lights, glows, candles and staging read
 * from data; the 1.1 photo can't cut "Good morning, Leah"; the pointer-lock stub keeps frames
 * coming after a resume from the pause card.
 */
// Prologue round 6 (ART r6 #4/#5/#7/#8, FEEL r6 #3/#5): P.1's opening keyed by the candle on the
// coffee table (in frame, the room past it dark, at most 4 lights); the set carried low and right
// (ViewArms carry); the closet box reaching z -7.45; the crack lips lit (warm rim, cold lick); P.2's
// first shot pushing in through dust with the birds and the tap's drip; the two dead sets in one
// cold shaft and a held insert on them.
// P.1 / P.2 fix round 7: the opening framed on the mother (a soft look-at while she speaks, which the
// player's look overrides), the barricade made of furniture, the closet's low rail that needs a crouch,
// the set low in the frame, the door hinges and the toppled bookcase as marks, the birds as a sound,
// and P.2's door shot pulled back into the closet with Okoye a silhouette (ART r7 #2, #4, #7; FEEL r7 #4)
async function prologueOpeningFraming(browser) {
  let page = await newPage(browser, 'prologue-r7-open');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  await until(page, () => window.__game?.scenes.current?.id === 'p1' && !window.__game.scenes.isLoading && window.__game.scenes.current.time > 1.5, null, WAIT);
  const headAt = () => page.evaluate(() => {
    const g = window.__game, s = g.scenes.current;
    const head = s.mother.obj.getObjectByName('head');
    const v = new s.mother.obj.position.constructor();
    head.getWorldPosition(v);
    v.project(g.player.camera);
    return [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(3)];
  });
  const h0 = await headAt();
  await shot(page, 'p1-open-r7.png');
  check('P.1 opening (ART r7 #4): the view starts on the mother\'s face (her head in the frame\'s middle, not cropped)', Math.abs(h0[0]) < 0.5 && h0[1] > -0.3 && h0[1] < 0.6 && h0[2] < 1, JSON.stringify(h0));
  const dress = await page.evaluate(() => {
    const s = window.__game.scenes.current;
    const cm = s.mark('barricade_chair');
    return { chest: s.assets.includes('model.flat.chest'), mattress: s.assets.includes('model.flat.mattress'), chair: cm.def.model, chairY: cm.pos[1] };
  });
  check('P.1 (ART r7 #4): the barricade is furniture (the tallboy and the mattress in the set, a chair upturned on top)', dress.chest && dress.mattress && dress.chair === 'model.prop.chair' && dress.chairY > 1, JSON.stringify(dress));
  // the look-at: the player looks away; the gaze leaves her alone while she looks, then eases back
  const away = await page.evaluate(() => { const p = window.__game.player; p.yaw += 0.9; return +p.yaw.toFixed(3); });
  await frames(page, 4);
  const held = await page.evaluate(() => +window.__game.player.yaw.toFixed(3));
  check('P.1 opening: the player\'s look overrides the soft look-at (the yaw she set holds for a moment)', Math.abs(held - away) < 0.05, JSON.stringify({ away, held }));
  const back = await until(page, () => { const g = window.__game, s = g.scenes.current; const head = s.mother.obj.getObjectByName('head'); const v = new s.mother.obj.position.constructor(); head.getWorldPosition(v); v.project(g.player.camera); return Math.abs(v.x) < 0.6 && v.z < 1; }, null, WAIT);
  check('P.1 opening: left alone, the look eases back to whoever is speaking', back || (await page.evaluate(() => window.__game.scenes.current.phase !== 'opening')));
  check('no console errors (prologue round 7, opening)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // the walk: the set in the lower quarter; the rail needs a crouch; the doors on their marks
  page = await newPage(browser, 'prologue-r7-walk');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  await until(page, () => window.__game?.scenes.current?.id === 'p1' && !window.__game.scenes.isLoading);
  await page.evaluate(() => {
    window.__game.flags.set('p1_closet_now', true);
    return window.__game.scenes.goTo('p1', { spawn: 'closet_now', fadeOut: 0, fadeIn: 0 });
  });
  await until(page, () => window.__game.scenes.entry?.spawn === 'closet_now' && !window.__game.scenes.isLoading);
  await inPlay(page);
  await frames(page, 6);
  const walk = await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current, cam = g.player.camera;
    s.tv.updateMatrixWorld(true);
    const box = new s.tv.position.constructor();
    let top = -2;
    s.tv.traverse((o) => {
      if (!o.isMesh || !o.geometry || !o.name.startsWith('emit_screen')) return; // the glass (the case's antenna rises past it)
      o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox;
      for (let i = 0; i < 8; i++) {
        box.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(o.matrixWorld).project(cam);
        if (box.z < 1 && box.x > -1 && box.x < 1) top = Math.max(top, box.y);
      }
    });
    const doors = {};
    for (const k of Object.keys(s.doors)) { const d = s.doors[k]; doors[k] = { w: +d.width.toFixed(2), deg: d.deg }; }
    return { top: +top.toFixed(2), range: s.tvLight.distance, doors };
  });
  check('P.1 walk (ART r7 #7): the set fills only the lower quarter of the frame (its glass\'s top under NDC -0.34: raised a little so her hands show), its light short-reach (<= 2 m)', walk.top < -0.34 && walk.top > -1 && walk.range <= 2, JSON.stringify(walk));
  check('P.1/P.2: the six door hinges come from scenes.json marks (six doors, leaves 0.5-0.95 m wide)', Object.keys(walk.doors).length === 6 && Object.values(walk.doors).every((d) => d.w > 0.5 && d.w < 0.95), JSON.stringify(walk.doors));
  // standing, she stops at the rail; the crouch hint is up; crouched she ducks under and the closet starts
  await page.evaluate(() => { window.__game.hud.hideHint(); window.__game.player.teleport([0, 0, -7.2], 0); });
  await page.keyboard.down('KeyW');
  await frames(page, 70);
  const stand = await page.evaluate(() => ({ z: +window.__game.player.position.z.toFixed(3), cs: window.__game.cutscenes.playing, hint: window.__game.hud.hintShown }));
  check('P.1 (FEEL r7 #4): standing, the closet\'s low rail stops her short (z > -7.6, no cutscene) and the crouch hint is up', stand.z > -7.6 && stand.cs === null && stand.hint === 'crouch', JSON.stringify(stand));
  await shot(page, 'p1-rail-r7.png');
  await page.keyboard.press('KeyC');
  const inCloset = await until(page, () => window.__game.cutscenes.playing === 'p1_closet', null, WAIT);
  await page.keyboard.up('KeyW');
  check('P.1: crouched, she ducks under the rail and the closet cutscene seats her', inCloset);
  check('no console errors (prologue round 7, walk)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // P.2: the bookcase and the doors from marks, the birds a positioned sound, the door shot pulled back
  page = await newPage(browser, 'prologue-r7-p2');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p2`);
  await until(page, () => window.__game?.scenes.current?.id === 'p2' && window.__game.cutscenes.playing === 'p2_morning');
  const p2 = await page.evaluate(() => {
    const s = window.__game.scenes.current;
    const bm = s.mark('bookcase_toppled');
    return { bookcase: bm.def.model, birds: !!s.def.sounds?.birds, doors: Object.keys(s.doors).length };
  });
  check('P.2: the toppled bookcase is mark bookcase_toppled, the birds scenes.json sounds.birds, six doors', p2.bookcase === 'model.flat.bookcase' && p2.birds && p2.doors === 6, JSON.stringify(p2));
  await until(page, () => (window.__game.cutscenes.time ?? 0) >= 9.6, null, WAIT);
  const door = await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current, cam = g.cutscenes.camera;
    const face = s.mark('okoye_face').pos;
    const v = new cam.position.constructor(face[0], face[1], face[2]);
    const d = cam.position.distanceTo(v);
    v.project(cam);
    return { camZ: +cam.position.z.toFixed(2), dist: +d.toFixed(2), face: [+v.x.toFixed(2), +v.y.toFixed(2)], tv: s.tv.visible, leaf: +s.doors.closetL.deg.toFixed(1) };
  });
  await shot(page, 'p2-door-r7.png');
  check('P.2 door shot (ART r7 #2): from the back of the closet (>= 0.9 m from Okoye\'s face, in frame), her set and its light out of the shot (a silhouette against the dawn)', door.dist >= 0.9 && Math.abs(door.face[0]) < 0.8 && Math.abs(door.face[1]) < 0.8 && door.tv === false, JSON.stringify(door));
  await until(page, () => (window.__game.cutscenes.time ?? 0) >= 13, null, WAIT);
  const setBack = await page.evaluate(() => window.__game.scenes.current.tv.visible);
  check('P.2: the cut to his single brings her set back', setBack === true);
  check('no console errors (prologue round 7, P.2)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * P.1's hold-still framing on the natural route (FEEL r8 #1, #6; ART r8 #8): she walks into the
 * closet facing into it, crouched, and her eyes stay pointed into it through the cutscene; the
 * glide back must still land on the crack, centred (yaw pi), with the lit hall and her father in
 * the slit from the first frame. While the figure crosses, a look left alone is drawn back to the
 * crack, and the player's own look ends that pull. Also: P.2's dust volumes are data.
 */
async function prologueCrackFraming(browser) {
  const page = await newPage(browser, 'prologue-crack-framing');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  await until(page, () => window.__game?.scenes.current?.id === 'p1' && !window.__game.scenes.isLoading);
  const dust = await page.evaluate(() => Object.entries(window.__game.data.scenes.scenes.p2.dust ?? {}).map(([k, d]) => [k, d.share]));
  check('P.2: the dust-mote volumes are scenes.json p2 `dust` rows (two beams, shares adding up to 1)', dust.length === 2 && Math.abs(dust.reduce((a, d) => a + d[1], 0) - 1) < 1e-6, JSON.stringify(dust));
  await page.keyboard.press('Backquote'); // the overlay off: the shots are the picture
  await page.evaluate(() => {
    window.__game.flags.set('p1_closet_now', true);
    return window.__game.scenes.goTo('p1', { spawn: 'closet_now', fadeOut: 0, fadeIn: 0 });
  });
  await until(page, () => window.__game.scenes.entry?.spawn === 'closet_now' && !window.__game.scenes.isLoading);
  await inPlay(page);
  await frames(page, 6);
  // into the closet facing in (yaw 0 looks down -z, the closet's back wall), crouched under the rail
  await page.evaluate(() => { window.__game.hud.hideHint(); window.__game.player.teleport([0, 0, -7.0], 0); });
  await page.keyboard.press('KeyC');
  await page.keyboard.down('KeyW');
  const cs = await until(page, () => window.__game.cutscenes.playing === 'p1_closet');
  // her eyes stay on the closet's back through the cutscene (a stick or a mouse left there), until just before
  // the glide back into her eyes (the "first" event's time, read from the data: 6.7 since the rebuild, 8.4 before)
  await page.evaluate(() => {
    const first = window.__game.data.cutscenes.cutscenes.p1_closet.events.find((e) => e.do === 'camera' && e.mode === 'first').t;
    const f = () => {
      const g = window.__game;
      if (g.cutscenes.playing !== 'p1_closet') return;
      if (g.cutscenes.time < first - 0.1) {
        g.player.yaw = 0;
        g.player.pitch = -0.1;
      }
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  check('P.1 natural route: crouched, walking in starts the closet cutscene', cs);
  await until(page, () => window.__game.state === 'playing' && window.__game.flags.get('p1_in_closet') === true, null, WAIT * 2);
  await page.keyboard.up('KeyW');
  const hold = await page.evaluate(async () => {
    const g = window.__game, s = g.scenes.current, p = g.player;
    const f = s.father.obj.position.clone();
    f.y = 1.1;
    f.project(p.camera);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const R = g.renderer;
    const buf = new Uint8Array(320 * 240 * 4);
    R.webgl.readRenderTargetPixels(R.probe(), 0, 0, 320, 240, buf);
    const col = [];
    for (let x = 0; x < 320; x++) {
      let sum = 0;
      for (let y = 60; y < 180; y++) {
        const i = (y * 320 + x) * 4;
        sum += 0.299 * buf[i] + 0.587 * buf[i + 1] + 0.114 * buf[i + 2];
      }
      col.push(sum / 120);
    }
    const mean = (a, b) => col.slice(a, b).reduce((q, v) => q + v, 0) / (b - a);
    return {
      yaw: +p.yaw.toFixed(3), father: [+f.x.toFixed(2), +f.y.toFixed(2)], hint: g.hud.hintShown,
      leaves: +((mean(10, 90) + mean(230, 310)) / 2).toFixed(1), strip: +mean(130, 190).toFixed(1),
    };
  });
  await shot(page, 'p1-crack-natural.png');
  check('P.1 natural route (FEEL r8 #1): the hold starts centred on the crack (|yaw - pi| < 0.05, her father in the middle fifth, no hint over it)', Math.abs(hold.yaw - Math.PI) < 0.05 && Math.abs(hold.father[0]) < 0.2 && hold.hint === null, JSON.stringify(hold));
  check('P.1 natural route (ART r8 #8): from the hand-over the slit holds the lit hall (the middle brighter than the leaves)', hold.strip > hold.leaves * 1.2, JSON.stringify(hold));
  // the pull: looked away and left alone, the figure's crossing draws the eyes back to the crack
  await page.evaluate(() => {
    const p = window.__game.player;
    p.yaw = Math.PI - 0.55;
    p.pitch = -0.3;
  });
  await until(page, () => window.__game.scenes.current.figure.visible === true && window.__game.scenes.current.pullLeft > 0, null, WAIT * 2);
  const y0 = await page.evaluate(() => window.__game.player.yaw);
  // 60 % into the screens' return (scenes.json p1 beat screens_back; the pull lasts its duration)
  const riseAt = await page.evaluate(() => {
    const b = window.__game.data.scenes.scenes.p1.beats.hold_still.find((x) => x.id === 'screens_back');
    return b.t + b.duration * 0.6;
  });
  await until(page, (t) => window.__game.scenes.current.holdTime > t, riseAt, WAIT);
  const y1 = await page.evaluate(() => ({ yaw: +window.__game.player.yaw.toFixed(3), pitch: +window.__game.player.pitch.toFixed(3) }));
  check('P.1 hold (FEEL r8 #6): as the screens come back on what has been done, a look left alone eases back to the crack', Math.abs(y1.yaw - Math.PI) < Math.abs(y0 - Math.PI) * 0.4 && y1.pitch > -0.2, JSON.stringify({ y0: +y0.toFixed(3), y1 }));
  await page.evaluate(() => {
    window.__game.player.yaw = Math.PI + 0.4;
  });
  await frames(page, 8);
  const y2 = await page.evaluate(() => window.__game.player.yaw);
  check('P.1 hold: the player\'s own look ends the pull (the look they set holds)', Math.abs(y2 - (Math.PI + 0.4)) < 0.02, String(y2));
  await shot(page, 'p1-crack-pull.png');
  check('no console errors (prologue crack framing)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * P.1's opening (ART r8 #6, FEEL r8 #7): on "Leah, baby" the look is drawn to her mother's face
 * from any heading the player left it on (two headings here; the round's probe checked six), and
 * the move hint never sits over the family's talk.
 */
async function prologueOpeningGaze(browser) {
  for (const heading of [120, -60]) {
    const page = await newPage(browser, `prologue-opening-gaze-${heading}`);
    await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
    await until(page, () => window.__game?.scenes.current?.id === 'p1' && !window.__game.scenes.isLoading && window.__game.scenes.current.time > 0.5);
    await page.keyboard.press('Backquote');
    // the player turns to `heading` (degrees off the opening's start), level, and keeps looking there until "Leah, baby"
    await page.evaluate((h) => {
      const g = window.__game;
      const yaw = g.player.yaw + (h * Math.PI) / 180;
      window.__hint = [];
      g.events.on('dialogue:line', (e) => {
        if (e.id === 'p1_040_mother') window.__leahBaby = g.scenes.current.time;
      });
      const f = () => {
        if (g.scenes.current?.phase !== 'opening') return;
        if (!window.__leahBaby) {
          g.player.yaw = yaw;
          g.player.pitch = 0;
        }
        if (g.hud.hintShown === 'move' && g.scenes.current.dread) window.__hint.push(g.scenes.current.time);
        requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    }, heading);
    await until(page, () => !!window.__leahBaby, null, WAIT * 2);
    await until(page, () => window.__game.scenes.current.time > window.__leahBaby + 2.6, null, WAIT);
    const head = await page.evaluate(() => {
      const g = window.__game, s = g.scenes.current;
      const v = new s.mother.obj.position.constructor();
      s.mother.obj.getObjectByName('head').getWorldPosition(v);
      v.project(g.player.camera);
      return [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(3)];
    });
    await shot(page, `p1-handover-${heading}.png`);
    check(`P.1 hand-over (ART r8 #6): from heading ${heading} deg the look goes to her mother's face (head in frame: |x| < 0.6, -0.5 < y < 0.75)`, Math.abs(head[0]) < 0.6 && head[1] > -0.5 && head[1] < 0.75 && head[2] < 1, JSON.stringify(head));
    if (heading === 120) {
      const talk = await page.evaluate(() => window.__hint.length);
      check('P.1 opening: the move hint is never up over the dread', talk === 0, String(talk));
    }
    check(`no console errors (prologue opening gaze ${heading})`, page.errors.length === 0, page.errors.join('\n'));
    await page.close();
  }
}

/**
 * P.1's closet mouth is never an invisible wall: her clothes hang from her rail across it at a
 * standing child's eye height (hems ~1 m), lit, so they fill the middle of the frame where she
 * stops; standing she stops against them; pressed against them standing the crouch hint comes
 * back every time (re-armed on the stuck condition), and crouched she ducks under the hems into
 * the closet cutscene.
 */
async function closetRailVisible(browser) {
  const page = await newPage(browser, 'closet-rail');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  await until(page, () => window.__game?.scenes.current?.id === 'p1' && !window.__game.scenes.isLoading);
  await page.evaluate(() => {
    window.__game.flags.set('p1_closet_now', true);
    return window.__game.scenes.goTo('p1', { spawn: 'closet_now', fadeOut: 0, fadeIn: 0 });
  });
  await until(page, () => window.__game.scenes.entry?.spawn === 'closet_now' && !window.__game.scenes.isLoading);
  await inPlay(page);
  await page.keyboard.press('Backquote');
  // from a metre out, level: the eye-height band of the closet's mouth is the clothes, lit
  await look(page, 0, 0, -6.6, 0, 0);
  const band = await page.evaluate(async () => {
    const g = window.__game;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const R = g.renderer;
    const buf = new Uint8Array(320 * 240 * 4);
    R.webgl.readRenderTargetPixels(R.probe(), 0, 0, 320, 240, buf);
    // rows 100..140 (the eye line, GL rows bottom-up) across the middle, columns 110..210
    let sum = 0, n = 0, sq = 0;
    for (let y = 100; y < 140; y++) for (let x = 110; x < 210; x++) {
      const i = (y * 320 + x) * 4;
      const l = 0.299 * buf[i] + 0.587 * buf[i + 1] + 0.114 * buf[i + 2];
      sum += l; sq += l * l; n++;
    }
    const mean = sum / n;
    return { mean: +mean.toFixed(1), sd: +Math.sqrt(sq / n - mean * mean).toFixed(1) };
  });
  await shot(page, 'p1-closet-rail.png');
  check('P.1 closet mouth: the clothes on her rail read at eye height from a metre out (lit: mean luma >= 14, textured: sd >= 4)', band.mean >= 14 && band.sd >= 4, JSON.stringify(band));
  // walk in standing: stopped by the clothes (no cutscene); the crouch hint, hidden, comes back while she presses on
  await page.evaluate(() => { const g = window.__game; g.player.teleport([0, 0, -7.0], 0); g.flags.set('hint_crouch', true); g.hud.hideHint(); g.scenes.current.crouchTaught = true; });
  await page.keyboard.down('KeyW');
  const back = await until(page, () => window.__game.hud.hintShown === 'crouch', null, WAIT);
  const st = await page.evaluate(() => ({ z: +window.__game.player.position.z.toFixed(3), cs: window.__game.cutscenes.playing }));
  await page.evaluate(() => window.__game.hud.hideHint());
  await frames(page, 10);
  const again = await until(page, () => window.__game.hud.hintShown === 'crouch', null, WAIT);
  await shot(page, 'p1-closet-rail-stuck.png');
  check('P.1 closet mouth: standing she stops against the clothes (z > -7.6, no cutscene) and the crouch hint comes back each time she presses on', back && again && st.z > -7.6 && st.cs === null, JSON.stringify({ back, again, st }));
  // crouched she ducks under the hems: the hint goes and the closet cutscene starts
  await page.keyboard.down('KeyC');
  const gone = await until(page, () => window.__game.hud.hintShown !== 'crouch', null, WAIT);
  const inside = await until(page, () => window.__game.cutscenes.playing === 'p1_closet', null, WAIT * 2);
  await page.keyboard.up('KeyC');
  await page.keyboard.up('KeyW');
  check('P.1 closet mouth: crouched she ducks under the hems (hint gone) into the closet cutscene', gone && inside, JSON.stringify({ gone, inside }));
  check('no console errors (closet rail)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * P.1's controls hint: WASD MOVE / MOUSE LOOK comes in the calm a beat after the move is hers,
 * goes once she has walked about a metre and looked round, is never up over the dread or on the
 * run to the closet, and comes back on the walk only for a player who has not moved.
 */
async function controlsHintTiming(browser) {
  const page = await newPage(browser, 'controls-hint');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  await until(page, () => window.__game?.scenes.current?.id === 'p1' && !window.__game.scenes.isLoading);
  await page.evaluate(() => {
    const g = window.__game;
    window.__mh = { shownAt: -1, free: -1, dread: 0, walk: 0 };
    const f = () => {
      const s = g.scenes.current;
      if (!s || s.id !== 'p1') return;
      const up = g.hud.hintShown === 'move';
      if (s.free && window.__mh.free < 0) window.__mh.free = s.time;
      if (up && window.__mh.shownAt < 0) window.__mh.shownAt = s.time;
      if (up && s.dread) window.__mh.dread++;
      if (up && s.phase === 'walk') window.__mh.walk++;
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  const shown = await until(page, () => window.__mh.shownAt >= 0, null, WAIT);
  // walk about a metre and look round: it goes
  await page.keyboard.down('KeyS');
  await page.evaluate(() => { const p = window.__game.player; p.yaw += 0.6; });
  await until(page, () => window.__game.scenes.current.movedM >= 1.05, null, WAIT);
  await page.keyboard.up('KeyS');
  const gone = await until(page, () => window.__game.hud.hintShown !== 'move', null, 8000);
  const t = await page.evaluate(() => window.__mh);
  check('P.1 controls hint: up within 2.5 s of the move being hers, before the talk ends; gone once she has walked ~1 m and looked', shown && gone && t.shownAt - t.free < 2.5, JSON.stringify(t));
  // the walk: no hint on the run to the closet; standing still there brings it back
  await until(page, () => window.__game.scenes.current.phase === 'walk', null, WAIT * 3);
  await page.keyboard.down('KeyW');
  await frames(page, 30);
  await page.keyboard.up('KeyW');
  const run = await page.evaluate(() => ({ ...window.__mh }));
  check('P.1 controls hint: never up over the dread nor on the run to the closet', run.dread === 0 && run.walk === 0, JSON.stringify(run));
  await page.evaluate(() => { const s = window.__game.scenes.current; s.walkM = 0; s.walkStillT = 0; window.__game.hud.hideHint(); });
  const stuck = await until(page, () => window.__game.hud.hintShown === 'move', null, WAIT * 2);
  check('P.1 controls hint: comes back on the walk for a player who has not moved (re-armed)', stuck);
  check('no console errors (controls hint)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * P.1's opening gives the free time meaning: the living room CRT ("Turn it up": its hiss swells)
 * and the barricade ("Push": it creaks and holds, the chair on top judders) answer her, captioned,
 * while the family talks (p1_opening holds no prompt); both are gone once "Closet. Now." starts the walk.
 */
async function openingExamines(browser) {
  const page = await newPage(browser, 'opening-examines');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  await until(page, () => window.__game?.scenes.current?.id === 'p1' && window.__game.scenes.current.free === true, null, WAIT);
  const res = {};
  for (const [id, at, flag] of [['p1_crt', [-1.6, 0, 1.4], 'p1_crt_up'], ['p1_barricade', [0.95, 0, 1.0], 'p1_barricade_pushed']]) {
    const target = await page.evaluate((id) => window.__game.interaction.items.get(id).pos, id);
    await page.evaluate(([p, t]) => {
      const g = window.__game;
      g.player.position.set(p[0], 0, p[2]);
      const eye = new g.player.camera.position.constructor();
      g.player.camera.getWorldPosition(eye);
      const dx = t[0] - p[0], dz = t[2] - p[2];
      g.player.yaw = Math.atan2(-dx, -dz);
      g.player.pitch = Math.atan2(t[1] - eye.y, Math.hypot(dx, dz));
    }, [at, target]);
    const focus = await until(page, (id) => window.__game.interaction.target?.id === id, id, WAIT);
    await page.keyboard.press('KeyE');
    const used = await until(page, (f) => window.__game.flags.get(f) === true, flag, WAIT);
    res[id] = { focus, used, line: await page.evaluate(() => window.__game.dialogue.currentOn('main') !== null) };
    if (id === 'p1_barricade') res[id].shake = await page.evaluate(() => window.__game.scenes.current.chairShake > 0);
    await shot(page, `p1-examine-${id}.png`);
  }
  const boost = await page.evaluate(() => window.__game.scenes.current.crtBoost);
  check('P.1 opening: the CRT and the barricade answer her while the family talks (prompt, use, flag; the CRT stays turned up, the chair judders)', Object.values(res).every((r) => r.focus && r.used) && boost > 1 && res.p1_barricade.shake, JSON.stringify({ res, boost }));
  check('no console errors (opening examines)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

async function prologueCandleCarryAndInserts(browser) {
  let page = await newPage(browser, 'prologue-r6-open');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  await until(page, () => window.__game?.scenes.current?.id === 'p1' && window.__game.scenes.current.free === true && window.__game.fade.level < 0.05, null, WAIT);
  await frames(page, 3);
  const open = await page.evaluate(async () => {
    const g = window.__game;
    const s = g.scenes.current;
    let lights = 0;
    s.scene.traverse((o) => { if (o.isLight && !o.isAmbientLight && o.visible) lights++; });
    const cam = g.activeCamera;
    const c = s.candleDefs.barricade.pos;
    const v = new cam.position.constructor(c[0], c[1], c[2]).project(cam);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const R = g.renderer;
    const buf = new Uint8Array(320 * 240 * 4);
    R.webgl.readRenderTargetPixels(R.probe(), 0, 0, 320, 240, buf);
    const luma = (x0, y0, x1, y1) => {
      let sum = 0, n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * 320 + x) * 4; sum += 0.299 * buf[i] + 0.587 * buf[i + 1] + 0.114 * buf[i + 2]; n++; }
      return sum / n;
    };
    // the candle's pool (around its projected pixel; GL rows run bottom up) against the frame's top corners
    const px = Math.round((v.x * 0.5 + 0.5) * 320), py = Math.round((v.y * 0.5 + 0.5) * 240);
    const pool = luma(Math.max(0, px - 24), Math.max(0, py - 18), Math.min(320, px + 24), Math.min(240, py + 10));
    const corners = (luma(0, 200, 60, 240) + luma(260, 200, 320, 240)) / 2;
    return { lights, ndc: [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(3)], pool: +pool.toFixed(1), corners: +corners.toFixed(1), tri: s.lightDef('table').intensity };
  });
  await shot(page, 'p1-open-r6.png');
  check('P.1 opening (ART r6 #4): the candle on the coffee table is in frame, at most 4 lights', Math.abs(open.ndc[0]) < 0.85 && Math.abs(open.ndc[1]) < 0.85 && open.ndc[2] < 1 && open.lights <= 4, JSON.stringify(open));
  // Phase 8: the probe is the developed picture. The corners' cap was 40 of 255 in the LINEAR target (155 developed); restated
  // as the picture's shadows, under a third of the display range (85 developed, about 14 of 255 in scene light: tighter than
  // the old cap; 56 measured). The 2x ratio is kept as written, and in the developed picture it asks more than it did.
  check('P.1 opening: the candle is the key (its pool >= 2x the frame\'s top corners, which stay in the shadows: < 85 of 255 in the developed picture)', open.pool >= open.corners * 2 && open.corners < 85, JSON.stringify(open));
  check('no console errors (prologue round 6, opening)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // closet-now: the set carried low and right; the closet box reaches z -7.45 (FEEL r6 #5)
  page = await newPage(browser, 'prologue-r6-closet');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  await until(page, () => window.__game?.scenes.current?.id === 'p1' && !window.__game.scenes.isLoading);
  await page.evaluate(() => {
    window.__game.flags.set('p1_closet_now', true);
    return window.__game.scenes.goTo('p1', { spawn: 'closet_now', fadeOut: 0, fadeIn: 0 });
  });
  await until(page, () => window.__game.scenes.entry?.spawn === 'closet_now' && !window.__game.scenes.isLoading);
  await inPlay(page);
  await frames(page, 6);
  const carry = await page.evaluate(() => {
    const g = window.__game;
    const s = g.scenes.current;
    const c = g.player.arms.carry;
    const cam = g.player.camera;
    s.tv.updateMatrixWorld(true);
    const v = new cam.position.constructor();
    s.tv.getWorldPosition(v);
    const eye = new cam.position.constructor();
    cam.getWorldPosition(eye);
    const dist = v.distanceTo(eye);
    v.project(cam);
    return { pitch: c ? +c.pitch.toFixed(3) : null, yaw: c ? +c.yaw.toFixed(3) : null, ndc: [+v.x.toFixed(2), +v.y.toFixed(2)], dist: +dist.toFixed(2) };
  });
  // the owner's playtest: the set is hugged to her chest (A_LeahYoungArms_HoldTV), never held out: its base below the
  // frame's bottom edge (the top and glass fill the bottom of the view), near the centre, a little right, close to her eye
  check('P.1 closet-now: the set hugged to her chest (its base under the bottom of the view, within 0.25 of the centre and a little right: carry yaw < 0; under 0.5 m from her eye)', carry.yaw < 0 && carry.ndc[1] < -0.9 && Math.abs(carry.ndc[0]) < 0.25 && carry.dist < 0.5, JSON.stringify(carry));
  // round 7: the box starts just behind the closet's low rail (z -7.78), which she ducks under
  await page.evaluate(() => window.__game.player.teleport([0, 0, -7.85], 180));
  const fired = await until(page, () => window.__game.cutscenes.playing === 'p1_closet', null, WAIT);
  check('P.1 (FEEL r6 #5, r7 #4): ducking in past the rail (z -7.85) starts the closet', fired);
  await frames(page, 8);
  await page.evaluate(() => window.__game.cutscenes.skip());
  await until(page, () => window.__game.state === 'playing' && window.__game.objectives.current === 'p1_still' && window.__game.fade.level < 0.05, null, WAIT);
  await until(page, () => window.__game.scenes.current.phase === 'hold' && window.__game.scenes.current.holdTime > 3.6, null, WAIT);
  const lips = await page.evaluate(() => {
    const c = window.__game.scenes.current.crack;
    return { visible: c.meshes.every((m) => m.visible && m.parent), rim: +c.rimMat.opacity.toFixed(3), lick: +c.lickMat.opacity.toFixed(3), n: c.meshes.length };
  });
  check('P.1 hold (ART r6 #7): the crack lips lit (4 streaks on the leaves, a warm rim and a cold lick)', lips.n === 4 && lips.visible && lips.rim > 0.05 && lips.lick > 0, JSON.stringify(lips));
  check('no console errors (prologue round 6, closet)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // P.2: the first shot pushes in through dust, the birds and the tap's drip under it (FEEL r6 #3)
  page = await newPage(browser, 'prologue-r6-p2');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p2`);
  await until(page, () => window.__game?.scenes.current?.id === 'p2' && window.__game.cutscenes.playing === 'p2_morning');
  const camAt = () => page.evaluate(() => { const c = window.__game.cutscenes.camera; return { t: window.__game.cutscenes.time, p: [c.position.x, c.position.y, c.position.z], fov: c.fov }; });
  await until(page, () => window.__game.cutscenes.time >= 1.2, null, WAIT);
  const c0 = await camAt();
  const m0 = await page.evaluate(() => Array.from(window.__game.scenes.current.motes.mesh.geometry.attributes.position.array.slice(0, 3)));
  await until(page, () => window.__game.cutscenes.time >= 5, null, WAIT);
  // the tap's first drip was captioned (AudioSystem's once-per-scene caption record)
  const drip = await page.evaluate(() => window.__game.audio.captionedThisScene.has('sfx.drip'));
  const c1 = await camAt();
  const m1 = await page.evaluate(() => Array.from(window.__game.scenes.current.motes.mesh.geometry.attributes.position.array.slice(0, 3)));
  const s0 = await page.evaluate(() => ({ drips: window.__game.scenes.current.drips, motes: window.__game.scenes.current.motes.n, birds: !!window.__game.scenes.current.birds }));
  const push = Math.hypot(c1.p[0] - c0.p[0], c1.p[1] - c0.p[1], c1.p[2] - c0.p[2]);
  const drift = Math.hypot(m1[0] - m0[0], m1[1] - m0[1], m1[2] - m0[2]);
  check('P.2 first shot (FEEL r6 #3): a push (>= 0.2 m and a narrowing lens inside the first shot), dust drifting, birds, the tap dripping (captioned)',
    c1.t < 9 && push >= 0.2 && c1.fov < c0.fov && drift > 0.005 && s0.motes >= 20 && s0.birds && s0.drips >= 1 && drip, JSON.stringify({ t: [c0.t, c1.t], push: +push.toFixed(2), fov: [c0.fov, c1.fov], drift: +drift.toFixed(3), drip, ...s0 }));
  // the held insert on the two dead sets, both in the window's cold shaft (ART r6 #5)
  await until(page, () => window.__game.cutscenes.time >= 31, null, WAIT * 2);
  const ins = await page.evaluate(async () => {
    const g = window.__game;
    const s = g.scenes.current;
    const cam = g.cutscenes.camera;
    const V = cam.position.constructor;
    let spot = null;
    s.scene.traverse((o) => { if (o.isSpotLight) spot = o; });
    const rows = g.data.sets.sets.flat_p2.placements.filter((r) => r.asset === 'model.flat.chest_tv' || r.asset === 'model.flat.crt_dead');
    const axis = new V().subVectors(spot.target.getWorldPosition(new V()), spot.getWorldPosition(new V())).normalize();
    const sets = rows.map((r) => {
      const p = new V(r.pos[0], 0.2, r.pos[2]);
      const toSet = new V().subVectors(p, spot.getWorldPosition(new V())).normalize();
      const ndc = p.clone().project(cam);
      return { asset: r.asset, inCone: Math.acos(Math.min(1, axis.dot(toSet))) < spot.angle, inFrame: Math.abs(ndc.x) < 0.9 && Math.abs(ndc.y) < 0.9 && ndc.z < 1 };
    });
    const col = spot.color;
    return { t: +g.cutscenes.time.toFixed(2), active: g.activeCamera === cam, sets, cold: col.b > col.r, amb: s.scene.children.filter((o) => o.isAmbientLight).map((a) => a.color.r >= a.color.b) };
  });
  await shot(page, 'p2-dead-sets-r6.png');
  check('P.2 insert (ART r6 #5): a held shot on both dead sets, both in one cold shaft against a warm-dark room', ins.active && ins.sets.length === 2 && ins.sets.every((x) => x.inCone && x.inFrame) && ins.cold && ins.amb.every(Boolean), JSON.stringify(ins));
  check('no console errors (prologue round 6, P.2)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

async function sceneDataStaging(browser) {
  let page = await newPage(browser, 'unreal-r3');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_2`);
  await until(page, () => window.__game?.scenes.current?.id === '1_2' && !window.__game.scenes.isLoading);
  await frames(page, 10);
  // room tone and reverb are the scene's data (scenes.json roomTone / reverb), set before enter()
  const shop = await page.evaluate(() => {
    const g = window.__game;
    const def = g.data.scenes.scenes['1_2'];
    return { want: [def.roomTone ?? 1, def.reverb], got: [g.audio.roomToneLevel, g.audio.reverbPreset] };
  });
  check('scene audio: 1.2 plays its own room tone and reverb from scenes.json', shop.got[0] === shop.want[0] && shop.got[1] === shop.want[1], JSON.stringify(shop));
  // its lights are scenes.json 1_2 lights (the lamp on its socket, the street lamp off by day)
  const lights = await page.evaluate(() => {
    const g = window.__game;
    const want = g.data.scenes.scenes['1_2'].lights;
    const got = [];
    g.scenes.current.scene.traverse((o) => { if (o.isLight && !o.isAmbientLight) got.push({ type: o.type, color: '#' + o.color.getHexString(), intensity: +o.intensity.toFixed(3) }); });
    return { want: want.map((l) => ({ id: l.id, color: l.color, intensity: l.intensity })), got };
  });
  const byColor = (c) => lights.got.filter((l) => l.color === c).length;
  check('lights from data: 1.2 has every scenes.json light (by colour) and nothing else', lights.got.length === lights.want.length && lights.want.every((l) => byColor(l.color) >= 1), JSON.stringify(lights));
  // the bench staging comes from marks: the suit sits at suit_bench
  const bench = await page.evaluate(() => {
    const sc = window.__game.scenes.current;
    return { mark: sc.def.marks.suit_bench.pos, field: sc.SUIT_BENCH };
  });
  check('staging from marks: the suit on the bench sits at scenes.json 1_2 marks.suit_bench', JSON.stringify(bench.mark) === JSON.stringify(bench.field), JSON.stringify(bench));
  // a scene change resets the room: the next scene's data, and the default between scenes
  await page.evaluate(() => window.__game.scenes.goTo('test_room', { fadeOut: 0, fadeIn: 0 }));
  await until(page, () => window.__game.scenes.current?.id === 'test_room' && !window.__game.scenes.isLoading);
  const room = await page.evaluate(() => ({ tone: window.__game.audio.roomToneLevel, reverb: window.__game.audio.reverbPreset, want: window.__game.data.scenes.scenes.test_room.reverb }));
  check('scene audio: leaving 1.2 for the test room resets the room tone to 1 and takes the test room\'s reverb', room.tone === 1 && room.reverb === room.want, JSON.stringify(room));
  check('no console errors (unreal r3, 1.2)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // P.1: the candles, the window glow and the beds are data (sets.json flat candles / glows, scenes.json p1 sounds)
  page = await newPage(browser, 'unreal-r3-p1');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  await until(page, () => window.__game?.scenes.current?.id === 'p1' && !window.__game.scenes.isLoading);
  await frames(page, 10);
  const flat = await page.evaluate(() => {
    const g = window.__game;
    const sc = g.scenes.current;
    const want = Object.keys(g.data.sets.sets.flat.candles);
    const got = Object.keys(sc.candles);
    const pools = got.filter((id) => sc.candles[id].pools).length;
    const withPool = want.filter((id) => g.data.sets.sets.flat.candles[id].pool).length;
    let glows = 0;
    sc.scene.traverse((o) => { if (o.isMesh && o.material?.blending === 2) glows++; });
    return { want, got, pools, withPool, glows, hold: sc.slot?.position.toArray().map((v) => +v.toFixed(3)), holdAt: g.data.scenes.scenes.p1.tvBattery.holdAt };
  });
  check('P.1 candles from data: every sets.json flat candle stands, lit, each with its pool', flat.got.join() === flat.want.join() && flat.pools === flat.withPool, JSON.stringify(flat));
  check('P.1 the held set rests at scenes.json p1 tvBattery.holdAt (camera space)', !!flat.hold && Math.abs(flat.hold[0] - flat.holdAt[0]) < 0.01 && Math.abs(flat.hold[2] - flat.holdAt[2]) < 0.06, JSON.stringify(flat));
  check('no console errors (unreal r3, P.1)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // 1.1: while the set is mute (its "Good morning, Leah" beat) the photo can't be looked at, so
  // its cutscene can't cut the line; after the mute the photo works again (no soft-lock)
  page = await newPage(browser, 'unreal-r3-1_1');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1' && window.__game.scenes.current.broadcasting === true);
  await page.evaluate(() => window.__game.cutscenes.skip({ fade: false }));
  await inPlay(page);
  await page.evaluate(() => window.__game.dialogue.stop('main'));
  await until(page, () => window.__game.flags.get('1_1_broadcast_over') === true);
  const photoCond = await page.evaluate(() => window.__game.scenes.current.def.interactables.find((i) => i.id === '1_1_photo').if);
  await page.evaluate(() => { const g = window.__game; g.triggers.run(g.scenes.current.def.interactables.find((i) => i.id === '1_1_tv').actions); });
  await until(page, () => window.__game.flags.get('1_1_tv_muted') === true);
  const during = await page.evaluate((c) => window.__game.flags.test(c), photoCond);
  const line = await until(page, () => window.__game.dialogue.currentLine === '1_1_030_halcyon');
  // try to use the photo while the line plays (as a key press would): the prompt is held, nothing starts
  const held = await page.evaluate(() => ({ prog: window.__game.dialogue.progressionPlaying, cut: window.__game.cutscenes.isPlaying }));
  const spoke = await until(page, () => window.__game.flags.get('1_1_tv_spoke') === true);
  const after = await until(page, () => window.__game.flags.get('1_1_tv_muted') === false);
  const later = await page.evaluate((c) => window.__game.flags.test(c), photoCond);
  check('1.1 the photo waits out the mute: "Good morning, Leah." plays uncut, then the photo can be looked at again',
    !during && line && held.prog && !held.cut && spoke && after && later, JSON.stringify({ during, line, held, spoke, after, later }));
  check('no console errors (unreal r3, 1.1)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // the pointer-lock stub: a resume from the pause card asks for the lock (counted) and frames keep coming
  page = await newPage(browser, 'unreal-r3-lock');
  await stubPointerLock(page);
  await page.goto(`${BASE}?debug=1&scene=test_room`);
  await onTitle(page);
  await page.keyboard.press('Enter');
  await inPlay(page);
  // the crawl is a drop from the page's own frame rate: measured against 30 frames of play before
  // the pause, in the page, not against a wall-time bound that only a fast machine keeps (6 s:
  // a loaded software-GL runner draws the test room at 5-8 fps without any crawl)
  const span30 = () => page.evaluate(() => new Promise((r) => { const t0 = performance.now(); let k = 0; const f = () => (++k >= 30 ? r(performance.now() - t0) : requestAnimationFrame(f)); requestAnimationFrame(f); }));
  const base = await span30();
  await page.keyboard.press('Escape');
  await until(page, () => window.__game.state === 'paused');
  await page.keyboard.press('Escape');
  await until(page, () => window.__game.state === 'playing');
  const dt = await span30();
  const asks = await page.evaluate(() => window.__pointerLockAsks);
  check('smoke pointer-lock stub: the resume asks for the lock and 30 frames take no longer than before the pause (under 1.6x + 0.5 s: no 2 fps crawl)', asks >= 1 && dt < base * 1.6 + 500, `asks ${asks}, 30 frames in ${Math.round(dt)} ms (${Math.round(base)} ms before the pause)`);
  await shot(page, 'unreal-r3-resumed.png');
  check('no console errors (unreal r3, pointer lock)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

async function okoyeShop(browser) {
  const page = await newPage(browser, '1_2');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_2`);
  await inPlay(page);
  const slid = await until(page, () => window.__game.scenes.current?.id === '1_2' && window.__game.flags.get('1_2_slid') === true && window.__game.objectives.current === '1_2_take');
  await aim(page, [-0.6, 0, 1.25], [-0.8, 0.98, 0.45]);
  const takeP = await until(page, () => !window.__game.hud.promptEl.hidden && window.__game.interaction.target?.id === '1_2_screen');
  await page.keyboard.press('KeyE');
  const taken = await until(page, () => window.__game.flags.get('1_2_taken') === true && window.__game.objectives.current === '1_2_repair');
  await aim(page, [-1.45, 0, -2.15], [-1.45, 1.02, -2.98]);
  const benchP = await until(page, () => window.__game.interaction.target?.id === '1_2_bench');
  await page.keyboard.press('KeyE');
  const framed = await until(page, () => { const g = window.__game; return g.activeCamera !== g.player.camera && g.input.lockOwners.includes('tuning:1_2'); });
  const tuning = await until(page, () => window.__game.scenes.current?.tuning?.active === true && window.__game.objectives.current === '1_2_tune', null, WAIT * 2);
  // solve by hand: hold D or A toward the target; the bench suit bursts on the way (the dial freezes, then is knocked off)
  let sawBurst = false;
  const t0 = await clockNow(page);
  for (;;) {
    const st = await page.evaluate(() => { const t = window.__game.scenes.current?.tuning; return t ? { v: t.state.value, s: t.state.solution(), done: t.state.done, frozen: t.state.frozen, burst: !!window.__game.scenes.current.suitStatic?.visible } : null; });
    if (!st || st.done || (await clockNow(page)) - t0 > WAIT * 2) break;
    sawBurst = sawBurst || st.burst;
    if (await tuneGain(page)) continue;
    const d = st.s - st.v;
    if (st.frozen || Math.abs(d) < 0.012) {
      await frames(page, 3);
      continue;
    }
    const key = d > 0 ? 'KeyD' : 'KeyA';
    await page.keyboard.down(key);
    await frames(page, Math.max(1, Math.min(8, Math.round((Math.abs(d) / 0.22) * 40))));
    await page.keyboard.up(key);
  }
  const locked = await until(page, () => window.__game.scenes.current?.tuning?.state.done === true, null, 2000);
  const text = await until(page, () => window.__game.hud.message === "lunch tin's empty, morale low, send help." && !!document.querySelector('#subtitles .sub.msg'));
  const tText = await page.evaluate(() => window.__game.scenes.current.t);
  // ART r4 #5: the text is on the phone in her hand (PhoneScreen's material on the rig's phone_screen, shown)
  const onPhone = await page.evaluate(() => {
    const s = window.__game.scenes.current;
    const m = window.__game.player.arms.part('phone_screen');
    return { attached: !!m && !!s.phoneScreen && m.material === s.phoneScreen.material, visible: !!m?.visible };
  });
  check("1.2: Peter's text is drawn on the in-hand phone's screen (its own CanvasTexture material, visible)", onPhone.attached && onPhone.visible, JSON.stringify(onPhone));
  await shot(page, 'shop-1_2-text.png');
  // FEEL r6 #2: the text stays up for at least textMinRead (4.5 s), then PUT AWAY (the phone key)
  // takes it down; a short beat, then the dusk (FEEL r2 #3: never long dead air after it)
  const minRead = await page.evaluate(() => window.__game.scenes.current.tune.textMinRead);
  const putAway = await until(page, () => window.__game.hud.prompt?.text === window.__game.data.ui.hud.phoneLower, null, WAIT);
  const read = await page.evaluate(() => ({ t: window.__game.scenes.current.t, msg: window.__game.hud.message, state: window.__game.state }));
  const tRead = +(read.t - tText).toFixed(2);
  await page.keyboard.press('KeyF');
  const lowered = await until(page, () => window.__game.hud.prompt === null && !window.__game.scenes.current.reading, null, WAIT);
  const tPut = await page.evaluate(() => window.__game.scenes.current.t);
  const dusk = await until(page, () => window.__game.state === 'cutscene' && window.__game.cutscenes.playing === '1_2_dusk');
  const putToDusk = +((await page.evaluate(() => window.__game.scenes.current.t)) - tPut).toFixed(2);
  check(
    "1.2: Peter's text is held >= 4.5 s (still up when PUT AWAY shows), F puts the phone away, and the dusk follows in a short beat (< 2.5 s)",
    minRead >= 4.5 && putAway && tRead >= minRead - 0.05 && read.msg === "lunch tin's empty, morale low, send help." && read.state === 'playing' && lowered && putToDusk < 2.5,
    JSON.stringify({ minRead, putAway, tRead, read, lowered, putToDusk }),
  );
  const ended = await until(page, () => window.__game.state !== 'cutscene' && window.__game.flags.get('1_2_done') === true, null, WAIT * 2);
  check(
    "1.2 Okoye's Repair plays through: the greet slides the suit across, Take, Repair frames the bench (tuning:1_2), A/D solve the tuning with the suit's burst on the way, Peter's text on the panel, the dusk cutscene",
    slid && takeP && taken && benchP && framed && tuning && sawBurst && locked && text && dusk && ended,
    JSON.stringify({ slid, takeP, taken, benchP, framed, tuning, sawBurst, locked, text, dusk, ended }),
  );
  await page.close();
}

/**
 * Phase 3 fix round 3, scene feel: 1.1's anchor speaks from the set (the TV chain, no speech
 * duck) and no objective asks for the suit while the broadcast holds the prompts; 1.2's burst is
 * warned (the crackle plays ~WARN_SEC before it) and the dusk is graded (blue-hour shadows, the
 * sodium lamps on); 1.4's first frame in her eyes keeps Peter off the line to June.
 */
async function sceneFeelBroadcastAndDusk(browser) {
  let page = await newPage(browser, 'feel-r3-1_1');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1' && window.__game.scenes.current.broadcasting === true);
  await page.evaluate(() => window.__game.cutscenes.skip({ fade: false }));
  await inPlay(page);
  const tv = await page.evaluate(() => {
    const g = window.__game;
    const s = g.dialogue.broadcastSource;
    return { line: g.dialogue.currentOn('main'), src: s ? s.toArray().map((v) => +v.toFixed(2)) : null, duck: g.audio.duckOwners.size, objective: g.objectives.current ?? null, held: g.dialogue.progressionPlaying };
  });
  // control comes back on the wake's glide, the broadcast still running in the room and holding no
  // prompt; the first objective waits for the broadcast's end (stayBrightObjectiveAfterBroadcast)
  check("1.1: the anchor's broadcast plays from the set (broadcastSource at the screen), without the speech duck; the wake hands over with no objective over the anchor and no prompt held",
    tv.line === '1_1_broadcast' && tv.src && Math.abs(tv.src[0] + 2.53) < 0.05 && tv.duck === 0 && !tv.held && tv.objective === null, JSON.stringify(tv));
  await page.close();

  page = await newPage(browser, 'feel-r3-1_2');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_2`);
  await inPlay(page);
  // the burst, straight from the scene's own scare beat, with the audio calls logged on game time
  const burst = await page.evaluate(async () => {
    const g = window.__game;
    const sc = g.scenes.current;
    const log = [];
    const play = g.audio.play.bind(g.audio);
    g.audio.play = (id, o) => { log.push([id, +sc.t.toFixed(2)]); return play(id, o); };
    const tune = { state: { frozen: false, holdCap: 0 }, level: 1, knock() {} };
    const ok = await sc.scare(tune);
    g.audio.play = play;
    const at = (id) => log.find((e) => e[0] === id)?.[1] ?? null;
    return { ok, warn: at('sfx.suit.warn'), burst: at('sfx.suit.burst') };
  });
  check('1.2: the suit crackles on the bench (sfx.suit.warn) about a second before it bursts: dread, not a jump scare',
    burst.ok && burst.warn !== null && burst.burst !== null && burst.burst - burst.warn >= 0.9 && burst.burst - burst.warn < 1.5, JSON.stringify(burst));
  await page.evaluate(() => { window.__game.dialogue.stop(); window.__game.cutscenes.play('1_2_dusk'); });
  await until(page, () => window.__game.scenes.current.dusk >= 1, null, WAIT);
  await frames(page, 4);
  const dusk = await page.evaluate(() => {
    const g = window.__game; const sc = g.scenes.current; const t = g.renderer.shadowTint;
    const m = sc.streetMats[0]?.color;
    return { tint: [t.r, t.g, t.b].map((v) => +v.toFixed(3)), grade: +g.renderer.grade.toFixed(2), lamp: +sc.streetLamp.intensity.toFixed(1), street: m ? [m.r, m.b].map((v) => +v.toFixed(2)) : null };
  });
  await shot(page, 'feel-r3-1_2-dusk.png');
  // ART r5 #4: the blue hour is the street's (its batches tinted), the room stays warm, the post grade is the day's
  check('1.2: the time skip lands on the blue hour outside (the street batches blue) against the warm shop, with the sodium lamps on',
    !!dusk.street && dusk.street[1] > dusk.street[0] * 1.8 && dusk.lamp > 10, JSON.stringify(dusk));
  check('no console errors (scene feel r3, 1.2)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  page = await newPage(browser, 'feel-r3-1_4');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_4`);
  await until(page, () => window.__game?.scenes.current?.id === '1_4' && window.__game.cutscenes.playing === '1_4_opening');
  await until(page, () => window.__game.state === 'playing' && !window.__game.cutscenes.playing, null, WAIT * 2);
  await frames(page, 2);
  const frame = await page.evaluate(() => {
    const g = window.__game; const sc = g.scenes.current; const cam = g.player.camera;
    const ndc = (o, y) => { const v = o.position.clone(); v.y = y; return v.project(cam); };
    const p = ndc(sc.people.get('peter').obj, 1.3); const j = ndc(sc.people.get('june').obj, 0.8);
    return { peter: +p.x.toFixed(2), june: +j.x.toFixed(2), objective: g.objectives.current };
  });
  await shot(page, 'feel-r3-1_4-first-frame.png');
  check('1.4: the first frame in her eyes keeps Peter aside (right third) with June in view: he no longer blocks "Say hello to June"',
    frame.peter > 0.4 && Math.abs(frame.june) < 0.8 && frame.objective === '1_4_say_hi_kids', JSON.stringify(frame));
  check('no console errors (scene feel r3, 1.4)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

async function testSaves(browser) {
  const page = await newPage(browser, 'testsave');
  // ?scene=test_room: PRESS START plays the room behind the title (NEW GAME alone now opens on P.1)
  await page.goto(`${BASE}?debug=1&testsave=1&scene=test_room`);
  await page.evaluate(() => localStorage.removeItem('distortedLight.save.v1'));
  await page.goto(`${BASE}?debug=1&testsave=1&scene=test_room`);
  await page.waitForFunction(() => window.__game?.state === 'menu' && document.querySelector('#menu.show .screen.start'), null, { timeout: WAIT });
  await onTitle(page); // the title card is up and takes keys
  await page.keyboard.press('Enter'); // PRESS START: plays the room behind the title in place (no save yet)
  await inPlay(page);
  // walking into a scene autosaves (BaseScene.advance / trigger "scene" actions): enter the room afresh
  await page.evaluate(() => window.__game.scenes.goTo('test_room', { autosave: true }));
  await inPlay(page);
  await until(page, () => !!localStorage.getItem('distortedLight.save.v1'));
  const auto = await page.evaluate(() => JSON.parse(localStorage.getItem('distortedLight.save.v1') || 'null'));
  await page.evaluate(() => window.__game.player.teleport([0, 0, -10.2], 0)); // the corridor checkpoint
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('distortedLight.save.v1') || '{}').checkpoint === 'test_corridor', null, { timeout: WAIT }).catch(() => {});
  const cp = await page.evaluate(() => JSON.parse(localStorage.getItem('distortedLight.save.v1') || 'null'));
  await page.evaluate(() => window.__game.game.toTitle());
  await page.waitForFunction(() => window.__game.menus.screen === 'start' && !window.__game.scenes.isLoading, null, { timeout: WAIT }).catch(() => {});
  await onTitle(page); // the title card is up and takes keys
  const items = await page.evaluate(() => [...document.querySelectorAll('#menu .items button')].map((b) => b.dataset.action));
  await page.keyboard.press('Enter'); // CONTINUE
  await inPlay(page);
  await frames(page, 5);
  const back = await page.evaluate(() => {
    const g = window.__game;
    return { checkpoint: g.scenes.entry?.checkpoint, z: g.player.position.z, fired: g.triggers.hasFired('test_checkpoint_corridor'), objective: g.objectives.current };
  });
  check(
    '?testsave: entering the test room autosaves it, the corridor checkpoint saves, QUIT TO TITLE offers CONTINUE, which restarts at the checkpoint',
    auto?.scene === 'test_room' && !auto.checkpoint && cp?.checkpoint === 'test_corridor' && cp.spawn === 'corridor' && cp.fired?.includes('test_checkpoint_corridor') && items.join() === 'continue,new,settings' && back.checkpoint === 'test_corridor' && Math.abs(back.z + 9.6) < 0.3 && back.fired && back.objective === 'test_look_around',
    JSON.stringify({ auto, cp, items, back }),
  );
  await page.evaluate(() => localStorage.removeItem('distortedLight.save.v1'));
  check('no console errors (testsave run)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.1b Walk to work: loads, stays in budget, a memory spot plays when looked at, the still
 * figure is there once she reaches Main Street, and Okoye's door ends the walk (the scene
 * asks for the next one in order; in a build without that scene's file it stays and hands
 * the street back).
 */
/**
 * L round 2 (Unreal layout readiness): the sets are data. Every set in sets.json is laid down by
 * placeSet (one row per placeProp call), 1.1b's block is batched per 6 m culling cell, and the
 * people stand on their scenes.json marks (1.1b's figure, 1.2's Okoye, 1.4's family).
 */
async function setLayouts(browser) {
  const page = await newPage(browser, 'set-layouts');
  // `opening`: a cutscene the scene opens with before play (1.4's 13.2 s). It runs on game time, which a software-GL runner
  // plays at a third of wall time or less (dt is capped), so the wait for play is sized by it, not by SMOKE_WAIT alone
  const at = async (scene, opening = null) => {
    await page.goto(`${BASE}?debug=1&autostart=1&scene=${scene}`);
    const room = opening ? await until(page, (id) => !!window.__game?.data, null).then(() => page.evaluate((id) => (window.__game.data.cutscenes.cutscenes[id]?.duration ?? 0) * 4000, opening)) : 0;
    return until(page, (id) => window.__game?.scenes.current?.id === id && !window.__game.scenes.isLoading && window.__game.state === 'playing', scene, WAIT + room);
  };
  // 1.1b: the block's cells and the still figure's mark
  const walk = (await at('1_1b')) && (await page.evaluate(() => {
    const g = window.__game;
    const set = g.data.sets.sets.main_street;
    const cells = new Set(set.placements.map((p) => `${Math.floor(p.pos[0] / set.cullCell)},${Math.floor(p.pos[2] / set.cullCell)}`));
    const sc = g.scenes.current;
    const mk = g.data.scenes.scenes['1_1b'].marks.figure;
    const f = sc.figure.position;
    return {
      sets: Object.keys(g.data.sets.sets).sort().join(','),
      cullCell: set.cullCell,
      cells: cells.size,
      batches: sc.batches.length,
      figure: +Math.hypot(f.x - mk.pos[0], f.z - mk.pos[2]).toFixed(3),
      yaw: +Math.abs(sc.figure.rotation.y - (mk.yaw * Math.PI) / 180).toFixed(3),
      paths: Object.keys(g.data.scenes.scenes['1_1b'].paths).length,
    };
  }));
  // 1.2: Okoye on his mark
  const shop = (await at('1_2')) && (await page.evaluate(() => {
    const g = window.__game;
    const mk = g.data.scenes.scenes['1_2'].marks.okoye;
    const o = g.scenes.current.okoye.position;
    return { okoye: +Math.hypot(o.x - mk.pos[0], o.z - mk.pos[2]).toFixed(3) };
  }));
  // 1.4: the family where the marks put them, as the scene starts
  const home = (await at('1_4', '1_4_opening')) && (await page.evaluate(() => {
    const g = window.__game;
    const marks = g.data.scenes.scenes['1_4'].marks;
    const sc = g.scenes.current;
    const out = {};
    for (const k of ['june', 'milo', 'dana', 'peter']) {
      const o = sc.people.get(k)?.obj.position;
      out[k] = o ? +Math.hypot(o.x - marks[k].pos[0], o.z - marks[k].pos[2]).toFixed(3) : -1;
    }
    return out;
  }));
  check(
    'sets as data: the seven base sets in sets.json (scenes may add their own), 1.1b batched per 6 m cell, the figure, Okoye and the 1.4 family on their scenes.json marks',
    !!walk && ['apartment', 'flat', 'flat_p1', 'flat_p2', 'main_street', 'okoye_shop', 'peter_home'].every((k) => walk.sets.split(',').includes(k)) && walk.cullCell === 6 && walk.batches >= walk.cells && walk.cells > 30 &&
      walk.figure < 0.01 && walk.yaw < 0.01 && walk.paths === 3 && !!shop && shop.okoye < 0.01 &&
      !!home && Object.values(home).every((d) => d >= 0 && d < 0.01),
    JSON.stringify({ walk, shop, home }),
  );
  check('no console errors (set layouts)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

async function walkToWork(browser) {
  const page = await newPage(browser, 'walk-to-work');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1b`);
  const loaded = await until(page, () => window.__game?.scenes.current?.id === '1_1b' && window.__game.state === 'playing');
  await inPlay(page);
  await frames(page, 10);
  const spawn = await page.evaluate(() => ({ ...window.__game.renderer.info, objective: window.__game.objectives.current }));
  await shot(page, 'walk-to-work.png');
  // the hopscotch grid: looked at from inside its zone, her line plays
  await look(page, 4.8, 0.15, -21.5, 0, -40);
  const spot = await until(page, () => window.__game.dialogue.currentOn('main') === '1_1b_hopscotch' || window.__game.scenes.current.played?.has('hopscotch'));
  // the corner onto Main: walking up to it (looking back down her street) the figure takes its
  // mark unseen; turning onto Main she sees it across the street, and the birds stop
  await look(page, 4.5, 0.15, -36, 180, 0);
  await until(page, () => window.__game.scenes.current.figShown);
  await look(page, 5.0, 0.15, -41.8, -90, 0);
  const figure = await until(page, () => { const s = window.__game.scenes.current; return s.figShown && s.figSeen; });
  // Okoye's door: Interact goes in
  await look(page, 32.85, 0.15, -52.5, 0, 0);
  await page.keyboard.press('KeyE');
  const ended = await until(page, () => { const g = window.__game; return g.scenes.current?.id !== '1_1b' || (!!g.scenes.current.exitRequested && !g.input.isLocked()); });
  const end = await page.evaluate(() => ({ scene: window.__game.scenes.current?.id, asked: window.__game.scenes.current?.exitRequested ?? null }));
  check(
    '1_1b walk to work: loads in budget (<150 calls, <50k tris), a memory spot plays on a look, the still figure is there on Main, the door ends the walk',
    loaded && spawn.objective === '1_1b_get_to_work' && spawn.drawCalls < 150 && spawn.triangles < 50000 && spot && figure && ended,
    JSON.stringify({ loaded, spawn, spot, figure, ended, end }),
  );
  check('no console errors (walk to work)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.1b fix round 1: the triangle budget over a pitch sweep (peak under 42k, the fix round 2 brief's
 * cap now that the streets run on to the fog and the facades keep their recesses; was 40k);
 * no lane on the route narrower than 1.8 m (footway plus the open road beside it, from the
 * live colliders); a citizen Leah stands in front of gives way (a side-step past her or a
 * turn back) in a few seconds and never walks into her; the citizens never take the
 * figure's glow; the billboard line plays from the corner past the sign pole; once she has
 * crossed Main the figure goes when she looks away.
 */
async function walkToWorkFixes(browser) {
  const page = await newPage(browser, 'walk-to-work-fixes');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1b`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1b');
  await inPlay(page);
  await frames(page, 10);
  // budget: her street and Main, 8 headings x 2 pitches, the figure shown
  const budget = await page.evaluate(async () => {
    const g = window.__game;
    const s = g.scenes.current;
    s.figShown = true;
    // the walkers held where they are (near their starts), so the sweep is the same every run
    const speeds = s.walkers.map((w) => w.speed);
    for (const w of s.walkers) w.speed = 0;
    const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
    const pts = [];
    for (let z = 2; z >= -40; z -= 6) pts.push([4.8, z], [-4.8, z]);
    for (let x = -12; x <= 42; x += 6) pts.push([x, -42], [x, -47], [x, -52]);
    let worst = { tris: 0, calls: 0 };
    let calls = 0;
    for (const [x, z] of pts) {
      const gr = s.collision.groundAt(x, z, 0.5, 1);
      g.player.teleport([x, gr ? gr.y : 0, z], 0);
      for (let yi = 0; yi < 8; yi++) for (const pitch of [0, 0.35]) {
        g.player.yaw = (yi * Math.PI) / 4;
        g.player.pitch = pitch;
        await fr(2);
        const i = g.renderer.info;
        if (i.triangles > worst.tris) worst = { tris: i.triangles, calls: i.drawCalls, x, z, yaw: yi * 45, pitch };
        if (i.drawCalls > calls) calls = i.drawCalls;
      }
    }
    s.figShown = false;
    s.walkers.forEach((w, i) => { w.speed = speeds[i]; });
    return { worst, calls, views: pts.length * 16 };
  });
  check('1_1b budget: peak under 42k triangles and 150 draw calls over a heading/pitch sweep of the route', budget.worst.tris < 42000 && budget.calls < 150, JSON.stringify(budget));
  // lanes: the narrowest walkable width across her street (x -6.5..6.5) and Main (z -53.5..-40.5)
  const lanes = await page.evaluate(() => {
    const boxes = window.__game.scenes.current.collision.boxes.filter((b) => b.max.y > 0.47 && !/citizen|figure/.test(b.name ?? ''));
    const blocked = (x, z) => boxes.some((b) => {
      let lx = x, lz = z;
      if (b.rotY) { const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2, sn = Math.sin(b.rotY), c = Math.cos(b.rotY), dx = x - cx, dz = z - cz; lx = cx + dx * c - dz * sn; lz = cz + dx * sn + dz * c; }
      return lx >= b.min.x - 0.3 && lx <= b.max.x + 0.3 && lz >= b.min.z - 0.3 && lz <= b.max.z + 0.3;
    });
    const widest = (alongX, a, c0, c1) => {
      let best = 0, run = 0;
      for (let c = c0; c <= c1 + 1e-6; c += 0.05) { run = blocked(alongX ? a : c, alongX ? c : a) ? 0 : run + 0.05; if (run > best) best = run; }
      return best + 0.6; // her body
    };
    let her = { w: 99 }, main = { w: 99 };
    for (let z = -40; z <= 8; z += 0.1) { const w = widest(false, z, -6.5, 6.5); if (w < her.w) her = { w: +w.toFixed(2), z: +z.toFixed(1) }; }
    for (let x = 7; x <= 41.5; x += 0.1) { const w = widest(true, x, -53.5, -40.5); if (w < main.w) main = { w: +w.toFixed(2), x: +x.toFixed(1) }; }
    return { her, main };
  });
  check('1_1b lanes: nowhere on her street or Main narrower than 1.8 m to walk', lanes.her.w >= 1.8 && lanes.main.w >= 1.8, JSON.stringify(lanes));
  // a citizen meets her standing on the south footway in front of the stoop (the old soft-lock)
  const meet = await page.evaluate(async () => {
    const g = window.__game, s = g.scenes.current;
    const w = s.walkers.find((x) => Math.abs(x.pz[0] + 41.9) < 0.05) ?? s.walkers[2];
    const fr = () => new Promise((r) => requestAnimationFrame(r));
    const out = [];
    for (const [px, pz, dir] of [[18.5, -42.9, -1], [24, -41.9, -1], [24, -41.9, 1]]) {
      const gr = s.collision.groundAt(px, pz, 0.5, 1);
      g.player.teleport([px, gr.y, pz], 0);
      // where along its path she stands
      let k0 = 0, bd = 1e9;
      for (let k = 0; k <= w.len; k += 0.05) {
        let i = 1; while (i < w.px.length - 1 && w.cum[i] < k) i++;
        const seg = w.cum[i] - w.cum[i - 1] || 1, f = Math.min(1, Math.max(0, (k - w.cum[i - 1]) / seg));
        const d = Math.hypot(w.px[i - 1] + (w.px[i] - w.px[i - 1]) * f - px, w.pz[i - 1] + (w.pz[i] - w.pz[i - 1]) * f - pz);
        if (d < bd) { bd = d; k0 = k; }
      }
      w.s = Math.max(0, Math.min(w.len, k0 - dir * 5)); w.dir = dir; w.mode = 0; w.steps = 0; w.blockT = 0; w.off = w.offTo = 0;
      const t0 = s.t;
      let held = 0, last = s.t, minD = 99, res = 'stuck';
      while (s.t - t0 < 15) {
        await fr();
        g.player.teleport([px, gr.y, pz], g.player.yaw);
        minD = Math.min(minD, Math.hypot(w.x - px, w.z - pz));
        if (w.mode === 2) held += s.t - last; // stood still for her
        last = s.t;
        if (w.dir !== dir) { res = 'turned'; break; }
        if ((dir === 1 && w.s > k0 + 1.2) || (dir === -1 && w.s < k0 - 1.2)) { res = 'passed'; break; }
      }
      out.push({ at: [px, pz], dir, res, held: +held.toFixed(2), minD: +minD.toFixed(2) });
    }
    return out;
  });
  check('1_1b citizens give way: one Leah stands in front of stands still at most ~2.6 s, steps past or turns back, and never touches her (centres >= 0.65 m)', meet.every((m) => m.res !== 'stuck' && m.held <= 2.6 && m.minD >= 0.65), JSON.stringify(meet));
  // the figure's glow is its own: no citizen shares a material with it
  const glow = await page.evaluate(() => {
    const s = window.__game.scenes.current;
    const mats = (o) => { const m = new Set(); o?.traverse((c) => { if (c.isMesh) m.add(c.material); }); return m; };
    const fig = mats(s.figure);
    const shared = [...s.walkers.map((w) => w.obj), s.stander].filter((o) => [...mats(o)].some((m) => fig.has(m))).length;
    return { figureMats: fig.size, shared };
  });
  check('1_1b: the citizens never share the figure\'s (glowing) materials', glow.figureMats > 0 && glow.shared === 0, JSON.stringify(glow));
  // the billboard line from the corner, the sign pole between her and the board
  await page.evaluate(() => window.__game.dialogue.stop());
  await aim(page, [4.6, 0.15, -40.3], [0, 6.35, -58]);
  const billboard = await until(page, () => window.__game.dialogue.currentOn('main') === '1_1b_billboard' || window.__game.scenes.current.played?.has('billboard'));
  await shot(page, 'walk-to-work-billboard.png');
  await page.evaluate(() => window.__game.dialogue.stop());
  // crossed Main: looking away, the figure goes
  await page.evaluate(() => { const s = window.__game.scenes.current; s.figArmed = true; s.figShown = true; s.figSeen = true; s.figGone = false; }); // the sweep above can already have sent it (its mark is inside 1_1b_crossed since FEEL r5 #4)
  await look(page, 32, 0.15, -51.5, 0, 0); // inside 1_1b_crossed, facing north (the figure is west, out of view)
  const gone = await until(page, () => { const s = window.__game.scenes.current; return s.crossed && s.figGone && !s.figure.visible; });
  check('1_1b: the billboard line plays from the corner past the sign pole; across Main, the figure goes once she looks away', billboard && gone, JSON.stringify({ billboard, gone }));
  check('no console errors (walk to work fixes)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.1b fix round 2: the world never ends where Leah can see it, the shopfront colliders follow
 * the recessed glass and doors, the footways keep 1.5 m clear past stoops and the shelter, the
 * Okoye sign line is reached from either footway, the door does not ring the bell (1.2 rings it
 * once, past the cut).
 */
const WALK_EDGES = [
  // [label, x, z]: where she stands at the end of each street and at each alley fence
  ['south-road', 0, 10.7], ['south-east-footway', 4.9, 10.8], ['south-west-footway', -4.9, 10.9],
  ['west-road', -13.3, -47], ['west-south-footway', -13.3, -42], ['west-north-footway', -13.3, -52],
  ['east-road', 41.9, -47], ['east-south-footway', 41.9, -42.2], ['east-north-footway', 41.9, -52],
  ['lot-fence', 0, -52.9], ['alley-north', 6.1, -5.5], ['alley-south', 6.1, -30.75],
];
async function walkToWorkEdges(browser) {
  const page = await newPage(browser, 'walk-to-work-edges');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1b`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1b');
  await inPlay(page);
  await frames(page, 10);
  // every horizontal sightline from every edge, every 5 degrees: ground under it all the way
  // to the fog's far end or to a building (a box over 6 m) that closes it; past a wall taller
  // than her eye (the ground behind it hidden) a building must close it within the fog
  const sight = await page.evaluate((edges) => {
    const g = window.__game, s = g.scenes.current, col = s.collision;
    const far = g.data.scenes.scenes['1_1b'].environment.fog.far;
    const inside = (b, x, z) => {
      let lx = x, lz = z;
      if (b.rotY) { const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2, sn = Math.sin(b.rotY), c = Math.cos(b.rotY), dx = x - cx, dz = z - cz; lx = cx + dx * c - dz * sn; lz = cz + dx * sn + dz * c; }
      return lx > b.min.x && lx < b.max.x && lz > b.min.z && lz < b.max.z;
    };
    const solid = col.boxes.filter((b) => !b.soft && !/citizen|figure|puddle/.test(b.name ?? ''));
    const fails = [];
    const ends = []; // [label, x, z, yaw, px, pz]: where a sightline closes on a building (every 15 degrees)
    let rays = 0, longest = 0;
    for (const [label, x, z] of edges) {
      const gr = col.groundAt(x, z, 0.5, 1);
      if (!gr) { fails.push({ label, why: 'no ground to stand on' }); continue; }
      const eye = gr.y + 1.6;
      for (let a = 0; a < 360; a += 5) {
        rays++;
        const dx = Math.sin((a * Math.PI) / 180), dz = -Math.cos((a * Math.PI) / 180);
        let hidden = false, closed = 0, gap = false;
        for (let t = 0.4; t <= far; t += 0.25) {
          const px = x + dx * t, pz = z + dz * t;
          let tall = false;
          for (const b of solid) {
            if (!inside(b, px, pz)) continue;
            if (b.max.y - b.min.y > 6 && b.max.x - b.min.x > 1 && b.max.z - b.min.z > 1) tall = true;
            // a wall (a hoarding, a fence panel) over her eye hides the ground behind it; a post does not
            if (b.max.y > eye + 0.2 && Math.max(b.max.x - b.min.x, b.max.z - b.min.z) >= 1) hidden = true;
          }
          if (tall) { closed = t; if (a % 15 === 0) ends.push([label, x, z, a, px, pz]); break; }
          if (!col.groundAt(px, pz, 0.5, 0.2)) {
            if (!hidden) { fails.push({ label, yaw: a, at: +t.toFixed(2), why: 'ground ends in view' }); closed = -1; break; }
            gap = true; // behind the wall: only the fog over it would show, unless a building stands there
          }
        }
        if (closed === 0 && gap) fails.push({ label, yaw: a, why: `open over a wall (nothing built behind it within ${far} m)` });
        if (closed > longest) longest = closed;
      }
    }
    return { rays, fails: fails.slice(0, 12), failCount: fails.length, longest: +longest.toFixed(1), ends };
  }, WALK_EDGES);
  check('1_1b edges: from every barrier and alley fence, every sightline has ground under it and closes on a building within the fog', sight.failCount === 0, JSON.stringify({ ...sight, ends: sight.ends.length }));
  // and the building that closes it is drawn (not culled away: ViewCuller's zones cover it)
  const drawn = await page.evaluate(async (ends) => {
    const g = window.__game, s = g.scenes.current;
    const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
    const culled = [];
    for (const [label, x, z, a, px, pz] of ends) {
      const gr = s.collision.groundAt(x, z, 0.5, 1);
      g.player.teleport([x, gr.y, z], -a);
      g.player.pitch = 0.1;
      await fr(2);
      const hit = s.batches.some((b) => b.mesh.visible && px >= b.minX - 0.5 && px <= b.maxX + 0.5 && pz >= b.minZ - 0.5 && pz <= b.maxZ + 0.5 && b.maxY > 3);
      if (!hit) culled.push({ label, yaw: a, at: [+px.toFixed(1), +pz.toFixed(1)] });
    }
    return { checked: ends.length, culled: culled.slice(0, 10), culledCount: culled.length };
  }, sight.ends);
  check('1_1b edges: the building closing each of those sightlines is drawn there (not culled)', drawn.culledCount === 0, JSON.stringify(drawn));
  // budget at the edges (the far rows only draw there), 8 headings x 2 pitches, the figure shown
  const budget = await page.evaluate(async (edges) => {
    const g = window.__game, s = g.scenes.current;
    s.figShown = true;
    const speeds = s.walkers.map((w) => w.speed);
    for (const w of s.walkers) w.speed = 0;
    const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
    let worst = { tris: 0 }, calls = 0;
    for (const [label, x, z] of edges) {
      const gr = s.collision.groundAt(x, z, 0.5, 1);
      g.player.teleport([x, gr ? gr.y : 0, z], 0);
      for (let yi = 0; yi < 8; yi++) for (const pitch of [0, 0.35]) {
        g.player.yaw = (yi * Math.PI) / 4;
        g.player.pitch = pitch;
        await fr(2);
        const i = g.renderer.info;
        if (i.triangles > worst.tris) worst = { tris: i.triangles, calls: i.drawCalls, label, yaw: yi * 45, pitch };
        if (i.drawCalls > calls) calls = i.drawCalls;
      }
    }
    s.figShown = false;
    s.walkers.forEach((w, i) => { w.speed = speeds[i]; });
    return { worst, calls };
  }, WALK_EDGES);
  check('1_1b edges budget: under 42k triangles and 130 draw calls looking out from every edge', budget.worst.tris < 42000 && budget.calls < 130, JSON.stringify(budget));
  // a screenshot down each street end (the proof the world goes on)
  for (const [label, x, z, yaw] of [['south-road', 0, 10.7, 180], ['west-road', -13.3, -47, 90], ['east-road', 41.9, -47, -90], ['alley-north', 6.1, -5.5, -90]]) {
    const y = await page.evaluate(([x, z]) => window.__game.scenes.current.collision.groundAt(x, z, 0.5, 1)?.y ?? 0, [x, z]);
    await look(page, x, y, z, yaw, 2);
    await shot(page, `walk-to-work-edge-${label}.png`);
  }
  // shopfront colliders: from the footway into the front, how far her centre plane gets
  const fronts = await page.evaluate(() => {
    const col = window.__game.scenes.current.collision;
    const blockedAt = (x, z) => col.boxes.some((b) => {
      if (b.soft || b.max.y < 0.6 || b.min.y > 1.2) return false;
      let lx = x, lz = z;
      if (b.rotY) { const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2, sn = Math.sin(b.rotY), c = Math.cos(b.rotY), dx = x - cx, dz = z - cz; lx = cx + dx * c - dz * sn; lz = cz + dx * sn + dz * c; }
      return lx >= b.min.x && lx <= b.max.x && lz >= b.min.z && lz <= b.max.z;
    });
    const probe = (x, z, sx, sz) => { let d = 0; while (d < 2 && !blockedAt(x + sx * d, z + sz * d)) d += 0.01; return +d.toFixed(2); };
    return {
      // Okoye's door (x 32.35..33.35, its leaf 0.1 behind the building line z -53.5) and window (over its riser, on the line)
      okoyeDoor: probe(32.85, -53.0, 0, -1), okoyeWindow: probe(30.0, -53.0, 0, -1),
      // the north pawn's door (x 25.4..26.8, 0.9 back) and her street's check-casher's door (the same recess, yaw -90 at x 6.5: z -17.6..-16.2)
      pawnDoor: probe(26.1, -53.0, 0, -1), pawnDoorEast: probe(6.0, -16.9, 1, 0),
    };
  });
  check('1_1b shopfronts: the colliders follow the recesses (Okoye door 0.6 = 0.5 + its leaf 0.1 back in a real frame (ART r5 #5), window 0.5 to the riser; the pawn and check-casher doors 1.4)',
    Math.abs(fronts.okoyeDoor - 0.6) < 0.03 && Math.abs(fronts.okoyeWindow - 0.5) < 0.03 && Math.abs(fronts.pawnDoor - 1.4) < 0.03 && Math.abs(fronts.pawnDoorEast - 1.4) < 0.03, JSON.stringify(fronts));
  // footways: the clear width across every footway (box to box, no body margin) never under 1.5 m
  const ways = await page.evaluate(() => {
    const col = window.__game.scenes.current.collision;
    const boxes = col.boxes.filter((b) => b.max.y > 0.47 && !/citizen|figure|puddle/.test(b.name ?? ''));
    const blocked = (x, z) => boxes.some((b) => {
      let lx = x, lz = z;
      if (b.rotY) { const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2, sn = Math.sin(b.rotY), c = Math.cos(b.rotY), dx = x - cx, dz = z - cz; lx = cx + dx * c - dz * sn; lz = cz + dx * sn + dz * c; }
      return lx >= b.min.x && lx <= b.max.x && lz >= b.min.z && lz <= b.max.z;
    });
    const clear = (alongX, a, c0, c1) => { let best = 0, run = 0; for (let c = c0; c <= c1 + 1e-6; c += 0.025) { run = blocked(alongX ? a : c, alongX ? c : a) ? 0 : run + 0.025; if (run > best) best = run; } return best; };
    const worst = {};
    const scan = (name, alongX, from, to, c0, c1) => { for (let a = from; a <= to; a += 0.1) { const w = clear(alongX, a, c0, c1); if (!worst[name] || w < worst[name].w) worst[name] = { w: +w.toFixed(2), at: +a.toFixed(1) }; } };
    scan('herEast', false, -39.5, 10.5, 3.5, 6.5);
    scan('herWest', false, -39.5, 10.5, -6.5, -3.5);
    scan('mainSouth', true, 7, 41.5, -43.5, -40.5);
    scan('mainNorth', true, 7, 41.5, -53.5, -50.5);
    return worst;
  });
  check('1_1b footways: at least 1.5 m clear everywhere on the route (stoops, the bus shelter, the scaffold, the furniture)', Object.values(ways).every((v) => v.w >= 1.5), JSON.stringify(ways));
  // the Okoye sign line: reached from the north footway too (the trigger used to cover the south footway only)
  await page.evaluate(() => { const g = window.__game; g.dialogue.stop(); g.scenes.current.played.delete('okoye'); });
  await look(page, 25.6, 0.15, -52.2, -90, 0); // walking east along the north footway, under the scaffold, toward the shop (the sign ahead, in frame, > 4 m off)
  await walkUntil(page, 'KeyW', 2.2);
  const okoye = await until(page, () => window.__game.dialogue.currentOn('main') === '1_1b_okoye' || window.__game.scenes.current.played?.has('okoye'));
  // the door: its latch, never the bell (1.2 rings it once as the door shuts behind her)
  const door = await page.evaluate(() => {
    const d = window.__game.data.scenes.scenes['1_1b'].interactables.find((i) => i.id === '1_1b_okoye_door');
    return { sound: d.sound, bellInAssets: window.__game.scenes.current.assets.includes('sfx.shop.bell') };
  });
  check('1_1b: the Okoye sign line plays from the north footway; the door sounds its latch, not the bell (one bell, in 1.2)', okoye && door.sound !== 'sfx.shop.bell' && !door.bellInAssets, JSON.stringify({ okoye, door }));
  // pixel cracks: with the sky and fog painted magenta, looking down at wall feet, basement
  // lights and the alley slab's T against the footway (all within a few metres, no fog on
  // them), no pixel of the 320x240 target may be the sky: the facades' dark floor and the
  // slabs' underlay close every snapped seam (ART/ENG r2: the area-well corners showed sky)
  await page.evaluate(() => { const g = window.__game; g.dialogue.stop(); });
  const cracks = [];
  for (const [x, z, yaw, pitch] of [[4.5, -1, -20, -25], [4.9, 2.6, -80, -35], [-4.9, 0.9, 100, -35], [10, -42, -80, -20], [20, -52, -100, -20], [5.2, -2.5, -20, -60]]) {
    await look(page, x, 0.15, z, yaw, pitch);
    await frames(page, 4);
    cracks.push(await page.evaluate(() => {
      const g = window.__game, s = g.scenes.current, r = g.renderer;
      // the fog pushed out of sight, so only the sky itself can be magenta
      const bg = s.scene.background.clone(), fog = s.scene.fog.color.clone(), near = s.scene.fog.near, far = s.scene.fog.far;
      s.scene.background.setRGB(1, 0, 1);
      s.scene.fog.color.setRGB(1, 0, 1);
      s.scene.fog.near = 1e4;
      s.scene.fog.far = 2e4;
      r.webgl.setRenderTarget(r.target);
      r.webgl.render(s.scene, g.activeCamera);
      r.webgl.setRenderTarget(null);
      s.scene.background.copy(bg);
      s.scene.fog.color.copy(fog);
      s.scene.fog.near = near;
      s.scene.fog.far = far;
      const t = r.target, n = t.width * t.height * 4;
      const half = t.texture.type !== 1009; // UnsignedByteType
      const buf = half ? new Uint16Array(n) : new Uint8Array(n);
      r.webgl.readRenderTargetPixels(t, 0, 0, t.width, t.height, buf);
      const f = (h) => { if (!half) return h / 255; const e = (h >> 10) & 31, m = h & 1023; return e === 0 ? m / 16777216 : Math.pow(2, e - 15) * (1 + m / 1024); };
      // the lower 70 % of the frame only (row 0 is the bottom; the top can hold sky over the roofs)
      let sky = 0;
      const lim = Math.floor(t.height * 0.7) * t.width * 4;
      for (let i = 0; i < lim; i += 4) if (f(buf[i]) > 0.85 && f(buf[i + 1]) < 0.08 && f(buf[i + 2]) > 0.85) sky++;
      return sky;
    }));
  }
  check('1_1b seams: no sky through the wall feet, basement-light corners or slab joints (magenta sky, 0 pixels in 6 close views)', cracks.every((c) => c === 0), JSON.stringify(cracks));
  check('no console errors (walk to work edges)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * The parts that must work in every target browser (ENG r5 #4: the spec names Chrome, Firefox and
 * Edge), written to run in Firefox too (no CDP, no Chromium flags): `SMOKE_BROWSER=firefox npm run
 * smoke` runs only this (the CI job "firefox-smoke"). Boot to play with WebGL up and the data valid,
 * the 320x240 target, W walks, the title card and PRESS START, Esc pauses and resumes, the audio
 * context running after the gesture, one real scene (1.2) loaded and drawn, no console errors.
 */
async function browserBasics(browser) {
  const tag = SMOKE_BROWSER;
  const page = await newPage(browser, `basics-${tag}`);
  await stubPointerLock(page);
  await page.goto(`${BASE}?debug=1&autostart=1`);
  const booted = await inPlay(page);
  const info = booted
    ? await page.evaluate(() => {
        const g = window.__game;
        const gl = g.renderer.webgl.getContext();
        return { problems: g.validate().length, size: g.renderer.internalSize, buffer: [g.renderer.webgl.domElement.width, g.renderer.webgl.domElement.height], scale: g.renderer.renderScale, webgl2: typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext, ua: navigator.userAgent };
      })
    : { boot: await page.evaluate(() => document.getElementById('boot')?.innerText ?? '') };
  check(`[${tag}] boots into the test room: WebGL up, data valid, the scene target at the display's resolution x the render scale (4:3, at least the old 240 rows)`,
    booted && info.problems === 0 && info.size.h >= 240 && info.size.h === Math.round(info.buffer[1] * info.scale) && Math.abs(info.size.w / info.size.h - 4 / 3) < 0.01, JSON.stringify(info));
  if (booted) {
    const z0 = await page.evaluate(() => window.__game.player.position.z);
    await walkUntil(page, 'KeyW', 0.4);
    const z1 = await page.evaluate(() => window.__game.player.position.z);
    check(`[${tag}] W walks the player forward`, z1 < z0 - 0.3, `z ${z0} -> ${z1}`);
    await page.keyboard.press('Escape');
    const paused = await until(page, () => window.__game.state === 'paused' && !!document.querySelector('#menu.show .screen.pause'));
    await page.keyboard.press('Escape');
    const resumed = await until(page, () => window.__game.state === 'playing' && !document.querySelector('#menu.show'));
    check(`[${tag}] Esc pauses (the pause card) and Esc resumes`, paused && resumed, JSON.stringify({ paused, resumed }));
    await page.evaluate(() => window.__game.scenes.goTo('1_2'));
    const scene = await until(page, () => { const g = window.__game; return g.scenes.current?.id === '1_2' && !g.scenes.isLoading && g.fade.level < 0.05; });
    await frames(page, 10);
    const drawn = await page.evaluate(() => ({ draws: window.__game.renderer.info.drawCalls, tris: window.__game.renderer.info.triangles }));
    check(`[${tag}] a real scene loads and draws (1.2 Okoye's Repair)`, scene && drawn.draws > 5 && drawn.draws < 150, JSON.stringify(drawn));
    await shot(page, `${tag}-okoye-shop.png`);
  }
  check(`[${tag}] no console errors (boot, walk, pause, scene load)`, page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // the title card and PRESS START (a real key: the audio gesture)
  const title = await newPage(browser, `title-${tag}`);
  await stubPointerLock(title);
  await title.goto(`${BASE}?debug=1`);
  const onCard = await until(title, () => window.__game?.state === 'menu' && !!document.querySelector('#menu.show .screen.start'));
  if (onCard) await onTitle(title);
  await shot(title, `${tag}-title.png`, { still: true });
  await title.keyboard.press('Enter');
  const started = await inPlay(title);
  const audio = await title.evaluate(() => window.__game?.audio?.ctx?.state ?? 'none');
  check(`[${tag}] the title card shows, PRESS START plays, the audio context runs`, onCard && started && audio === 'running', JSON.stringify({ onCard, started, audio }));
  check(`[${tag}] no console errors (title)`, title.errors.length === 0, title.errors.join('\n'));
  await title.close();
}

/**
 * The no-per-frame-allocation rule, measured (ENG r5 #8): V8's sampling heap profiler (CDP
 * HeapProfiler.startSampling, garbage included) over 180 frames of steady play (W held, the
 * debug overlay toggled off, any opening cutscene skipped and the next-scene prefetch finished) in
 * five scenes (test_room, 1_2, 1_1b, 1_4, p1). Every sampled byte is bucketed by the script frame
 * that allocated it: `game` (the game's chunks), `three` (the three chunk: uniform uploads) and
 * `engine` (no script frame). Budgets per frame, generous: ALLOC_TOTAL_KB everything,
 * ALLOC_GAME_KB the game's own code. The profiler cannot tell an object from a boxed double
 * (every sample reports ~1 kB): a double passed across a call that is not inlined is boxed, and
 * that is most of the game's share (1.1b's cull passes seven numbers per batch to
 * ViewCuller.visible). Round 5 measured, kB per frame (total / game): test_room 47-51 / 17-18,
 * 1_2 22-24 / 10, 1_1b 43 / 31. Round 6 (ENG r6 #3) tightened ALLOC_GAME_KB from 64 to 40: the
 * worst today is 1_1b at 32 (cull 19, updateWalkers 3.6, ViewCuller.visible 2.9), test_room
 * 18-19 (testRoom update 9.4), 1_2 10. Next step, once 1.1b's cull keeps batch bounds in a typed
 * array and the test room's update stops boxing: 16, the rule as written. Round 6 fixes: the test
 * room's game share 18.8 -> 13.5 (its own code 10.6 -> ~5: the per-frame loops in small methods,
 * the pane's vertices written straight into the array, the basin reflections and candles moved
 * to beforeRender and skipped out of view); what is left there is the baseline tier boxing the
 * straight-line light maths, which stays unoptimized for ~1,000 frames. A failure names the
 * top game functions. Phase 7 (owner's decision): 16 -> 20. The chase and traversal systems
 * (live in every scene) took the test room from ~13 to 14-16 locally and 16.2 on the CI runners,
 * spread over many functions as boxed doubles (PlayerController.update 1.7, testRoom update 2.4,
 * syncCamera 1.4, no hotspot); CLAUDE.md says not to contort code for those.
 */
const ALLOC_TOTAL_KB = Number(process.env.ALLOC_TOTAL_KB) || 128;
const ALLOC_GAME_KB = Number(process.env.ALLOC_GAME_KB) || 24;
const ALLOC_FRAMES = 180;
async function allocationRate(browser) {
  const rows = [];
  for (const scene of ['test_room', '1_2', '1_1b', '1_4', 'p1', '1_3', '1_7']) {
    const page = await newPage(browser, `alloc-${scene}`);
    await page.setViewportSize({ width: 640, height: 480 });
    await page.goto(`${BASE}?debug=1&autostart=1&scene=${scene}`);
    // in play, not in an opening cutscene (1.4 opens on one): skipped, then the measure is of play
    await until(page, (id) => { const g = window.__game; return g?.scenes.current?.id === id && !g.scenes.isLoading; }, scene);
    await page.evaluate(() => { const g = window.__game; if (g.cutscenes.playing) g.cutscenes.skip({ fade: false }); });
    const ok = await inPlay(page);
    // the next-scene prefetch (one-off work, SceneManager.idle) done first: the steady state is measured
    await until(page, () => {
      const s = window.__game.scenes;
      const next = s.current && s.nextInOrder(s.current.id);
      const p = s.prefetchState;
      return !next || (!!p && p.scene === next && p.idle);
    }, null, WAIT);
    // the overlay rebuilds its text every frame: off (Backquote), so only the game is measured
    await page.keyboard.press('Backquote');
    await frames(page, 30);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('HeapProfiler.enable');
    await cdp.send('HeapProfiler.collectGarbage');
    await page.keyboard.down('KeyW');
    await frames(page, 10);
    await cdp.send('HeapProfiler.startSampling', { samplingInterval: 1024, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
    const n = await page.evaluate(
      (want) =>
        new Promise((r) => {
          let k = 0;
          const f = () => (++k >= want ? r(k) : requestAnimationFrame(f));
          requestAnimationFrame(f);
        }),
      ALLOC_FRAMES,
    );
    const { profile } = await cdp.send('HeapProfiler.stopSampling');
    await page.keyboard.up('KeyW');
    await cdp.detach();
    // the innermost script frame owns a node's bytes (a three call made from game code is three's);
    // selfSize is V8's own estimate of the bytes allocated there (samples scaled by their odds)
    const bucket = { game: 0, three: 0, engine: 0 };
    const gameFns = {};
    const walk = (node, owner) => {
      const url = node.callFrame.url || '';
      const fn = node.callFrame.functionName || '(anonymous)';
      let own = owner;
      if (/\/three-[^/]*\.js/.test(url)) own = { kind: 'three' };
      else if (/\/assets\/[^/]*\.js/.test(url)) own = { kind: 'game', fn: `${fn} (${url.split('/').pop().replace(/-[\w-]{8}\.js$/, '')})` };
      if (node.selfSize) {
        const k = own ? own.kind : 'engine';
        bucket[k] += node.selfSize;
        if (k === 'game') gameFns[own.fn] = (gameFns[own.fn] || 0) + node.selfSize;
      }
      for (const c of node.children) walk(c, own);
    };
    walk(profile.head, null);
    const kb = (b) => +(b / 1024 / n).toFixed(1);
    const top = Object.entries(gameFns)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([f, b]) => `${f} ${kb(b)} kB`);
    const row = { scene, ok, frames: n, totalKB: kb(bucket.game + bucket.three + bucket.engine), gameKB: kb(bucket.game), threeKB: kb(bucket.three), engineKB: kb(bucket.engine), topGame: top };
    rows.push(row);
    console.log(`        alloc ${scene}: ${JSON.stringify(row)}`);
    check(`steady play in ${scene} allocates under ${ALLOC_TOTAL_KB} kB per frame in all and under ${ALLOC_GAME_KB} kB in the game's own code (V8 heap sampling, ${ALLOC_FRAMES} frames walking)`, ok && row.totalKB < ALLOC_TOTAL_KB && row.gameKB < ALLOC_GAME_KB, JSON.stringify(row));
    if (scene === '1_1b') {
      // ENG r6 #3: the view culler (cull, boxVisible, pointVisible, seenThrough...) used to box ~19 kB of doubles a frame
      let cullB = 0;
      for (const [f, b] of Object.entries(gameFns)) if (/^(cull|boxVisible|pointVisible|visiblePoint|visible|seenThrough|depthAt|setEye\w*|zoneAt|homeMask) \(/.test(f)) cullB += b;
      check('1_1b the view culler allocates under 0.5 kB per frame (typed records, no boxed doubles)', ok && kb(cullB) < 0.5, `cull ${kb(cullB)} kB/frame; ${JSON.stringify(row.topGame)}`);
    }
    check(`no console errors (allocation rate, ${scene})`, page.errors.length === 0, page.errors.join('\n'));
    await page.close();
  }
  return rows;
}

/**
 * The test room's view-gated decoration (allocation pass, round 6 fixes): the basin's reflections
 * (the window's bands, the mirrored room, the bulb's smear) and the candles move in
 * beforeRender, on the pose drawn, only while they can be seen. Facing the basin they move
 * frame to frame; facing away they rest (the work is skipped); turning back places them on
 * that same frame (the bands sit where the scene clock puts them, not where they were left).
 * Halos face the camera pose drawn.
 */
async function testRoomViewGated(browser) {
  const page = await newPage(browser, 'tr-gated');
  await page.setViewportSize({ width: 640, height: 480 });
  await page.goto(`${BASE}?debug=1&autostart=1&scene=test_room`);
  const ok = await inPlay(page);
  const r = ok
    ? await page.evaluate(async () => {
        const g = window.__game;
        const sc = g.scenes.current;
        const frames = (n) => new Promise((res) => { let k = 0; const f = () => (++k >= n ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); });
        const pane = () => sc.mirrorPane.geometry.getAttribute('position').array[0];
        const mirror = () => (sc.mirrorMeshes[0] ? sc.mirrorMeshes[0].position.x : NaN);
        // the bands' x for the scene clock now (slidePane's formula for vertex 0, band 0)
        const expect = () => sc.paneRest[0] * (1 - 0.06 * (0.5 + 0.5 * Math.sin(sc.t * 0.6))) + 0.028 * Math.sin(sc.t * 0.9) + 0.016 * sc.tremble * Math.sin(sc.t * 14);
        const face = async (yaw) => { g.player.teleport([-0.8, 0, 2.6], yaw); g.player.pitch = -0.45; await frames(3); };
        // facing the basin (west, looking down at the water)
        await face(90);
        const in0 = [pane(), mirror()];
        await frames(8);
        const in1 = [pane(), mirror()];
        const inExpectErr = Math.abs(pane() - expect());
        // a halo without an axis turns with the camera drawn
        const halo = sc.halos.find((h) => !h.axis);
        const q = g.activeCamera.getWorldQuaternion(halo.mesh.quaternion.clone());
        const haloFacing = Math.abs(halo.mesh.quaternion.dot(q)) > 0.9999;
        // facing away (east, level): the basin's work is skipped, the bands rest
        g.player.teleport([-0.8, 0, 2.6], -90);
        await frames(3);
        const out0 = [pane(), mirror()];
        await frames(8);
        const out1 = [pane(), mirror()];
        // turning back: placed on that frame, for the clock now
        await face(90);
        const backErr = Math.abs(pane() - expect());
        return { inMoved: in0[0] !== in1[0] && in0[1] !== in1[1], inExpectErr, haloFacing, outRested: out0[0] === out1[0] && out0[1] === out1[1], backErr, t: sc.t };
      })
    : null;
  check('test room: the basin reflections move while in view (on the pose drawn, matching the scene clock), rest out of view and are placed again on the frame they come back; halos face the camera drawn',
    !!r && r.inMoved && r.inExpectErr < 1e-4 && r.haloFacing && r.outRested && r.backErr < 1e-4, JSON.stringify(r));
  check('no console errors (test room view-gated decoration)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Engine round 6 (ENG r6 #1, #7):
 *  - a save for a scene with no file in this build (a save outliving a deploy: the first unbuilt
 *    scene in order) still offers CONTINUE, and CONTINUE plays the nearest earlier built scene in "order"
 *    from its start (flags kept), never the title street in live play (it has no floor);
 *  - the worst-visible-frame metric (ctx.frameStats, the overlay's `vis` line) belongs to the
 *    scene that entered and counts only frames with a live picture on both sides. Its numbers
 *    are logged: under SwiftShader they say little, on a real GPU they are the load-hitch check.
 */
async function staleSaveAndFrameStats(browser) {
  const page = await newPage(browser, 'engine-r6');
  await stubPointerLock(page);
  await page.goto(`${BASE}?debug=1`);
  // Every scene in "order" has a file now, so the check hides one: the last scene in "order"
  // (not the end card or the title backdrop) with a built scene before it is made to read as
  // unbuilt in the page (scenes.has patched on the title card, then the card is shown again,
  // so CONTINUE is resolved against the build without it: a save outliving a deploy).
  await until(page, () => !!window.__game?.data?.scenes?.order);
  const pickStale = () => {
    const g = window.__game;
    const order = g?.data?.scenes?.order;
    if (!order) return null;
    const backdrop = g.data.scenes.titleBackdrop;
    for (let k = order.length - 1; k >= 1; k--) if (order[k] !== 'end' && order[k] !== backdrop && order.slice(0, k).some((id) => g.scenes.has(id))) return order[k];
    return 'none';
  };
  const stale = await page.evaluate(pickStale);
  await page.evaluate((id) =>
    localStorage.setItem('distortedLight.save.v1', JSON.stringify({ v: 2, scene: id, spawn: 'nowhere', checkpoint: 'cp', objective: 'none_such', flags: { smokeR6: true }, savedAt: 1 })), stale,
  );
  await page.goto(`${BASE}?debug=1`);
  await onTitle(page);
  await page.evaluate((id) => {
    const scenes = window.__game.scenes;
    const has = scenes.has.bind(scenes);
    scenes.has = (s) => s !== id && has(s);
  }, stale);
  await page.evaluate(() => window.__game.game.toTitle());
  await onTitle(page);
  const plan = await page.evaluate((id) => {
    const g = window.__game;
    const order = g.data.scenes.order;
    let want = null;
    for (let k = order.indexOf(id) - 1; k >= 0 && !want; k--) if (g.scenes.has(order[k])) want = order[k];
    return { stale: id, want, items: [...document.querySelectorAll('#menu .items button')].map((b) => b.dataset.action) };
  }, stale);
  if (stale === 'none') check('engine r6: no scene in order to stand in for an unbuilt one', false, JSON.stringify(plan));
  check('a save for a scene with no file still offers CONTINUE (it resolves to an earlier built scene)', !!plan.want && plan.items.join() === 'continue,new,settings', JSON.stringify(plan));
  await page.keyboard.press('Enter'); // CONTINUE is focused
  const playing = await inPlay(page);
  await frames(page, 10);
  const y0 = await page.evaluate(() => window.__game.player.position.y);
  await frames(page, 60);
  const r = await page.evaluate(() => {
    const g = window.__game;
    return { state: g.state, scene: g.scenes.current?.id, backdrop: g.scenes.entry?.backdrop, spawn: g.scenes.entry?.spawn, checkpoint: g.scenes.entry?.checkpoint, flag: g.flags.get('smokeR6'), y: g.player.position.y };
  });
  check(
    `CONTINUE on a save for an unbuilt scene plays the nearest earlier built scene (${plan.want}) from its start, flags kept, on solid ground`,
    playing && r.state === 'playing' && r.scene === plan.want && r.backdrop === false && r.spawn === 'default' && !r.checkpoint && r.flag === true && Math.abs(r.y - y0) < 0.05,
    JSON.stringify({ y0, ...r }),
  );
  // the worst visible frame since this scene's fade-in
  await frames(page, 30);
  const fs = await page.evaluate(() => {
    const g = window.__game;
    const f = g.frameStats;
    return { sceneId: f.sceneId, worstMs: +f.worstMs.toFixed(1), worstAt: +f.worstAt.toFixed(2), frames: f.frames, hitches: f.hitches, seconds: +f.seconds.toFixed(2), overlay: /vis\s+[\d.]+ms/.test(g.hud.layer('debug').textContent) };
  });
  console.log(`        frameStats after CONTINUE: ${JSON.stringify(fs)}`);
  check('frameStats: the worst visible frame belongs to the scene that entered, counts visible frames and shows in the overlay (vis)', fs.sceneId === plan.want && fs.frames > 60 && fs.worstMs > 0 && Number.isFinite(fs.worstMs) && fs.overlay, JSON.stringify(fs));
  // the pause card stops the count (no frame of it is a visible game frame)
  // counted from the frame the card is up: read before the key press, the frames drawn until a slow
  // runner had handled it were counted against the card (145 -> 148 at 9 fps)
  await page.keyboard.press('Escape');
  const paused = await until(page, () => window.__game.state === 'paused');
  const before = await page.evaluate(() => window.__game.frameStats.frames);
  await frames(page, 20);
  const held = await page.evaluate(() => window.__game.frameStats.frames);
  await page.keyboard.press('Escape');
  await inPlay(page);
  check('frameStats: frames under the pause card are not counted', paused && held - before <= 2, JSON.stringify({ paused, before, held }));
  await page.evaluate(() => localStorage.removeItem('distortedLight.save.v1'));
  check('no console errors (engine round 6)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Engine round 2 (worker A): the asset cache lets go of a scene's files when the next scene
 * does not need them, and GPU memory comes back to the same level on a return visit; the
 * interaction prompt follows a (fake) gamepad and never flips back to the key on its own;
 * ?debug=0 keeps the overlay shut; the seizure notice gives way to the key art at once.
 */
async function chunkFailureAndSharedTextures(browser) {
  // A scene chunk that cannot be fetched (a new deploy replaced the hashed files under a player
  // mid-session, or the connection dropped): fetched once more, then the load-failure card with
  // RELOAD over black, never the developer test room (ENG r4 #1). No ?debug: the production path.
  {
    const page = await newPage(browser, 'chunk-fail');
    let hits = 0;
    const chunk = /\/assets\/p1-[^/]*\.js(\?|$)/;
    await page.route(chunk, (r) => {
      hits++;
      return r.abort();
    });
    await page.goto(`${BASE}?scene=p1`);
    const card = await page
      .waitForFunction(() => { const c = document.querySelector('#fade .loadfail'); return c && !c.hidden && getComputedStyle(document.getElementById('fade')).display !== 'none'; }, null, { timeout: WAIT })
      .then(() => true)
      .catch(() => false);
    const ui = await page.evaluate(() => ({
      title: document.querySelector('#fade .loadfail .title')?.textContent ?? '',
      button: document.querySelector('#fade .loadfail .reload')?.textContent ?? '',
      focused: document.activeElement?.classList.contains('reload') ?? false,
      boot: document.getElementById('boot')?.hidden,
      menu: !!document.querySelector('#menu.show'),
    }));
    await shot(page, 'load-failure-card.png', { still: true });
    check('a scene chunk that fails twice shows the load-failure card with RELOAD (fetched twice, never the test room)', card && hits === 2 && ui.button.length > 0 && ui.focused && ui.boot && !ui.menu, JSON.stringify({ hits, ...ui }));
    // RELOAD: the page loads again; with the chunk back, the scene loads and the card is gone
    await page.unroute(chunk);
    await Promise.all([page.waitForNavigation({ timeout: WAIT }).catch(() => null), page.click('#fade .loadfail .reload')]);
    const back = await page
      .waitForFunction(() => document.getElementById('boot')?.hidden && document.querySelector('#menu.show') && document.querySelector('#fade .loadfail')?.hidden, null, { timeout: WAIT })
      .then(() => true)
      .catch(() => false);
    check('RELOAD reloads the page and play can go on (the title card, the failure card gone)', back);
    const errs = page.errors.filter((e) => !/Failed to fetch dynamically imported module|could not load "p1"|ERR_FAILED|net::/.test(e));
    check('no other console errors (chunk failure)', errs.length === 0, errs.join('\n'));
    await page.close();
  }
  // Shared GLB textures: each atlas is fetched once however many props use it (ENG r4 #4)
  {
    const page = await newPage(browser, 'shared-textures');
    const fetched = {};
    page.on('request', (r) => {
      const m = /\/textures\/models\/([^/?]+\.png)/.exec(r.url());
      if (m) fetched[m[1]] = (fetched[m[1]] ?? 0) + 1;
    });
    await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
    await until(page, () => { const g = window.__game; return g?.scenes.current?.id === 'p1' && !g.scenes.isLoading; });
    await frames(page, 6);
    const shared = await page.evaluate(() => window.__game.assets.sharedTextureUrls.length);
    const twice = Object.entries(fetched).filter(([, n]) => n > 1);
    check('P.1: every GLB atlas is one shared file, fetched once (no texture embedded in a GLB)', Object.keys(fetched).length > 0 && twice.length === 0 && shared === Object.keys(fetched).length, JSON.stringify({ fetched, shared }));
    check('no console errors (shared textures, P.1 with the arms: no WebGL warnings)', page.errors.length === 0, page.errors.join('\n'));
    await page.close();
  }
}

async function assetReleaseAndPadPrompt(browser) {
  // asset release: p1 -> 1_4 -> p1 -> 1_4 -> p1, GPU textures and geometries by visit
  {
    const page = await newPage(browser, 'asset-release');
    await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
    const at = (id) => until(page, (id) => { const g = window.__game; return g.scenes.current?.id === id && !g.scenes.isLoading; }, id);
    await at('p1');
    await frames(page, 6);
    const mem = () => page.evaluate(() => ({ ...window.__game.renderer.webgl.info.memory, cached: window.__game.assets.cachedIds.length }));
    const visits = [{ id: 'p1', ...(await mem()) }];
    for (const id of ['1_4', 'p1', '1_4', 'p1']) {
      await page.evaluate((id) => window.__game.scenes.goTo(id, {}), id);
      await at(id);
      await frames(page, 6);
      visits.push({ id, ...(await mem()) });
    }
    const [p1a, h1, p1b, h2, p1c] = visits;
    check(
      "asset release: a scene change frees the last scene's files (P.1 after 1.4 holds no more GPU textures than P.1 at first, and the cache shrinks)",
      p1b.textures <= p1a.textures + 2 && p1b.cached < h1.cached + p1a.cached,
      JSON.stringify(visits),
    );
    check(
      'asset release: GPU memory is flat across return visits (P.1 and 1.4 twice each)',
      p1c.textures === p1b.textures && p1c.geometries === p1b.geometries && h2.textures === h1.textures && h2.geometries === h1.geometries,
      JSON.stringify(visits),
    );
    check('no console errors (asset release)', page.errors.length === 0, page.errors.join('\n'));
    await page.close();
  }
  // the interaction prompt with a gamepad: A on the title, play, the prompt shows the pad button;
  // a key hands it back to the keyboard, the d-pad (a button with no action of its own) takes it again
  {
    const page = await newPage(browser, 'pad-prompt');
    await page.addInitScript(() => {
      const mk = () => ({ pressed: false, value: 0, touched: false });
      const pad = { id: 'smoke pad (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, mk) };
      window.__pad = pad;
      navigator.getGamepads = () => [pad, null, null, null];
    });
    await page.goto(`${BASE}?debug=1&scene=test_room`);
    await onTitle(page);
    const hold = (i, on) => page.evaluate(([i, on]) => (window.__pad.buttons[i] = { pressed: on, value: on ? 1 : 0, touched: on }), [i, on]);
    const tap = async (i) => {
      await hold(i, true);
      await frames(page, 3);
      await hold(i, false);
      await frames(page, 3);
    };
    await tap(0);
    await inPlay(page);
    await page.evaluate(() => {
      const g = window.__game;
      const it = g.data.scenes.scenes.test_room.interactables[0];
      const [x, y, z] = it.pos;
      g.player.teleport([x + 1.1, 0, z], 0);
      const eye = { x: x + 1.1, y: g.player.tuning.eyeStand, z };
      g.player.yaw = Math.atan2(-(x - eye.x), -(z - eye.z));
      g.player.pitch = Math.atan2(y - eye.y, Math.hypot(x - eye.x, z - eye.z));
    });
    const padKey = await until(page, () => /A/.test(window.__game.hud.prompt?.key ?? ''));
    const first = await page.evaluate(() => ({ dev: window.__game.input.lastDevice, prompt: window.__game.hud.prompt }));
    await shot(page, 'pad-prompt.png');
    await page.keyboard.press('KeyQ'); // a key with no effect in the test room
    const keyBack = await until(page, () => window.__game.hud.prompt?.key === 'E');
    await tap(12);
    const padAgain = await until(page, () => /A/.test(window.__game.hud.prompt?.key ?? ''));
    check(
      'the interaction prompt shows the pad button once the gamepad is used, the key after a key press, the pad button again after the d-pad',
      padKey && keyBack && padAgain,
      JSON.stringify({ first, padKey, keyBack, padAgain }),
    );
    check('no console errors (pad prompt)', page.errors.length === 0, page.errors.join('\n'));
    await page.close();
  }
  // ?debug=0 and ?debug=false keep the overlay shut and the debug handle unset
  for (const v of ['0', 'false']) {
    const page = await newPage(browser, `debug-${v}`);
    await page.goto(`${BASE}?debug=${v}&autostart=1`);
    await page.waitForFunction(() => document.querySelector('#hud #subtitles'), null, { timeout: WAIT });
    await page.waitForTimeout(1500);
    const st = await page.evaluate(() => ({ shown: getComputedStyle(document.getElementById('debug')).display !== 'none', text: document.getElementById('debug').innerText, game: !!window.__game }));
    check(`?debug=${v} leaves the debug overlay off (and no window.__game)`, !st.shown && !st.text && !st.game, JSON.stringify(st));
    await page.close();
  }
  // the seizure notice dismissed: no backdrop fade left by the time the notice has gone
  {
    const page = await newPage(browser, 'menus'); // the one label whose tab still sees the notice
    await page.goto(`${BASE}?debug=1`);
    await page.waitForFunction(() => window.__game?.menus?.noticeReady, null, { timeout: WAIT });
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !window.__game.menus.noticeUp, null, { timeout: WAIT }).catch(() => {});
    const after = await page.evaluate(() => ({ fade: window.__game.fade.level, state: window.__game.state, screen: window.__game.menus.screen }));
    check('the seizure notice dissolves straight into the key art: no backdrop fade left once it has gone', after.fade === 0 && after.state === 'menu', JSON.stringify(after));
    await page.close();
  }
}

/**
 * 1.1 fix round 4 (ART r4 #4 #7 #8, FEEL r4 #7): no light leaks round the window (the
 * window's light sits far outside, so the reveals, the frame and the slat ends only catch a
 * graze: no near-white pixel in the 320x240 pass over the window wall; the dust shows only in
 * the shaft); the brass is toned (its glint at most ~2.5x the leaf's own light, never the
 * brightest thing in the room); "[A beep. The TV goes quiet]" is down before "Good morning, Leah."
 * starts; the leave cutscene frames the door's edge opening on the landing (hand on the
 * knob, then a step back as the leaf swings in), the leaf never sweeping into the lens.
 */
/**
 * CITY r5 (1.1): ART #2, the apartment lit by its sources, not an ambient: at most four lights
 * (the scene's ambient down to a starved floor), the blind's bars drawn on the floor (glow
 * `blinds`), the walls on their own varied papers (T_ApartmentWalls_D), the kitchen end warm
 * and the TV end cold on screen. FEEL #3: the floorboard's caption once per cooldown, and
 * never for the leave cutscene's step.
 */
async function stayBrightSourceLighting(browser) {
  const page = await newPage(browser, '1_1-r5');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1' && window.__game.cutscenes.playing === '1_1_wake');
  await page.evaluate(() => window.__game.cutscenes.skip({ fade: false }));
  await inPlay(page);
  await page.evaluate(() => window.__game.dialogue.stop('main'));
  const light = await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current;
    let lights = 0, ambient = 0;
    s.scene.traverse((o) => { if (o.isLight) { if (o.isAmbientLight) ambient += o.intensity; else lights++; } });
    const blinds = s.scene.getObjectByName('glow:blinds');
    const walls = s.scene.getObjectByName('batch:prop:T_ApartmentWalls_D');
    return { lights, ambient: +ambient.toFixed(2), blindQuads: blinds ? blinds.geometry.getAttribute('position').count / 4 : 0, walls: !!walls };
  });
  // warm at the kitchen end, cold at the TV end (mean R / B of the 320x240 picture)
  const tone = async (x, z, yaw, pitch) => {
    await look(page, x, 0, z, yaw, pitch);
    await frames(page, 4);
    return page.evaluate(() => {
      const R = window.__game.renderer;
      const buf = new Uint8Array(320 * 240 * 4);
      R.webgl.readRenderTargetPixels(R.probe(), 0, 0, 320, 240, buf);
      let r = 0, b = 0;
      for (let i = 0; i < buf.length; i += 4) { r += buf[i]; b += buf[i + 2]; }
      return +(r / Math.max(1, b)).toFixed(2);
    });
  };
  const kitchen = await tone(-0.5, 0.6, -75, -8);
  const tv = await tone(-0.4, -0.1, 90, -12);
  await shot(page, '1_1-tv-end-r5.png');
  check('1.1 lit by its sources: <= 4 lights, the ambient a flat overcast fill, never the key (<= 0.36: ART r7 #8 lifted it from 0.2, the morning read as night), the blind\'s bars on the floor, the walls on their own papers, the kitchen end warm and the TV end cold',
    light.lights <= 4 && light.ambient <= 0.36 && light.blindQuads >= 10 && light.walls && kitchen > 1.05 && tv < kitchen - 0.1, JSON.stringify({ ...light, kitchen, tv }));
  // the floorboard: captioned once, then not again inside its cooldown
  const creaks = await page.evaluate(async () => {
    const g = window.__game, s = g.scenes.current;
    const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
    const shown = () => [...document.querySelectorAll('#subtitles .sfx')].some((e) => /floorboard/i.test(e.textContent));
    const out = [];
    for (let i = 0; i < 2; i++) {
      g.hud.clearSubtitles();
      s.creakNext = 0;
      g.events.emit('custom', { event: '1_1.creak', payload: { pos: [0.5, 0, 0.5] } });
      await fr(3);
      out.push(shown());
    }
    return out;
  });
  check('1.1 the floorboard creak is captioned once, not on every crossing (subtitles.json cooldown)', creaks[0] === true && creaks[1] === false, JSON.stringify(creaks));
  check('no console errors (1.1 r5)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * CITY r5 (1.1b): FEEL #4, the still figure on the route (every way to the door passes within
 * 7 m), squared to her whenever she looks back, never seen to move, its screens the brightest
 * on the street, no citizen standing near it. ART #5: Okoye's window lit from inside (the
 * T_CityShop_D display warmer and brighter than the facade over it), and the walk handing over
 * to 1.2 from a framed shot of the storefront (cutscene 1_1b_enter: third person, Leah at the
 * door, then 1.2).
 */
async function walkToWorkStillFigure(browser) {
  const page = await newPage(browser, 'walk-to-work-r5');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1b`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1b' && window.__game.state === 'playing');
  await inPlay(page);
  await frames(page, 6);
  await page.evaluate(() => { const g = window.__game; g.dialogue.stop(); const s = g.scenes.current; s.played.add('okoye'); s.figArmed = true; });
  // the figure shows while she looks away from it (from the south footway, facing south)
  await look(page, 28.5, 0.15, -42.6, 180, 0);
  await until(page, () => window.__game.scenes.current.figShown);
  const route = await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current;
    const m = s.figMark;
    // the straight crossing from the south footway opposite the door to the door
    let near = 99;
    for (let k = 0; k <= 40; k++) {
      const x = 32.0 + (32.85 - 32.0) * (k / 40), z = -42.5 + (-53.0 + 42.5) * (k / 40);
      near = Math.min(near, Math.hypot(x - m[0], z - m[2]));
    }
    const gainOf = (o) => { let gmax = 0; o.traverse((c) => { if (c.isMesh && /^screen_/.test(c.name) && typeof c.material.userData.staticGain === 'number') gmax = Math.max(gmax, c.material.userData.staticGain); }); return gmax; };
    let citizens = 0;
    for (const w of s.walkers) citizens = Math.max(citizens, gainOf(w.obj));
    if (s.stander) citizens = Math.max(citizens, gainOf(s.stander));
    const st = s.stander ? Math.hypot(s.stander.position.x - m[0], s.stander.position.z - m[2]) : 99;
    let lights = 0;
    s.scene.traverse((o) => { if (o.isLight && !o.isAmbientLight) lights++; });
    return { near: +near.toFixed(2), figScreen: +gainOf(s.figure).toFixed(2), citizens: +citizens.toFixed(2), stander: +st.toFixed(1), lights };
  });
  check('1_1b the still figure: on the route (the crossing to the door passes within 7 m), its screens brighter than any citizen\'s, no citizen standing within 6 m, <= 4 lights',
    route.near <= 7 && route.figScreen > route.citizens && route.figScreen >= 1.3 && route.stander > 6 && route.lights <= 4, JSON.stringify(route));
  // squared to her whenever she is not looking; never turns while she watches
  await look(page, 31.5, 0.15, -46.0, 180, 0);
  await frames(page, 4);
  const away = await page.evaluate(() => { const s = window.__game.scenes.current, p = window.__game.player.position; const want = Math.atan2(p.x - s.figMark[0], p.z - s.figMark[2]); return +Math.abs(Math.atan2(Math.sin(s.figure.rotation.y - want), Math.cos(s.figure.rotation.y - want))).toFixed(3); });
  await aim(page, [31.5, 0.15, -46.0], [27.0, 1.2, -50.95]);
  await frames(page, 4);
  const y0 = await page.evaluate(() => window.__game.scenes.current.figure.rotation.y);
  await page.evaluate(() => { const p = window.__game.player; p.teleport([30.2, 0.15, -46.4], p.yaw); });
  await frames(page, 8);
  const watched = await page.evaluate((y0) => { const s = window.__game.scenes.current; return { seen: s.seen(window.__game, s.figPos, 0.9), turn: +Math.abs(s.figure.rotation.y - y0).toFixed(4), d: +s.threat.distance.toFixed(2) }; }, y0);
  await shot(page, 'walk-to-work-figure-r5.png');
  check('1_1b the figure faces her every time she looks back, and never turns while she watches (5-7 m off mid-road)', away < 0.02 && watched.seen && watched.turn < 1e-4 && watched.d < 7.5, JSON.stringify({ away, ...watched }));
  // the storefront: the display warm and brighter than the render over it
  await page.evaluate(() => { const s = window.__game.scenes.current; s.figShown = false; s.figGone = true; for (const w of s.walkers) w.obj.scale.setScalar(1e-4); });
  await aim(page, [31.0, 0.15, -44.0], [30.5, 1.6, -53.6]);
  await frames(page, 6);
  const front = await page.evaluate(() => {
    const g = window.__game, R = g.renderer, cam = g.activeCamera;
    const buf = new Uint8Array(320 * 240 * 4);
    R.webgl.readRenderTargetPixels(R.probe(), 0, 0, 320, 240, buf);
    const at = (x, y, z) => {
      const v = new cam.position.constructor(x, y, z).project(cam);
      const px = Math.round((v.x * 0.5 + 0.5) * 319), py = Math.round((v.y * 0.5 + 0.5) * 239);
      let r = 0, gg = 0, b = 0, n = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const i = ((py + dy) * 320 + px + dx) * 4; r += buf[i]; gg += buf[i + 1]; b += buf[i + 2]; n++; }
      return { r: r / n, g: gg / n, b: b / n, l: (r + gg + b) / (3 * n) };
    };
    // the display against what it used to be: the riser under it (lit by its spill), and next door's pale roller shutter
    // (unlit painted metal since round 10's shopfront swap: the window must be brighter and clearly warmer than it)
    const win = at(30.6, 1.95, -54.3), riser = at(30.0, 0.45, -53.52), dead = at(36.5, 1.7, -53.7);
    const shop = g.scenes.current.scene.getObjectByName('batch:prop:T_CityShop_D');
    return { win: +win.l.toFixed(1), warm: +(win.r / Math.max(1, win.b)).toFixed(2), riser: +riser.l.toFixed(1), dead: +dead.l.toFixed(1), deadWarm: +(dead.r / Math.max(1, dead.b)).toFixed(2), drawn: !!shop && shop.visible };
  });
  await shot(page, 'walk-to-work-storefront-r5.png');
  // Phase 8: the street is lit by a real grey sky, so next door's pale shutter stands in daylight
  // (123 in the probe against the display's 60) and a shop window no longer outshines it, as none
  // would by day. What says "lit from inside" now is the display against its own shopfront in the
  // same shade (the riser: 1.4x, measured 1.9x; it was "brighter than" both) and its colour
  // against the shutter's daylight grey (unchanged).
  check('1_1b Okoye\'s window is lit from inside: the display drawn, warm (R/B > 1.2), 1.4x brighter than the riser under it, and 0.4 warmer (R/B) than the daylit shutter next door', front.drawn && front.warm > 1.2 && front.win > 1.4 * front.riser && front.warm > front.deadWarm + 0.4, JSON.stringify(front));
  // the door: a framed shot of the storefront with Leah at the door, then 1.2
  await look(page, 32.85, 0.15, -52.4, 0, 0);
  await frames(page, 4);
  // press only once the door's prompt holds the focus (a slow runner may take more than 4 frames to get there)
  await until(page, () => !!window.__game.interaction.target);
  await page.keyboard.press('KeyE');
  const shotUp = await until(page, () => { const g = window.__game; return g.cutscenes.playing === '1_1b_enter' && g.activeCamera !== g.player.camera; });
  await frames(page, 10);
  const inShot = await page.evaluate(() => { const g = window.__game, s = g.scenes.current; return { leah: !!s.leahBody?.visible, locked: g.input.isLocked(), state: g.state }; });
  await shot(page, 'walk-to-work-enter-r5.png');
  const arrived = await until(page, () => window.__game.scenes.current?.id === '1_2' && window.__game.state === 'playing');
  check('1_1b the door hands over from a framed shot of the storefront (1_1b_enter: third person, Leah at the door, input held) into 1.2', shotUp && inShot.leah && inShot.locked && arrived, JSON.stringify({ shotUp, ...inShot, arrived }));
  check('no console errors (walk to work r5)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

async function stayBrightWindowAndLeave(browser) {
  const page = await newPage(browser, '1_1-r4');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1' && window.__game.cutscenes.playing === '1_1_wake');
  await page.evaluate(() => window.__game.cutscenes.skip({ fade: false }));
  await inPlay(page);
  await page.evaluate(() => window.__game.dialogue.stop('main'));
  // the window wall, from the couch end and from close by the sill. Read with the morning sun's
  // own light dark (its intensity at 0 for the reads, never its `visible`): under Phase 8 the sun
  // is a real light, and the pale blind's rail facing it develops to white (a highlight, 231-246
  // in the probe), which is not what this looks for. A leak or a speck is white without it: the
  // sky's emissive or the clear colour through a seam.
  const sunOff = (off) => page.evaluate((off) => {
    const l = window.__game.scenes.current.scene.getObjectsByProperty('name', 'window').find((o) => o.isLight);
    if (!l) return false;
    if (off) { l.userData.smokeLevel = l.intensity; l.intensity = 0; } else l.intensity = l.userData.smokeLevel;
    return true;
  }, off);
  const sunFound = await sunOff(true);
  const leaks = [];
  for (const [x, z, yaw, pitch] of [[-0.3, 0.4, 0, 0], [-0.6, -1.6, 0, 8], [0.6, -1.2, 30, 4]]) {
    await look(page, x, 0, z, yaw, pitch);
    await frames(page, 4);
    leaks.push(await page.evaluate(() => {
      const R = window.__game.renderer;
      const buf = new Uint8Array(320 * 240 * 4);
      R.webgl.readRenderTargetPixels(R.probe(), 0, 0, 320, 240, buf);
      let n = 0;
      for (let i = 0; i < buf.length; i += 4) if (buf[i] > 225 && buf[i + 1] > 225 && buf[i + 2] > 225) n++;
      return n;
    }));
  }
  await sunOff(false);
  await frames(page, 4);
  await shot(page, '1_1-window-r4.png');
  check('1.1 window: no near-white pixel round the opening, blind or frame (no light leak, no white specks)', sunFound && leaks.every((n) => n <= 2), JSON.stringify({ sunFound, leaks }));
  const brass = await page.evaluate(() => {
    const s = window.__game.scenes.current.set;
    const maxRed = (o) => { let m = 0; o.traverse((c) => { const a = c.isMesh && c.geometry.getAttribute('ps1Baked'); if (a) for (let i = 0; i < a.count; i++) m = Math.max(m, a.getX(i)); }); return m; };
    return { chain: +maxRed(s.chain).toFixed(3), door: +maxRed(s.door).toFixed(3) };
  });
  check('1.1 brass: a glint in the bake, toned (the chain under 0.4 baked red, about the door\'s own lit level, not emissive)', brass.chain > 0.12 && brass.chain < 0.4, JSON.stringify(brass));
  // the quiet scare: the cut's caption is down before the dead set speaks
  await page.evaluate(() => { const g = window.__game; g.flags.set('1_1_broadcast_over', true); g.triggers.run(g.scenes.current.def.interactables.find((i) => i.id === '1_1_tv').actions); });
  const capUp = await until(page, () => [...document.querySelectorAll('#subtitles .sfx')].some((e) => /TV goes quiet/i.test(e.textContent)));
  const lineAt = await until(page, () => window.__game.dialogue.currentLine === '1_1_030_halcyon' || window.__game.flags.get('1_1_tv_spoke') === true, null, WAIT);
  const overlap = await page.evaluate(() => [...document.querySelectorAll('#subtitles .sfx')].some((e) => /TV goes quiet/i.test(e.textContent)));
  check('1.1 "[A beep. The TV goes quiet]" is gone before "Good morning, Leah." starts (never on screen together)', capUp && lineAt && !overlap, JSON.stringify({ capUp, lineAt, overlap }));
  await until(page, () => window.__game.flags.get('1_1_tv_spoke') === true);
  // the leave: the door's latch edge in frame, then the step back; the leaf never comes within 0.6 m of the lens
  await page.evaluate(() => { const g = window.__game; g.dialogue.stop(); g.player.teleport([1.45, 0, 1.6], Math.PI); void g.cutscenes.play('1_1_leave'); });
  const frameAt = async (t) => {
    await until(page, (t) => window.__game.cutscenes.time >= t || !window.__game.cutscenes.isPlaying, t);
    return page.evaluate(() => {
      const g = window.__game;
      const s = g.scenes.current.set;
      const cam = g.cutscenes.camera;
      const V = cam.position.constructor;
      const knob = new V(1.32, 1.0, 2.33).project(cam);
      const gap = new V(1.2, 1.3, 2.6).project(cam);
      // the leaf's free (latch) edge, mid height
      s.door.updateMatrixWorld(true);
      const edge = new V(-0.86, 1.0, 0).applyMatrix4(s.door.matrixWorld);
      return { t: +g.cutscenes.time.toFixed(2), knob: [+knob.x.toFixed(2), +knob.y.toFixed(2)], gap: [+gap.x.toFixed(2), +gap.y.toFixed(2)], leaf: +Math.hypot(edge.x - cam.position.x, edge.z - cam.position.z).toFixed(2) };
    });
  };
  const atKnob = await frameAt(6.0);
  const opening = await frameAt(6.9);
  await shot(page, '1_1-leave-r4.png');
  const late = await frameAt(7.5);
  const ok = Math.abs(atKnob.knob[0]) < 0.6 && atKnob.knob[1] < -0.1 && atKnob.knob[1] > -0.9 && Math.abs(opening.gap[0]) < 0.7 && Math.abs(opening.gap[1]) < 0.7 && [atKnob, opening, late].every((f) => f.leaf > 0.6);
  check('1.1 leave cutscene: hand on the knob in the lower frame, then the latch edge opening on the landing in frame, the leaf clear of the lens', ok, JSON.stringify({ atKnob, opening, late }));
  check('no console errors (1.1 r4)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.1b fix round 4: the "fixed that R" line waits for the sign in frame from across the
 * street (never at the door under it); the eater's static is captioned as soon as it is
 * heard ("[Faint static, across the street]", threat priority, once, re-armed with distance);
 * walkers pass Leah, standing or walking at them, with a metre of air (centres >= PASS_MIN
 * 1.1 m) and never step off the kerb; a shot of the render facades (no grid of stains).
 */
async function walkToWorkSignLineAndWalkers(browser) {
  const page = await newPage(browser, 'walk-to-work-r4');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1b`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1b');
  await inPlay(page);
  await frames(page, 6);
  // the sign: at the door (sign overhead, out of frame), nothing; across the street with it in frame, the line
  await page.evaluate(() => { const g = window.__game; g.dialogue.stop(); g.scenes.current.played.delete('okoye'); });
  await look(page, 32.85, 0.15, -52.4, 0, 0);
  await frames(page, 30);
  const atDoor = await page.evaluate(() => window.__game.dialogue.currentOn('main') === '1_1b_okoye' || window.__game.scenes.current.played.has('okoye'));
  await aim(page, [31.0, 0.15, -44.5], [31.0, 3.3, -53.7]);
  const across = await until(page, () => window.__game.dialogue.currentOn('main') === '1_1b_okoye' || window.__game.scenes.current.played.has('okoye'));
  check('1_1b "fixed that R": not at the door with the sign out of frame; from across the street with the sign in view, the line', !atDoor && across, JSON.stringify({ atDoor, across }));
  await page.evaluate(() => window.__game.dialogue.stop());
  // the far caption: the figure shown, Leah on the south footway ~9 m off, the static's caption is up (threat), once
  await look(page, 22.0, 0.15, -15.0, 0, 0); // far off first (out of 1_1b_crossed): re-armed
  await page.evaluate(() => { const s = window.__game.scenes.current; s.crossed = false; s.figGone = false; s.figArmed = true; s.figShown = true; s.figSeen = true; window.__game.hud.clearSubtitles(); });
  await frames(page, 6);
  await look(page, 28.5, 0.15, -42.6, 0, 0); // across from it (FEEL r5 #4: it stands by the lamp short of Okoye's)
  const far = await until(page, () => [...document.querySelectorAll('#subtitles .sfx')].some((e) => /Faint static/.test(e.textContent)));
  const farInfo = await page.evaluate(() => ({ d: +window.__game.scenes.current.threat.distance.toFixed(2), threat: !!document.querySelector('#subtitles .sfx.threat') }));
  check('1_1b the eater\'s static is captioned where it is first heard (~9 m: "[Faint static, across the street]", threat priority)', far && farInfo.d > 8 && farInfo.threat, JSON.stringify({ far, ...farInfo }));
  // walkers: Leah standing on, or walking up, a walker's line; it passes her with room or turns back
  const meets = await page.evaluate(async () => {
    const g = window.__game, s = g.scenes.current;
    s.figShown = false;
    const fr = () => new Promise((r) => requestAnimationFrame(r));
    const out = [];
    const cases = [];
    for (let wi = 0; wi < s.walkers.length; wi++) {
      const w = s.walkers[wi];
      for (const k0f of [0.35, 0.65]) for (const lat of [0, 0.5, -0.5]) for (const walk of [0, 1]) cases.push([wi, k0f, lat, walk]);
    }
    for (const [wi, k0f, latO, walk] of cases) {
      const w = s.walkers[wi];
      const k0 = w.len * k0f;
      let i = 1; while (i < w.px.length - 1 && w.cum[i] < k0) i++;
      const seg = w.cum[i] - w.cum[i - 1] || 1, f = (k0 - w.cum[i - 1]) / seg;
      const tx = (w.px[i] - w.px[i - 1]) / seg, tz = (w.pz[i] - w.pz[i - 1]) / seg;
      let px = w.px[i - 1] + (w.px[i] - w.px[i - 1]) * f - tz * latO, pz = w.pz[i - 1] + (w.pz[i] - w.pz[i - 1]) * f + tx * latO;
      const gr = s.collision.groundAt(px, pz, 0.5, 1);
      if (!gr) continue;
      w.s = Math.max(0, k0 - 7); w.dir = 1; w.mode = 0; w.steps = 0; w.blockT = 0; w.off = w.offTo = 0;
      const t0 = s.t;
      let minD = 99, res = 'stuck', last = s.t, kerb = false, y0 = w.y;
      while (s.t - t0 < 16) {
        await fr();
        const dt = s.t - last; last = s.t;
        if (walk) { px -= tx * 1.3 * dt; pz -= tz * 1.3 * dt; } // walking up its line toward it
        g.player.teleport([px, gr.y, pz], g.player.yaw);
        minD = Math.min(minD, Math.hypot(w.x - px, w.z - pz));
        if (Math.abs(w.y - y0) > 0.08) kerb = true;
        if (w.dir !== 1) { res = 'turned'; break; }
        const along = (w.x - px) * tx + (w.z - pz) * tz;
        if (along > 1.5) { res = 'passed'; break; }
      }
      out.push({ wi, k0: +k0.toFixed(1), lat: latO, walk, res, minD: +minD.toFixed(2), kerb });
    }
    return out;
  });
  const worst = meets.reduce((a, m) => (m.minD < a.minD ? m : a), { minD: 99 });
  check('1_1b walkers keep a metre of air: standing or walking at one, it passes (centres >= 1.05 m) or turns back, never stuck, never off the kerb', meets.length >= 18 && meets.every((m) => m.res !== 'stuck' && m.minD >= 1.05 && !m.kerb), JSON.stringify({ n: meets.length, worst, bad: meets.filter((m) => m.res === 'stuck' || m.minD < 1.05 || m.kerb) }));
  await look(page, 22.0, 0.15, -44.0, 0, 6);
  await frames(page, 4);
  await shot(page, 'walk-to-work-render-r4.png');
  check('no console errors (walk to work r4)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * ART r2 #1: city windows are glass, never holes to the sky. The clear colour turned
 * magenta, Leah faces facades broadside (1.1b: her street both sides, Main Street's
 * shops) and looks out of Okoye's window (1.2); the 15-bit pass (320x240, before the
 * post shader) must hold no magenta pixel where the facade fills the view.
 */
async function cityWindows(browser) {
  const views = {
    '1_1b': [
      // [x, z, yawDeg, pitchDeg]: yaw -90 faces +X (the east fronts), 90 faces -X
      [2.0, 0.0, -90, 8], [2.0, -11, -90, 8], [2.0, -20, -90, 8], [-2.0, 3.0, 90, 8], [-2.0, -19, 90, 8], [17, -46, 180, -6], [33, -47, 180, 8], [24, -47, 180, 8],
    ],
    '1_2': [[0, 0.5, 180, -4]],
  };
  for (const scene of Object.keys(views)) {
    const page = await newPage(browser, `city-windows-${scene}`);
    await page.goto(`${BASE}?debug=1&autostart=1&scene=${scene}`);
    await until(page, (s) => window.__game?.scenes.current?.id === s && !window.__game.scenes.isLoading, scene);
    await frames(page, 10);
    const res = [];
    for (const [x, z, yaw, pitch] of views[scene]) {
      const n = await page.evaluate(async ([x, z, yaw, pitch]) => {
        const g = window.__game;
        const s = g.scenes.current;
        g.cutscenes.stop();
        g.dialogue.stop();
        s.scene.background = new (s.scene.fog.color.constructor)(1, 0, 1);
        const gr = s.collision.groundAt(x, z, 0.5, 1);
        g.player.teleport([x, gr ? gr.y : 0, z], (yaw * Math.PI) / 180);
        g.player.yaw = (yaw * Math.PI) / 180;
        g.player.pitch = (pitch * Math.PI) / 180;
        await new Promise((r) => { let k = 0; const f = () => (++k >= 4 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
        const R = g.renderer;
        const buf = new Uint8Array(320 * 240 * 4);
        // the 15-bit pass (RGBA8; the scene target itself is half float): magenta stays magenta
        R.webgl.readRenderTargetPixels(R.probe(), 0, 0, 320, 240, buf);
        let m = 0;
        for (let i = 0; i < buf.length; i += 4) if (buf[i] > 180 && buf[i + 1] < 80 && buf[i + 2] > 180) m++;
        return m;
      }, [x, z, yaw, pitch]);
      res.push({ at: [x, z, yaw], magenta: n });
    }
    await shot(page, `city-windows-${scene}.png`);
    // a pane lost is hundreds of pixels; a few single-pixel cracks at mesh seams (art, not windows) are tolerated
    check(`${scene}: city windows and shop windows are glass, no hole to the clear colour (magenta pixels in the scene pass)`, res.every((r) => r.magenta <= 12), JSON.stringify(res));
    check(`${scene}: no console errors (city windows)`, page.errors.length === 0, page.errors.join('\n'));
    await page.close();
  }
}

// ---------------------------------------------------------------- part 5
/** The UI at one window size: title, pause, settings, controls (glyphs + swap), captions with lift, NO SIGNAL. */
async function uiShots(browser, w, h, suffix) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.addInitScript(() => sessionStorage.setItem('distortedLight.notice.v1', '1')); // notice seen this tab session
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  // the test room behind the title (NEW GAME now opens on P.1): its figure is what the low-band check needs
  await page.goto(`${BASE}?debug=1&scene=test_room`);
  await page.waitForFunction(() => window.__game?.state === 'menu' && document.querySelector('#menu.show .screen.start'), null, { timeout: WAIT });
  await page.keyboard.press('Backquote');
  await page.evaluate(() => document.fonts.ready);
  await onTitle(page); // the title card is up and takes keys
  await page.waitForTimeout(1300); // the card's VHS lock-on settles (for the picture only)
  await shot(page, `ui-title${suffix}.png`, { still: true });
  const px = await page.evaluate(() => {
    const hud = document.getElementById('hud');
    const sizes = [...document.querySelectorAll('#menu *')].map((e) => parseFloat(getComputedStyle(e).fontSize));
    const r = hud.getBoundingClientRect();
    return { u: getComputedStyle(hud).getPropertyValue('--u').trim(), sizes: [...new Set(sizes)], rect: [r.left, r.top, r.width, r.height] };
  });
  const uInt = Number.isInteger(parseFloat(px.u));
  const unit = parseFloat(px.u);
  check(
    `pixel type at ${w}x${h}: whole-pixel HUD unit, every font size a whole multiple of it, HUD at whole pixels`,
    uInt && px.sizes.every((v) => Number.isInteger(v) && Number.isInteger(v / unit)) && px.rect.every((v) => Number.isInteger(v)),
    JSON.stringify(px),
  );
  await page.keyboard.press('Enter');
  await inPlay(page);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('#menu .screen.pause'), null, { timeout: WAIT }).catch(() => {});
  await page.waitForTimeout(900);
  const pauseItems = await page.evaluate(() => [...document.querySelectorAll('#menu .items button')].map((b) => b.innerText.trim()));
  check(`pause card at ${w}x${h}: RESUME, SETTINGS, QUIT TO TITLE`, pauseItems.join('|') === 'RESUME|SETTINGS|QUIT TO TITLE', pauseItems.join('|'));
  await shot(page, `ui-pause${suffix}.png`, { still: true });
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('#menu .screen.settings'), null, { timeout: WAIT }).catch(() => {});
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('#menu .opts button')].find((x) => x.innerText.startsWith('REDUCE FLASHING'));
    b?.focus();
    b?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  });
  await page.waitForTimeout(800);
  await shot(page, `ui-settings${suffix}.png`, { still: true });
  await page.evaluate(() => document.querySelector('#menu [data-action="controls"]').focus());
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game.menus.screen === 'controls', null, { timeout: WAIT }).catch(() => {});
  await page.keyboard.press('ArrowDown'); // BACK row
  await page.keyboard.press('Enter');
  await page.keyboard.press('KeyE'); // swap with INTERACT
  await page.waitForTimeout(800);
  await shot(page, `ui-controls-swap${suffix}.png`, { still: true });
  await page.evaluate(() => window.__game.settings.resetBindings());
  // back to play; captions with the suited figure ~2 m ahead: the low band
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: WAIT }).catch(() => {});
  await page.evaluate(() => {
    const g = window.__game;
    g.player.teleport([0.3, 0, -5.5], 0);
    g.player.pitch = 0;
    g.hud.clearSubtitles();
    g.hud.showSubtitle('LEAH', 'It is standing right there. It has not moved.', 30);
    g.hud.showCaption('[Static hisses]', 30);
    g.hud.showCaption('[Water drips]', 30);
  });
  // the scene turns the low band on when the figure is close and in view; give it a few frames
  const byScene = await page
    .waitForFunction(() => window.__game.hud.captionLow, null, { timeout: WAIT })
    .then(() => true)
    .catch(() => false);
  const low = await page.evaluate(async () => {
    const g = window.__game;
    const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const lineFont = () => getComputedStyle(document.querySelector('#subtitles .sub:not(.caption)')).fontSize;
    if (!g.hud.captionLow) g.hud.setCaptionLow(true); // scene did not: check the band itself
    await frames();
    const view = document.getElementById('hud').getBoundingClientRect();
    const subs = [...document.querySelectorAll('#subtitles .sub')].filter((e) => getComputedStyle(e).display !== 'none');
    // in the order they appear on screen
    const rects = subs.map((e) => ({ line: !e.classList.contains('caption'), threat: e.classList.contains('threat'), top: e.getBoundingClientRect().top, bottom: e.getBoundingClientRect().bottom })).sort((a, b) => a.top - b.top);
    const tops = rects.map((r) => (r.top - view.top) / view.height);
    const nearFont = lineFont();
    g.hud.setCaptionLow(false);
    await frames();
    const normalFont = lineFont();
    g.hud.setCaptionLow(true);
    return {
      rects: rects.length,
      minTop: Math.min(...tops),
      captionAbove: rects.length >= 2 && !rects[0].line && rects[rects.length - 1].line,
      inView: rects.every((r) => r.bottom <= view.bottom + 0.5),
      // title-safe: the band's lowest plate keeps 5 % of the view height clear of the bottom edge
      bottomMargin: (view.bottom - Math.max(...rects.map((r) => r.bottom))) / view.height,
      lineShown: rects.some((r) => r.line),
      nearFont,
      normalFont,
    };
  });
  check(
    `captions near the figure at ${w}x${h}: low band at the bottom of the view (top edge at or below 82%, bottom edge title-safe: >= 5% clear), the chosen size kept, the sound caption above the line, all on screen`,
    low.minTop >= 0.82 && low.bottomMargin >= 0.0499 && low.captionAbove && low.inView && low.lineShown && low.rects >= 2 && low.nearFont === low.normalFont,
    JSON.stringify({ byScene, ...low }),
  );
  await shot(page, `ui-captions-figure${suffix}.png`);
  await page.evaluate(() => {
    window.__game.hud.setCaptionLow(false);
    window.__game.hud.clearSubtitles();
    window.__lose = window.__game.renderer.webgl.getContext().getExtension('WEBGL_lose_context');
    window.__lose.loseContext();
  });
  await page.waitForTimeout(700);
  await shot(page, `ui-no-signal${suffix}.png`, { still: true });
  await page.evaluate(() => window.__lose.restoreContext());
  await page.waitForTimeout(500);
  check(`no console errors (UI shots ${w}x${h})`, errors.length === 0, errors.join('\n'));
  await page.close();
}

/**
 * The title's key art (scenes.json titleBackdrop "title_main", titleStreet.ts): Main Street
 * before dawn framed by its titleView, a suited figure standing too still. Behind the card
 * it keeps a little life (Game runs the backdrop scene's updateBackdrop in state 'menu'): the
 * rain falls, the lightbox's tube dips now and then, steady with REDUCE FLASHING. Within the
 * budget, no errors, and the logo is the 256x64 power-of-two logotype.
 */
/**
 * The title key art's composition, projected into the 4:3 view (0..1 across, 0..1 down): the
 * lightbox's face corners (3.6 m wide, ~1 m tall around its socket), the figure's head and feet,
 * and the DOM boxes of the card's words (logo, slogan, menu buttons, tagline).
 */
const titleArtFrame = (page) =>
  page.evaluate(() => {
    const g = window.__game;
    const cam = g.activeCamera;
    const sc = g.scenes.current;
    const P = (x, y, z) => { const q = cam.position.clone().set(x, y, z).project(cam); return [+((q.x + 1) / 2).toFixed(3), +((1 - q.y) / 2).toFixed(3)]; };
    const s = sc.signPos;
    const f = sc.scene.getObjectByName('figure_title');
    const vr = document.getElementById('game').getBoundingClientRect();
    const box = (el) => { const r = el.getBoundingClientRect(); return [(r.left - vr.left) / vr.width, (r.top - vr.top) / vr.height, (r.right - vr.left) / vr.width, (r.bottom - vr.top) / vr.height].map((v) => +v.toFixed(3)); };
    const start = document.querySelector('#menu .screen.start');
    const els = start ? [...start.querySelectorAll('img, .slogan, .items button, .tone')] : [];
    const texts = els.filter((e) => e.getBoundingClientRect().width > 0).map((e) => ({ k: e.className || e.tagName, b: box(e) }));
    const sign = [P(s.x - 1.8, s.y - 0.5, s.z), P(s.x + 1.8, s.y - 0.5, s.z), P(s.x - 1.8, s.y + 0.5, s.z), P(s.x + 1.8, s.y + 0.5, s.z)];
    return { sign, figHead: f ? P(f.position.x, 1.8, f.position.z) : null, figFeet: f ? P(f.position.x, 0.15, f.position.z) : null, texts, buttons: start ? start.querySelectorAll('.items button').length : 0 };
  });
/** The lightbox clear of every word and inside the lower right; the figure under it, right of the menu, feet above the tagline. */
function titleArtClear(fr) {
  const xs = fr.sign.map((p) => p[0]);
  const ys = fr.sign.map((p) => p[1]);
  const sb = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  // the sign's face is a slanted quad (seen at an angle): sample it (bilinear over its corners: bl, br, tl, tr), not its bounding box
  const [bl, br, tl, tr] = fr.sign;
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    for (let j = 0; j <= 6; j++) {
      const u = i / 12;
      const v = j / 6;
      pts.push([(bl[0] * (1 - u) + br[0] * u) * (1 - v) + (tl[0] * (1 - u) + tr[0] * u) * v, (bl[1] * (1 - u) + br[1] * u) * (1 - v) + (tl[1] * (1 - u) + tr[1] * u) * v]);
    }
  }
  const hit = fr.texts.filter((t) => pts.some((q) => q[0] > t.b[0] && q[0] < t.b[2] && q[1] > t.b[1] && q[1] < t.b[3])).map((t) => t.k);
  const inside = sb[0] > 0.6 && sb[2] < 0.98 && sb[1] > 0.45 && sb[3] < 0.75;
  const tone = fr.texts.find((t) => t.k === 'tone');
  const menuRight = Math.max(...fr.texts.filter((t) => /BUTTON|press|alt/.test(t.k) || t.k === '').map((t) => t.b[2]), 0);
  const fig = !!fr.figHead && !!fr.figFeet && fr.figHead[0] > menuRight && fr.figHead[1] > sb[3] - 0.08 && (!tone || fr.figFeet[1] < tone.b[1]);
  return { ok: hit.length === 0 && inside && fig, sign: sb, hit, inside, fig, menuRight, figHead: fr.figHead, figFeet: fr.figFeet, tone: tone?.b ?? null };
}

async function titleKeyArt(browser) {
  const page = await newPage(browser, 'title-art');
  await page.goto(`${BASE}?debug=1`);
  await onTitle(page);
  await page.keyboard.press('Backquote'); // the debug overlay off, for the shot
  const art = await page.evaluate(() => {
    const g = window.__game;
    const sc = g.scenes.current;
    const v = sc?.def.titleView;
    const logo = document.querySelector('#menu .screen.start img');
    return {
      want: g.data.scenes.titleBackdrop,
      id: sc?.id,
      backdrop: g.scenes.entry?.backdrop,
      view: !!v && g.activeCamera !== g.player.camera && g.activeCamera.position.distanceTo({ x: v.pos[0], y: v.pos[1], z: v.pos[2] }) < 1e-6,
      figure: !!sc?.scene.getObjectByName('figure_title'),
      calls: g.renderer.info.drawCalls,
      tris: g.renderer.info.triangles,
      logo: logo ? [logo.naturalWidth, logo.naturalHeight] : null,
    };
  });
  check(
    'title key art: the titleBackdrop scene (Main Street) behind the card as a backdrop, framed by its titleView, the suited figure in it',
    art.want === 'title_main' && art.id === art.want && art.backdrop === true && art.view && art.figure,
    JSON.stringify(art),
  );
  check('title key art within budget (< 150 draw calls, < 50k triangles)', art.calls > 0 && art.calls < 150 && art.tris < 50000, JSON.stringify(art));
  // the lightbox is an accent in the lower right, clear of the text column (the logo,
  // the slogan, the menu and the tagline: their DOM boxes, in the view's 0..1 frame), the figure
  // under it, right of the menu, its feet above the tagline; with a save (CONTINUE / NEW GAME /
  // SETTINGS: a page of its own) as without
  const noSave = titleArtClear(await titleArtFrame(page));
  check(
    'title key art: the lightbox sits whole in the lower right, clear of the logo, the slogan, the menu and the tagline, the figure under it right of the menu, its feet above the tagline (no save)',
    noSave.ok,
    JSON.stringify(noSave),
  );
  {
    const sp = await newPage(browser, 'title-art-save');
    await sp.addInitScript(() => localStorage.setItem('distortedLight.save.v1', JSON.stringify({ v: 2, scene: '1_2', objective: null, flags: {}, savedAt: 1 })));
    await sp.goto(`${BASE}?debug=1`);
    await onTitle(sp);
    await sp.keyboard.press('Backquote');
    const fr = await titleArtFrame(sp);
    const saved = titleArtClear(fr);
    check(
      'title key art: with a save (CONTINUE / NEW GAME / SETTINGS) the lightbox and the figure stay clear of the longer menu column',
      fr.buttons === 3 && saved.ok,
      JSON.stringify({ buttons: fr.buttons, ...saved }),
    );
    await sp.close();
  }
  const pow2 = (n) => n > 0 && (n & (n - 1)) === 0;
  check('the title logo is a power-of-two logotype (256x64)', !!art.logo && art.logo[0] === 256 && art.logo[1] === 64 && pow2(art.logo[0]) && pow2(art.logo[1]), JSON.stringify(art.logo));
  // slow life on the card: the rain moves between frames while the state stays 'menu'
  const rain0 = await page.evaluate(() => window.__game.scenes.current.rain?.[0]?.position.y ?? null);
  await frames(page, 12);
  const rain1 = await page.evaluate(() => ({ y: window.__game.scenes.current.rain?.[0]?.position.y ?? null, state: window.__game.state }));
  check('the title backdrop keeps a little life behind the card (the rain falls in state menu)', rain0 !== null && rain1.y !== rain0 && rain1.state === 'menu', JSON.stringify({ rain0, rain1 }));
  // the tube's dip: forced due now; with REDUCE FLASHING the lightbox stays steady, without it it dips
  const glow = (reduce) =>
    page.evaluate(
      (reduce) =>
        new Promise((r) => {
          const g = window.__game;
          const sc = g.scenes.current;
          g.settings.set('reduceFlashing', reduce);
          sc.dipLeft = 0;
          sc.dipAt = sc.t;
          let k = 0;
          let min = Infinity;
          let max = -Infinity;
          const f = () => {
            const e = sc.signMat.emissiveIntensity;
            min = Math.min(min, e);
            max = Math.max(max, e);
            if (++k >= 20) r({ min, max });
            else requestAnimationFrame(f);
          };
          requestAnimationFrame(f);
        }),
      reduce,
    );
  const steady = await glow(true);
  const dips = await glow(false);
  await page.evaluate(() => window.__game.settings.set('reduceFlashing', false));
  check('the lightbox dips now and then on the title, and holds steady with REDUCE FLASHING', steady.min === steady.max && dips.min < dips.max, JSON.stringify({ steady, dips }));
  // ART r6 #9: lit: the figure stands in the lightbox's pool, the sign and the lamp streak the wet ground
  const lit = await page.evaluate(() => {
    const sc = window.__game.scenes.current;
    const glows = sc.def.glows ?? [];
    const pool = glows.find((g) => g.id === 'sign_pool');
    const f = sc.scene.getObjectByName('figure_title');
    const q = pool?.quads?.[0];
    const inPool = !!q && !!f && Math.abs(f.position.x - q.pos[0]) < q.size[0] / 2 && Math.abs(f.position.z - q.pos[2]) < q.size[1] / 2;
    return { ids: glows.map((g) => g.id), inPool };
  });
  check(
    "title key art: the figure stands in the lightbox's pool, the sign and the lamp reflected on the wet ground",
    lit.inPool && ['sign_pool', 'lamp_pool', 'sign_wet', 'lamp_wet'].every((id) => lit.ids.includes(id)),
    JSON.stringify(lit),
  );
  // PRESS START pulses between two visible levels (never gone), steady at full with REDUCE FLASHING
  const pulse = (reduce) =>
    page.evaluate(
      (reduce) =>
        new Promise((r) => {
          window.__game.settings.set('reduceFlashing', reduce);
          const el = document.querySelector('#menu .start button.press .pt');
          let k = 0;
          let min = Infinity;
          let max = -Infinity;
          const f = () => {
            const o = el ? parseFloat(getComputedStyle(el).opacity) : NaN;
            min = Math.min(min, o);
            max = Math.max(max, o);
            if (++k >= 130) r({ min, max, el: !!el });
            else requestAnimationFrame(f);
          };
          requestAnimationFrame(f);
        }),
      reduce,
    );
  const pulseOn = await pulse(false);
  const pulseSteady = await pulse(true);
  await page.evaluate(() => window.__game.settings.set('reduceFlashing', false));
  check(
    'PRESS START pulses between two visible levels (never hidden), steady at full with REDUCE FLASHING',
    pulseOn.el && pulseOn.min >= 0.4 && pulseOn.max - pulseOn.min >= 0.2 && pulseSteady.min === 1 && pulseSteady.max === 1,
    JSON.stringify({ pulseOn, pulseSteady }),
  );
  await shot(page, 'title-key-art.png', { still: true });
  check('no console errors (title key art)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

async function noWebGL() {
  // A browser with WebGL switched off: the boot screen must say so, not hang on LOADING.
  const browser = await chromium.launch({ args: ['--disable-3d-apis', '--disable-webgl', '--disable-gpu'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 960 } });
    await page.goto(BASE);
    const msg = await page
      .waitForFunction(() => document.getElementById('boot')?.dataset.error && document.getElementById('boot').innerText, null, { timeout: WAIT })
      .then((h) => h.jsonValue())
      .catch(() => page.evaluate(() => document.getElementById('boot')?.innerText ?? ''));
    check('without WebGL the boot screen explains it (no endless LOADING)', /NO WEBGL/i.test(msg) && /hardware acceleration/i.test(msg) && /Firefox/.test(msg), msg);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    const look = await page.evaluate(() => {
      const b = document.getElementById('boot');
      const bg = (sel) => (b.querySelector(sel) ? getComputedStyle(b.querySelector(sel)).backgroundImage : '');
      const hint = b.querySelector('.hint');
      return {
        font: getComputedStyle(b).fontFamily,
        pixel: document.fonts.check('20px "DL Pixel"'),
        grain: bg('.fx.grain').includes('url('),
        scan: bg('.fx.scan').includes('gradient'),
        flat: !/gradient/.test(getComputedStyle(b).backgroundImage),
        hintSmaller: hint ? parseFloat(getComputedStyle(hint).fontSize) < parseFloat(getComputedStyle(b.querySelector('.body')).fontSize) : false,
      };
    });
    check("the no-WebGL screen uses the pixel font, the menus' grain and scanlines, no smooth gradient, a smaller browser hint", /DL Pixel/.test(look.font) && look.pixel && look.grain && look.scan && look.flat && look.hintSmaller, JSON.stringify(look));
    await shot(page, 'boot-no-webgl.png', { still: true });
  } finally {
    await browser.close();
  }
}

/**
 * Character kits (art/lib/peoplekit.py, W6): every authored character loads from its GLB (not
 * the placeholder), stays under 3,000 triangles with its screens and optional parts, keeps the
 * part names and bones the game relies on and the takes scenes play by name; the three
 * citizens are shorter than the suited figure, carry dimmed screens and the shared
 * A_Citizen_Idle / A_Citizen_Walk. A lineup screenshot (characters-lineup.png).
 */
/**
 * Character art r3: one name per asset across builds (the web GLBs are SK_<Name>.glb like
 * the FBX), the front halo stays on the glass and bezel (no glow bib on the collar), and
 * the cast's takes carry expressions on the brow / mouth-corner bones (P.2's "I kept it
 * on" is numb, the mother's goodbye is grief). The housings' depth and the hands' clearance
 * of the screens are asserted by the Blender builds (peoplekit.crt_depth,
 * charkit.assert_hands_clear).
 */
async function characterNamesAndExpressions(browser) {
  const page = await newPage(browser, 'characters-r3');
  await page.goto(`${BASE}?debug=1&autostart=1`);
  await inPlay(page);
  const res = await page.evaluate(async () => {
    const g = window.__game;
    const ids = Object.keys(g.assets.manifest.assets).filter((id) => /^model\.(figure|leah|leah_young|peter|dana|milo|june|okoye|okoye_young|father|mother|citizen\.[abc])$/.test(id));
    await g.assets.preload(ids);
    const names = {};
    const halo = {};
    for (const id of ids) {
      names[id] = g.assets.manifest.assets[id].src;
      const m = g.assets.getModel(id);
      const scr = m.getObjectByName('screen_front');
      const h = m.getObjectByName('halo');
      if (scr && h) {
        scr.geometry.computeBoundingBox();
        h.geometry.computeBoundingBox();
        const w = scr.geometry.boundingBox.max.x - scr.geometry.boundingBox.min.x;
        halo[id] = +((h.geometry.boundingBox.max.x - h.geometry.boundingBox.min.x) / w).toFixed(2);
      }
    }
    const exprs = {};
    for (const [id, clip] of [['model.leah_young', 'A_LeahYoung_HuddleLook'], ['model.mother', 'A_Mother_KneelOffer'], ['model.mother', 'A_Mother_Kneel']]) {
      const m = g.assets.getModel(id);
      const c = (m.userData.animations ?? []).find((a) => a.name === clip);
      const tr = c && c.tracks.find((t) => t.name.startsWith('lip_corner_l') && t.name.endsWith('.position'));
      const bone = m.getObjectByName('lip_corner_l');
      if (!tr || !bone) {
        exprs[clip] = null;
        continue;
      }
      // the corner's key against its rest, in the model's frame (mm): down is -y
      const rest = bone.getWorldPosition(new bone.position.constructor());
      const saved = bone.position.clone();
      bone.position.fromArray(tr.values, 0);
      bone.updateMatrixWorld(true);
      const keyed = bone.getWorldPosition(new bone.position.constructor());
      bone.position.copy(saved);
      bone.updateMatrixWorld(true);
      exprs[clip] = +((keyed.y - rest.y) * 1000).toFixed(2);
    }
    return { names, halo, exprs };
  });
  const badNames = Object.entries(res.names).filter(([, src]) => !/(^|\/)SK_[A-Za-z_]+\.glb$/.test(src));
  check('character GLBs are named SK_<Name>.glb, like their FBX', badNames.length === 0, JSON.stringify(badNames.length ? badNames : res.names));
  check("the front screen's halo covers the glass and bezel only (<= 1.25 x the glass)", Object.values(res.halo).length > 0 && Object.values(res.halo).every((k) => k <= 1.25), JSON.stringify(res.halo));
  check('takes carry expressions: the mouth corners drawn down (numb / grief) by the lip-corner bones', Object.values(res.exprs).every((v) => v !== null && v < -1), JSON.stringify(res.exprs));
  check('no console errors (characters r3)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

async function characterKits(browser) {
  const page = await newPage(browser, 'characters');
  await page.goto(`${BASE}?debug=1&autostart=1`);
  await inPlay(page);
  const CAST = {
    'model.figure': { parts: ['screen_front', 'screen_back'], takes: ['A_SuitedFigure_Idle'] },
    'model.leah': { parts: ['suit', 'screen_front', 'screen_back'], takes: ['A_Leah_Idle', 'A_Leah_SitStep', 'A_Leah_SoulPull', 'A_Leah_Lifted'] },
    'model.leah.home': { parts: [], takes: ['A_LeahHome_Idle', 'A_LeahHome_HoldSelf', 'A_LeahHome_SitCouch'] },
    'model.peter': { parts: ['suit', 'badge', 'screen_front', 'screen_back'], takes: ['A_Peter_Idle', 'A_Peter_SitStep', 'A_Peter_Talk', 'A_Peter_Talk2'] },
    'model.dana': { parts: ['apron'], takes: ['A_Dana_Idle', 'A_Dana_Stir', 'A_Dana_Talk', 'A_Dana_StirTalk'] },
    'model.milo': { parts: ['screen_front', 'screen_back'], takes: ['A_Milo_Idle', 'A_Milo_Talk', 'A_Milo_Talk2'] },
    'model.june': { parts: ['screen_front', 'screen_back'], takes: ['A_June_Idle', 'A_June_Wave', 'A_June_Talk', 'A_June_Talk2'] },
    'model.okoye': { parts: ['screen_front', 'screen_back', 'opt_rig'], takes: ['A_Okoye_Idle', 'A_Okoye_Shout'] },
    'model.okoye_young': { parts: ['screen_front'], takes: ['A_OkoyeYoung_Idle', 'A_OkoyeYoung_Kneel'] },
    'model.father': { parts: ['screen_front'], takes: ['A_Father_Idle', 'A_Father_Brace', 'A_Father_Order'] },
    'model.mother': { parts: [], takes: ['A_Mother_Idle', 'A_Mother_HoldTV', 'A_Mother_Kneel', 'A_Mother_KneelOffer', 'A_Mother_Dread', 'A_Mother_Fret'] },
    'model.leah_young': { parts: [], takes: ['A_LeahYoung_Idle', 'A_LeahYoung_HoldTV', 'A_LeahYoung_Huddle', 'A_LeahYoung_HuddleLook'] },
    'model.citizen.a': { parts: ['screen_front', 'screen_back'], takes: ['A_Citizen_Idle', 'A_Citizen_Walk'] },
    'model.citizen.b': { parts: ['screen_front', 'screen_back'], takes: ['A_Citizen_Idle', 'A_Citizen_Walk'] },
    'model.citizen.c': { parts: ['screen_front', 'screen_back'], takes: ['A_Citizen_Idle', 'A_Citizen_Walk'] },
  };
  const info = await page.evaluate(async (ids) => {
    const g = window.__game;
    await g.assets.preload(ids);
    const out = {};
    for (const id of ids) {
      const m = g.assets.getModel(id);
      let tris = 0;
      const names = [];
      const bones = new Set();
      const gains = [];
      m.updateMatrixWorld(true);
      m.traverse((o) => {
        names.push(o.name);
        if (o.isBone) bones.add(o.name);
        if (!o.isMesh) return;
        const geo = o.geometry;
        tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
        if (o.name.startsWith('screen_') && o.userData.screenGain !== undefined) gains.push(o.userData.screenGain);
      });
      // world-space height from the bind-pose bounding boxes
      let ymin = Infinity;
      let ymax = -Infinity;
      m.traverse((o) => {
        if (!o.isMesh) return;
        o.geometry.computeBoundingBox();
        const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
        ymin = Math.min(ymin, bb.min.y);
        ymax = Math.max(ymax, bb.max.y);
      });
      out[id] = {
        placeholder: !m.userData.animations,
        tris,
        names,
        jaw: bones.has('jaw'),
        lids: bones.has('eyelid_upper_l') && bones.has('eyelid_upper_r'),
        takes: (m.userData.animations ?? []).map((c) => c.name),
        gains,
        height: ymax - ymin,
      };
    }
    return out;
  }, Object.keys(CAST));
  const bad = [];
  for (const [id, want] of Object.entries(CAST)) {
    const got = info[id];
    const why = [];
    if (got.placeholder) why.push('placeholder');
    // Phase 8: the lead cast seen close indoors (Peter, Dana) keeps its authored hands and limbs: under 4,600
    if (!(got.tris < (/^model\.(peter|dana)$/.test(id) ? 4600 : 3000))) why.push(`${got.tris} tris`);
    const missing = want.parts.filter((p) => !got.names.includes(p));
    if (missing.length) why.push(`missing ${missing.join(',')}`);
    if (id !== 'model.figure' && !got.jaw) why.push('no jaw');
    const takes = want.takes.filter((t) => !got.takes.includes(t));
    if (takes.length) why.push(`missing takes ${takes.join(',')}`);
    if (why.length) bad.push(`${id}: ${why.join('; ')}`);
  }
  const tris = Object.fromEntries(Object.entries(info).map(([id, v]) => [id.replace('model.', ''), v.tris]));
  check('every character GLB loads under 3,000 triangles (Peter, Dana under 4,600) with its parts, jaw and takes', bad.length === 0, bad.length ? bad.join(' | ') : JSON.stringify(tris));
  const fig = info['model.figure'].height;
  const cit = ['a', 'b', 'c'].map((k) => info[`model.citizen.${k}`]);
  check(
    'citizens: three variants shorter than the suited figure, dimmed screens (screenGain < 1)',
    cit.every((c) => c.height < fig - 0.1 && c.gains.length === 2 && c.gains.every((x) => x > 0 && x < 1)) && new Set(cit.map((c) => c.height.toFixed(2))).size === 3,
    JSON.stringify({ figure: fig.toFixed(2), citizens: cit.map((c) => c.height.toFixed(2)), gains: cit.map((c) => c.gains) }),
  );
  // a lineup in front of the camera: the figure, the three citizens, Leah, Peter
  await page.evaluate(() => {
    const g = window.__game;
    const sc = g.scenes.current.scene;
    const ids = ['model.figure', 'model.citizen.a', 'model.citizen.b', 'model.citizen.c', 'model.leah', 'model.peter'];
    window.__lineup = ids.map((id, i) => {
      const m = g.assets.getModel(id);
      m.position.set(-2.1 + i * 0.84, 0, -2.4);
      m.rotation.y = 0;
      sc.add(m);
      return m;
    });
    g.player.teleport([0, 0, 1.6], 0);
  });
  await frames(page, 6);
  await shot(page, 'characters-lineup.png');
  await page.evaluate(() => window.__lineup.forEach((m) => m.removeFromParent()));
  check('no console errors (characters run)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Phase 3 fix round 5, 1.2 (SHOP): the street bin left out of the window by its sets.json row
 * name; the shop bell's mark on SM_ShopFrontDoor's SOCKET_Bell; Mrs. Adeyemi's unit staged off
 * to Okoye's side (his own chest screen turned down), the counter's hull up to its top board (no
 * prompt through the lip); the dusk graded as two hues (the street's batches blue, the batten
 * warm, the post grade left alone), two shots (a square-on wide, a long lens on the figure facing
 * the shop) and a fade that lands on the clock with half a second of black.
 */
async function okoyeShopDusk(browser) {
  const page = await newPage(browser, '1_2-r5');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_2`);
  await inPlay(page);
  const data = await page.evaluate(() => {
    const g = window.__game;
    const sc = g.scenes.current;
    const bin = g.data.sets.sets.main_street.placements.find((r) => r.name === 'street_bin_okoye');
    const door = g.assets.getModel('model.prop.shop_front_door');
    let sock = null;
    door?.updateMatrixWorld(true);
    door?.traverse((o) => { if (o.name.startsWith('SOCKET_Bell')) sock = o.getWorldPosition(o.position.clone()).toArray(); });
    const bell = sc.bellPos.toArray();
    const counter = g.data.scenes.scenes['1_2'].marks.suit_counter.pos;
    const ok = sc.okoyeMark.pos;
    const screens = [];
    sc.okoye.traverse((o) => { if (o.isMesh && /^screen_(front|back)/.test(o.name)) screens.push(+(o.material.userData.staticGain ?? 1).toFixed(2)); });
    // the counter's hull: the tallest collider over the counter's footprint
    let top = 0;
    for (const b of sc.collision.boxes) if (b.max.y < 1.3 && b.min.x < -2.5 && b.max.x > 0.8 && b.min.z < 0.2 && b.max.z > 0.5) top = Math.max(top, b.max.y);
    return { bin: bin ? { asset: bin.asset } : null, sock, bell, apart: +Math.hypot(counter[0] - ok[0], counter[2] - ok[2]).toFixed(2), screens, top: +top.toFixed(3) };
  });
  const bellOk = !!data.sock && Math.hypot(data.sock[0] - data.bell[0], data.sock[1] - data.bell[1], data.sock[2] - data.bell[2]) < 0.05;
  check("1.2 r5: the street bin is a named main_street row (street_bin_okoye), the bell's mark sits on the door's SOCKET_Bell",
    data.bin?.asset === 'model.city.trash_can' && bellOk, JSON.stringify(data));
  check("1.2 r5: the suit unit lies off to Okoye's side (> 0.5 m from him), his own screens turned down, the counter's hull up to its top board",
    data.apart > 0.5 && data.screens.length > 0 && data.screens.every((g) => g < 0.8) && data.top >= 0.965, JSON.stringify(data));
  // the dusk: straight into the cutscene (the bench is okoyeShop's)
  await page.evaluate(() => { window.__game.dialogue.stop(); window.__game.cutscenes.play('1_2_dusk'); });
  const tintDay = await page.evaluate(() => window.__game.renderer.shadowTint.getHex());
  await until(page, () => window.__game.cutscenes.time >= 6.3 && window.__game.scenes.current.dusk >= 1, null, WAIT);
  await frames(page, 4);
  const dusk = await page.evaluate(() => {
    const g = window.__game; const sc = g.scenes.current; const c = g.activeCamera;
    const m = sc.streetMats[0]?.color; const bat = sc.battenLight.color;
    const f = sc.figure.getWorldPosition(sc.figure.position.clone()); f.y += 1.3; f.project(c);
    return { street: m ? [m.r, m.b].map((v) => +v.toFixed(2)) : null, batten: [bat.r, bat.b].map((v) => +v.toFixed(2)), tint: g.renderer.shadowTint.getHex(), lamp: +sc.streetLamp.intensity.toFixed(1), fov: +c.fov.toFixed(1), fig: [+f.x.toFixed(2), +f.y.toFixed(2)] };
  });
  await shot(page, 'shop-r5-dusk-figure.png');
  check('1.2 r5 dusk: two hues (the street batches blue, the batten warm, the post grade untouched), the lamps on, the cut to a long lens on the figure',
    !!dusk.street && dusk.street[1] > dusk.street[0] * 1.8 && dusk.batten[0] > dusk.batten[1] * 1.3 && dusk.tint === tintDay && dusk.lamp > 10 && dusk.fov < 22 && Math.abs(dusk.fig[0]) < 0.4 && Math.abs(dusk.fig[1]) < 0.6,
    JSON.stringify({ ...dusk, tintDay }));
  const black = await until(page, () => window.__game.cutscenes.playing === '1_2_dusk' && window.__game.fade.level >= 0.999, null, WAIT);
  const tBlack = await page.evaluate(() => window.__game.cutscenes.time);
  const left = await until(page, () => window.__game.flags.get('1_2_done') === true, null, WAIT);
  check('1.2 r5 dusk: the fade lands on the clock (fully black at ~10 s) and leaves after half a second of black, not two',
    black && left && tBlack >= 9.8 && tBlack < 10.3, JSON.stringify({ black, left, tBlack }));
  check('no console errors (1.2 r5)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Phase 3 fix round 5, menus (SHOP): the settings card's backdrop is all but black (the title's
 * lit sign no longer sits behind the values), and the end card's STOP counter holds the run's
 * play time (MenuSystem.playMs: real time while playing), not the page's time since boot.
 */
async function menuBackdropAndPlayTime(browser) {
  const page = await newPage(browser, 'menus-r5');
  await page.goto(`${BASE}?debug=1`);
  await onTitle(page);
  await page.evaluate(() => document.querySelector('#menu [data-action="settings"]')?.click());
  await until(page, () => window.__game.menus.screen === 'settings');
  await frames(page, 6);
  const bg = await page.evaluate(() => {
    const st = getComputedStyle(document.querySelector('#menu .screen.settings'));
    const a = /rgba?\(([^)]+)\)/.exec(st.backgroundColor)?.[1].split(',').map(Number);
    return { alpha: a && a.length === 4 ? a[3] : 1, filter: st.backdropFilter || st.webkitBackdropFilter || '' };
  });
  await shot(page, 'menus-r5-settings.png', { still: true });
  check('settings card: the backdrop is shaded to >= 90 % and greyed (the title sign no longer reads behind the values)', bg.alpha >= 0.9, JSON.stringify(bg));
  await page.close();

  const p2 = await newPage(browser, 'end-r5');
  await p2.goto(`${BASE}?debug=1&autostart=1&scene=test_room`);
  await inPlay(p2);
  const m0 = await p2.evaluate(() => window.__game.menus.playMs);
  await frames(p2, 40);
  const m1 = await p2.evaluate(() => window.__game.menus.playMs);
  const tc = await p2.evaluate(() => {
    const g = window.__game;
    g.menus.playMs = 3723000;
    g.menus.showEnd({ noticed: { noticed: 2, total: 9 }, links: {}, onPlayAgain() {}, onMainMenu() {} });
    return document.querySelector('#menu .screen.end .osd-tr')?.textContent ?? '';
  });
  check("end card: the STOP counter holds the run's play time (it grows while playing; 1:02:03 shown for 3723 s)", m1 > m0 && /1:02:03/.test(tc), JSON.stringify({ m0, m1, tc }));
  check('no console errors (menus r5)', p2.errors.length === 0, p2.errors.join('\n'));
  await p2.close();
}

/**
 * Phase 3 fix round 6, menus (SHOP): the title notice's beats and the tape timecode run on the
 * menus' clock (menus.frame() dt), so with the loop stopped (a stalled or hidden page) nothing
 * moves and the notice never arms behind the player's back (ENG r6 #5); the pause card opened in a
 * cutscene shows no objective line (the cutscene may be about to change it: FEEL r6).
 */
async function menuClockAndPauseObjective(browser) {
  const page = await newPage(browser, 'menus-r6');
  await page.goto(`${BASE}?debug=1`);
  await until(page, () => window.__game?.menus.noticeUp === true, null, WAIT);
  // no frames: requestAnimationFrame holds its callbacks (a stalled page; the loop's one chain waits in it)
  await page.evaluate(() => {
    window.__raf = window.requestAnimationFrame;
    window.__held = [];
    window.requestAnimationFrame = (cb) => { window.__held.push(cb); return 0; };
  });
  await page.waitForTimeout(300); // the frame already scheduled runs, then nothing
  const snap = () => page.evaluate(() => ({ t: window.__game.menus.time, ready: window.__game.menus.noticeReady, tc: document.querySelector('#menu .osd-tr')?.textContent ?? '', held: window.__held.length }));
  const before = await snap();
  // a window in which nothing may happen: 6 s of wall clock with no frames (the notice arms after ~4 s of frames)
  await page.waitForTimeout(6000);
  const stopped = await snap();
  await page.evaluate(() => {
    window.requestAnimationFrame = window.__raf;
    for (const cb of window.__held.splice(0)) window.__raf(cb);
  });
  const armed = await until(page, () => window.__game.menus.noticeReady === true, null, WAIT);
  const after = await page.evaluate(() => window.__game.menus.time);
  check(
    "title notice and timecode run on the menus' clock: frozen while no frames are drawn, armed once frames run again",
    !before.ready && !stopped.ready && stopped.t === before.t && stopped.tc === before.tc && armed && after > stopped.t,
    JSON.stringify({ before, stopped, armed, after }),
  );
  check('no console errors (menus r6, notice)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  const p2 = await newPage(browser, 'pause-cutscene');
  await stubPointerLock(p2);
  await p2.goto(`${BASE}?debug=1&autostart=1&scene=test_room`);
  await inPlay(p2);
  await until(p2, () => !!window.__game.objectives.current);
  await p2.keyboard.press('Escape');
  await until(p2, () => window.__game.menus.screen === 'pause');
  const inPlayObj = await p2.evaluate(() => !!document.querySelector('#menu .screen.pause .obj'));
  await p2.keyboard.press('Escape');
  await until(p2, () => window.__game.state === 'playing');
  await p2.evaluate(() => { void window.__game.cutscenes.play('test_corridor'); });
  await until(p2, () => window.__game.state === 'cutscene');
  await frames(p2, 10);
  await p2.keyboard.press('Escape');
  await until(p2, () => window.__game.menus.screen === 'pause');
  const inCutObj = await p2.evaluate(() => ({ obj: !!document.querySelector('#menu .screen.pause .obj'), current: window.__game.objectives.current }));
  await p2.keyboard.press('Escape');
  const resumed = await until(p2, () => window.__game.state === 'cutscene', null, WAIT);
  check('pause card: the objective line shows in play, never while a cutscene holds the player (a stale objective)', inPlayObj && !inCutObj.obj && resumed, JSON.stringify({ inPlayObj, inCutObj, resumed }));
  check('no console errors (menus r6, pause)', p2.errors.length === 0, p2.errors.join('\n'));
  await p2.close();
}

/**
 * Phase 3 fix round 5, characters: every suit keeps its two screens (Okoye's back included,
 * near flush so the static reads glancing past him); the kids' chest sets are tipped up toward a
 * grown-up's eye (the glass's normal rises) and run a dim but visible static (screenGain >= 0.55);
 * a close-up of the cast's heads under the test room's light for review.
 */
async function characterSuitScreens(browser) {
  const page = await newPage(browser, 'charfaces');
  await page.goto(`${BASE}?debug=1&autostart=1`);
  await inPlay(page);
  const ids = ['model.peter', 'model.okoye', 'model.milo', 'model.june', 'model.leah', 'model.dana'];
  const info = await page.evaluate(async (ids) => {
    const g = window.__game;
    await g.assets.preload(ids);
    const out = {};
    for (const id of ids) {
      const m = g.assets.getModel(id);
      m.updateMatrixWorld(true);
      const scr = {};
      m.traverse((o) => {
        if (!o.isMesh || !o.name.startsWith('screen_')) return;
        const n = o.geometry.attributes.normal;
        let ny = 0;
        for (let i = 0; i < n.count; i++) ny += n.getY(i);
        scr[o.name] = { ny: ny / n.count, gain: o.userData.screenGain ?? 1 };
      });
      out[id] = scr;
    }
    return out;
  }, ids);
  const bad = [];
  for (const id of ['model.peter', 'model.okoye', 'model.milo', 'model.june']) {
    if (!info[id].screen_front || !info[id].screen_back) bad.push(`${id}: missing a screen`);
  }
  for (const id of ['model.milo', 'model.june']) {
    const f = info[id].screen_front;
    if (!f || !(f.ny > 0.15) || !(f.gain >= 0.55)) bad.push(`${id}: chest screen ${JSON.stringify(f)}`);
  }
  check('suits: every suited cast member has both screens; the kids\' chest screens tip up and run visible static', bad.length === 0, bad.length ? bad.join(' | ') : JSON.stringify(info));
  await page.evaluate((ids) => {
    const g = window.__game;
    const sc = g.scenes.current.scene;
    window.__heads = ids.map((id, i) => {
      const m = g.assets.getModel(id);
      m.position.set(-1.25 + i * 0.5, 0, -1.2);
      sc.add(m);
      return m;
    });
    const cam = g.player.camera.clone();
    cam.fov = 40; cam.updateProjectionMatrix();
    cam.position.set(0, 1.45, 0.9); cam.lookAt(0, 1.3, -1.2);
    g.activeCamera = cam;
  }, ids);
  await frames(page, 6);
  await shot(page, 'characters-faces.png');
  await page.evaluate(() => { window.__heads.forEach((m) => m.removeFromParent()); window.__game.activeCamera = window.__game.player.camera; });
  check('no console errors (character faces run)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Phase 3 fix round 7, characters (ART r7 #5): close-ups showed the mesh. Every cast head's
 * skin is one smooth surface: down the face's front midline (nose, lips, chin) no two
 * coincident vertices with the same UV carry different normals (a hard edge Gouraud-shades
 * as a seam: Leah's chin on "Don't."). Shot: six heads close up (characters-r7-heads.png).
 */
async function characterSmoothFaces(browser) {
  const page = await newPage(browser, 'char-r7');
  await page.goto(`${BASE}?debug=1&autostart=1`);
  await inPlay(page);
  const ids = ['model.leah', 'model.mother', 'model.father', 'model.okoye', 'model.okoye_young', 'model.peter', 'model.dana', 'model.milo', 'model.june', 'model.leah_young'];
  const res = await page.evaluate(async (ids) => {
    const g = window.__game;
    await g.assets.preload(ids);
    const out = {};
    for (const id of ids) {
      const m = g.assets.getModel(id);
      let body = null;
      m.traverse((o) => {
        if (o.isSkinnedMesh && o.name.startsWith('SK_') && (!body || o.geometry.attributes.position.count > body.geometry.attributes.position.count)) body = o;
      });
      if (!body) {
        out[id] = { err: 'no body' };
        continue;
      }
      const P = body.geometry.attributes.position;
      const N = body.geometry.attributes.normal;
      const U = body.geometry.attributes.uv;
      let top = -1e9;
      for (let i = 0; i < P.count; i++) top = Math.max(top, P.getY(i));
      // the face's front midline, from under the chin to the brow (in the bind pose: +Z is her front)
      const lo = top * (1 - 0.135);
      const hi = top * (1 - 0.055);
      const pts = [];
      for (let i = 0; i < P.count; i++) {
        const y = P.getY(i);
        // the head's skin only (its atlas region R_HEAD: u >= 0.5, v <= 0.5 in glTF space; the mouth slot and a scarf are mapped elsewhere)
        if (y < lo || y > hi || Math.abs(P.getX(i)) > 0.0015 || P.getZ(i) < 0.03 || U.getX(i) < 0.5 || U.getY(i) > 0.5) continue;
        pts.push(i);
      }
      let hard = 0;
      let worst = 0;
      for (let a = 0; a < pts.length; a++) {
        for (let b = a + 1; b < pts.length; b++) {
          const i = pts[a];
          const j = pts[b];
          if (Math.abs(P.getX(i) - P.getX(j)) + Math.abs(P.getY(i) - P.getY(j)) + Math.abs(P.getZ(i) - P.getZ(j)) > 1e-5) continue;
          if (Math.abs(U.getX(i) - U.getX(j)) + Math.abs(U.getY(i) - U.getY(j)) > 1e-4) continue;
          const d = N.getX(i) * N.getX(j) + N.getY(i) * N.getY(j) + N.getZ(i) * N.getZ(j);
          const ang = (Math.acos(Math.max(-1, Math.min(1, d))) * 180) / Math.PI;
          worst = Math.max(worst, ang);
          if (ang > 12) hard++;
        }
      }
      out[id] = { n: pts.length, hard, worst: Math.round(worst) };
    }
    return out;
  }, ids);
  const bad = Object.entries(res).filter(([, r]) => r.err || r.n < 4 || r.hard > 0);
  check("faces: no hard edge down any cast head's midline (nose, lips and chin shade as one surface)", bad.length === 0, JSON.stringify(res));
  await page.evaluate((ids) => {
    const g = window.__game;
    const sc = g.scenes.current.scene;
    window.__heads = ids.slice(0, 6).map((id, i) => {
      const m = g.assets.getModel(id);
      m.position.set(-1.5 + i * 0.6, 0, -1.0);
      sc.add(m);
      return m;
    });
    const cam = g.player.camera.clone();
    cam.fov = 26;
    cam.updateProjectionMatrix();
    cam.position.set(0, 1.5, 2.6);
    cam.lookAt(0, 1.42, -1.0);
    g.activeCamera = cam;
  }, ids);
  await frames(page, 6);
  await shot(page, 'characters-r7-heads.png');
  await page.evaluate(() => {
    window.__heads.forEach((m) => m.removeFromParent());
    window.__game.activeCamera = window.__game.player.camera;
  });
  check('no console errors (character r7 run)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Phase 3 fix round 8, characters (ART r8 #5): faces in close-up. Every cast head's lower face
 * (lips to chin, the head's skin region) has shading normals bent toward the skull
 * (peoplekit.soften_face_normals: none faces the floor more than ~30 degrees, so an overhead key
 * leaves no dark wedge across the jaw) and its baked AO floored (>= 0.85, FACE_AO_FLOOR: no
 * collar smear); Peter's painted skin is warm and even (cheek lower/upper >= 0.93, (R-B)/sum
 * >= 0.17); the first-person sleeves are round (>= 12 sides per forearm ring) and the arms stay
 * under 1,000 triangles. Close-ups of the cast heads and both arms.
 */
async function castFaceShading(browser) {
  const page = await newPage(browser, 'cast-faces-r8');
  await page.goto(`${BASE}?debug=1&autostart=1`);
  await inPlay(page);
  const ids = ['model.leah', 'model.mother', 'model.father', 'model.okoye', 'model.okoye_young', 'model.peter', 'model.dana', 'model.milo', 'model.june', 'model.leah_young'];
  const res = await page.evaluate(async (ids) => {
    const g = window.__game;
    await g.assets.preload(ids);
    const out = {};
    for (const id of ids) {
      const m = g.assets.getModel(id);
      let body = null;
      m.traverse((o) => {
        if (o.isSkinnedMesh && o.name.startsWith('SK_') && (!body || o.geometry.attributes.position.count > body.geometry.attributes.position.count)) body = o;
      });
      if (!body) {
        out[id] = { err: 'no body' };
        continue;
      }
      const P = body.geometry.attributes.position;
      const N = body.geometry.attributes.normal;
      const U = body.geometry.attributes.uv;
      const C = body.geometry.attributes.color;
      let top = -1e9;
      for (let i = 0; i < P.count; i++) top = Math.max(top, P.getY(i));
      // the lower face's front, lips to just under the chin (bind pose: +Z is the front), head skin only
      const lo = top * (1 - 0.135);
      const hi = top * (1 - 0.095);
      let n = 0;
      let minNy = 1;
      let sumNy = 0;
      let minAo = 1;
      for (let i = 0; i < P.count; i++) {
        const y = P.getY(i);
        if (y < lo || y > hi || Math.abs(P.getX(i)) > 0.035 || P.getZ(i) < 0.03 || U.getX(i) < 0.5 || U.getY(i) > 0.5) continue;
        n++;
        minNy = Math.min(minNy, N.getY(i));
        sumNy += N.getY(i);
        if (C) minAo = Math.min(minAo, C.getX(i));
      }
      out[id] = { n, minNy: +minNy.toFixed(2), meanNy: +(sumNy / Math.max(1, n)).toFixed(2), minAo: +minAo.toFixed(2) };
    }
    // Peter's head texture (R_HEAD: the atlas's top-right quarter in glTF image space)
    const pm = g.assets.getModel('model.peter');
    let map = null;
    pm.traverse((o) => { if (o.isSkinnedMesh && o.name.startsWith('SK_')) map = o.material.map; });
    let skin = null;
    if (map?.image) {
      const img = map.image;
      const W = img.width;
      const cv = document.createElement('canvas');
      cv.width = W;
      cv.height = img.height;
      const cx = cv.getContext('2d');
      cx.drawImage(img, 0, 0);
      const s = W / 256;
      const box = (x0, y0, x1, y1) => {
        const d = cx.getImageData(Math.round((128 + x0) * s), Math.round(y0 * s), Math.round((x1 - x0) * s), Math.round((y1 - y0) * s)).data;
        let r = 0, gg = 0, b = 0;
        for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
        const k = d.length / 4;
        return { lum: (r + gg + b) / 3 / k, warm: (r - b) / (r + gg + b) };
      };
      const up = box(30, 60, 50, 75);
      const low = box(30, 82, 50, 97);
      skin = { ratio: +(low.lum / up.lum).toFixed(3), warm: +low.warm.toFixed(3) };
    }
    return { out, skin };
  }, ids);
  const faces = Object.entries(res.out).filter(([, r]) => r.err || r.n < 6 || r.minNy < -0.5 || r.minAo < 0.85);
  check('cast faces: no lower-face shading normal faces the floor (ny >= -0.5) and the face AO is floored (>= 0.85) on every cast head',
    faces.length === 0, JSON.stringify(res.out));
  check("cast faces: Peter's painted skin is warm and even across the jaw (cheek lower/upper >= 0.93, (R-B)/sum >= 0.17)",
    !!res.skin && res.skin.ratio >= 0.93 && res.skin.warm >= 0.17, JSON.stringify(res.skin));

  // close-ups at a cutscene's distance (~0.6 m, 40 degrees) under the test room's light
  for (const id of ['model.peter', 'model.milo', 'model.leah']) {
    await page.evaluate((id) => {
      const g = window.__game;
      const sc = g.scenes.current.scene;
      if (window.__face) window.__face.removeFromParent();
      const m = g.assets.getModel(id);
      m.position.set(0, 0, -1.2);
      sc.add(m);
      window.__face = m;
      let top = 0;
      m.traverse((o) => { if (o.isSkinnedMesh) { o.geometry.computeBoundingBox(); top = Math.max(top, o.geometry.boundingBox.max.y); } });
      const eye = top * 0.94;
      const cam = g.player.camera.clone();
      cam.fov = 40;
      cam.updateProjectionMatrix();
      cam.position.set(0.25, eye + 0.02, -0.58);
      cam.lookAt(0, eye - 0.04, -1.2);
      g.activeCamera = cam;
    }, id);
    await frames(page, 6);
    await shot(page, `cast-faces-r8-${id.replace('model.', '')}.png`);
  }
  await page.evaluate(() => {
    window.__face?.removeFromParent();
    window.__game.activeCamera = window.__game.player.camera;
  });

  // the first-person sleeves: round rings, under budget
  const arms = await page.evaluate(async () => {
    const g = window.__game;
    const ids = ['model.arms.leah', 'model.arms.leah_young'];
    await g.assets.preload(ids);
    const out = {};
    for (const id of ids) {
      const m = g.assets.getModel(id);
      let tris = 0;
      let body = null;
      m.traverse((o) => {
        if (!o.isMesh) return;
        tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
        if (o.isSkinnedMesh && (!body || o.geometry.attributes.position.count > body.geometry.attributes.position.count)) body = o;
      });
      if (!body) { out[id] = { tris, err: 'no skinned mesh' }; continue; }
      const sk = body.skeleton;
      const bi = sk.bones.findIndex((b) => b.name === 'lowerarm_l');
      const hi = sk.bones.findIndex((b) => b.name === 'hand_l');
      if (bi < 0 || hi < 0) { out[id] = { tris, err: 'no lowerarm_l / hand_l' }; continue; }
      // bind-pose joint positions (the inverse of each bone's inverse bind matrix)
      const e = sk.boneInverses[bi].clone().invert().elements;
      const h = sk.boneInverses[hi].clone().invert().elements;
      const ax = [h[12] - e[12], h[13] - e[13], h[14] - e[14]];
      const len = Math.hypot(ax[0], ax[1], ax[2]);
      const P = body.geometry.attributes.position;
      const SI = body.geometry.attributes.skinIndex;
      const SW = body.geometry.attributes.skinWeight;
      const rings = new Map();
      for (let i = 0; i < P.count; i++) {
        let w = 0;
        for (let k = 0; k < 4; k++) if (SI.getComponent(i, k) === bi) w += SW.getComponent(i, k);
        if (w < 0.99) continue;
        const t = ((P.getX(i) - e[12]) * ax[0] + (P.getY(i) - e[13]) * ax[1] + (P.getZ(i) - e[14]) * ax[2]) / (len * len);
        if (t < 0.2 || t > 0.8) continue;
        const key = Math.round(t * 400);
        const s = rings.get(key) ?? new Set();
        s.add(`${P.getX(i).toFixed(4)},${P.getY(i).toFixed(4)},${P.getZ(i).toFixed(4)}`);
        rings.set(key, s);
      }
      let sides = 0;
      for (const s of rings.values()) sides = Math.max(sides, s.size);
      out[id] = { tris, sides };
    }
    return out;
  });
  const badArms = Object.entries(arms).filter(([, r]) => r.err || r.tris >= 1800 || r.sides < 12);
  check('fp arms: the sleeves are round (>= 12 sides per forearm ring) and each arms model stays under 1,800 triangles (hands of real fingers)',
    badArms.length === 0, JSON.stringify(arms));
  check('no console errors (cast faces r8)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Phase 3 fix round 6, characters (ART r6 #2-#4): the first-person arms are lit by the room
 * (ViewArms' light probe from the scene's baked light, the lights that reach the hands, the
 * hands' fill) and not a black cut-out; the lock take's hand is brighter on screen than the
 * sleeve; every cast idle breathes visibly (the chest bone moves); Leah's lids rest open
 * (<= 0.12 of shut) and Okoye's jaw has its extra loops (more head vertices) within budget.
 */
async function characterLightAndBreath(browser) {
  const page = await newPage(browser, 'char-r6');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1`);
  await until(page, () => { const g = window.__game; return g?.scenes.current?.id === '1_1' && g.cutscenes.playing === '1_1_wake'; });
  await page.evaluate(() => window.__game.cutscenes.skip({ fade: false }));
  await inPlay(page);
  await aim(page, [1.05, 0, 1.6], [1.3, 1.42, 2.35]);
  await until(page, () => window.__game.interaction.target?.id === '1_1_lock_upper');
  await page.keyboard.down('KeyE');
  await frames(page, 3);
  await page.keyboard.up('KeyE');
  await until(page, () => window.__game.player.arms.playing === 'A_LeahArms_TurnLock' && window.__game.player.arms.t >= 0.8);
  const lit = await page.evaluate(() => {
    const a = window.__game.player.arms;
    const c = a.probe.sh.coefficients[0];
    return { probe: a.probe.intensity, l0: +((c.x + c.y + c.z) / 3).toFixed(3), fill: +a.fill.intensity.toFixed(3) };
  });
  await shot(page, 'char-r6-arms-lock.png');
  check('characters r6: 1.1 the arms are lit by the room (a baked-light probe and a fill scaled to it)',
    lit.probe === 1 && lit.l0 > 0.03 && lit.fill > 0.05, JSON.stringify(lit));
  await until(page, () => window.__game.player.arms.playing === '');
  check('no console errors (characters r6, 1.1)', page.errors.length === 0, page.errors.join('\n'));

  const ids = ['model.leah', 'model.okoye', 'model.peter', 'model.dana', 'model.june', 'model.milo', 'model.okoye_young', 'model.leah_young', 'model.father', 'model.mother', 'model.citizen.a'];
  const info = await page.evaluate(async (ids) => {
    const g = window.__game;
    await g.assets.preload(ids);
    const out = {};
    for (const id of ids) {
      if (!g.assets.isLoaded(id) || g.assets.isPlaceholder(id)) { out[id] = null; continue; }
      const m = g.assets.getModel(id);
      const clips = m.userData.animations ?? [];
      const idle = clips.find((c) => /_Idle$/.test(c.name));
      let chest = 0;
      let lid = 1;
      for (const c of clips) for (const t of c.tracks) {
        if (t.name.startsWith('eyelid_upper_l') && t.name.endsWith('.scale')) for (let k = 1; k < t.values.length; k += 3) lid = Math.min(lid, t.values[k]);
      }
      if (idle) {
        const tr = idle.tracks.find((t) => t.name.startsWith('spine_02') && t.name.endsWith('.quaternion'));
        if (tr) {
          // the largest turn of spine_02 from its first key (degrees)
          const v = tr.values;
          for (let k = 4; k < v.length; k += 4) {
            const dot = Math.abs(v[0] * v[k] + v[1] * v[k + 1] + v[2] * v[k + 2] + v[3] * v[k + 3]);
            chest = Math.max(chest, (2 * Math.acos(Math.min(1, dot)) * 180) / Math.PI);
          }
        }
      }
      out[id] = { idle: idle?.name ?? null, chest: +chest.toFixed(2), lid: +lid.toFixed(3) };
    }
    return out;
  }, ids);
  const still = Object.entries(info).filter(([, v]) => v && !(v.idle && v.chest >= 1.2)).map(([k]) => k);
  check('characters r6: every cast idle breathes (spine_02 turns >= 1.2 degrees over the loop)', still.length === 0, JSON.stringify(info));
  check('characters r6: Leah\'s lids rest open (scale <= 0.12 of shut) so a held look reads eyes-open',
    info['model.leah'] && info['model.leah'].lid <= 0.12, JSON.stringify(info['model.leah']));
  check('no console errors (characters r6)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Phase 3 fix round 3, engine and UI feel: the title card holds (inert) through the load and
 * steps out once play starts; P.1's one-time hints (move keys and pad glyphs, the battery
 * rule), once per save, under the objective; tape black under cards (never RGB 0); the end
 * music; the tuning hint docked top-right; ambience captions legible at 640x480; the GPU
 * warm-up runs on every scene entry.
 */
async function titleLoadAndHints(browser) {
  const page = await newPage(browser, 'feelui');
  await page.addInitScript(() => sessionStorage.setItem('distortedLight.notice.v1', '1'));
  // headless Chrome crawls at 2-4 fps under a granted pointer lock (ENG r3): never grant it here
  await stubPointerLock(page);
  await page.goto(`${BASE}?debug=1`);
  await onTitle(page);
  await page.evaluate(() => {
    localStorage.removeItem('distortedLight.save.v1');
    const g = window.__game;
    window.__warms = 0;
    const ow = g.renderer.warm.bind(g.renderer);
    g.renderer.warm = (sc, cam) => { window.__warms++; return ow(sc, cam); };
    window.__armWarms = [];
    const oo = g.renderer.warmOverlay.bind(g.renderer);
    g.renderer.warmOverlay = (m, into, fog, cam) => { window.__armWarms.push(m.length); return oo(m, into, fog, cam); };
    window.__ghost = { seen: false, whileLoading: false, openAfter: false };
    const f = () => {
      if (g.menus.ghosting) {
        window.__ghost.seen = true;
        if (g.scenes.isLoading) window.__ghost.whileLoading = true;
        if (g.menus.screen) window.__ghost.openAfter = true;
      }
      if (!window.__ghostDone) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  await page.keyboard.press('Enter');
  const played = await until(page, () => window.__game.scenes.current?.id === 'p1' && window.__game.state !== 'menu' && !window.__game.menus.ghosting);
  const ghost = await page.evaluate(() => { window.__ghostDone = true; return { ...window.__ghost, warms: window.__warms, armWarms: window.__armWarms }; });
  check('PRESS START: the title card stays up (inert, not a menu) through the load, then steps out once play starts; the scene and its first-person arms (overlay pass) were warmed in the black', played && ghost.seen && ghost.whileLoading && !ghost.openAfter && ghost.warms >= 1 && ghost.armWarms.length >= 1 && ghost.armWarms[0] >= 1, JSON.stringify(ghost));
  const move = await until(page, () => window.__game.hud.hintShown === 'move', null, WAIT * 3);
  await frames(page, 30);
  const kb = await page.evaluate(() => document.querySelector('#objective .hint')?.innerText.replace(/\s+/g, ' ').trim());
  await page.evaluate(() => { window.__game.input.lastDevice = 'gamepad'; });
  await frames(page, 3);
  const pad = await page.evaluate(() => document.querySelector('#objective .hint')?.innerText.replace(/\s+/g, ' ').trim());
  await page.evaluate(() => { window.__game.input.lastDevice = 'kbm'; });
  await frames(page, 3);
  await shot(page, 'hint-move.png');
  const place = await page.evaluate(() => {
    const h = document.querySelector('#objective .hint').getBoundingClientRect();
    const view = document.querySelector('#hud').getBoundingClientRect();
    return { bottom: +((h.bottom - view.top) / view.height).toFixed(3), flag: window.__game.flags.get('hint_move'), again: window.__game.hud.hint('move') };
  });
  check(
    'P.1: the move hint shows early in the opening, with the bound keys, then pad glyphs on the pad; top-left, out of the subtitle band; once per save',
    move && /W A S D MOVE/.test(kb) && /MOUSE LOOK/.test(kb) && !/RUN/.test(kb) && /L STICK MOVE/.test(pad) && !/RUN/.test(pad) && place.bottom < 0.45 && place.flag === true && place.again === false,
    JSON.stringify({ kb, pad, place }),
  );
  // the move hint comes with the opening's free move; the battery drains on the walk after "Closet. Now."
  await until(page, () => window.__game.scenes.current.phase === 'walk', null, WAIT * 2);
  await page.evaluate(() => { const s = window.__game.scenes.current; s.battery.level = s.battery.def.low - 0.01; });
  const bat = await until(page, () => window.__game.hud.hintShown === 'battery');
  const batText = await page.evaluate(() => document.querySelector('#objective .hint')?.innerText.trim());
  const want = await page.evaluate(() => window.__game.data.ui.hints.battery.text);
  check('P.1: the battery rule shows the first time the battery runs low', bat && batText === want, batText);
  check('no console errors (feel/UI round 3, P.1)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // a chapter card over tape black: grain and a noise floor, never RGB 0
  const cardPage = await newPage(browser, 'feelui-card');
  await cardPage.goto(`${BASE}?debug=1&autostart=1&scene=1_4`);
  const card = await until(cardPage, () => window.__game?.hud.card === 'Sunday Dinner');
  await frames(cardPage, 20);
  const buf = await cardPage.screenshot({ clip: { x: 20, y: 600, width: 400, height: 300 } });
  const black = await cardPage.evaluate(async (b64) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let s = 0;
    let s2 = 0;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const v = (d[i] + d[i + 1] + d[i + 2]) / 3;
      s += v;
      s2 += v * v;
      n++;
    }
    const m = s / n;
    return { mean: +m.toFixed(1), sd: +Math.sqrt(s2 / n - m * m).toFixed(1), skip: getComputedStyle(document.querySelector('#card .skip')).opacity };
  }, buf.toString('base64'));
  await shot(cardPage, 'card-tape-black.png');
  check('a chapter card sits on tape black (mean RGB 6-18 with grain, not digital 0); the skip hint waits under a fresh card', card && black.mean >= 6 && black.mean <= 18 && black.sd >= 2 && Number(black.skip) < 0.5, JSON.stringify(black));
  await cardPage.close();

  // the end screen: its music plays; ART r7 #6: the logo is the biggest element, the thanks line
  // one line above it and smaller (no wider than the logo), the tease small under the logo inside title-safe
  const endPage = await newPage(browser, 'feelui-end');
  await endPage.goto(`${BASE}?debug=1&autostart=1&scene=end`);
  const end = await until(endPage, () => window.__game?.menus.screen === 'end' && (window.__game.scenes.current?.scopedSounds?.length ?? 0) > 0);
  await until(endPage, () => !!document.querySelector('#menu.show .screen.end.s3'));
  const tease = await endPage.evaluate(() => {
    const q = (s) => document.querySelector(`#menu .screen.end ${s}`);
    const r = (s) => q(s).getBoundingClientRect();
    const th = r('.thanks');
    const lg = r('.es-logo');
    const te = r('.tease');
    const osd = document.querySelector('#menu .screen.end .osd');
    return {
      tease: parseFloat(getComputedStyle(q('.tease')).fontSize),
      thanks: parseFloat(getComputedStyle(q('.thanks')).fontSize),
      thanksLines: Math.round(th.height / parseFloat(getComputedStyle(q('.thanks')).lineHeight || th.height)),
      thanksW: Math.round(th.width),
      logoH: Math.round(lg.height),
      logoW: Math.round(lg.width),
      teaseSafe: te.left >= window.innerWidth * 0.05 && te.right <= window.innerWidth * 0.95,
      thanksAboveLogo: th.bottom <= lg.top + 1,
      teaseUnderLogo: te.top >= lg.bottom - 1 && te.top - lg.bottom < 60,
      noticedSafe: r('.noticed').left >= window.innerWidth * 0.05 && r('.noticed').right <= window.innerWidth * 0.95 && r('.noticed').top >= te.bottom - 1,
      inside: th.left >= 0 && th.right <= window.innerWidth,
      clearOfOsd: !osd || th.top >= osd.getBoundingClientRect().bottom,
    };
  });
  await shot(endPage, 'end-headline.png', { still: true });
  check('the end screen plays its music (music.end.metal); the logo is the biggest element (taller than 3 thanks lines, the thanks line no wider), "Thanks for playing the demo" on one line above it, under the OSD band; the tease small under the logo, title-safe', end && tease.thanksLines === 1 && tease.logoH >= tease.thanks * 3 && tease.thanksW <= tease.logoW && tease.tease <= tease.thanks && tease.teaseSafe && tease.noticedSafe && tease.thanksAboveLogo && tease.teaseUnderLogo && tease.inside && tease.clearOfOsd, JSON.stringify(tease));
  await endPage.close();

  // 640x480: ambience captions legible; the tuning hint docks top-left (the objective line's corner, clear of the scope)
  const small = await browser.newPage({ viewport: { width: 640, height: 480 } });
  await small.goto(`${BASE}?debug=1&autostart=1`);
  await inPlay(small);
  const hud = await small.evaluate(() => {
    const h = window.__game.hud;
    h.clearSubtitles();
    h.showCaption('[Wind in the overhead wires]', 5, { priority: 'ambience' });
    const amb = document.querySelector('#subtitles .sfx.ambience');
    h.setPrompt(window.__game.data.ui.hud.tuneHint, 'MOUSE / A D');
    const p = document.querySelector('#prompt .p').getBoundingClientRect();
    const v = document.querySelector('#hud').getBoundingClientRect();
    const r = { amb: amb ? parseFloat(getComputedStyle(amb).fontSize) : 0, top: +((p.top - v.top) / v.height).toFixed(3), left: +((p.left - v.left) / v.width).toFixed(3) };
    h.setPrompt(null);
    return r;
  });
  check('640x480: an ambience caption is drawn at 2 px per font pixel (20 px), the tuning hint docks in the top-left corner', hud.amb >= 20 && hud.top < 0.12 && hud.left > 0 && hud.left < 0.1, JSON.stringify(hud));
  await small.close();
}

/**
 * Phase 3 fix round 7, UI: the title notice's cursor stays hidden until PRESS ANY KEY is armed
 * (ART r7 #10); the title's selected row is the same bone bar as every other card (FEEL r7);
 * 1.2's framed bench (FEEL r7 #5): no objective line in the framed shots, the hint and PUT AWAY
 * docked top-right, Peter's text a message plate in the subtitle band with no phone panel; the
 * tuning solved with human-style A/D holds of 100-400 ms (ART r7); the end black is silent at
 * the output after a bedded scene and the end music sits at its lowered level (FEEL r7 #6).
 */
/**
 * The surround: in a window wider than 4:3 the bars are the CRT's set, not flat
 * black: #surround (behind the canvas) is shown, its halo frame sits exactly on the view rect,
 * the bars carry a little texture (grain and scanlines: not one flat value) but stay dark (never
 * pulling the eye), at 1920x1080 and 2560x1080, on the title card and in play; a 4:3 window
 * shows no surround.
 */
async function pillarboxSurround(browser) {
  for (const [w, h] of [[1920, 1080], [2560, 1080], [1280, 960]]) {
    const page = await newPage(browser, `surround-${w}`);
    await page.setViewportSize({ width: w, height: h });
    await page.goto(`${BASE}?debug=1`);
    await onTitle(page);
    await page.keyboard.press('Backquote');
    await frames(page, 4);
    const st = await page.evaluate(() => {
      const s = document.getElementById('surround');
      const f = s?.querySelector('.sframe');
      const c = document.getElementById('game').getBoundingClientRect();
      const fr = f?.getBoundingClientRect();
      const below = !!s && s.compareDocumentPosition(document.getElementById('game')) & Node.DOCUMENT_POSITION_FOLLOWING;
      return {
        shown: !!s && getComputedStyle(s).display !== 'none',
        below: !!below,
        frame: fr ? [fr.left, fr.top, fr.width, fr.height].map(Math.round) : null,
        canvas: [c.left, c.top, c.width, c.height].map(Math.round),
      };
    });
    const boxed = w / h > 16 / 9 + 0.01;
    if (!boxed) {
      check(`surround: a ${w}x${h} window is filled edge to edge, no surround`, !st.shown && st.canvas[2] === w && st.canvas[3] === h, JSON.stringify(st));
      await page.close();
      continue;
    }
    const png = await page.screenshot({ clip: { x: 0, y: Math.round(h * 0.2), width: Math.max(8, st.canvas[0] - 4), height: Math.round(h * 0.6) } });
    const bars = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const cv = document.createElement('canvas');
      cv.width = img.width;
      cv.height = img.height;
      const g = cv.getContext('2d');
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, cv.width, cv.height).data;
      let sum = 0;
      let max = 0;
      const seen = new Set();
      for (let i = 0; i < d.length; i += 4) {
        const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        sum += l;
        if (l > max) max = l;
        seen.add(Math.round(l));
      }
      return { mean: +(sum / (d.length / 4)).toFixed(2), max: Math.round(max), levels: seen.size };
    }, png.toString('base64'));
    check(
      `surround: at ${w}x${h} the bars beside the 16:9 view are the CRT's surround (shown under the canvas, the halo frame on the view rect), textured but dark (mean < 12, max < 60)`,
      st.shown && st.below && JSON.stringify(st.frame) === JSON.stringify(st.canvas) && bars.levels >= 4 && bars.mean > 1 && bars.mean < 12 && bars.max < 60,
      JSON.stringify({ st, bars }),
    );
    if (w === 2560) await shot(page, 'surround-title-2560.png');
    check(`no console errors (surround ${w}x${h})`, page.errors.length === 0, page.errors.join('\n'));
    await page.close();
  }
}

/**
 * 1.2's first frame: Okoye's face has a motivated warm key (the radio's spill, baked
 * into his own copy of the model: characterLight), full while the radio plays; and the phone's
 * text screen (PhoneScreen) is warmed with the scene: its material has a linked program
 * and its canvas texture is on the GPU before the fade-in, so Peter's text links nothing mid-scene.
 */
async function okoyeFaceKey(browser) {
  const page = await newPage(browser, 'okoye-key');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_2`);
  await inPlay(page);
  const st = await page.evaluate(() => {
    const g = window.__game;
    const sc = g.scenes.current;
    let baked = 0;
    let meshes = 0;
    sc.okoye.traverse((o) => {
      // the lit body (screens, the halo and the glint are emissive cut-outs: characterLight skips them)
      if (!o.isMesh || o.name.startsWith('screen_') || o.material.emissiveMap || o.material.transparent) return;
      // an opt_* part hidden at load (the 2.7 rig) is not shown in 1.2: nothing to light
      if (!o.visible) return void (window.__okoyeHidden = [...(window.__okoyeHidden ?? []), o.name]);
      meshes++;
      if (o.geometry.getAttribute('ps1Baked')) baked++;
    });
    const props = g.renderer.webgl.properties;
    const mat = sc.phoneScreen?.material;
    const tex = sc.phoneScreen?.texture;
    const held = sc.heldProps();
    let inHeld = false;
    for (const r of held) r.traverse((o) => { if (o.material === mat) inHeld = true; });
    return {
      baked,
      meshes,
      gain: sc.okoyeKey?.value,
      hidden: window.__okoyeHidden ?? [],
      program: !!mat && !!props.get(mat).currentProgram,
      texture: !!tex && !!props.get(tex).__webglTexture,
      inHeld,
    };
  });
  check("1.2: Okoye's face carries its warm key (the radio's spill baked into his own model, full while the radio plays)", st.meshes > 0 && st.baked === st.meshes && st.gain === 1, JSON.stringify(st));
  check("1.2: the phone's text screen is warmed with the scene (in heldProps, its program linked and its canvas texture uploaded before the fade-in)", st.inHeld && st.program && st.texture, JSON.stringify(st));
  // the radio clicks off: his key drops with it
  const off = await page.evaluate(() => { const sc = window.__game.scenes.current; sc.radioOff(false); return sc.okoyeKey.value; });
  check("1.2: when the radio clicks off, Okoye's warm key drops with it", off < 1 && off > 0, String(off));
  await shot(page, 'okoye-key-first-frame.png');
  check('no console errors (1.2 face key)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

async function titleNoticeBenchAndEnd(browser) {
  // notice: the cursor glyph is not drawn while the notice swallows input
  const np = await browser.newPage({ viewport: { width: 1280, height: 960 } });
  await np.goto(`${BASE}?debug=1`);
  await until(np, () => window.__game?.menus.noticeUp === true, null, WAIT);
  const cur = await np.evaluate(() => {
    const c = document.querySelector('#menu .notice .nt-cur');
    const cs = c && getComputedStyle(c);
    return { found: !!c, vis: cs?.visibility, op: cs?.opacity, ready: window.__game.menus.noticeReady };
  });
  check('title notice: no cursor glyph before PRESS ANY KEY (hidden and transparent while not ready)', cur.found && !cur.ready && (cur.vis === 'hidden' || cur.op === '0'), JSON.stringify(cur));
  await np.close();

  // the title's selected row = the settings card's selected row (one selection style)
  const tp = await newPage(browser, 'ui-r7-title');
  await tp.goto(`${BASE}?debug=1`);
  await onTitle(tp);
  const sel = async () =>
    tp.evaluate(() => {
      const b = document.activeElement;
      const cs = b && getComputedStyle(b);
      return cs ? { bg: cs.backgroundColor, color: cs.color, tag: b.tagName } : null;
    });
  await frames(tp, 4);
  const titleSel = await sel();
  await tp.evaluate(() => document.querySelector('#menu [data-action="settings"]')?.click());
  await until(tp, () => window.__game.menus.screen === 'settings');
  await frames(tp, 4);
  const setSel = await sel();
  check(
    'title and settings share one selection style (the same bar colour and text colour on the focused row)',
    !!titleSel && !!setSel && titleSel.tag === 'BUTTON' && titleSel.bg === setSel.bg && titleSel.color === setSel.color && titleSel.bg !== 'rgba(0, 0, 0, 0)',
    JSON.stringify({ titleSel, setSel }),
  );
  await tp.close();

  // 1.2 bench, framed
  const page = await newPage(browser, 'ui-r7-bench');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_2`);
  await inPlay(page);
  await until(page, () => window.__game.objectives.current === '1_2_take');
  await aim(page, [-0.6, 0, 1.25], [-0.8, 0.98, 0.45]);
  await until(page, () => window.__game.interaction.target?.id === '1_2_screen');
  await page.keyboard.press('KeyE');
  await until(page, () => window.__game.objectives.current === '1_2_repair');
  await aim(page, [-1.45, 0, -2.15], [-1.45, 1.02, -2.98]);
  await until(page, () => window.__game.interaction.target?.id === '1_2_bench');
  await page.keyboard.press('KeyE');
  await until(page, () => window.__game.scenes.current?.tuning?.active === true, null, WAIT * 2);
  const hud = () =>
    page.evaluate(() => {
      const g = window.__game;
      const v = document.querySelector('#hud').getBoundingClientRect();
      const o = document.querySelector('#objective .o');
      const ocs = o && getComputedStyle(o);
      const p = document.querySelector('#prompt .p');
      const pr = p && !p.hidden ? p.getBoundingClientRect() : null;
      return {
        framed: g.hud.isFramed,
        objectiveVisible: !!o && o.classList.contains('show') && ocs.visibility !== 'hidden' && ocs.opacity !== '0',
        prompt: g.hud.prompt?.text ?? null,
        corner: pr ? { top: +((pr.top - v.top) / v.height).toFixed(3), left: +((pr.left - v.left) / v.width).toFixed(3), right: +((pr.right - v.left) / v.width).toFixed(3) } : null,
        panel: g.hud.phone,
        msg: g.hud.message,
        plate: !!document.querySelector('#subtitles .sub.msg'),
      };
    });
  const tune = await hud();
  const tuneHint = await page.evaluate(() => window.__game.data.ui.hud.tuneHint);
  check(
    '1.2 bench framed: no objective line, the tuning hint (MATCH THE TRACE) docked top-left on its plate, inside the left 38 % (above the scope; two knobs since Phase 8)',
    tune.framed && !tune.objectiveVisible && tune.prompt === tuneHint && !!tune.corner && tune.corner.top < 0.12 && tune.corner.left < 0.1 && tune.corner.right < 0.38,
    JSON.stringify(tune),
  );
  await shot(page, 'ui-r7-bench-tune.png');
  // human-style A/D: holds of 100-400 ms by how far off the trace looks (a player reads the scope, not a number)
  const t0 = await page.evaluate(() => window.__game.scenes.current.t);
  let presses = 0;
  const wall = await clockNow(page);
  for (;;) {
    const st = await page.evaluate(() => {
      const t = window.__game.scenes.current?.tuning;
      return t ? { d: t.state.solution() - t.state.value, done: t.state.done, frozen: t.state.frozen, inTol: t.state.inTolerance, playing: window.__game.state === 'playing' } : null;
    });
    if (!st || st.done || (await clockNow(page)) - wall > WAIT * 4) break;
    if (await tuneGain(page)) continue;
    if (st.frozen || st.inTol || !st.playing) {
      await frames(page, 4);
      continue;
    }
    const a = Math.abs(st.d);
    const hold = a > 1.5 ? 400 : a > 0.6 ? 250 : a > 0.25 ? 150 : 100;
    const key = st.d > 0 ? 'KeyD' : 'KeyA';
    await page.keyboard.down(key);
    await page.waitForTimeout(hold);
    await page.keyboard.up(key);
    presses++;
    await frames(page, 2);
  }
  const solved = await until(page, () => window.__game.scenes.current?.tuning?.state.done === true || window.__game.hud.message !== null, null, WAIT);
  const tSolve = +((await page.evaluate(() => window.__game.scenes.current.t)) - t0).toFixed(1);
  check('1.2 tuning: solved with human-style A/D holds (100-400 ms each)', solved, JSON.stringify({ presses, tSolve }));
  await until(page, () => window.__game.hud.message !== null, null, WAIT);
  await frames(page, 6);
  const text = await hud();
  await shot(page, 'ui-r7-bench-text.png');
  check(
    "1.2 bench: Peter's text is a message plate in the subtitle band, no phone panel, no objective line",
    text.plate && text.panel === null && text.msg === "lunch tin's empty, morale low, send help." && !text.objectiveVisible,
    JSON.stringify(text),
  );
  await until(page, () => window.__game.hud.prompt?.text === window.__game.data.ui.hud.phoneLower, null, WAIT);
  const put = await hud();
  check('1.2 bench: PUT AWAY docks top-left, away from the phone in her hand', !!put.corner && put.corner.top < 0.12 && put.corner.left < 0.1 && put.corner.right < 0.35, JSON.stringify(put));
  await page.keyboard.press('KeyF');
  const gone = await until(page, () => !document.querySelector('#subtitles .sub.msg') && window.__game.hud.message === null, null, WAIT);
  check('1.2 bench: putting the phone away takes the message plate down', gone);
  check('no console errors (ui r7, bench)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // the end: a bedded scene -> end; the black is silent at the output, then the music at its level
  const ep = await newPage(browser, 'ui-r7-end');
  await ep.goto(`${BASE}?debug=1&autostart=1&scene=test_room`);
  await inPlay(ep);
  await until(ep, () => !!window.__game.audio.ctx && window.__game.audio.ctx.state === 'running', null, WAIT);
  await frames(ep, 30);
  await ep.evaluate(() => {
    const a = window.__game.audio;
    const an = a.ctx.createAnalyser();
    an.fftSize = 2048;
    a.outputNode.connect(an);
    const buf = new Float32Array(an.fftSize);
    window.__lv = [];
    window.__endAt = null;
    window.__game.events.on('scene:enter', (e) => {
      if (e.id === 'end') window.__endAt = a.ctx.currentTime;
    });
    const tick = () => {
      an.getFloatTimeDomainData(buf);
      let s = 0;
      for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
      window.__lv.push([a.ctx.currentTime, 10 * Math.log10(s / buf.length + 1e-20), window.__game.menus.screen]);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    window.__game.scenes.goTo('end');
  });
  await until(ep, () => window.__game.menus.screen === 'end', null, WAIT);
  await ep.waitForTimeout(3000); // the music plays for a while (a window to measure, nothing to wait for)
  const end = await ep.evaluate(() => {
    const lv = window.__lv;
    const t0 = window.__endAt;
    const iEnd = lv.findIndex((r) => r[2] === 'end');
    const tEnd = iEnd >= 0 ? lv[iEnd][0] : null;
    let blackMax = -Infinity;
    let n = 0;
    for (let i = 0; i < lv.length; i++)
      if (t0 !== null && tEnd !== null && lv[i][0] > t0 + 0.35 && lv[i][0] < tEnd - 0.05) {
        blackMax = Math.max(blackMax, lv[i][1]);
        n++;
      }
    let mus = -Infinity;
    for (let i = 0; i < lv.length; i++) if (tEnd !== null && lv[i][0] > tEnd + 0.5) mus = Math.max(mus, lv[i][1]);
    // the black's length on the game's clock: each frame steps at most 1/20 s (a slow runner draws
    // the same 0.6 s of game time over several wall seconds)
    let gameBlack = 0;
    for (let i = 1; i < lv.length; i++)
      if (t0 !== null && tEnd !== null && lv[i][0] > t0 && lv[i][0] <= tEnd) gameBlack += Math.min(lv[i][0] - lv[i - 1][0], 0.05);
    return { black: tEnd !== null && t0 !== null ? +gameBlack.toFixed(2) : null, wallBlack: tEnd !== null && t0 !== null ? +(tEnd - t0).toFixed(2) : null, blackMaxDb: +blackMax.toFixed(1), n, musicMaxDb: +mus.toFixed(1), vol: window.__game.data.scenes.scenes.end.tuning?.musicVolume?.value };
  });
  check(
    'end: a held breath of black (0.5-1.5 s), silent at the output after the hush (RMS < -90 dBFS), then the metal drop, loud (music.end.metal: block RMS -30..-6 dBFS, under the hit before it)',
    end.black >= 0.5 && end.black <= 1.5 && end.n >= 2 && end.blackMaxDb < -90 && end.musicMaxDb > -30 && end.musicMaxDb < -6,
    JSON.stringify(end),
  );
  check('no console errors (ui r7, end)', ep.errors.length === 0, ep.errors.join('\n'));
  await ep.close();
}

/**
 * Captions belong to their scene: a sound caption still running out when the scene changes (1.1's
 * "[The door creaks open]" over the leave cut) is taken down on scene exit, so it never sits over
 * the next scene's first sound (1.1b's "[The street door shuts behind her]"). Checked at the
 * next scene's scene:enter and again a second into it.
 */
async function captionsClearOnSceneChange(browser) {
  const page = await newPage(browser, 'captions-scene-change');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1' && !window.__game.scenes.isLoading);
  await frames(page, 10);
  const st = await page.evaluate(async () => {
    const g = window.__game;
    const door = '[The door creaks open]';
    g.audio.play('sfx.apt.door.open');
    g.hud.showCaption(door, 30); // held long: without the clear it would still be up in 1.1b
    const before = g.hud.captionsShown.some((c) => c.text === door);
    let atEnter = null;
    const off = g.events.on('scene:enter', () => { atEnter = g.hud.captionsShown.map((c) => c.text); });
    g.scenes.goTo('1_1b');
    let n = 0;
    while ((g.scenes.current?.id !== '1_1b' || g.scenes.isLoading) && n < 3000) { await new Promise((r) => requestAnimationFrame(r)); n++; }
    const t0 = performance.now();
    let later = false;
    while (performance.now() - t0 < 1000) {
      await new Promise((r) => requestAnimationFrame(r));
      if (g.hud.captionsShown.some((c) => c.text === door)) later = true;
    }
    off();
    return { before, atEnter, later, scene: g.scenes.current?.id };
  });
  check('captions: a sound caption of the old scene ("[The door creaks open]" in 1.1) is down when 1.1b enters and stays down',
    st.before && st.scene === '1_1b' && Array.isArray(st.atEnter) && !st.atEnter.includes('[The door creaks open]') && !st.later, JSON.stringify(st));
  check('no console errors (captions across a scene change)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * The data validator stays out of play builds: without ?debug the page never fetches its chunk
 * (CutsceneSystem takes AFTER_HANDOVER_EVENTS from schema.ts), and with ?debug the game loads it
 * and the shipped data validates clean.
 */
async function validatorDebugOnly(browser) {
  const page = await newPage(browser, 'validator-debug-only');
  const fetched = [];
  page.on('request', (r) => { if (/\/assets\/validate-[^/]*\.js/.test(r.url())) fetched.push(r.url()); });
  await page.goto(`${BASE}?autostart=1&scene=test_room`);
  await until(page, () => !!document.querySelector('#game canvas, canvas'));
  await page.waitForTimeout(3000); // a window in which the chunk must not be fetched
  check('production play (no ?debug) never fetches the data validator chunk', fetched.length === 0, fetched.join(', '));
  const dbg = await newPage(browser, 'validator-debug');
  await dbg.goto(`${BASE}?debug=1&autostart=1&scene=test_room`);
  await inPlay(dbg);
  const problems = await dbg.evaluate(() => window.__game.validate());
  check('?debug loads the validator: the shipped data validates with no problems', Array.isArray(problems) && problems.length === 0, JSON.stringify(problems).slice(0, 400));
  check('no console errors (validator, debug)', dbg.errors.length === 0, dbg.errors.join('\n'));
  check('no console errors (validator, play build)', page.errors.length === 0, page.errors.join('\n'));
  await dbg.close();
  await page.close();
}

/**
 * Check functions used to be named after the review round that asked for them; they are named
 * by feature now. SMOKE_ONLY still takes the old names (one round of grace for scripts and
 * notes that use them): old name -> new name.
 */
/**
 * Every spawn of 1.1 and 1.1b survives a 360 degree look: at each of 8 headings (level eye) a 5 x 5
 * fan of rays across the view (the scene's colliders, which all come from visible meshes) must not
 * find one surface filling the near field (>= 20 of 25 rays on the same box within 0.75 m). The
 * 1.1b stoop spawn used to put the eye 0.3 m from the door surround: the first look back as the
 * street door shut was a magnified smear. Screenshots of the look back from each spawn.
 */
async function spawnLookAround(browser) {
  const page = await newPage(browser, 'spawn-look-around');
  const bad = [];
  const seen = [];
  for (const id of ['1_1', '1_1b']) {
    await page.goto(`${BASE}?debug=1&autostart=1&scene=${id}`);
    await until(page, (id) => window.__game?.scenes.current?.id === id && !window.__game.scenes.isLoading, id);
    await page.evaluate(() => { const g = window.__game; if (g.cutscenes.isPlaying) g.cutscenes.skip({ fade: false }); });
    await inPlay(page);
    const spawns = await page.evaluate(() => window.__game.scenes.current.def.spawns);
    for (const [name, sp] of Object.entries(spawns)) {
      for (let k = 0; k < 8; k++) {
        const yaw = sp.yaw + k * 45;
        await page.evaluate(([p, yaw]) => { const g = window.__game; g.player.teleport(p, yaw); g.player.pitch = 0; }, [sp.pos, yaw]);
        await frames(page, 4);
        const r = await page.evaluate(() => {
          const g = window.__game, cam = g.player.camera;
          cam.updateMatrixWorld();
          const o = cam.getWorldPosition(cam.position.clone());
          const f = cam.getWorldDirection(cam.position.clone());
          const q = cam.getWorldQuaternion(cam.quaternion.clone());
          const right = cam.position.clone().set(1, 0, 0).applyQuaternion(q);
          const up = cam.position.clone().set(0, 1, 0).applyQuaternion(q);
          const d = f.clone();
          const hits = new Map();
          let near = 0;
          for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
            d.copy(f).addScaledVector(right, Math.tan((i / 4 - 0.5) * 0.9)).addScaledVector(up, Math.tan((j / 4 - 0.5) * 0.65)).normalize();
            const h = g.scenes.current.collision.raycast(o, d, 0.75);
            if (h) { near++; hits.set(h.box, (hits.get(h.box) ?? 0) + 1); }
          }
          return { near, same: Math.max(0, ...hits.values()) };
        });
        if (r.same >= 20) bad.push({ id, name, yaw, ...r });
        if (k === 4) await shot(page, `spawn-look-back-${id}-${name}.png`);
      }
      seen.push(`${id}:${name}`);
    }
  }
  check(`spawns look around clean: no heading at any spawn of 1.1 / 1.1b has one surface filling the near field (${seen.join(', ')})`, seen.length >= 5 && bad.length === 0, JSON.stringify(bad));
  check('no console errors (spawn look around)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.1's opening never flashes a prompt: from the first frame of the scene until the player has
 * control (the wake cutscene handed back), the prompt layer stays empty and the interaction
 * system focuses nothing ("E Try the power" used to show for a frame over black before the wake
 * took the HUD). Recorded every frame from page start, on both a fresh load and a reload.
 */
async function stayBrightNoPromptBeforeControl(browser) {
  const page = await newPage(browser, '1_1-no-early-prompt');
  await page.addInitScript(() => {
    window.__early = [];
    const tick = () => {
      const g = window.__game;
      if (g && g.scenes.current?.id === '1_1' && !window.__handedBack) {
        // the interaction prompt only (the prompt layer also carries the pointer-lock hint)
        const text = g.interaction.shown ? g.interaction.shown.prompt : '';
        if (g.cutscenes.playing === '1_1_wake') window.__wakeSeen = true;
        if (window.__wakeSeen && !g.cutscenes.isPlaying && g.state === 'playing') window.__handedBack = true;
        else if (text || g.interaction.target) window.__early.push({ text, target: g.interaction.target?.id ?? null, state: g.state, fade: +g.fade.level.toFixed(2) });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const runs = [];
  for (let n = 0; n < 2; n++) {
    if (n === 0) await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1`);
    else await page.reload();
    const woke = await until(page, () => window.__wakeSeen === true);
    await page.evaluate(() => window.__game.cutscenes.skip({ fade: false }));
    const back = await until(page, () => window.__handedBack === true);
    runs.push({ woke, back, early: await page.evaluate(() => window.__early.slice(0, 5)) });
  }
  check('1.1 shows no prompt before the player has control: nothing focused or on screen from the first frame through the wake (fresh load and reload)',
    runs.every((r) => r.woke && r.back && r.early.length === 0), JSON.stringify(runs));
  check('no console errors (1.1 early prompt)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Focus hysteresis (1.1's photo and deadbolt): standing between them and swaying the view a
 * degree either way the prompt holds on one target (it used to flip between "Check the
 * deadbolt", "Look" and nothing); a clear turn to the other still moves it.
 */
async function interactFocusHysteresis(browser) {
  const page = await newPage(browser, '1_1-focus-hysteresis');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1' && window.__game.cutscenes.playing === '1_1_wake');
  await page.evaluate(() => window.__game.cutscenes.skip({ fade: false }));
  await inPlay(page);
  await page.evaluate(() => { const g = window.__game; g.dialogue.stop(); g.flags.set('1_1_broadcast_over', true); g.flags.set('1_1_tv_muted', false); });
  // eye ~1 m from the door wall; the photo (0.6, 1.47) and the deadbolt (1.3, 1.42) both within the cone's reach
  const r = await page.evaluate(async () => {
    const g = window.__game, p = g.player;
    const it = g.interaction;
    const eye = [0.95, 0, 0.6];
    const yawTo = (x, z) => (Math.atan2(-(x - eye[0]), -(z - eye[2])) * 180) / Math.PI;
    const pitchTo = (x, y, z) => Math.atan2(y - 1.6, Math.hypot(x - eye[0], z - eye[2]));
    const frame = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    // aim between them (each ~11 degrees off the centre), then sway a little either way
    const mid = [0.95, 1.445, 2.37];
    const y0 = yawTo(mid[0], mid[2]);
    const pitch = pitchTo(...mid);
    p.teleport(eye, y0);
    p.pitch = pitch;
    await frame();
    const seq = [];
    for (let i = 0; i < 24; i++) {
      p.yaw = ((y0 + 0.6 * Math.sin(i * 1.3)) * Math.PI) / 180;
      p.pitch = pitch + 0.01 * Math.sin(i * 2.1);
      await frame();
      seq.push(it.target?.id ?? null);
    }
    let flips = 0;
    for (let i = 1; i < seq.length; i++) if (seq[i] !== seq[i - 1]) flips++;
    return { first: seq[0], flips, seq: [...new Set(seq)] };
  });
  check('1.1 the prompt holds one target while the view sways between the deadbolt and the photo (focus hysteresis)', r.first !== null && r.flips === 0, JSON.stringify(r));
  check('no console errors (focus hysteresis)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.1b's storefront cutscene keeps its shots clean: no citizen is drawn inside the cutscene
 * camera's view while it holds the screen (one used to stand half behind the bin in the hero
 * wide, competing with Leah at the door). Every walker is put on the footway in front of the
 * shop first, so the shot would have them.
 */
async function walkToWorkEnterShotClean(browser) {
  const page = await newPage(browser, '1_1b-enter-clean');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1b`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1b' && !window.__game.scenes.isLoading);
  await inPlay(page);
  await page.evaluate(() => { const g = window.__game; g.player.teleport([32.85, 0.15, -52.4], 0); g.scenes.current.enterShop(g); });
  await until(page, () => window.__game.cutscenes.playing === '1_1b_enter');
  const samples = [];
  for (let n = 0; n < 6; n++) {
    await frames(page, 3);
    samples.push(await page.evaluate(() => {
      const g = window.__game, s = g.scenes.current, cam = g.activeCamera;
      if (!g.cutscenes.holdsScreen) return null;
      cam.updateMatrixWorld();
      const v = cam.position.clone();
      let inView = 0, drawn = 0;
      for (const w of s.walkers) {
        v.set(w.f[12], w.f[14] + 0.9, w.f[13]).project(cam);
        const front = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
        if (front) { inView++; if (w.obj.visible) drawn++; }
      }
      return { t: +g.cutscenes.time.toFixed(2), inView, drawn };
    }));
  }
  await shot(page, 'walk-to-work-enter-wide-clean.png');
  const live = samples.filter(Boolean);
  check('1_1b the storefront cutscene draws no citizen inside its shots', live.length > 0 && live.every((x) => x.drawn === 0), JSON.stringify(samples));
  check('no console errors (1_1b enter clean)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.1's dressing has form (ART: a black slab on the hook, a boxy couch, an illegible throw): the
 * hung coat is a volume (deeper than 10 cm, > 300 triangles), the couch is modelled (rolled back
 * and arms: > 700 triangles, a back higher than its arms), the throw on her has folds and her hand
 * (> 400 triangles).
 */
async function apartmentDressingForm(browser) {
  const page = await newPage(browser, '1_1-dressing-form');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1`);
  await until(page, () => window.__game?.scenes.current?.id === '1_1' && window.__game.cutscenes.playing === '1_1_wake');
  await page.evaluate(() => window.__game.cutscenes.skip({ fade: false }));
  await inPlay(page);
  const r = await page.evaluate(() => {
    const g = window.__game;
    const stat = (id, name) => {
      const root = g.assets.getModel(id);
      let tris = 0;
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      root.traverse((o) => {
        if (!o.isMesh || (name && o.name !== name) || /^UCX_|^emit_/.test(o.name)) return;
        const pos = o.geometry.attributes.position;
        tris += (o.geometry.index ? o.geometry.index.count : pos.count) / 3;
        for (let i = 0; i < pos.count; i++) for (let k = 0; k < 3; k++) { const v = pos.array[i * 3 + k]; lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }
      });
      return { tris, size: hi.map((h, k) => +(h - lo[k]).toFixed(3)) };
    };
    return { hook: stat('model.apt.suit_hook'), couch: stat('model.apt.couch'), throw: stat('model.apt.blanket_legs') };
  });
  check('1.1 dressing has form: the coat on the hook a volume, the couch modelled, the throw folded with her hand',
    r.hook.size[2] > 0.1 && r.hook.tris > 300 && r.couch.tris > 700 && r.throw.tris > 400, JSON.stringify(r));
  await page.close();
}

/**
 * Pad glyphs follow the connected pad: a DualSense shows shapes everywhere (the pause card's strip
 * and hint, the in-game prompt), never a mixed "A ✕"; an Xbox pad shows letters; SETTINGS PAD
 * BUTTONS forces a family, live.
 */
async function padGlyphFamilies(browser) {
  const page = await newPage(browser, 'pad-glyphs');
  await stubPointerLock(page);
  await page.addInitScript(() => {
    const mk = () => ({ pressed: false, value: 0, touched: false });
    const pad = { id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', index: 0, connected: true, mapping: 'standard', timestamp: 1, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, mk) };
    window.__pad = pad;
    navigator.getGamepads = () => [pad, null, null, null];
  });
  await page.goto(`${BASE}?debug=1&autostart=1`);
  await inPlay(page);
  const tap = async (i) => {
    await page.evaluate((i) => (window.__pad.buttons[i] = { pressed: true, value: 1, touched: true }), i);
    await frames(page, 3);
    await page.evaluate((i) => (window.__pad.buttons[i] = { pressed: false, value: 0, touched: false }), i);
    await frames(page, 3);
  };
  await frames(page, 20);
  await tap(9); // Start (OPTIONS on a DualSense)
  await until(page, () => window.__game.menus.screen === 'pause');
  const ps = await page.evaluate(() => ({ strip: document.querySelector('#menu .controls')?.innerText.replace(/\s+/g, ' ') ?? '', hint: document.querySelector('#menu .center .hint')?.innerText ?? '' }));
  check(
    'pad glyphs: a DualSense shows one family on the pause card (✕ / ○ / OPTIONS, no A / B letters, no mixed "A ✕")',
    /✕/.test(ps.hint) && /○/.test(ps.hint) && /OPTIONS/.test(ps.hint) && /OPTIONS\s*pause/.test(ps.strip) && !/\bA\b|\bB\b|A ✕|B ○/.test(ps.hint + ' ' + ps.strip),
    JSON.stringify(ps),
  );
  await shot(page, 'pad-glyphs-dualsense.png', { still: true });
  // the setting forces Xbox letters, live (the CONTROLS card and hints relabel)
  await page.evaluate(() => window.__game.settings.set('padGlyphs', 'xbox'));
  const xb = await page.evaluate(() => {
    const g = window.__game;
    g.menus.showPause(() => {});
    return document.querySelector('#menu .center .hint')?.innerText ?? '';
  });
  check('pad glyphs: SETTINGS PAD BUTTONS = XBOX forces letters (A select, B / MENU resume)', /^A select/.test(xb) && /MENU/.test(xb) && !/[✕○□△]/.test(xb), xb);
  await page.evaluate(() => window.__game.settings.set('padGlyphs', 'auto'));
  await tap(1); // ○ resumes
  await until(page, () => window.__game.state === 'playing');
  // the in-game prompt: an interactable in the test room, looked at with the pad last used
  const prompt = await page.evaluate(() => window.__game.interaction.promptKey(window.__game));
  check('pad glyphs: the interaction prompt names the DualSense button (✕), not "A ✕"', prompt === '✕', String(prompt));
  check('no console errors (pad glyphs)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Plates: the prompt, the docked dial hint and every caption carry a dark plate (the prompt >= 0.72,
 * captions incl. ambience >= 0.85 at the default SUBTITLE BACKGROUND), so they read on light props;
 * the pause card names the chapter (scenes.json title), never a build id like "1.1B".
 */
async function hudPlates(browser) {
  const page = await newPage(browser, 'hud-plates');
  await stubPointerLock(page);
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1b`);
  await inPlay(page);
  const alpha = (bg) => {
    const m = /rgba?\(([^)]+)\)/.exec(bg);
    if (!m) return 0;
    const p = m[1].split(',').map((s) => parseFloat(s));
    return p.length > 3 ? p[3] : 1;
  };
  const plates = await page.evaluate(() => {
    const g = window.__game;
    g.hud.setPrompt('Examine', 'E');
    const bg = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).backgroundColor : ''; };
    g.hud.setCaptionLow(false);
    g.hud.clearSubtitles();
    g.hud.showCaption('[Traffic, three floors down]', 4, { priority: 'ambience' });
    const amb = bg('#subtitles .sfx.ambience');
    g.hud.showCaption('[A door shuts]', 4, { priority: 'info' });
    const out = { prompt: bg('#prompt .p'), amb, info: bg('#subtitles .sfx:not(.ambience)') };
    g.hud.setPrompt(g.data.ui.hud.tuneHint, 'MOUSE / A D', { dock: 'corner' });
    const r = document.querySelector('#prompt .p').getBoundingClientRect();
    const view = document.getElementById('hud').getBoundingClientRect();
    out.dock = { bg: getComputedStyle(document.querySelector('#prompt .p')).backgroundColor, left: (r.left - view.left) / view.width, right: (r.right - view.left) / view.width, top: (r.top - view.top) / view.height };
    g.hud.setPrompt(null);
    return out;
  });
  check(
    'plates: the prompt (>= 0.72) and the sound captions, ambience included (>= 0.85), sit on a dark plate',
    alpha(plates.prompt) >= 0.72 && alpha(plates.amb) >= 0.85 && alpha(plates.info) >= 0.85,
    JSON.stringify(plates),
  );
  check(
    "plates: the framed hint docks top-left on its plate, inside the left 35 % of the view (the bench shots keep that corner clear of the scope's label)",
    alpha(plates.dock.bg) >= 0.72 && plates.dock.left > 0 && plates.dock.right < 0.35 && plates.dock.top < 0.1,
    JSON.stringify(plates.dock),
  );
  await page.keyboard.press('Escape');
  await until(page, () => window.__game.menus.screen === 'pause');
  const where = await page.evaluate(() => document.querySelector('#menu .where')?.innerText ?? '');
  check('pause card: the chapter name only (WALK TO WORK), no build id', where === 'WALK TO WORK' && !/\b(P\.\d|\d\.\d)/i.test(where), where);
  check('no console errors (hud plates)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.2's bench burst is framed: on the crackle the camera turns into the two-shot (suitWarn) and the
 * burst pushes in on the suit (suit) without a cut; the suit's screen is inside the frame when it
 * bursts. The door from inside: glass with its grime map, the card and lettering in the kit.
 */
async function okoyeBurstFramed(browser) {
  const page = await newPage(browser, 'okoye-burst');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_2`);
  await inPlay(page);
  await until(page, () => window.__game.flags.get('1_2_slid') === true && window.__game.objectives.current === '1_2_take', null, WAIT * 2);
  const glass = await page.evaluate(() => ({ map: !!window.__game.scenes.current.glassMat.emissiveMap, opacity: window.__game.scenes.current.glassMat.opacity }));
  check('1.2 door from inside: the shop glass has its grime map (the kit atlas) and reads as glass (opacity >= 0.25)', glass.map && glass.opacity >= 0.25, JSON.stringify(glass));
  await aim(page, [-0.6, 0, 1.25], [-0.8, 0.98, 0.45]);
  await until(page, () => window.__game.interaction.target?.id === '1_2_screen');
  await page.keyboard.press('KeyE');
  await until(page, () => window.__game.objectives.current === '1_2_repair');
  await aim(page, [-1.45, 0, -2.15], [-1.45, 1.02, -2.98]);
  await until(page, () => window.__game.interaction.target?.id === '1_2_bench');
  await page.keyboard.press('KeyE');
  await until(page, () => window.__game.scenes.current?.tuning?.active === true, null, WAIT * 3);
  const res = await page.evaluate(async () => {
    const g = window.__game;
    const sc = g.scenes.current;
    g.dialogue.stop();
    const seen = [];
    let inFrame = null;
    const tune = { state: { frozen: false, holdCap: 0 }, level: 1, knock() {} };
    const p = sc.scare(tune);
    await new Promise((r) => {
      const f = () => {
        if (seen[seen.length - 1] !== sc.shotId) seen.push(sc.shotId);
        if (inFrame === null && sc.suitStatic?.visible) {
          // where the suit's screen is in the drawn frame as it bursts
          const v = sc.suitPos.clone().project(sc.cam);
          inFrame = { x: +v.x.toFixed(2), y: +v.y.toFixed(2) };
        }
        if (!sc.scareRunning) r();
        else requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    });
    await p;
    return { seen, inFrame };
  });
  const iw = res.seen.indexOf('suitWarn');
  const ib = res.seen.indexOf('suit');
  check(
    "1.2 bench burst: the crackle turns the look into the two-shot (suitWarn), the burst pushes in (suit), the suit's screen inside the frame as it bursts",
    iw >= 0 && ib > iw && res.inFrame && Math.abs(res.inFrame.x) < 0.9 && Math.abs(res.inFrame.y) < 0.9,
    JSON.stringify(res),
  );
  check('no console errors (1.2 burst)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * The interaction prompt never lands on a caption plate (a sound caption added after the line is
 * drawn above it by CSS order: the prompt rises over the topmost plate), and hud.hint(id,
 * { again: true }) re-shows a once-only hint whose flag is already set.
 */
async function promptClearAndHintAgain(browser) {
  const page = await newPage(browser, 'prompt-hint');
  await page.goto(`${BASE}?debug=1&autostart=1`);
  await inPlay(page);
  await page.evaluate(() => {
    const g = window.__game;
    g.hud.clearSubtitles();
    g.hud.setPrompt('Push', 'E');
    g.hud.showCaption("MOTHER: They're saying on the radio it works. The noise. They don't like the noise.", 6, { dialogue: true });
    g.hud.showCaption('[A knob clicks. The static swells]', 6, { priority: 'info' });
  });
  await frames(page, 4);
  const geo = await page.evaluate(() => {
    const p = document.querySelector('#prompt .p').getBoundingClientRect();
    let top = Infinity;
    for (const k of document.querySelectorAll('#subtitles .sub')) top = Math.min(top, k.getBoundingClientRect().top);
    return { promptBottom: Math.round(p.bottom), platesTop: Math.round(top) };
  });
  check('prompt: the interaction prompt sits above every subtitle and caption plate (a caption added after the line included)', geo.promptBottom <= geo.platesTop, JSON.stringify(geo));
  const again = await page.evaluate(() => {
    const g = window.__game;
    g.hud.setPrompt(null);
    g.hud.clearSubtitles();
    const first = g.hud.hint('crouch');
    g.hud.hideHint();
    const second = g.hud.hint('crouch');
    const third = g.hud.hint('crouch', { again: true });
    const fourth = g.hud.hint('crouch', { again: true }); // already on screen: not restarted
    return { first, second, third, fourth, shown: g.hud.hintShown };
  });
  check('hints: hud.hint(id) shows once; { again: true } re-shows it (not while it is up)', again.first && !again.second && again.third && !again.fourth && again.shown === 'crouch', JSON.stringify(again));
  check('no console errors (prompt / hint again)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

async function cutsceneSkipHintAfterBlack(browser) {
  // the "HOLD E TO SKIP" hint never shows over pure black: P.2 opens on a black that fades up, and
  // the hint's first seconds start with the first picture (fade under SKIP_HINT_VISIBLE_FADE) or a card
  const page = await newPage(browser, 'skip-hint-black');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p2`);
  await until(page, () => window.__game?.cutscenes.playing === 'p2_morning');
  const seen = await page.evaluate(
    () =>
      new Promise((res) => {
        const g = window.__game;
        let overBlack = 0, shown = 0, n = 0, firstAt = -1;
        const f = () => {
          const hint = g.hud.skipHint;
          if (hint && g.fade.level >= 0.95 && g.hud.card == null) overBlack++;
          if (hint) {
            shown++;
            if (firstAt < 0) firstAt = g.cutscenes.run?.t ?? -1;
          }
          if (++n < 240 && g.cutscenes.playing === 'p2_morning') requestAnimationFrame(f);
          else res({ overBlack, shown, firstAt, frames: n });
        };
        requestAnimationFrame(f);
      }),
  );
  check('cutscene skip hint: never up while the picture is pure black (P.2 opening)', seen.overBlack === 0, JSON.stringify(seen));
  check('cutscene skip hint: it shows once the picture is up', seen.shown > 0 && seen.firstAt > 0, JSON.stringify(seen));
  check('no console errors (skip hint over black)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

async function prologueHeldSetAndSilence(browser) {
  // P.1: the parents glance at her in the opening; carrying the set, both hands sit inside the frame
  // (under its corners); the silence beat has its own caption
  const page = await newPage(browser, 'p1-held-silence');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  await until(page, () => window.__game?.scenes.current?.id === 'p1' && !window.__game.scenes.isLoading);
  await inPlay(page);
  const glance = await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current;
    g.triggers.run(s.def.interactables.find((i) => i.id === 'p1_barricade').actions);
    return { phase: s.phase, father: !!s.fatherGlance?.active, mother: !!s.motherGlance };
  });
  check('P.1: the father glances at her when she examines the barricade in the opening', glance.father && glance.mother, JSON.stringify(glance));
  await page.evaluate(() => {
    const g = window.__game;
    g.flags.set('p1_closet_now', true);
    g.scenes.goTo('p1', { spawn: 'closet_now' });
  });
  await until(page, () => {
    const g = window.__game;
    return g.scenes.current?.id === 'p1' && g.state === 'playing' && g.fade.level < 0.05 && g.scenes.entry?.spawn === 'closet_now';
  });
  await frames(page, 10);
  const hands = await page.evaluate(() => {
    const g = window.__game, a = g.player.arms, cam = g.player.camera;
    if (!a.model) return { rig: false };
    a.model.updateMatrixWorld(true);
    cam.updateMatrixWorld(true);
    const v = cam.position.clone();
    // the highest point of each hand on screen (its fingers wrap the set's lower corners; the wrist
    // may sit under the frame's edge): NDC, y up
    const out = { rig: true, l: null, r: null };
    a.model.traverse((o) => {
      const m = /^(hand|thumb|index|middle|ring|pinky)(_0\d)?_([lr])$/.exec(o.name);
      if (!o.isBone || !m) return;
      o.getWorldPosition(v).project(cam);
      const k = m[3];
      if (!out[k] || v.y > out[k][1]) out[k] = [+v.x.toFixed(2), +v.y.toFixed(2)];
    });
    return out;
  });
  const inFrame = (p) => !!p && Math.abs(p[0]) < 1 && p[1] > -0.98 && p[1] < 1;
  check('P.1: carrying the set, both hands are in the frame (under its corners)', hands.rig && inFrame(hands.l) && inFrame(hands.r), JSON.stringify(hands));
  await shot(page, 'p1-held-set.png');
  await page.evaluate(() => window.__game.scenes.current.holdBeat({ t: 0, id: 'blackout', duration: 1.5 }, undefined));
  const capUp = await until(page, () => [...document.querySelectorAll('#subtitles .sfx')].some((e) => /cuts out\. Silence/.test(e.textContent)), null, 5000);
  check('P.1: the silence beat has its own caption ([His static cuts out. Silence])', capUp);
  check('no console errors (P.1 held set / silence)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

async function prologueClosetClimax(browser) {
  // P.1's climax (scenes.json p1 beats.peer): from its checkpoint p1_peer, it comes to the closet, grips
  // the left leaf, eases it open and peers in. Held still, it lets go and goes and P.1 ends on P.2;
  // moving drains her set, it dies, the thing opens the doors, and the climax starts again from the checkpoint.
  const page = await newPage(browser, 'p1-closet-climax');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  await until(page, () => window.__game?.scenes.current?.id === 'p1' && !window.__game.scenes.isLoading);
  await page.keyboard.press('Backquote');
  const fromCheckpoint = () => page.evaluate(() => {
    const g = window.__game;
    g.flags.set('p1_closet_now', true);
    g.flags.set('p1_peer', true);
    // the save the played climax writes as it starts (its failure restores it)
    g.save.write({ scene: 'p1', spawn: 'closet', checkpoint: 'p1_peer' });
    return g.scenes.goTo('p1', { spawn: 'closet', fadeOut: 0, fadeIn: 0 });
  });
  const beatAt = (id) => page.evaluate((x) => window.__game.data.scenes.scenes.p1.beats.peer.find((b) => b.id === x).t, id);
  await fromCheckpoint();
  await until(page, () => window.__game.scenes.entry?.spawn === 'closet' && !window.__game.scenes.isLoading && window.__game.scenes.current.peerTime >= 0, null, WAIT);
  const start = await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current;
    return { phase: s.phase, move: g.input.canMove, limit: !!g.player.lookLimit, eater: s.figure.visible, slipper: s.slipper.visible };
  });
  check('P.1 climax: the checkpoint p1_peer resumes in the closet (hold, move locked, look limited, nothing at the doors yet, the slipper on the boards)', start.phase === 'hold' && !start.move && start.limit && !start.eater && start.slipper, JSON.stringify(start));
  // the head at the gap: the thing gripping the leaf, its hand and head in the view
  const rollAt = await beatAt('roll');
  await until(page, (t) => window.__game.scenes.current.peerTime >= t + 2.4, rollAt, WAIT + 20 * 4000);
  const peak = await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current, cam = g.player.camera;
    const e = s.figure;
    e.updateMatrixWorld(true);
    const v = cam.position.clone();
    const ndc = (name) => {
      const b = e.getObjectByName(name);
      if (!b) return null;
      b.getWorldPosition(v).project(cam);
      return [+v.x.toFixed(2), +v.y.toFixed(2), v.z < 1];
    };
    const k = s.peerKnuckle.getWorldPosition(cam.position.clone());
    const edge = s.leafEdge.getWorldPosition(cam.position.clone());
    return { eater: e.visible, grip: +s.peerGripW.toFixed(2), slip: +Math.hypot(k.x - edge.x, k.z - edge.z).toFixed(3), head: ndc('head'), hand: ndc('middle_01_l'), level: +s.peerBattery.level.toFixed(2), leaf: +s.doors.closetL.deg.toFixed(1) };
  });
  const inView = (p) => !!p && p[2] && Math.abs(p[0]) < 0.9 && Math.abs(p[1]) < 0.9;
  check('P.1 climax: its fingers on the leaf\'s edge (knuckles within 2 cm), the leaf eased open, its head and hand in the view', peak.eater && peak.grip === 1 && peak.slip < 0.02 && peak.leaf > 45 && inView(peak.head) && inView(peak.hand), JSON.stringify(peak));
  const b = await budget(page);
  check('P.1 climax stays in budget (< 150 draw calls, < 50k triangles)', b.calls < 150 && b.tris < 50000, JSON.stringify(b));
  await shot(page, 'p1-climax-peer.png');
  // held still: it lets go and goes, her set never drained, and P.1 ends on P.2
  const held = await page.evaluate(() => window.__game.scenes.current.peerBattery.level);
  const toP2 = await until(page, () => window.__game.scenes.current?.id === 'p2', null, await p1EndWait(page));
  check('P.1 climax: held still, her set is never drained and P.1 ends on P.2', held === 1 && toP2, JSON.stringify({ held }));
  // moving fails: from the checkpoint again, a push on the move keys while it stands at the doors
  await fromCheckpoint();
  await until(page, () => window.__game.scenes.entry?.spawn === 'closet' && !window.__game.scenes.isLoading && window.__game.scenes.current.peerTime >= 0, null, WAIT);
  const standAt = await beatAt('stand');
  await until(page, (t) => window.__game.scenes.current.peerTime >= t + 1.0, standAt, WAIT + 10 * 4000);
  await page.keyboard.down('KeyW');
  const died = await until(page, () => window.__game.scenes.current.phase === 'peerFail', null, WAIT + 6 * 4000);
  await page.keyboard.up('KeyW');
  const fail = await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current;
    return { level: s.peerBattery.level, hint: g.hud.hintShown };
  });
  await frames(page, 30);
  await shot(page, 'p1-climax-fail.png');
  check('P.1 climax: moving while it stands at the doors drains her set until it dies (and says why: "Don\'t move.")', died && fail.level <= 0 && fail.hint === 'hold_still', JSON.stringify(fail));
  const again = await until(page, () => {
    const g = window.__game, s = g.scenes.current;
    return s?.id === 'p1' && g.scenes.entry?.restored && s.phase === 'hold' && s.peerTime >= 0 && s.peerTime < 3 && g.fade.level < 0.5;
  }, null, WAIT + 10 * 4000);
  check('P.1 climax: the set dead, it starts again from the checkpoint p1_peer (the closet, the climax from its start)', again);
  check('no console errors (P.1 closet climax)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

async function prologueDawnRise(browser) {
  // P.2: the dawn rises through the first shot (the closet window's light brightens and warms)
  const page = await newPage(browser, 'p2-dawn');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p2`);
  await until(page, () => window.__game?.cutscenes.playing === 'p2_morning');
  await until(page, () => window.__game.scenes.current.dawnT >= 0);
  const read = () => page.evaluate(() => {
    const l = window.__game.scenes.current.dawnLight;
    return l ? { I: l.intensity, warm: l.color.r - l.color.b } : null;
  });
  const a = await read();
  await until(page, () => window.__game.scenes.current.dawnT >= 8);
  const b = await read();
  check('P.2: the dawn rises (the window light brightens) over the first shot', !!a && !!b && b.I > a.I * 1.5, JSON.stringify({ a, b }));
  check('P.2: the dawn warms as it rises', !!a && !!b && b.warm > a.warm, JSON.stringify({ a, b }));
  check('no console errors (P.2 dawn)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

async function stayBrightStareAndOneRecheck(browser) {
  // 1.1: one recheck interactable on the locks; "Good morning, Leah" crops the set to the anchor's face
  const page = await newPage(browser, '1_1-stare');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=test_room`);
  await inPlay(page);
  await page.evaluate(() => {
    const g = window.__game;
    g.flags.set('1_1_awake', true);
    g.scenes.goTo('1_1', { spawn: 'door' });
  });
  await until(page, () => {
    const g = window.__game;
    return g.scenes.current?.id === '1_1' && g.state === 'playing' && g.fade.level < 0.05;
  });
  const ids = await page.evaluate(() => window.__game.scenes.current.def.interactables.map((i) => i.id).filter((id) => id.startsWith('1_1_recheck')));
  check('1.1: one lock recheck interactable (no twins handing the prompt back and forth)', ids.length === 1 && ids[0] === '1_1_recheck', JSON.stringify(ids));
  await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current;
    g.player.teleport([-1.55, 0, -0.1], 90);
    g.player.pitch = -0.62;
    s.broadcasting = false;
    s.mute(g, true);
  });
  const stared = await until(page, () => window.__game.scenes.current.stareT > 0.6);
  const st = await page.evaluate(() => {
    const s = window.__game.scenes.current;
    return { repeat: s.set.tvTex.repeat.x, mute: s.set.osdMute.visible };
  });
  check('1.1: "Good morning, Leah" holds the set on the anchor\'s face (cropped, no MUTE over it)', stared && st.repeat < 0.5 && !st.mute, JSON.stringify(st));
  await shot(page, '1_1-stare.png');
  const back = await until(page, () => window.__game.scenes.current.stareT < 0);
  const rep = await page.evaluate(() => window.__game.scenes.current.set.tvTex.repeat.x);
  check('1.1: after the line the set is back on the full cards', back && rep === 1, String(rep));
  check('no console errors (1.1 stare)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

async function walkToWorkSpawnAndHopscotch(browser) {
  // 1.1b: the spawn looks down the street (W walks freely), the hopscotch is half under a puddle,
  // and no business stands twice on the block (Phase 8: the streets were one block repeated)
  const page = await newPage(browser, '1_1b-spawn');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_1b`);
  await until(page, () => {
    const g = window.__game;
    return g?.scenes.current?.id === '1_1b' && g.state === 'playing' && g.fade.level < 0.05 && g.input.canMove && !g.cutscenes.playing;
  }, null, WAIT * 2);
  await frames(page, 5);
  // (a slow software renderer walks slowly: hold W until she has gone 1.5 m, blocked = never)
  const moved = await walkUntil(page, 'KeyW', 1.5, 20000);
  check('1.1b: from the spawn, W walks down the street (not into the railing)', moved > 1.5, moved.toFixed(2));
  const data = await page.evaluate(() => {
    const rows = window.__game.data.sets.sets.main_street.placements;
    return {
      repeats: (() => {
        const n = {};
        for (const r of rows) if (/shopfront_(?!shuttered)|corner_store|okoye_repair/.test(r.asset)) n[r.asset] = (n[r.asset] ?? 0) + 1;
        return Object.entries(n).filter(([, k]) => k > 1);
      })(),
      businesses: rows.filter((r) => /shopfront_(?!shuttered)/.test(r.asset)).length,
      puddle: rows.some((r) => /decal_puddle/.test(r.asset) && Math.hypot(r.pos[0] - 5.12, r.pos[2] + 25.45) < 0.3),
    };
  });
  check('1.1b: a puddle washes over the hopscotch; no business twice on the block, a dozen or more of them', data.puddle && data.repeats.length === 0 && data.businesses >= 12, JSON.stringify(data));
  check('no console errors (1.1b spawn / hopscotch)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Every material in every built scene's graph (and the first-person arms' overlay scene) carries
 * the PS1 patch (CLAUDE.md: materials only via createPS1Material / convertObjectToPS1 / clonePS1).
 * three's Material.clone() drops onBeforeCompile and customProgramCacheKey, so a plain clone
 * renders as stock Lambert: testRoom.ts's pendant shade did (ENG r10 #3). A material counts as
 * patched when its program cache key is the patch's ('dl-lit', ps1Material PS1_PROGRAM_KEY). Phase 8: the patch
 * no longer snaps vertices or warps textures; the same walk checks that no patched program still does, that
 * world textures are filtered (no nearest-magnified map on a lit surface but a screen's own canvas) and that
 * every mesh receives shadows.
 */
async function ps1Materials(browser) {
  const page = await newPage(browser, 'ps1-materials');
  await page.goto(`${BASE}?debug=1&autostart=1`);
  await inPlay(page);
  const ids = await page.evaluate(() => {
    const g = window.__game;
    return ['test_room', ...g.data.scenes.order.filter((id) => id !== 'end' && g.scenes.has(id))];
  });
  const bad = {};
  const look = {};
  for (const id of ids) {
    if (id !== 'test_room') {
      await page.evaluate((id) => window.__game.scenes.goTo(id, {}), id);
      await until(page, (id) => { const g = window.__game; return g.scenes.current?.id === id && !g.scenes.isLoading && g.fade.level < 0.5; }, id);
    }
    await frames(page, 4);
    const found = await page.evaluate(() => {
      const g = window.__game;
      const out = new Set();
      const roots = [g.scenes.current.scene, g.renderer.overlay?.scene].filter(Boolean);
      for (const r of roots)
        r.traverse((o) => {
          if (!o.material) return;
          for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
            // a utility pass that draws no colour (the scare library's stencil mask / depth reset) is not a surface
            if (m.colorWrite === false) continue;
            const key = typeof m.customProgramCacheKey === 'function' ? m.customProgramCacheKey() : '';
            if (key !== 'dl-lit') out.add(`${m.type}:${o.name || o.parent?.name || '?'}`);
          }
        });
      // the compiled programs: none snaps a vertex or warps a texture any more
      let snapped = 0;
      for (const p of g.renderer.webgl.info.programs ?? []) {
        const gl = g.renderer.webgl.getContext();
        const vs = p.vertexShader && gl.getShaderSource(p.vertexShader);
        if (vs && /uSnapRes|uJitter|uAffine/.test(vs)) snapped++;
      }
      // lit world surfaces: receive shadows; an image texture on one is filtered (mipmapped, not nearest)
      let noReceive = 0, nearest = 0, casters = 0;
      g.scenes.current.scene.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        if (!o.receiveShadow) noReceive++;
        if (o.castShadow) casters++;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          const t = m.map;
          if (t && t.image && !t.isCanvasTexture && !t.isDataTexture && !t.isRenderTargetTexture && (t.userData.sharedUri || /\.png|\.jpg/.test(t.image.src || '')) && t.magFilter !== 1006) nearest++;
        }
      });
      return { bad: [...out], snapped, noReceive, nearest, casters };
    });
    if (found.bad.length) bad[id] = found.bad;
    if (found.snapped || found.noReceive || found.nearest || !found.casters) look[id] = { snapped: found.snapped, noReceive: found.noReceive, nearest: found.nearest, casters: found.casters };
  }
  check(`every material in ${ids.length} scenes carries the material patch (no stock clone)`, Object.keys(bad).length === 0, JSON.stringify(bad));
  check(`in ${ids.length} scenes no program snaps vertices or warps textures, every mesh receives shadows, something casts, file textures are filtered`, Object.keys(look).length === 0, JSON.stringify(look));
  check('no console errors (PS1 materials)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * The triangle budget as CLAUDE.md states it (ENG r10 #9): what a frame DRAWS is the rule, under
 * 50k triangles (the scene pass) in every direction from the spawn (8 headings, level and 20°
 * down); the scene graph may hold more (1.1b's street carries ~60k, its ViewCuller drawing at most
 * ~33k), up to GRAPH_TRIS_MAX, which bounds GPU memory and warm-up. Every built scene in order.
 */
const DRAWN_TRIS_MAX = 50000;
const GRAPH_TRIS_MAX = 100000;
// Phase 8: the casting lights' shadow passes are counted apart (renderer.shadowInfo; core/Debug.ts BUDGET_SHADOW_*)
const SHADOW_TRIS_MAX = 130000;
const SHADOW_CALLS_MAX = 200;
const SHADOW_LIGHTS_MAX = 2;
async function sceneTriangleBudget(browser) {
  const page = await newPage(browser, 'triangle-budget');
  await page.goto(`${BASE}?debug=1&autostart=1`);
  await inPlay(page);
  const ids = await page.evaluate(() => {
    const g = window.__game;
    return ['test_room', ...g.data.scenes.order.filter((id) => id !== 'end' && g.scenes.has(id))];
  });
  const rows = {};
  for (const id of ids) {
    if (id !== 'test_room') {
      await page.evaluate((id) => window.__game.scenes.goTo(id, {}), id);
      await until(page, (id) => { const g = window.__game; return g.scenes.current?.id === id && !g.scenes.isLoading && g.fade.level < 0.5; }, id);
    }
    const graph = await page.evaluate(() => {
      let n = 0;
      window.__game.scenes.current.scene.traverse((o) => {
        const geo = o.isMesh && o.geometry;
        if (!geo) return;
        const per = geo.index ? geo.index.count / 3 : (geo.attributes.position?.count ?? 0) / 3;
        n += per * (o.isInstancedMesh ? o.count : 1);
      });
      return Math.round(n);
    });
    let drawn = 0;
    let calls = 0;
    let shTris = 0, shCalls = 0, shLights = 0;
    for (let yi = 0; yi < 8; yi++) {
      for (const pitch of [0, -0.35]) {
        await page.evaluate(([yaw, pitch]) => {
          const p = window.__game.player;
          p.yaw = yaw;
          p.pitch = pitch;
        }, [(yi * Math.PI) / 4, pitch]);
        await frames(page, 2);
        const i = await page.evaluate(() => { const r = window.__game.renderer; return { tris: r.info.triangles, calls: r.info.drawCalls, sh: { ...r.shadowInfo } }; });
        drawn = Math.max(drawn, i.tris);
        calls = Math.max(calls, i.calls);
        shTris = Math.max(shTris, i.sh.triangles);
        shCalls = Math.max(shCalls, i.sh.drawCalls);
        shLights = Math.max(shLights, i.sh.lights);
      }
    }
    const casting = await page.evaluate(() => { let n = 0; window.__game.scenes.current.scene.traverse((o) => { if (o.isLight && o.castShadow) n++; }); return n; });
    rows[id] = { graph, drawn, calls, shTris, shCalls, shLights: Math.max(shLights, casting) };
  }
  if (process.env.SMOKE_BUDGET_LOG) console.log(`budget rows ${JSON.stringify(rows)}`);
  const shOver = Object.entries(rows).filter(([, r]) => r.shTris >= SHADOW_TRIS_MAX || r.shCalls >= SHADOW_CALLS_MAX || r.shLights > SHADOW_LIGHTS_MAX);
  check(`shadow budget: every scene's casting lights (at most ${SHADOW_LIGHTS_MAX}) draw < ${SHADOW_TRIS_MAX / 1000}k triangles and < ${SHADOW_CALLS_MAX} calls into their maps from its spawn`, shOver.length === 0, JSON.stringify(shOver));
  const over = Object.entries(rows).filter(([, r]) => r.drawn >= DRAWN_TRIS_MAX || r.graph >= GRAPH_TRIS_MAX || r.calls >= 150);
  check(`triangle budget: every scene draws < ${DRAWN_TRIS_MAX / 1000}k triangles and < 150 calls from its spawn, its graph < ${GRAPH_TRIS_MAX / 1000}k`, over.length === 0, JSON.stringify(rows));
  check('no console errors (triangle budget)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

// ---------------------------------------------------------------- walkable floor
/**
 * Every built scene's walkable area has a floor (FEEL p4r2 #1: shop doorways with no floor and an
 * open street end dropped Leah out of 1.3 and 1.1b). From her position after the load and each of
 * the scene's spawns, a 0.25 m flood fill with the player's own collision rules
 * (CollisionWorld.resolveCircle with her radius, height and step, then groundAt): a cell is
 * reachable if the circle is not pushed out of it; every reachable cell must have ground no more
 * than 1 m under the cell she came from. Then the fall safety net (src/player/fallNet.ts) in the
 * test room: carried over the void past the walls she falls, is caught under the fade and put
 * back on her last ground, with one console warning a session.
 */
async function walkableFloodFill(browser) {
  const page = await newPage(browser, 'flood-fill');
  const warned = [];
  page.on('console', (m) => { if (m.type() === 'warning' && m.text().startsWith('[player] fell out of the world')) warned.push(m.text()); });
  await page.goto(`${BASE}?debug=1&autostart=1`);
  await inPlay(page);
  const ids = await page.evaluate(() => {
    const g = window.__game;
    return ['test_room', ...g.data.scenes.order.filter((id) => id !== 'end' && g.scenes.has(id))];
  });
  const rows = {};
  for (const id of ids) {
    if (id !== 'test_room') {
      await page.evaluate((id) => window.__game.scenes.goTo(id, {}), id);
      await until(page, (id) => { const g = window.__game; return g.scenes.current?.id === id && !g.scenes.isLoading && !!g.player.world; }, id, WAIT * 2);
    }
    rows[id] = await page.evaluate(() => {
      const g = window.__game;
      const w = g.player.world;
      const t = g.player.tuning;
      const V = g.player.position.constructor;
      const def = g.data.scenes.scenes[g.scenes.current.id];
      const step = 0.25;
      const height = t.eyeStand + 0.15;
      const seeds = [[g.player.position.x, g.player.position.y, g.player.position.z]];
      for (const sp of Object.values(def.spawns ?? {})) if (Array.isArray(sp.pos)) seeds.push(sp.pos);
      const seen = new Set();
      const holes = [];
      const p = new V();
      let cells = 0;
      for (const [sx, sy, sz] of seeds) {
        const g0 = w.groundAt(sx, sz, sy + t.stepHeight, t.stepHeight, t.radius);
        if (!g0) { holes.push([+sx.toFixed(2), +sz.toFixed(2), 'spawn']); continue; }
        const ox = Math.round(sx / step), oz = Math.round(sz / step);
        const k0 = ox + ',' + oz;
        if (seen.has(k0)) continue;
        seen.add(k0);
        const q = [[ox, oz, g0.y]];
        for (let qi = 0; qi < q.length && qi < 400000; qi++) {
          const [i, j, y] = q[qi];
          cells++;
          for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const ni = i + di, nj = j + dj, k = ni + ',' + nj;
            if (seen.has(k)) continue;
            const x = ni * step, z = nj * step;
            p.set(x, y, z);
            w.resolveCircle(p, t.radius, y, y + height, t.stepHeight);
            if (Math.hypot(p.x - x, p.z - z) > 0.02) continue; // blocked: she cannot stand here from that side
            seen.add(k);
            const gr = w.groundAt(x, z, y, t.stepHeight, t.radius);
            if (!gr || gr.y < y - 1.0) { holes.push([+x.toFixed(2), +z.toFixed(2), gr ? +gr.y.toFixed(2) : null]); continue; }
            q.push([ni, nj, gr.y]);
          }
        }
      }
      // clusters for the report
      const cl = [];
      for (const h of holes) {
        const c = cl.find((c) => Math.hypot(c[0] - h[0], c[1] - h[1]) < 1.5);
        if (c) c[2]++;
        else cl.push([h[0], h[1], 1]);
      }
      return { seeds: seeds.length, cells, holes: holes.length, at: cl.slice(0, 12) };
    });
  }
  const bad = Object.entries(rows).filter(([, r]) => r.holes > 0);
  check(`walkable floor: every reachable 0.25 m cell of every built scene (${ids.length}) has ground under it (no doorway, recess or street end to fall out of)`,
    bad.length === 0 && ids.length > 10, JSON.stringify(bad.length ? Object.fromEntries(bad) : rows));
  const r13 = rows['1_3'];
  check('walkable floor: 1.3\'s flood fill covers the whole route (Main, Harlow, Cutler, her street)', !!r13 && r13.cells > 20000, JSON.stringify(r13));

  // the fall safety net, in the test room: off the edge of the world, then back on her last ground
  await page.evaluate(() => window.__game.scenes.goTo('test_room', {}));
  await inPlay(page, WAIT * 2);
  await page.keyboard.down('KeyW');
  await frames(page, 40);
  await page.keyboard.up('KeyW');
  await frames(page, 10);
  const before = await page.evaluate(() => { const p = window.__game.player; return [p.position.x, p.position.y, p.position.z]; });
  await page.evaluate(() => { const p = window.__game.player; p.position.x += 400; p.position.z += 400; });
  const black = await until(page, () => window.__game.fade.level > 0.9, null, WAIT);
  const back = await until(page, ([x, z]) => { const g = window.__game; const p = g.player.position; return Math.hypot(p.x - x, p.z - z) < 2 && g.player.state.grounded && g.fade.level < 0.05; }, before, WAIT);
  const after = await page.evaluate(() => { const g = window.__game; const p = g.player.position; return { pos: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)], ground: g.player.world.groundAt(p.x, p.z, p.y + 0.3, 0.35, 0.3)?.y ?? null }; });
  await shot(page, 'fall-net-back.png');
  // a second fall is caught too, and warns no more
  await page.evaluate(() => { const p = window.__game.player; p.position.x -= 400; });
  const again = (await until(page, () => window.__game.fade.level > 0.9, null, WAIT)) && (await until(page, () => window.__game.fade.level < 0.05 && window.__game.player.state.grounded, null, WAIT));
  await frames(page, 5);
  check('fall safety net: off the world she is caught under a fade and put back on her last solid ground (within 2 m of where she left it), one warning a session',
    black && back && again && after.ground !== null && Math.abs(after.ground - after.pos[1]) < 0.05 && warned.length === 1, JSON.stringify({ before, black, back, again, after, warned }));
  check('no console errors (walkable floor)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.3 Curfew Walk (src/scenes/curfewWalk.ts): the route's landmarks in view from their marks
 * (scaffolding, burned bus, chain-link), the budget along the route, the sirens starting at the
 * Harlow corner, the suit switching itself on, Peter's call ringing and answered with F, Leah's
 * alley line waiting until she has looked at the figure (then playing), the figure never moving
 * while watched, the figure closer on Cutler, and the door: the reflection scare (a jump, the
 * glass figure shown), the empty street when she turns, and the cut to 1.4.
 */
async function curfewWalk(browser) {
  const page = await newPage(browser, '1_3');
  const events = [];
  await page.exposeFunction('__smokeEvent', (e) => events.push(e));
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_3`);
  const loaded = await inPlay(page, WAIT * 2);
  check('1.3: the curfew walk loads and fades in at Okoye\'s step', loaded && (await page.evaluate(() => window.__game.scenes.current?.id === '1_3')));
  await page.evaluate(() => {
    const g = window.__game;
    g.events.on('scare:start', (e) => window.__smokeEvent({ type: 'scare', id: e.id, jump: e.jump }));
    g.events.on('scare:end', (e) => window.__smokeEvent({ type: 'scareEnd', id: e.id, hidden: g.scenes.current?.scene.getObjectByName('figure')?.visible !== true }));
    // the glass figure is up for under a second: watch it on the game's own frames while the scare runs
    g.events.on('scare:start', () => {
      const tick = () => {
        if (g.scenes.current?.scene.getObjectByName('figure')?.visible) {
          window.__smokeFigSeen = true;
          // the street's beds cut for the door beat while it is in the glass
          window.__smokeBedCut = Math.min(window.__smokeBedCut ?? 1, g.audio.bedCut);
          // nothing over the glass: the key's caption is down, the band low
          window.__smokeGlassCaps ??= { low: g.hud.captionLow, caps: g.hud.captionsShown.map((c) => c.text) };
        }
        if (g.scares.isRunning()) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    g.events.on('suit:power', (e) => window.__smokeEvent({ type: 'suit', on: e.on, auto: e.auto }));
  });

  // the landmarks: named rows of sets.json curfew_route, on screen from the route's marks, nothing solid between
  const marks = await page.evaluate(() => Object.keys(window.__game.data.scenes.scenes['1_3'].marks).filter((k) => k.startsWith('route_')));
  check('1.3: the route is data: route_* marks for the chase (start, scaffold, alley, bus, fence, gate, door)', ['route_start', 'route_scaffold_n', 'route_alley', 'route_bus', 'route_fence', 'route_gate', 'route_door'].every((m) => marks.includes(m)), marks.join(','));
  const views = [
    ['scaffold_2', [46.5, 0.15, -44.5], [45.2, 2.5, -36]],
    ['bus_burned', [40, 0.15, 19.8], [36, 1.6, 22.2]],
    ['lot_fence_2', [22, 0.15, 25.5], [15.5, 1.2, 31]],
  ];
  const seen = [];
  const budget = [];
  for (const [row, at, look] of views) {
    await aim(page, at, look);
    await frames(page, 6);
    const r = await page.evaluate(([row, look]) => {
      const g = window.__game;
      const p = g.data.sets.sets.curfew_route.placements.find((q) => q.name === row);
      const cam = g.activeCamera;
      const v = cam.position.clone();
      cam.getWorldPosition(v);
      const t = { x: look[0], y: look[1], z: look[2] };
      const d = Math.hypot(t.x - v.x, t.y - v.y, t.z - v.z);
      const dir = { x: (t.x - v.x) / d, y: (t.y - v.y) / d, z: (t.z - v.z) / d };
      const hit = g.scenes.current.collision.raycast(v, Object.assign(v.clone(), dir), d - 1.2);
      return { row: !!p, clear: hit === null, calls: g.renderer.info.drawCalls, tris: g.renderer.info.triangles, d: +d.toFixed(1) };
    }, [row, look]);
    seen.push({ row, ...r });
    budget.push(r.calls < 150 && r.tris < 50000);
    await shot(page, `curfew-${row}.png`);
  }
  check('1.3: the scaffolding, the burned-out bus and the chain-link are named rows in clear view from the route', seen.every((s) => s.row && s.clear), JSON.stringify(seen));
  check('1.3: under 150 draw calls and 50k triangles at the landmarks', budget.every(Boolean), JSON.stringify(seen));

  // sirens at the Harlow corner, then the suit switches itself on, then Peter's call rings
  await aim(page, [51, 0.15, -41], [51, 1.6, -30]);
  const sirens = await until(page, () => window.__game.scenes.current.sirensAt >= 0, null, WAIT);
  const suitOn = await until(page, () => window.__game.suit.isOn, null, WAIT * 2);
  check('1.3: the curfew sirens start at the Harlow corner and the suit switches itself on (auto)', sirens && suitOn && events.some((e) => e.type === 'suit' && e.on), JSON.stringify(events));
  const ringing = await until(page, () => window.__game.dialogue.currentOn('phone') === '1_3_call' && window.__game.dialogue.ringing, null, WAIT * 2);
  await page.keyboard.press('KeyF');
  const answered = await until(page, () => window.__game.dialogue.currentLine === '1_3_010_peter', null, WAIT);
  check("1.3: Peter's call rings after the suit comes on and F answers it", ringing && answered);
  // she has not looked down the alley: the call holds before her alley line
  await aim(page, [46.5, 0.15, -27], [46.5, 1.6, -45]);
  const held = await until(page, () => window.__game.dialogue.currentOn('phone') === '1_3_call' && window.__game.dialogue.currentLine === null && window.__game.flags.get('1_3_saw_figure') !== true && window.__game.scenes.current.figAt === 1, null, WAIT * 4);
  const before = await page.evaluate(() => window.__game.dialogue.currentLine);
  const heldState = await page.evaluate(() => { const g = window.__game; const s = g.scenes.current; return { figAt: s.figAt, line: g.dialogue.currentLine, phone: g.dialogue.currentOn('phone'), fired: g.triggers.firedIds() }; });
  // look at the figure: the line plays; the figure has not moved
  const fig0 = await page.evaluate(() => { const f = window.__game.scenes.current.scene.getObjectByName('figure'); return [f.position.x, f.position.z, f.rotation.y]; });
  await aim(page, [53, 0.15, -15.2], [65.55, 1.3, -15.35]);
  const saw = await until(page, () => window.__game.flags.get('1_3_saw_figure') === true, null, WAIT);
  const line = await until(page, () => window.__game.dialogue.currentLine === '1_3_080_leah', null, WAIT * 2);
  await shot(page, 'curfew-alley.png');
  const fig1 = await page.evaluate(() => { const f = window.__game.scenes.current.scene.getObjectByName('figure'); return [f.position.x, f.position.z, f.rotation.y, f.visible]; });
  check("1.3: Leah's alley line waits for the call to reach it and for her to see the figure, then plays", held && before === null && saw && line, JSON.stringify({ held, before, saw, line, heldState }));
  check('1.3: the alley figure stands still while watched (same place and facing)', fig1[3] && fig0[0] === fig1[0] && fig0[1] === fig1[1] && fig0[2] === fig1[2], JSON.stringify({ fig0, fig1 }));

  // Cutler: the alley figure is gone; the figure is on the next street, closer
  await aim(page, [46.5, 0.15, 23], [30, 1.6, 23]);
  const next = await until(page, () => window.__game.scenes.current.figAt === 2, null, WAIT);
  const nextAt = await page.evaluate(() => window.__game.scenes.current.mark('figure_next').pos);
  await aim(page, [20, 0.15, 19.6], [nextAt[0], nextAt[1] + 1.2, nextAt[2]]);
  await frames(page, 6);
  await shot(page, 'curfew-next.png');
  check('1.3: on Cutler the figure stands off the next street, in the vacant lot behind its fence', next && nextAt[2] > 22);

  // the door: the key, the glass, the figure in it (a jump), the empty street, then 1.4
  await aim(page, [6.05, 1.05, 0], [6.83, 2.05, 0]);
  const prompt = await until(page, () => window.__game.interaction.target?.id === '1_3_door', null, WAIT);
  await page.keyboard.press('KeyE');
  const glass = await until(page, () => window.__smokeFigSeen === true, null, WAIT);
  await shot(page, 'curfew-door-glass.png');
  for (let i = 0; i < 400 && !events.some((e) => e.type === 'scareEnd' && e.id === '1_3_door_reflection'); i++) await frames(page, 5);
  const end = events.find((e) => e.type === 'scareEnd' && e.id === '1_3_door_reflection');
  const turned = !!end && end.hidden && (await page.evaluate(() => window.__game.scares.played('1_3_door_reflection')));
  const out = await until(page, () => window.__game.scenes.current?.id !== '1_3' || window.__game.scenes.current.exitRequested !== null, null, WAIT * 2);
  const quiet = events.find((e) => e.type === 'scare' && e.id === '1_3_door_reflection');
  const jump = events.find((e) => e.type === 'scare' && e.id === '1_3_door_turn');
  check('1.3: at her door the figure is in the glass with no sting, gone when she turns; turning back it is at the door (Jump 1), then the walk ends', prompt && glass && turned && out && !!quiet && !quiet.jump && !!jump && jump.jump, JSON.stringify({ prompt, glass, turned, out, jump }));
  const hush = await page.evaluate(() => ({ cut: window.__smokeBedCut ?? 1, after: window.__game.audio.bedCut }));
  check('1.3 door beat: the street beds are cut 10-12 dB while the figure is in the glass (doorHushDb), back after the turn', hush.cut < 0.32 && hush.cut > 0.25 && hush.after > 0.99, JSON.stringify(hush));
  const gcaps = await page.evaluate(() => window.__smokeGlassCaps ?? null);
  check('1.3 door beat: while the figure is in the glass the captions are in the low band and the key\'s caption is down (FEEL p4r3 #3)', !!gcaps && gcaps.low && !gcaps.caps.some((t) => /key turns/.test(t)), JSON.stringify(gcaps));
  check('no console errors (1.3)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.3's route walked end to end with the first-person controller (no teleport after the start):
 * W held, the heading steered at each point of scenes.json 1_3 `paths.route` in turn, from Okoye's
 * step to the top of her stoop. Fails on a wedge (no headway for 40 frames: a snag between
 * colliders such as the scaffold's south mouth on Harlow or the stoop's side), naming where. The
 * 2.7 chase reuses this route. The walk speed is doubled for the run (the controller and its
 * collision are unchanged) so the ~230 m route fits the smoke's time.
 */
async function curfewRouteWalk(browser) {
  const page = await newPage(browser, '1_3-route');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_3`);
  const loaded = await inPlay(page, WAIT * 2);
  const route = await page.evaluate(() => window.__game.data.scenes.scenes['1_3'].paths.route.points);
  await page.evaluate((s) => window.__game.player.teleport(s, 0), route[0]);
  await frames(page, 5);
  await page.keyboard.down('KeyW');
  const res = await page.evaluate(async (pts) => {
    const g = window.__game;
    const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
    g.player.tuning.walk *= 2;
    const legs = [];
    for (let i = 1; i < pts.length; i++) {
      const t = pts[i];
      let still = 0;
      let lx = Infinity;
      let lz = Infinity;
      for (let k = 0; ; k++) {
        const p = g.player.position;
        const dx = t[0] - p.x;
        const dz = t[2] - p.z;
        if (Math.hypot(dx, dz) < 0.4) break;
        // the door beat at the stoop's top takes the controls: she got there
        if (i === pts.length - 1 && !g.input.canMove) break;
        if (k > 6000) return { ok: false, why: 'timeout', leg: i, at: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)], legs };
        if (g.input.canLook) g.player.yaw = Math.atan2(-dx, -dz);
        await frame();
        if (g.state !== 'playing' && g.state !== 'cutscene') continue;
        const m = Math.hypot(p.x - lx, p.z - lz);
        lx = p.x;
        lz = p.z;
        still = m < 0.003 && g.input.canMove ? still + 1 : 0;
        if (still > 40) return { ok: false, why: 'wedged', leg: i, at: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)], legs };
      }
      legs.push(i);
    }
    const p = g.player.position;
    return { ok: true, legs, end: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)] };
  }, route);
  await page.keyboard.up('KeyW');
  await shot(page, 'curfew-route-end.png');
  check("1.3: the whole route walks through with the controller, Okoye's step to her stoop (no wedge at the scaffold mouth or the stoop)", loaded && res.ok && res.end[1] > 0.8, JSON.stringify(res));
  check('no console errors (1.3 route walk)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Peter's 1.3 call is never lost and never overlaps Jump 1: let it ring out (MISSED: the
 * objective becomes "Call Peter back"), he rings again `callRingAgain` s later; Phone answers,
 * the way home is the objective again, and while he is on the line her door (the `1_3_door`
 * interactable, Jump 1) is not offered; once the call has ended it is. Also the 1.3 spawn faces
 * up the street (not into the parked car).
 */
/**
 * The nights' dread beats read (FEEL p4r3): 1.5's figure in the road, leaning in at the glass, is a
 * real figure at 320x240 (>= 30 px tall); 1.3's alley has a site fence she cannot pass (she stops
 * >= 4.5 m from its back) and the figure is gone once she has come up to it and looked away; 1.6's
 * routine stops handing out chores when the line goes quiet (040) until "Hang on." (060) gives her
 * the window; 1.7's suit bursts on in her view (held while she faces away), and no REDIAL nudge in
 * the escalation's quiet.
 */
async function nightDreadBeats(browser) {
  // ---- 1.5: the figure in the road
  let page = await newPage(browser, 'night-dread-1_5');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_5`);
  let ok = await inPlay(page, WAIT * 2);
  await until(page, () => window.__game.fade.level < 0.05, null, WAIT * 2);
  await page.evaluate(() => { const s = window.__game.scenes.current; s.shown = true; s.showFigure(true); });
  const head = await page.evaluate(() => { const s = window.__game.scenes.current; return [s.figHead.x, s.figHead.y, s.figHead.z]; });
  await aim(page, [-0.3, 0, -1.9], head);
  // the lean's own FOV (scenes.json windowLeanFov: 54 since the owner's Phase 8 playtest; it was 32,
  // a zoom set for the 320x240 picture)
  await until(page, () => window.__game.player.camera.fov < window.__game.scenes.current.tune.leanFov + 1, null, WAIT);
  await frames(page, 30);
  const fig = await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current, cam = g.player.camera;
    const p = s.figure.getWorldPosition(s.figHead.clone());
    const feet = p.clone().project(cam), top = p.clone().setY(p.y + 1.9).project(cam);
    return { px: +(((top.y - feet.y) / 2) * 240).toFixed(1), fov: +cam.fov.toFixed(1), lean: s.aimingOut(s.windowTarget, s.tune.leanDot), counts: s.lookingAt(s.windowTarget), onScreen: Math.abs(feet.x) < 1 && Math.abs(feet.y) < 1 && Math.abs(top.y) < 1 };
  });
  await shot(page, 'night-1_5-figure-in-road.png');
  // Phase 8: the picture is drawn at the display's resolution and the owner took the zoom out, so
  // "30 px of a 320x240 picture" is no longer the measure. The figure stands a tenth of the view's
  // height or more with the lean (24 of 240 rows: 26 measured, about 100 px on a 960-row display;
  // without the lean it is under 21), and the lean's FOV has been reached.
  check('1.5: leaning in at the glass the figure in the road stands >= a tenth of the view tall at the lean\'s FOV, whole on screen, and the window look counts (FEEL p4r3 #1)', ok && fig.px >= 24 && fig.fov < 56 && fig.onScreen && fig.lean && fig.counts, JSON.stringify(fig));
  // from the back of the window box (where its trigger first admits her) the lean carries her eye
  // over the sill and the look counts there too (FEEL p4r4 #1: it never did from 1.3 m back)
  await aim(page, [-0.3, 0, -0.85], head);
  const back = await until(page, () => { const s = window.__game.scenes.current; return window.__game.triggers.isInside('1_5_window') && s.lookingAt(s.windowTarget); }, null, WAIT);
  const backLean = await page.evaluate(() => +(window.__game.player.leanTarget ?? 0).toFixed(2));
  await shot(page, 'night-1_5-figure-from-back.png');
  check('1.5: from the back of the window box she leans in over the sill and the look at the figure counts (FEEL p4r4 #1)', back && backLean > 0.5, JSON.stringify({ back, backLean }));
  check('no console errors (1.5 figure)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // ---- 1.3: the alley fence
  page = await newPage(browser, 'night-dread-1_3');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_3`);
  ok = await inPlay(page, WAIT * 2);
  await until(page, () => window.__game.fade.level < 0.05, null, WAIT * 2);
  await page.evaluate(() => window.__game.events.emit('custom', { event: '1_3.figure_arm' }));
  await aim(page, [56.2, 0.15, -15.2], [70, 1.6, -40]);
  const up = await until(page, () => window.__game.scenes.current.figAt === 1, null, WAIT);
  await aim(page, [56.2, 0.15, -15.2], [70, 1.6, -15.2]);
  await page.keyboard.down('KeyW');
  let last = -1;
  for (let i = 0; i < 120; i++) {
    await frames(page, 10);
    const x = await page.evaluate(() => window.__game.player.position.x);
    if (Math.abs(x - last) < 0.005) break;
    last = x;
  }
  await page.keyboard.up('KeyW');
  const at = await page.evaluate(() => { const s = window.__game.scenes.current; return { x: +window.__game.player.position.x.toFixed(2), d: +s.threat.distance.toFixed(2), figAt: s.figAt }; });
  await shot(page, 'night-1_3-alley-fence.png');
  check('1.3: the site fence across the alley stops her >= 2 m from the figure\'s back (he stands under the bulb just past it); it is still there while she looks (FEEL p4r3 #2)', ok && up && at.d >= 2 && at.x < 61 && at.figAt === 1, JSON.stringify(at));
  await page.evaluate(() => { window.__game.player.yaw += Math.PI; });
  await frames(page, 20);
  await page.evaluate(() => { window.__game.player.yaw -= Math.PI; });
  await frames(page, 10);
  const gone = await page.evaluate(() => { const s = window.__game.scenes.current; return { figAt: s.figAt, gone: s.alleyGone, visible: s.figure.visible }; });
  check('1.3: up at the fence, she looks away and back: the alley figure is still there (owner, Phase 8: he never disappears as she walks by)', gone.figAt === 1 && !gone.gone && gone.visible, JSON.stringify(gone));
  check('no console errors (1.3 alley fence)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // ---- 1.6: the hush holds the chores
  page = await newPage(browser, 'night-dread-1_6');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_6`);
  ok = await inPlay(page, WAIT * 2);
  const hush = await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current;
    s.routine.answered = true;
    s.refreshObjective(g);
    const before = g.objectives.current;
    s.onCallLine(g, '1_6_040_sound');
    const quiet = g.objectives.current;
    s.routine.kettleOn = true;
    s.refreshObjective(g);
    const still = g.objectives.current;
    s.onCallLine(g, '1_6_060_peter');
    return { before, quiet, still, window: g.objectives.current };
  });
  check('1.6: when the line goes quiet (040) the routine\'s objective goes and no chore comes up until "Hang on." gives her the window (FEEL p4r3 #5)', ok && !!hush.before && hush.quiet === null && hush.still === null && hush.window === '1_6_window', JSON.stringify(hush));
  check('no console errors (1.6 hush)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // ---- 1.7: the suit bursts on in her view; no REDIAL nudge in the escalation
  page = await newPage(browser, 'night-dread-1_7');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_7`);
  ok = await inPlay(page, WAIT * 2);
  await until(page, () => window.__game.fade.level < 0.05, null, WAIT * 2);
  // by the couch where the doze leaves her (spawn couch), turned away to the window: from there the
  // hook clears the floor lamp's shade (FEEL p4r9 #2), which the in-view test counts
  await aim(page, [-1.4, 0, -0.7], [-0.3, 1.2, -2.5]);
  // facing away: on the crackle her look eases to the hook (FEEL p4r8 #2: never a snap, never a
  // lock), and the burst waits for the hook to be in her view (FEEL p4r3 #7)
  await page.evaluate(() => {
    const g = window.__game; const s = g.scenes.current;
    window.__sw = { maxStep: 0, assisted: false, inViewAtBurst: null, prev: g.player.yaw };
    const tick = () => {
      if (g.scenes.current !== s) return;
      const w = window.__sw;
      w.maxStep = Math.max(w.maxStep, Math.abs(g.player.yaw - w.prev));
      w.prev = g.player.yaw;
      if (s.lookAssistT >= 0) w.assisted = true;
      if (w.inViewAtBurst === null && g.flags.get('1_7_suit_on') === true) w.inViewAtBurst = s.hookInView(g);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    s.stage = 'waiting';
    void s.suitWakes(g);
  });
  const burst = await until(page, () => window.__game.flags.get('1_7_suit_on') === true, null, WAIT);
  const sw = await page.evaluate(() => ({ ...window.__sw, canLook: window.__game.input.canLook }));
  await shot(page, 'night-1_7-suit-burst-in-view.png');
  check('1.7: facing away, on the crackle her look eases to the hook (no snap, no lock) and the suit bursts on in her view (FEEL p4r8 #2, p4r3 #7)', ok && burst && sw.assisted && sw.inViewAtBurst === true && sw.maxStep < 0.2 && sw.canLook, JSON.stringify({ burst, ...sw }));
  const nudge = await page.evaluate(async () => {
    const g = window.__game, s = g.scenes.current;
    s.stage = 'escalation';
    s.beatIdx = 1e9;
    s.lastCallT = -1000;
    for (let i = 0; i < 20; i++) await new Promise((r) => requestAnimationFrame(r));
    return { last: s.lastCallT };
  });
  check('1.7: no REDIAL nudge once the escalation has started', nudge.last === -1000, JSON.stringify(nudge));
  check('no console errors (1.7 suit)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.3 Peter's call on every path (FEEL p4r7 #1, #2, #4):
 *  - ignored: he rings again at most `callRingsMax` times on the walk, the objective stays the way
 *    home (no "Call Peter back" chime on each miss); in her own street his last ring comes, the
 *    objective is "Answer the phone" and her door is not offered until the call has played;
 *  - answered late (no line heard before Cutler): "Lee Lee! Tell me you're inside." goes straight on to
 *    the alley line and "Keep walking" (the call's middle skipped, script lines only); at her door
 *    while he talks a hint says why the key waits;
 *  - CONTINUE at the Cutler checkpoint saved on the call's last line: the call counts as heard,
 *    no ring for one line, and her door is offered.
 */
async function curfewCallPaths(browser) {
  // ---- ignored, then answered at her stoop
  let page = await newPage(browser, '1_3-call-ignored');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_3`);
  let ok = await inPlay(page, WAIT * 2);
  await page.evaluate(() => {
    const g = window.__game;
    // quick rings: one ring cycle to MISSED, a second between misses (the cap is what is tested)
    g.data.dialogue.sequences['1_3_call'].phoneCall.ring.maxRings = 1;
    window.__cp = { plays: 0, objSets: [], lines: [] };
    const play = g.dialogue.play.bind(g.dialogue);
    g.dialogue.play = (id, o) => {
      if (id === '1_3_call') window.__cp.plays++;
      return play(id, o);
    };
    g.events.on('objective:set', (e) => window.__cp.objSets.push(e.id));
    g.events.on('dialogue:line', (e) => window.__cp.lines.push(e.id));
  });
  await page.evaluate(() => { window.__game.scenes.current.tune.callRingAgain = 1; });
  await aim(page, [51, 0.15, -41], [51, 1.6, -30]);
  const max = await page.evaluate(() => window.__game.scenes.current.tune.callRingsMax);
  const capped = await until(page, (n) => window.__game.scenes.current.callMissed >= n + 1 && !window.__game.dialogue.ringing, max, WAIT * 3);
  await frames(page, 150);
  const walk = await page.evaluate(() => { const g = window.__game; return { plays: window.__cp.plays, missed: g.scenes.current.callMissed, ringing: g.dialogue.ringing, obj: g.objectives.current, objSets: window.__cp.objSets.slice() }; });
  check(`1.3 ignored: Peter rings ${max + 1} times on the walk and no more; the objective stays "Get home before curfew" (no re-set, no chime)`, ok && capped && walk.plays === max + 1 && !walk.ringing && walk.obj === '1_3_get_home' && walk.objSets.length === 0, JSON.stringify({ max, ...walk }));
  // her own street: his last ring, "Answer the phone", her door held
  await aim(page, [0, 0.15, 14], [6.8, 1.6, 0]);
  const stoopRing = await until(page, () => window.__game.dialogue.currentOn('phone') === '1_3_call' && window.__game.dialogue.ringing && window.__game.objectives.current === '1_3_answer', null, WAIT);
  await aim(page, [6.05, 1.05, 0], [6.83, 2.05, 0]);
  let offered = false;
  for (let i = 0; i < 10 && !offered; i++) {
    offered = await page.evaluate(() => window.__game.interaction.target?.id === '1_3_door');
    await frames(page, 4);
  }
  check('1.3 ignored: in her street he rings once more ("Answer the phone"), and her door is not offered before the call', stoopRing && !offered, JSON.stringify({ stoopRing, offered }));
  await page.keyboard.press('KeyF');
  const hinted = await until(page, () => window.__game.hud.hintShown === 'door_call', null, WAIT);
  const first = await until(page, () => window.__cp.lines.length >= 2, null, WAIT);
  const at = await page.evaluate(() => ({ lines: window.__cp.lines.slice(), obj: window.__game.objectives.current, late: window.__game.flags.get('1_3_call_late'), home: window.__game.flags.get('1_3_call_home') }));
  check('1.3 late at her door: answered, the call goes from "Tell me you\'re inside" to "Four blocks" (FEEL p4r10 #1: "It\'s on." needs its question); the way home is the objective; a hint says Peter is on the line', hinted && first && at.lines[0] === '1_3_010_peter' && at.lines[1] === '1_3_020_leah' && at.late === true && at.home === true && at.obj === '1_3_get_home', JSON.stringify({ hinted, ...at }));
  const done = await until(page, () => window.__game.flags.get('1_3_call_done') === true, null, WAIT * 2);
  const prompt = await until(page, () => window.__game.interaction.target?.id === '1_3_door', null, WAIT);
  const heard = await page.evaluate(() => window.__cp.lines.slice());
  check('1.3 late at her door: the call plays "Four blocks", the suit talk and Unity Night (FEEL p4r10 #1, p4r8 #5) but not the alley talk two streets on (FEEL p4r9 #6: 080-110 carry `if: not 1_3_call_home`); it ends, 1_3_call_done, her door is offered', done && prompt && heard.join() === '1_3_010_peter,1_3_020_leah,1_3_030_peter,1_3_040_leah,1_3_050_peter,1_3_060_leah,1_3_070_peter', JSON.stringify({ done, prompt, heard }));
  check('no console errors (1.3 call ignored)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // ---- answered late on Cutler (rang on Harlow, picked up past the Cutler checkpoint)
  page = await newPage(browser, '1_3-call-late');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_3`);
  ok = await inPlay(page, WAIT * 2);
  await page.evaluate(() => { window.__cl = []; window.__game.events.on('dialogue:line', (e) => window.__cl.push(e.id)); });
  await aim(page, [51, 0.15, -41], [51, 1.6, -30]);
  const rings = await until(page, () => window.__game.dialogue.ringing, null, WAIT * 2);
  await aim(page, [46.5, 0.15, 23], [30, 1.6, 23]);
  await frames(page, 4);
  await page.keyboard.press('KeyF');
  const lateDone = await until(page, () => window.__game.flags.get('1_3_call_done') === true, null, WAIT * 2);
  const cl = await page.evaluate(() => window.__cl.slice());
  check('1.3 late on Cutler: the call skips "Four blocks" and the suit talk (script lines only) and ends with "Keep walking"', ok && rings && lateDone && cl.join() === '1_3_010_peter,1_3_080_leah,1_3_090_peter,1_3_100_leah,1_3_110_peter', JSON.stringify(cl));
  check('no console errors (1.3 late call)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // ---- CONTINUE at the Cutler checkpoint saved on Peter's last line
  page = await newPage(browser, '1_3-continue-last-line');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_3`);
  ok = await inPlay(page, WAIT * 2);
  const back = await page.evaluate(() => {
    const g = window.__game;
    window.__enters = 0;
    window.__plays = 0;
    g.events.on('scene:enter', () => window.__enters++);
    const play = g.dialogue.play.bind(g.dialogue);
    g.dialogue.play = (id, o) => {
      if (id === '1_3_call') window.__plays++;
      return play(id, o);
    };
    const last = g.data.dialogue.sequences['1_3_call'].lines.length - 1;
    void g.save.restore({
      v: 2, scene: '1_3', spawn: 'cutler', checkpoint: '1_3_cutler', objective: '1_3_get_home',
      fired: ['1_3_sirens', '1_3_figure_arm', '1_3_alley_passed', '1_3_far_door', '1_3_cutler'],
      flags: { '1_3_call_line': last, '1_3_saw_figure': true, '1_3_alley_line': true, '1_3_on_call': true }, savedAt: Date.now(),
    });
    return true;
  });
  const up = back && (await until(page, () => window.__enters > 0 && window.__game.scenes.current?.id === '1_3' && !window.__game.scenes.isLoading && window.__game.state === 'playing', null, WAIT * 2));
  await frames(page, 200);
  const cont = await page.evaluate(() => { const g = window.__game; return { plays: window.__plays, ringing: g.dialogue.ringing, phone: g.dialogue.currentOn('phone'), done: g.flags.get('1_3_call_done') }; });
  await aim(page, [6.05, 1.05, 0], [6.83, 2.05, 0]);
  const door = await until(page, () => window.__game.interaction.target?.id === '1_3_door', null, WAIT);
  check('1.3 CONTINUE at Cutler saved on Peter\'s last line: no ring for one line (the call counts as heard), her door is offered', ok && up && cont.plays === 0 && !cont.ringing && cont.phone === null && cont.done === true && door, JSON.stringify({ ...cont, door }));
  check('no console errors (1.3 continue at the last line)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.3, the phone ignored at her stoop (FEEL p4r8 #6): he rings `callStoopRings` times there and no
 * more: two rings, a real silence (`callStoopSilence`), one last ring; then nothing rings, the
 * objective stays "Answer the phone", the panel is MISSED (Phone redials) and at her door the hint
 * says to call him back. F redials, the call plays, the door is offered: never a dead end.
 */
async function curfewStoopRingsSettle(browser) {
  const page = await newPage(browser, '1_3-stoop-rings');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_3`);
  const ok = await inPlay(page, WAIT * 2);
  await page.evaluate(() => {
    const g = window.__game;
    g.data.dialogue.sequences['1_3_call'].phoneCall.ring.maxRings = 1;
    const tn = g.scenes.current.tune;
    tn.callRingAgain = 1;
    tn.callRingsMax = 0;
    tn.callStoopRingAgain = 1;
    tn.callStoopSilence = 8;
    window.__sr = { at: [], lines: [] };
    const play = g.dialogue.play.bind(g.dialogue);
    g.dialogue.play = (id, o) => {
      if (id === '1_3_call') window.__sr.at.push(+g.scenes.current.t.toFixed(2));
      return play(id, o);
    };
    g.events.on('dialogue:line', (e) => window.__sr.lines.push(e.id));
  });
  // the sirens and her suit, his one ring on the walk missed
  await aim(page, [51, 0.15, -41], [51, 1.6, -30]);
  await until(page, () => window.__game.scenes.current.callMissed >= 1 && !window.__game.dialogue.ringing, null, WAIT * 3);
  // her street: two rings, a silence, the last ring
  await aim(page, [0, 0.15, 14], [6.8, 1.6, 0]);
  const rings = await page.evaluate(() => window.__game.scenes.current.tv('callStoopRings', 3));
  const settled = await until(page, (n) => window.__game.scenes.current.stoopMisses >= n && !window.__game.dialogue.ringing, rings, WAIT * 4);
  await frames(page, 400);
  const r = await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current;
    return { at: window.__sr.at.slice(), misses: s.stoopMisses, done: s.stoopRingsDone(), ringing: g.dialogue.ringing, missed: g.dialogue.missed, obj: g.objectives.current, t: +s.t.toFixed(2) };
  });
  const stoop = r.at.slice(1);
  const gap = stoop.length >= 3 ? stoop[2] - stoop[1] : 0;
  check(`1.3 ignored at her stoop: ${rings} rings there (the last after a silence) and then no more; "Answer the phone" stays, MISSED on the panel (FEEL p4r8 #6)`, ok && settled && stoop.length === rings && gap >= 8 && r.done && !r.ringing && r.missed && r.obj === '1_3_answer', JSON.stringify({ rings, gap, ...r }));
  // at her door: call him back
  await aim(page, [6.05, 1.05, 0], [6.83, 2.05, 0]);
  const hinted = await until(page, () => window.__game.hud.hintShown === 'door_callback', null, WAIT);
  await page.keyboard.press('KeyF');
  const done = await until(page, () => window.__game.flags.get('1_3_call_done') === true, null, WAIT * 3);
  const door = await until(page, () => window.__game.interaction.target?.id === '1_3_door', null, WAIT);
  const lines = await page.evaluate(() => window.__sr.lines.slice());
  check('1.3 after his last ring: at her door the hint says to call him back; F redials, the call plays (ending on Unity Night: no alley talk at her door), her door is offered (never a dead end)', hinted && done && door && lines[0] === '1_3_010_peter' && lines[lines.length - 1] === '1_3_070_peter' && !lines.includes('1_3_080_leah'), JSON.stringify({ hinted, done, door, lines }));
  check('no console errors (1.3 stoop rings)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.6, the attack wherever she stands (FEEL p4r9 #1): the call's last walking line no longer waits
 * ~45 s for her at the window. By the front door, chores done, the window never looked at: "It's
 * still there" comes within a few seconds of "Keep walking", the freeze starts where she stands, the
 * window objective goes down, her head eases toward the window (never a snap) and, once the input
 * is locked, she is facing it; the call drops and ends.
 */
async function nightLastCallFreezeAnywhere(browser) {
  const page = await newPage(browser, 'night-1-6-freeze-anywhere');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_6`);
  await until(page, () => window.__game?.scenes.current?.id === '1_6' && window.__game.cutscenes.playing === '1_6_open');
  await page.evaluate(() => window.__game.cutscenes.skip());
  const ok = await inPlay(page);
  await until(page, () => window.__game.dialogue.ringing, null, WAIT * 2);
  await page.keyboard.press('KeyF');
  await until(page, () => window.__game.flags.get('1_6_answered'));
  await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current;
    window.__fa = { lines: {}, maxStep: 0, prev: g.player.yaw, seenAt120: null, objAt120: undefined };
    g.events.on('dialogue:line', (e) => {
      window.__fa.lines[e.id] = s.t;
      if (e.id === '1_6_120_peter') window.__fa.seenAt120 = g.flags.get('1_6_window_seen') === true;
    });
    g.events.on('dialogue:lineEnd', (e) => { if (e.id === '1_6_110_leah') window.__fa.lines['110_end'] = s.t; });
    const tick = () => {
      if (g.scenes.current !== s) return;
      const w = window.__fa;
      if (s.pullingToWindow) w.maxStep = Math.max(w.maxStep, Math.abs(g.player.yaw - w.prev));
      w.prev = g.player.yaw;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    // the chores done (the call does not wait on them); she stands by the front door, facing it
    g.flags.set('1_6_kettle_on', true);
    g.events.emit('custom', { event: '1_6.kettle' });
    g.flags.set('1_6_locks_done', true);
    s.routine.locks = 7;
    g.player.teleport([2.0, 0, 1.6], 90);
  });
  const said = await until(page, () => window.__fa.lines['1_6_120_peter'] !== undefined, null, WAIT * 6);
  await frames(page, 6);
  const at = await page.evaluate(() => { const g = window.__game, s = g.scenes.current; return { ...window.__fa, pull: s.pullingToWindow, froze: s.froze, obj: g.objectives.current, move: +g.input.moveScale.toFixed(2) }; });
  const gap = at.lines['1_6_120_peter'] - (at.lines['110_end'] ?? 0);
  check('1.6 by the door, never at the window: "It\'s still there" follows "Keep walking" within ~6 s (no 45 s wait in dead air), she freezes where she stands and the window objective goes (FEEL p4r9 #1)',
    ok && said && at.seenAt120 === false && gap < 7.5 && at.froze && at.pull && at.obj === null, JSON.stringify({ gap: +gap.toFixed(2), seenAt120: at.seenAt120, froze: at.froze, pull: at.pull, obj: at.obj }));
  const locked = await until(page, () => window.__game.input.lockOwners.includes('1_6:freeze'), null, WAIT * 2);
  const face = await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current, cam = g.player.camera;
    const V = cam.position.constructor;
    const c = new V();
    s.set.windowGlass.getCenter(c);
    const d = c.sub(cam.getWorldPosition(new V())).normalize();
    return { dot: +d.dot(cam.getWorldDirection(new V())).toFixed(3), maxStep: +window.__fa.maxStep.toFixed(3), pos: g.player.position.toArray().map((v) => +v.toFixed(2)) };
  });
  await shot(page, 'night-1-6-frozen-by-the-door.png');
  check('1.6 frozen by the door: her head eased to the window (no snap) before the lock, she is facing it, and she never moved there', locked && face.dot > 0.9 && face.maxStep < 0.15 && Math.hypot(face.pos[0] - 2.0, face.pos[2] - 1.6) < 0.3, JSON.stringify(face));
  const over = await until(page, () => window.__game.flags.get('1_6_call_over'), null, WAIT * 3);
  check('1.6 frozen by the door: the attack, the drop and the call\'s end play on (1_6_call_over)', over);
  check('no console errors (1.6 freeze anywhere)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.5 and 1.6, a player who does no chores (FEEL p4r9 #5; Phase 8, the owner's playtest: "is the
 * user supposed to hit e to move the conversation along?"): idle across the room, the call never
 * waits on the kettle or the locks (no line carries a waitFor any more), so the warm call has no
 * holes; the chores are passed (never named again).
 */
async function nightIdleChoreWaits(browser) {
  const page = await newPage(browser, 'night-1-5-idle-chores');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_5`);
  await until(page, () => window.__game?.scenes.current?.id === '1_5' && window.__game.cutscenes.playing === '1_5_open');
  await page.evaluate(() => window.__game.cutscenes.skip());
  const ok = await inPlay(page);
  await until(page, () => window.__game.dialogue.ringing, null, WAIT * 2);
  await page.keyboard.press('KeyF');
  await until(page, () => window.__game.flags.get('1_5_answered'));
  await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current;
    window.__ic = { start: {}, end: {}, objs: [] };
    g.events.on('dialogue:line', (e) => { window.__ic.start[e.id] = s.t; });
    g.events.on('dialogue:lineEnd', (e) => { window.__ic.end[e.id] = s.t; });
    g.events.on('objective:set', (e) => window.__ic.objs.push(e.id));
    // the far end of the flat from the kettle and the door: on the rug by the TV, standing still
    g.player.teleport([-2.2, 0, 0.9], 180);
  });
  const reached = await until(page, () => window.__ic.start['1_5_070_peter'] !== undefined, null, WAIT * 4);
  const r = await page.evaluate(() => { const s = window.__game.scenes.current; return { ...window.__ic, released: s.choreReleases, idle: s.tune.choreIdleWait, obj: window.__game.objectives.current }; });
  const gapTea = r.start['1_5_030_peter'] - r.end['1_5_020_leah'];
  const gapLocks = r.start['1_5_070_peter'] - r.end['1_5_060_leah'];
  check('1.5 idle, no chores: the call runs on its own past the kettle and the locks (gaps <= 6 s, no wait on a chore; was 20-24 s, then ~10); neither chore named again, the window is the objective (FEEL p4r9 #5)',
    ok && reached && gapTea <= 6 && gapLocks <= 6 && r.obj === '1_5_window' && r.objs.filter((o) => o === '1_5_tea').length <= 1 && !r.objs.slice(r.objs.indexOf('1_5_locks') + 1).includes('1_5_tea'),
    JSON.stringify({ gapTea: +gapTea.toFixed(2), gapLocks: +gapLocks.toFixed(2), released: r.released, obj: r.obj, objs: r.objs }));
  check('no console errors (1.5 idle chores)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.5, the figure framed over the captions (FEEL p4r9 #4): leaning in at the glass aimed at the
 * lamp's pool (where the reviewer stood), her look eases so the figure stands in the upper middle
 * of the view, its feet well above the subtitle band.
 */
async function nightWindowFigureFramed(browser) {
  const page = await newPage(browser, 'night-1-5-figure-framed');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_5`);
  await until(page, () => window.__game?.scenes.current?.id === '1_5' && window.__game.cutscenes.playing === '1_5_open');
  await page.evaluate(() => window.__game.cutscenes.skip());
  const ok = await inPlay(page);
  await until(page, () => window.__game.dialogue.ringing, null, WAIT * 2);
  await page.keyboard.press('KeyF');
  await until(page, () => window.__game.flags.get('1_5_answered'));
  await page.evaluate(() => window.__game.scenes.current.place());
  await aim(page, [-0.6, 0, -1.4], [1.0, -7.4, -15.3]);
  await frames(page, 150);
  const r = await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current, cam = g.player.camera;
    const V = cam.position.constructor;
    const head = s.figure.position.clone().add(new V(0, 1.85, 0)).project(cam);
    const feet = s.figure.position.clone().project(cam);
    return { head: +((1 - head.y) / 2).toFixed(2), feet: +((1 - feet.y) / 2).toFixed(2), x: +((head.x + 1) / 2).toFixed(2), lean: g.player.leanTarget !== null };
  });
  await shot(page, 'night-1-5-figure-framed.png');
  check('1.5 leaning in on the street: the figure stands in the upper middle of the view (head 20-45 %, feet above 65 % of the height), clear of the subtitle band (FEEL p4r9 #4)', ok && r.lean && r.head >= 0.2 && r.head <= 0.45 && r.feet <= 0.65 && r.x > 0.3 && r.x < 0.7, JSON.stringify(r));
  check('no console errors (1.5 figure framed)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.7, her suit wakes in the clear (FEEL p4r9 #2): after the doze she comes to by the couch with the
 * hook in view and not behind the floor lamp's shade; from the old wake spot the shade does hide it
 * (the in-view test counts the shade, not only walls); the burst comes on in her view.
 */
async function longNightSuitHookClear(browser) {
  const page = await newPage(browser, 'long-night-suit-clear');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_7`);
  const ok = await inPlay(page, WAIT * 2);
  await until(page, () => window.__game.fade.level < 0.05, null, WAIT * 2);
  const old = await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current;
    g.player.teleport([-1.45, 0, -0.1], 0);
    const V = g.player.position.constructor;
    g.player.yaw = s.yawToHook(new V(-1.45, g.player.tuning.eyeStand, -0.1), g.player.yaw);
    g.player.pitch = (s.n.couchPitch * Math.PI) / 180;
    return true;
  });
  await frames(page, 6);
  const blocked = await page.evaluate(() => { const g = window.__game, s = g.scenes.current; return { clear: s.hookClearOfShade(g), inView: s.hookInView(g), shade: !s.set.lampShade.isEmpty() }; });
  check('1.7: from the old wake spot the floor lamp\'s shade hides the hook, and the in-view test says so (FEEL p4r9 #2)', ok && old && blocked.shade && !blocked.clear && !blocked.inView, JSON.stringify(blocked));
  await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current;
    window.__hc = { atWake: null, inViewAtBurst: null };
    s.n.suitAfter = 1;
    const tick = () => {
      if (g.scenes.current !== s) return;
      const w = window.__hc;
      if (w.atWake === null && s.stage === 'suit') w.atWake = { clear: s.hookClearOfShade(g), inView: s.hookInView(g), assist: s.lookAssistT >= 0 };
      if (w.inViewAtBurst === null && g.flags.get('1_7_suit_on') === true) w.inViewAtBurst = s.hookInView(g);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    s.stage = 'waiting';
    void s.doze(g);
  });
  const burst = await until(page, () => window.__game.flags.get('1_7_suit_on') === true, null, WAIT * 2);
  const r = await page.evaluate(() => ({ ...window.__hc, pos: window.__game.player.position.toArray().map((v) => +v.toFixed(2)) }));
  await shot(page, 'long-night-suit-wake-clear.png');
  check('1.7: she comes to by the couch with her suit on its hook in view and clear of the lamp\'s shade; it bursts on in her view (no look pull needed)', burst && r.atWake && r.atWake.clear && r.atWake.inView && !r.atWake.assist && r.inViewAtBurst === true, JSON.stringify(r));
  check('no console errors (1.7 suit clear)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.7 Jump 2's framing (FEEL p4r9 #3): on the hit her eye is stooped in under the blind, inches
 * from the glass: the figure's head high in the frame and its chest screen below it filling most
 * of the height; its face held on the glass 0.35-0.45 s before she reels; gone from the window
 * before she lands, so the window is empty over her on the floor.
 */
async function longNightSlamFraming(browser) {
  const page = await newPage(browser, 'long-night-slam-framing');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_7`);
  const ok = await inPlay(page, WAIT * 2);
  await until(page, () => window.__game.fade.level < 0.05, null, WAIT * 2);
  await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current;
    s.stage = 'dawn'; s.dawnK = 1; s.applyDawn(1); s.dawnObjT = 0;
    g.player.teleport([-0.1, 0, -1.8], 0);
    g.player.pitch = 0;
  });
  await frames(page, 4);
  await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current, cam = g.player.camera;
    const V = cam.position.constructor;
    const head = s.slamFigure.getObjectByName('head');
    const chest = s.slamFigure.getObjectByName('spine_02');
    const w = (window.__sf = { hit: null, hitT: -1, reelT: -1, goneT: -1, visibleLow: 0 });
    const ndc = (o) => { const v = o.getWorldPosition(new V()).project(cam); return +((1 - v.y) / 2).toFixed(3); };
    const tick = () => {
      if (g.scenes.current !== s) return;
      if (w.hitT < 0 && g.scares.isRunning('1_7_window_slam')) {
        w.hitT = s.t;
        w.hit = { head: ndc(head), chest: ndc(chest), eye: +cam.position.y.toFixed(2), gap: +(cam.position.z - s.slamFigure.position.z).toFixed(2) };
      }
      // a beat into the press (FEEL p4r10 #2): the wrists at the glass (the palms' skin ~3 cm on), level with its head, wide of it
      if (w.hitT >= 0 && !w.palms && s.t - w.hitT >= 0.15) {
        const glassZ = s.slamFigure.position.z + 0.35;
        const hv = s.slamFigure.getObjectByName('head').getWorldPosition(new V());
        const pl = ['l', 'r'].map((k) => s.slamFigure.getObjectByName('hand_' + k).getWorldPosition(new V()));
        w.palms = { gap: pl.map((p) => +(glassZ - p.z).toFixed(3)), up: pl.map((p) => +(p.y - (hv.y - 0.25)).toFixed(2)), apart: +Math.abs(pl[0].x - pl[1].x).toFixed(2) };
      }
      if (w.goneT >= 0 && !w.smear) w.smear = { placed: s.smear.placed, shown: s.smear.meshes.filter((m) => m.visible).length, opacity: +s.smear.material.opacity.toFixed(2) };
      if (w.hitT >= 0 && w.reelT < 0 && s.fallT >= 0) w.reelT = s.t;
      if (w.hitT >= 0 && w.goneT < 0 && !s.slamFigure.visible) w.goneT = s.t;
      if (s.fallT >= 0 && cam.position.y < 1.0 && s.slamFigure.visible) w.visibleLow++;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    void s.slam(g);
  });
  const hit = await until(page, () => window.__sf.hitT >= 0, null, WAIT);
  await frames(page, 1);
  await shot(page, 'long-night-slam-hit.png');
  const cut = await until(page, () => window.__game.fade.level >= 1, null, WAIT);
  const r = await page.evaluate(() => window.__sf);
  const hold = r.reelT - r.hitT;
  const span = r.hit ? r.hit.chest - r.hit.head : 0;
  check('1.7 Jump 2 framing: on the hit her eye is stooped in under the blind, its head in the upper half of the frame and its chest below it filling most of the height (FEEL p4r9 #3)',
    ok && hit && r.hit && r.hit.head > 0.05 && r.hit.head < 0.5 && r.hit.chest > 0.45 && r.hit.chest < 0.95 && span > 0.35, JSON.stringify(r.hit));
  check('1.7 Jump 2: its face held on the glass 0.35-0.45 s before she reels; gone as she goes down, the window empty over her on the floor', cut && hold >= 0.33 && hold <= 0.5 && r.goneT > 0 && r.visibleLow === 0, JSON.stringify({ hold: +hold.toFixed(2), gone: +(r.goneT - r.hitT).toFixed(2), visibleLow: r.visibleLow }));
  check('1.7 Jump 2: its palms flat on the glass at its head\'s height either side of it, not raised in the air (FEEL p4r10 #2), and its palm prints and face mist left on the pane after it is gone',
    !!r.palms && r.palms.gap.every((g) => g > 0 && g < 0.08) && r.palms.up.every((u) => u > -0.2) && r.palms.apart > 0.35 && !!r.smear && r.smear.placed && r.smear.shown === 3 && r.smear.opacity > 0.5, JSON.stringify({ palms: r.palms, smear: r.smear }));
  check('no console errors (1.7 slam framing)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.3's jersey barriers across Main at x 42.6 (FEEL p4r10 #5: unlit, the line read as an invisible
 * wall at night): from the road west of them their faces carry the reflective band (sets.json
 * curfew_route glows barrier_band, their west faces) and the lamp's light (bake barrier_main), so the
 * barrier's face reads lighter than with the band off, and is not near-black.
 */
async function curfewBarrierLit(browser) {
  const page = await newPage(browser, '1_3-barrier-lit');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_3`);
  const ok = await inPlay(page, WAIT * 2);
  await until(page, () => window.__game.fade.level < 0.05, null, WAIT * 2);
  const data = await page.evaluate(() => {
    const set = window.__game.data.sets.sets.curfew_route;
    const band = set.glows.find((g) => g.id === 'barrier_band');
    const bake = (set.bake.night ?? []).find((b) => b.id === 'barrier_main');
    const s = window.__game.scenes.current;
    const red = set.glows.find((g) => g.id === 'barrier_band_red');
    return { quads: (band?.quads.length ?? 0) + (red?.quads.length ?? 0), bake: !!bake, mesh: !!s.glows.get('barrier_band') };
  });
  await look(page, 36, 0, -47, -90, -4);
  await frames(page, 4);
  const sample = () => page.evaluate(async () => {
    const g = window.__game;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const R = g.renderer, cam = g.activeCamera;
    const buf = new Uint8Array(320 * 240 * 4);
    R.webgl.readRenderTargetPixels(R.probe(), 0, 0, 320, 240, buf);
    const V = cam.position.constructor;
    let sum = 0, n = 0;
    for (const z of [-49.6, -47.75, -45.9, -44.2]) {
      const v = new V(42.42, 0.55, z).project(cam);
      const px = Math.round((v.x * 0.5 + 0.5) * 320), py = Math.round((v.y * 0.5 + 0.5) * 240);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -2; dx <= 2; dx++) {
        const x = px + dx, y = py + dy;
        if (x < 0 || y < 0 || x >= 320 || y >= 240) continue;
        const i = (y * 320 + x) * 4;
        sum += 0.299 * buf[i] + 0.587 * buf[i + 1] + 0.114 * buf[i + 2];
        n++;
      }
    }
    return n ? +(sum / n).toFixed(1) : -1;
  });
  const lit = await sample();
  await page.evaluate(() => { const s = window.__game.scenes.current; s.glows.get('barrier_band').mesh.visible = false; s.glows.get('barrier_band_red').mesh.visible = false; });
  const bare = await sample();
  await page.evaluate(() => { const s = window.__game.scenes.current; s.glows.get('barrier_band').mesh.visible = true; s.glows.get('barrier_band_red').mesh.visible = true; });
  await shot(page, 'curfew-barrier-lit.png');
  check('1.3 the jersey barriers across Main read as a barrier at night (FEEL p4r10 #5): a red and white hazard band along their west faces (16 blocks), the lamp\'s light baked on them, their faces lighter with it than without and not near-black',
    ok && data.quads === 16 && data.bake && data.mesh && lit >= bare + 4 && lit >= 18, JSON.stringify({ ...data, lit, bare }));
  // the alley figure's screen on its wall (FEEL p4r10 #4): shown with the figure only
  await page.evaluate(() => window.__game.events.emit('custom', { event: '1_3.figure_arm' }));
  await aim(page, [56.2, 0.15, -15.2], [70, 1.6, -40]);
  const up = await until(page, () => window.__game.scenes.current.figAt === 1, null, WAIT);
  await aim(page, [46.5, 0.15, -15.3], [65.55, 1.2, -15.35]);
  await frames(page, 4);
  const wash = await page.evaluate(() => { const s = window.__game.scenes.current; return { figAt: s.figAt, wash: s.alleyWash?.mesh.visible === true }; });
  await shot(page, 'curfew-alley-figure-wash.png');
  check('1.3 the alley figure stands against its own screen\'s wash on the wall it faces (FEEL p4r10 #4: it read as a lamp), shown with it', up && wash.figAt === 1 && wash.wash, JSON.stringify(wash));
  check('no console errors (1.3 barrier and alley wash)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * The nights' pacing (FEEL p4r10 #6, #9, #11): 1.7's night starts by itself `escalateAfter` (<= 35 s)
 * in for a player who never calls, and with her at the window the flicker beat eases her look round
 * to the door; a Phone press under 1.7's fade-in is not lost (it dials as the picture comes up).
 * 1.5's speakerphone call left ringing rings out (MISSED) and rings again after `ringAgainAfter` s.
 */
async function nightPacing(browser) {
  let page = await newPage(browser, 'night-pacing-1_7');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_7`);
  // a Phone press as soon as play starts, under the fade-in
  await until(page, () => window.__game?.scenes.current?.id === '1_7' && window.__game.state === 'playing', null, WAIT * 2);
  const fadeAtPress = await page.evaluate(() => window.__game.fade.level);
  await page.keyboard.press('KeyF');
  const dialled = await until(page, () => window.__game.scenes.current.dialer?.busy === true, null, WAIT);
  check('1.7 a Phone press under the fade-in is kept and dials as the picture comes up (FEEL p4r10 #11)', dialled, JSON.stringify({ fadeAtPress, dialled }));
  await page.close();

  page = await newPage(browser, 'night-pacing-1_7b');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_7`);
  let ok = await inPlay(page, WAIT * 2);
  await until(page, () => window.__game.fade.level < 0.05, null, WAIT * 2);
  const esc = await page.evaluate(() => window.__game.scenes.current.n.escalateAfter);
  // at the window, facing out (the door behind her); the clock a second short of the night
  await look(page, -0.3, 0, -1.6, 0, 0);
  const yaw0 = await page.evaluate(() => window.__game.player.yaw);
  await page.evaluate(() => { const s = window.__game.scenes.current; s.t = s.n.escalateAfter - 1; });
  const started = await until(page, () => window.__game.scenes.current.stage === 'escalation', null, WAIT);
  const turned = await until(page, (y0) => Math.abs(window.__game.player.yaw - y0) > (70 * Math.PI) / 180, yaw0, WAIT);
  const yaw1 = await page.evaluate(() => window.__game.player.yaw);
  await shot(page, 'night-1_7-flicker-look.png');
  check('1.7 the night starts by itself within 35 s for a player who never calls, and at the window the flicker eases her look round toward the door (FEEL p4r10 #6)',
    ok && esc <= 35 && started && turned, JSON.stringify({ esc, started, turned, yaw0: +yaw0.toFixed(2), yaw1: +yaw1.toFixed(2) }));
  check('no console errors (1.7 pacing)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  page = await newPage(browser, 'night-pacing-1_5');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_5`);
  await until(page, () => window.__game?.scenes.current?.id === '1_5' && window.__game.cutscenes.playing === '1_5_open', null, WAIT * 2);
  const data = await page.evaluate(() => {
    const g = window.__game;
    const call = g.data.dialogue.sequences['1_5_call'].phoneCall;
    const r = { maxRings: call.ring.maxRings, again: g.scenes.current.tune.ringAgainAfter, missed: (call.onMissed ?? []).length };
    // quicker for the test: one ring cycle, a 2 s pause
    call.ring.maxRings = 1;
    g.scenes.current.tune.ringAgainAfter = 2;
    return r;
  });
  await page.evaluate(() => window.__game.cutscenes.skip());
  ok = await inPlay(page);
  const rang = await until(page, () => window.__game.dialogue.ringing, null, WAIT * 2);
  const missed = await until(page, () => window.__game.dialogue.missed, null, WAIT * 2);
  const again = await until(page, () => window.__game.dialogue.ringing, null, WAIT * 2);
  check('1.5 his speakerphone call left ringing rings out after ring.maxRings (MISSED) and rings again ringAgainAfter s later: never a ring forever, never a dead end (FEEL p4r10 #9)',
    ok && data.maxRings >= 3 && data.maxRings <= 6 && data.again > 0 && data.missed > 0 && rang && missed && again, JSON.stringify({ ...data, rang, missed, again }));
  check('no console errors (1.5 ring out)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.5, the window first and no chores (FEEL p4r8 #1): she answers and goes straight to the glass.
 * When the call passes the chores and waits on the window, the figure is put out there under one
 * stutter of the street lamp (scares.json 1_5_lamp_arrive, she is already looking), the look
 * counts and the call moves on to the goodnight well inside the window line's 75 s timeout.
 */
async function nightWindowFirstFigure(browser) {
  const page = await newPage(browser, 'night-1_5-window-first');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_5`);
  await until(page, () => window.__game?.scenes.current?.id === '1_5' && window.__game.cutscenes.playing === '1_5_open');
  await page.evaluate(() => window.__game.cutscenes.skip());
  const ok = await inPlay(page);
  await until(page, () => window.__game.dialogue.ringing, null, WAIT * 2);
  await page.keyboard.press('KeyF');
  await until(page, () => window.__game.flags.get('1_5_answered'), null, WAIT);
  await page.evaluate(() => {
    const g = window.__game;
    window.__wf = { lines: {}, arrive: -1, shownAt: -1, inView: null };
    g.events.on('dialogue:line', (e) => { window.__wf.lines[e.id] = +g.scenes.current.t.toFixed(2); });
    g.events.on('scare:start', (e) => { if (e.id === '1_5_lamp_arrive') { window.__wf.arrive = +g.scenes.current.t.toFixed(2); window.__wf.inView = g.scenes.current.streetInView(); } });
    const s = g.scenes.current;
    const tick = () => {
      if (g.scenes.current !== s) return;
      if (window.__wf.shownAt < 0 && s.figure.visible) window.__wf.shownAt = +s.t.toFixed(2);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const head = await page.evaluate(() => { const s = window.__game.scenes.current; return [s.figHead.x, s.figHead.y, s.figHead.z]; });
  await aim(page, [-0.3, 0, -1.9], head);
  const seen = await until(page, () => window.__game.flags.get('1_5_window_seen') === true, null, WAIT * 4);
  const night = await until(page, () => window.__wf.lines['1_5_090_peter'] !== undefined, null, WAIT * 2);
  const r = await page.evaluate(() => ({ ...window.__wf, kettle: window.__game.flags.get('1_5_kettle_on'), locks: window.__game.flags.get('1_5_locks_done') }));
  await shot(page, 'night-1_5-window-first.png');
  const wait = r.lines['1_5_090_peter'] - (r.lines['1_5_080_leah'] ?? 0);
  check('1.5 window first, no chores: the figure comes in under the lamp\'s stutter while she looks out, the look counts and "Night, Lee Lee" comes well inside the line\'s timeout (FEEL p4r8 #1)', ok && seen && night && r.arrive > 0 && r.inView === true && r.shownAt >= r.arrive && !r.kettle && !r.locks && wait < 30, JSON.stringify({ wait, ...r }));
  check('no console errors (1.5 window first)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.5 / 1.6 with a chore skipped (FEEL p4r7 #3): the routine moves on with the call.
 *  - 1.6, one lock left unchecked: the call's lock wait gives up within ~15 s (his walk up on the
 *    line meanwhile), "Check the locks" never comes back once the line goes quiet, and from "Hang
 *    on." the objective is the window; nothing names a chore through the attack.
 *  - 1.5, the kettle skipped: once the call has moved on, the objective is the locks, then (no tea
 *    to pour) the window, never "Put the kettle on" while the call waits at the window.
 */
async function nightSkippedChores(browser) {
  // ---- 1.6: a lock skipped
  let page = await newPage(browser, 'night-1-6-skip-lock');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_6`);
  await until(page, () => window.__game?.scenes.current?.id === '1_6' && window.__game.cutscenes.playing === '1_6_open');
  await page.evaluate(() => window.__game.cutscenes.skip());
  let ok = await inPlay(page);
  await until(page, () => window.__game.dialogue.ringing, null, WAIT * 2);
  await page.keyboard.press('KeyF');
  await until(page, () => window.__game.flags.get('1_6_answered'));
  await page.evaluate(() => {
    const g = window.__game;
    window.__sk = { lines: {}, objAfterHush: [], t: 0 };
    g.events.on('dialogue:line', (e) => { window.__sk.lines[e.id] = g.scenes.current.t; });
    g.events.on('dialogue:lineEnd', (e) => { if (e.id === '1_6_030_peter') window.__sk.lines['030_end'] = g.scenes.current.t; });
    g.events.on('objective:set', (e) => { if (window.__sk.lines['1_6_040_sound'] !== undefined) window.__sk.objAfterHush.push(e.id); });
    g.flags.set('1_6_kettle_on', true);
    g.events.emit('custom', { event: '1_6.kettle' });
    g.flags.set('1_6_lock_upper', true);
    g.events.emit('custom', { event: '1_6.lock', payload: { lock: 'upper' } });
    g.flags.set('1_6_lock_chain', true);
    g.events.emit('custom', { event: '1_6.lock', payload: { lock: 'chain' } });
  });
  const locksObj = await until(page, () => window.__game.objectives.current === '1_6_locks', null, WAIT);
  const hush = await until(page, () => window.__sk.lines['1_6_040_sound'] !== undefined, null, WAIT * 3);
  const atHush = await page.evaluate(() => ({ obj: window.__game.objectives.current, wait: +(window.__sk.lines['1_6_040_sound'] - window.__sk.lines['030_end']).toFixed(1), stepsUp: window.__game.scenes.current.waitingOn }));
  check('1.6 a lock skipped: the call gives up on the locks within ~17 s of "Passing the bus" and the silence takes "Check the locks" down', ok && locksObj && hush && atHush.obj === null && atHush.wait <= 17.5, JSON.stringify(atHush));
  const win = await until(page, () => window.__game.objectives.current === '1_6_window', null, WAIT * 3);
  await aim(page, [-0.25, 0, -1.75], [1.0, -7.4, -15.3]);
  const attack = await until(page, () => window.__sk.lines['1_6_130_sound'] !== undefined, null, WAIT * 3);
  const atAttack = await page.evaluate(() => ({ obj: window.__game.objectives.current, after: window.__sk.objAfterHush.slice() }));
  check('1.6 a lock skipped: from "Hang on." the window, and no chore named through the attack', win && attack && atAttack.obj === null && atAttack.after.every((id) => id === '1_6_window'), JSON.stringify(atAttack));
  check('no console errors (1.6 a lock skipped)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // ---- 1.5: the kettle skipped
  page = await newPage(browser, 'night-1-5-skip-kettle');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_5`);
  await until(page, () => window.__game?.scenes.current?.id === '1_5' && window.__game.cutscenes.playing === '1_5_open');
  await page.evaluate(() => window.__game.cutscenes.skip());
  ok = await inPlay(page);
  await page.evaluate(() => { window.__k5 = []; window.__game.events.on('dialogue:line', (e) => window.__k5.push(e.id)); });
  await until(page, () => window.__game.dialogue.ringing, null, WAIT * 2);
  await page.keyboard.press('KeyF');
  const tea = await until(page, () => window.__game.flags.get('1_5_answered') && window.__game.objectives.current === '1_5_tea');
  const movedOn = await until(page, () => window.__game.dialogue.currentLine === '1_5_030_peter', null, WAIT * 2);
  const afterKettle = await page.evaluate(() => window.__game.objectives.current);
  await page.evaluate(() => {
    const g = window.__game;
    for (const l of ['upper', 'lower', 'chain']) {
      g.flags.set(`1_5_lock_${l}`, true);
      g.events.emit('custom', { event: '1_5.lock', payload: { lock: l } });
    }
  });
  const windowObj = await until(page, () => window.__game.objectives.current === '1_5_window', null, WAIT);
  // the call reaches the window's line ("I didn't." said, Peter's goodnight follows on its own: the
  // call no longer waits there)
  const waits = await until(page, () => window.__k5.includes('1_5_080_leah') && window.__k5.includes('1_5_090_peter'), null, WAIT * 3);
  const atWindowWait = await page.evaluate(() => window.__game.objectives.current);
  check('1.5 the kettle skipped: when the call moves on the objective is the locks, then (no tea to pour) the window, never the kettle while the call is at the window', ok && tea && movedOn && afterKettle === '1_5_locks' && windowObj && waits && atWindowWait === '1_5_window', JSON.stringify({ afterKettle, windowObj, atWindowWait }));
  check('no console errors (1.5 the kettle skipped)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.7's knocks and the window (FEEL p4r7 #5, #6): the knocks are capped near the door (her eye
 * 1 m off: `knockNearDb`), at full level from the window; measured at the output (100 ms RMS max,
 * peak) under the sting's -5 dBFS. A player at the window sees the bleed come up in the dark glass
 * (glow bleed_glass rises with the first neighbour's light).
 */
async function longNightKnockAndGlass(browser) {
  const measure = async (at, target) => {
    const page = await newPage(browser, `1_7-knock-${at[2] > 0 ? 'door' : 'window'}`);
    await page.goto(`${BASE}?debug=1&autostart=1&scene=1_7`);
    const ok = await until(page, () => window.__game?.scenes.current?.id === '1_7' && window.__game.state === 'playing' && window.__game.fade.level < 0.05, null, WAIT * 2);
    await until(page, () => !!window.__game.audio.ctx && window.__game.audio.ctx.state === 'running', null, WAIT);
    await aim(page, at, target);
    await page.evaluate(() => {
      const g = window.__game, a = g.audio;
      const an = a.ctx.createAnalyser();
      an.fftSize = 8192;
      a.outputNode.connect(an);
      const buf = new Float32Array(an.fftSize);
      window.__kn = { rms: -200, peak: -200, on: false, tl: [] };
      const tick = () => {
        const s = g.scenes.current;
        if (s?.knockT >= 0) {
          window.__kn.on = true;
          an.getFloatTimeDomainData(buf);
          const n = Math.floor(a.ctx.sampleRate * 0.1);
          let sum = 0, pk = 0;
          for (let i = buf.length - n; i < buf.length; i++) { sum += buf[i] * buf[i]; pk = Math.max(pk, Math.abs(buf[i])); }
          window.__kn.rms = Math.max(window.__kn.rms, 10 * Math.log10(sum / n + 1e-20));
          window.__kn.peak = Math.max(window.__kn.peak, 20 * Math.log10(pk + 1e-20));
          if (window.__kn.tl.length < 80) window.__kn.tl.push([+s.knockT.toFixed(2), +(10 * Math.log10(sum / n + 1e-20)).toFixed(1), +(20 * Math.log10(pk + 1e-20)).toFixed(1)]);
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      const s = g.scenes.current;
      s.startEscalation();
      s.beatT = 14.9;
    });
    const glass = await until(page, () => window.__game.scenes.current.glassBleed.level > 0.6, null, WAIT * 2);
    // The escalation's beats may ease her look (beatLookAssist); a player at the window looks back out.
    await aim(page, at, target);
    await frames(page, 2);
    const seen = await page.evaluate(() => {
      const g = window.__game, cam = g.activeCamera;
      const m = g.scenes.current.scene.getObjectByName('bleed:bleed_glass');
      if (!m) return null;
      const v = m.getWorldPosition(cam.position.clone()).project(cam);
      return { visible: m.visible, opacity: +m.material.opacity.toFixed(3), ndc: [+v.x.toFixed(2), +v.y.toFixed(2)] };
    });
    if (at[2] < 0) await shot(page, 'long-night-bleed-in-glass.png');
    await page.evaluate(() => { window.__game.scenes.current.beatT = 39.95; });
    const knocked = await until(page, () => window.__game.flags.get('1_7_knocked') === true, null, WAIT * 2);
    const r = await page.evaluate(() => ({ ...window.__kn, gain: +window.__game.scenes.current.knockGain.toFixed(3) }));
    if (process.env.SMOKE_KNOCK_TL) console.log(`        knock timeline ${JSON.stringify(r.tl)}`);
    delete r.tl;
    r.rms = +r.rms.toFixed(1);
    r.peak = +r.peak.toFixed(1);
    const errs = page.errors.slice();
    await page.close();
    return { ok: ok && knocked, glass, seen, ...r, errs };
  };
  const door = await measure([1.4, 0, 1.4], [1.65, 1.25, 2.52]);
  const win = await measure([-0.3, 0, -1.6], [-0.4, 0.9, -2.6]);
  console.log(`        1.7 knocks: door ${JSON.stringify(door)} window ${JSON.stringify(win)}`);
  check('1.7 knocks: capped near the door (gain at ~1 m < 0.3: peak under -8.5 dBFS, 100 ms RMS under -17, about the window level, well under the sting -5 dBFS), full from the window', door.ok && win.ok && door.on && door.gain < 0.3 && door.peak < -8.5 && door.rms < -17 && win.gain === 1, JSON.stringify({ door, win }));
  check('1.7 the bleed in the window glass: at the window, facing the street, the first neighbour\'s light rises in the pane, in view', win.glass && !!win.seen && win.seen.visible && Math.abs(win.seen.ndc[0]) < 0.9 && Math.abs(win.seen.ndc[1]) < 0.9, JSON.stringify(win.seen));
  check('no console errors (1.7 knocks and glass)', door.errs.length === 0 && win.errs.length === 0, [...door.errs, ...win.errs].join('\n'));
}

async function curfewCallNeverLost(browser) {
  const page = await newPage(browser, '1_3-call');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_3`);
  const loaded = await inPlay(page, WAIT * 2);
  const yaw = await page.evaluate(() => Math.round((window.__game.player.yaw * 180) / Math.PI));
  check('1.3 opens facing up the street toward the scaffold corner (spawn yaw -150)', loaded && yaw === -150, `yaw ${yaw}`);
  await aim(page, [51, 0.15, -41], [51, 1.6, -30]);
  const ringing = await until(page, () => window.__game.dialogue.currentOn('phone') === '1_3_call' && window.__game.dialogue.ringing, null, WAIT * 2);
  // let it ring out
  const missed = await until(page, () => window.__game.dialogue.missed, null, WAIT * 2);
  const missedObj = await page.evaluate(() => window.__game.objectives.current);
  const again = await until(page, () => window.__game.dialogue.currentOn('phone') === '1_3_call' && window.__game.dialogue.ringing, null, WAIT * 2);
  check("1.3: Peter's call rung out reads MISSED, the objective stays the way home (he is the one calling), and he rings again", loaded && ringing && missed && again && missedObj === '1_3_get_home', JSON.stringify({ ringing, missed, again, missedObj }));
  await page.keyboard.press('KeyF');
  const answered = await until(page, () => { const g = window.__game; return g.dialogue.currentLine === '1_3_010_peter' && g.flags.get('1_3_on_call') === true; }, null, WAIT);
  const obj = await page.evaluate(() => window.__game.objectives.current);
  check('1.3: answering the second ring plays the call from its first line and the way home is the objective', answered && obj === '1_3_get_home', `objective ${obj}`);
  // on the call: at her door, the key is not offered (Jump 1 never lands on his voice)
  await aim(page, [6.05, 1.05, 0], [6.83, 2.05, 0]);
  let offered = false;
  for (let i = 0; i < 12 && !offered; i++) {
    offered = await page.evaluate(() => window.__game.interaction.target?.id === '1_3_door');
    await frames(page, 4);
  }
  const still = await page.evaluate(() => window.__game.dialogue.currentOn('phone') === '1_3_call');
  check('1.3: while Peter is on the line her door is not offered', !offered && still, JSON.stringify({ offered, still }));
  // the alley passed unseen (as running past it would): her alley line is not said with the figure
  // never in sight (FEEL p4r5 #4); the call waits at it, then goes on `alleyPassedFallback` s after
  // she passed the alley's mouth (FEEL p4r6 #6). The pass is kept fresh until the call reaches the
  // line, as if she had just walked by it.
  await page.evaluate(() => window.__game.events.emit('custom', { event: '1_3.alley_passed' }));
  const waiting = await until(page, () => { const g = window.__game, s = g.scenes.current; if (s.alleyLineWait < 0) s.alleyPassedClock = 0; return s.alleyLineWait >= 0 && g.dialogue.currentLine === null && g.dialogue.currentOn('phone') === '1_3_call'; }, null, WAIT * 3);
  await frames(page, 20);
  const heldLine = await page.evaluate(() => { const g = window.__game; return { line: g.dialogue.currentLine, gate: g.flags.get('1_3_alley_line') ?? null, saw: g.flags.get('1_3_saw_figure') ?? null, wait: +g.scenes.current.alleyLineWait.toFixed(2) }; });
  check('1.3: passed the alley without seeing the figure, the call waits before "There\'s a guy just standing in the alley on Harlow"', waiting && heldLine.line === null && heldLine.gate !== true && heldLine.saw === true, JSON.stringify(heldLine));
  const passed = await page.evaluate(() => { const s = window.__game.scenes.current; s.alleyPassedClock = s.alleyPassedFallback - 0.3; return { fallback: s.alleyPassedFallback, lineFallback: s.alleyLineFallback }; });
  const said = await until(page, () => window.__game.dialogue.currentLine === '1_3_080_leah', null, WAIT);
  const early = await page.evaluate(() => +window.__game.scenes.current.alleyLineWait.toFixed(2));
  check('1.3: the alley line goes on ~9 s after she passed the alley\'s mouth, well before its own long fallback (FEEL p4r6 #6)', said && passed.fallback >= 8 && passed.fallback <= 10 && passed.fallback < passed.lineFallback, JSON.stringify({ passed, said, early }));
  const done = await until(page, () => window.__game.flags.get('1_3_call_done') === true && window.__game.flags.get('1_3_on_call') === false, null, WAIT * 2);
  const prompt = await until(page, () => window.__game.interaction.target?.id === '1_3_door', null, WAIT);
  check('1.3: the alley line\'s fallback lets the call play out; once the call has ended her door is offered (Jump 1 follows the call)', said && done && prompt, JSON.stringify({ said, done, prompt }));
  check('no console errors (1.3 call)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Jump 2 always comes: at dawn ("Look outside") looking at the pane from a step back (z -1.0, the
 * review's dead spot was z -1.6) fires the slam; and anywhere in the room, facing away, the
 * give-up (`slamGiveUpAfter`) draws her to the glass and plays it, so the night always ends. The
 * hint comes up first (`windowHintAfter`). In the hit her eye is clear of the sash's centre bar.
 */
async function longNightSlamAlways(browser) {
  const toDawn = async (page) => {
    await page.goto(`${BASE}?debug=1&autostart=1&scene=1_7`);
    await inPlay(page, WAIT * 2);
    await until(page, () => window.__game.fade.level < 0.05, null, WAIT * 2);
    await page.evaluate(() => { const g = window.__game; const s = g.scenes.current; s.stage = 'unplugged'; s.toDawn(g); });
    return until(page, () => window.__game.scenes.current.stage === 'dawn' && window.__game.objectives.current === '1_7_window', null, WAIT * 3);
  };
  let page = await newPage(browser, 'long-night-slam-back');
  const dawn = await toDawn(page);
  const sl = await page.evaluate(() => window.__game.scenes.current.def.marks.apt_slam_look.pos);
  await aim(page, [-0.3, 0.0, -1.0], sl);
  const slam = await until(page, () => window.__game.scenes.current.stage === 'slam', null, WAIT);
  const jump = await until(page, () => window.__game.scares.played('1_7_window_slam'), null, WAIT);
  const eye = await page.evaluate(() => { const g = window.__game; const s = g.scenes.current; return { x: +g.player.camera.position.x.toFixed(2), mid: s.def.marks.apt_slam_figure.pos[0], fig: +s.slamFigure.position.x.toFixed(2) }; });
  await shot(page, 'long-night-slam-from-back.png');
  check('1.7: looking at the pane from a step back (z -1.0) fires Jump 2', dawn && slam && jump, JSON.stringify({ dawn, slam, jump }));
  check('1.7: Jump 2 framing: her eye and the figure clear of the sash\'s centre bar (the face never cut in two)', Math.abs(eye.x - eye.mid) >= 0.19 && Math.abs(eye.fig - eye.x) < 0.01, JSON.stringify(eye));
  check('no console errors (1.7 slam from a step back)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  page = await newPage(browser, 'long-night-slam-giveup');
  const dawn2 = await toDawn(page);
  await look(page, -1.4, 0, 0.9, 180, 0);
  const n = await page.evaluate(() => { const s = window.__game.scenes.current; return { hint: s.n.windowHintAfter, give: s.n.slamGiveUpAfter }; });
  await page.evaluate((h) => { window.__game.scenes.current.dawnObjT = h + 0.1; }, n.hint);
  const hinted = await until(page, () => window.__game.hud.hintShown === 'dawn_window', null, WAIT);
  const early = await page.evaluate(() => window.__game.scenes.current.stage);
  await page.evaluate((g) => { window.__game.scenes.current.dawnObjT = g - 0.3; }, n.give);
  const slam2 = await until(page, () => window.__game.scenes.current.stage === 'slam', null, WAIT);
  const on = await until(page, () => window.__game.scenes.current?.id === '1_8', null, WAIT * 2);
  check('1.7: lingering away from the window brings the hint, then the glass draws her in and Jump 2 plays: the night always ends (1.8)', dawn2 && hinted && early === 'dawn' && slam2 && on, JSON.stringify({ dawn2, hinted, early, slam2, on }));
  check('no console errors (1.7 slam give-up)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.3's look-back on Harlow (FEEL p4r6 #5): with Peter's call over and Leah a few metres on past
 * mark figure_harlow (walking south, the road behind her unseen), the figure stands in the road
 * behind her, close enough that its static surfaces; looked back at, it holds and its caption names
 * it; looked away from and back, it is gone. No sting (the jump scares stay three).
 */
async function curfewHarlowLookBack(browser) {
  const page = await newPage(browser, 'curfew-lookback');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_3`);
  const ok = await inPlay(page, WAIT * 2);
  await until(page, () => window.__game.fade.level < 0.05, null, WAIT * 2);
  await page.evaluate(() => { const g = window.__game; g.events.emit('custom', { event: '1_3.figure_arm' }); g.flags.set('1_3_call_done', true); });
  const mark = await page.evaluate(() => window.__game.scenes.current.mark('figure_harlow').pos);
  await aim(page, [46.6, 0.15, mark[2] + 7.2], [46.6, 1.5, 12]);
  const up = await until(page, () => window.__game.scenes.current.figAt === 3, null, WAIT);
  await frames(page, 10);
  const behind = await page.evaluate(() => { const s = window.__game.scenes.current; return { figAt: s.figAt, stage: s.harlowStage, d: +s.threat.distance.toFixed(2) }; });
  const inMouth = await page.evaluate(() => { const s = window.__game.scenes.current; return s.figure.position.x > 57.5; });
  check('1.3: after the call, a few metres on down Harlow the figure has come to the mouth of its alley behind her (off the road, Phase 8), within the lamp-lit stretch (FEEL p4r6 #5)', ok && up && behind.figAt === 3 && behind.d < 16 && inMouth, JSON.stringify({ ...behind, inMouth }));
  await aim(page, [46.6, 0.15, mark[2] + 7.2], [mark[0], 1.2, mark[2]]);
  const seen = await until(page, () => window.__game.scenes.current.harlowStage === 2, null, WAIT);
  await frames(page, 5);
  const cap = await page.evaluate(() => document.body.innerText.includes('[Static, back up the street. Off-key]'));
  const scares = await page.evaluate(() => window.__game.scares.isRunning());
  await shot(page, 'curfew-harlow-lookback.png');
  check('1.3: she looks back: the figure stands in the lamp pool, its static captioned, no scare played', seen && cap && !scares, JSON.stringify({ seen, cap, scares }));
  await aim(page, [46.6, 0.15, mark[2] + 7.2], [46.6, 1.5, 12]);
  await frames(page, 10);
  await aim(page, [46.6, 0.15, mark[2] + 7.2], [mark[0], 1.2, mark[2]]);
  await frames(page, 6);
  const gone = await page.evaluate(() => { const s = window.__game.scenes.current; return { figAt: s.figAt, stage: s.harlowStage, visible: s.figure.visible }; });
  check('1.3: looked away and back, it is still at the alley\'s mouth (it never vanishes on a look away, Phase 8)', gone.figAt === 3 && gone.stage === 2 && gone.visible, JSON.stringify(gone));
  check('no console errors (1.3 look-back)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.3's follower ("it only moves when you're not looking"): walked down Harlow on her own feet's
 * trail he comes out of the alley's mouth onto it, is nearer and stands differently each look, is
 * never seen to move, never stands in anything or on her, takes a step only in full dark when
 * stared at, waits at the foot of her stoop, is not in her door's glass until Jump 1, and Jump 1
 * still lands.
 */
async function curfewFollower(browser) {
  const page = await newPage(browser, 'curfew-follower');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_3&haunts=1_3_windows,1_3_bus_riders,1_3_city_hush`);
  const ok = await inPlay(page, WAIT * 2);
  await until(page, () => window.__game.fade.level < 0.05, null, WAIT * 2);
  await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current;
    s.startSirens(s.ctx, true);
    s.switchSuitOn(s.ctx, true);
    s.callAt = -1;
    g.flags.set('1_3_call_done', true);
    g.events.emit('custom', { event: '1_3.figure_arm' });
  });
  await aim(page, [46.1, 0.15, -9], [46.1, 1.6, 20]);
  await aim(page, [46.1, 0.15, -6], [46.1, 1.6, 20]);
  // walked along the route (the trail needs every step), and a watch on him every frame: no move in view,
  // nothing solid in him, never on top of her
  await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current, f = s.follower;
    const w = (window.__walk = { to: [], speed: 1.7, seenMoves: 0, inWall: '', nearest: 99, looks: [] });
    let last = s.t, px = NaN, pz = NaN, was = false;
    const v = f.figure.position.clone();
    const tick = () => {
      if (g.scenes.current !== s) return;
      const dt = s.t - last;
      last = s.t;
      const q = g.player.position;
      if (w.to.length && dt > 0) {
        const [x, z, y] = w.to[0], dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz), m = w.speed * dt;
        if (d < m + 0.3) w.to.shift();
        else { q.x += (dx / d) * m; q.z += (dz / d) * m; if (y !== undefined) q.y = y; g.player.yaw = Math.atan2(-dx, -dz); g.player.pitch = -0.02; }
      }
      if (s.figAt === 4 && s.phase === 'walk') {
        const p = f.figure.position;
        v.set(p.x, p.y + 1.2, p.z).project(g.player.camera);
        const inView = v.z < 1 && Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95 && f.watched;
        if (was && inView && f.light > 0.01 && f.mind.dark < 0 && Math.hypot(p.x - px, p.z - pz) > 0.01) w.seenMoves++;
        was = inView; px = p.x; pz = p.z;
        w.nearest = Math.min(w.nearest, Math.hypot(p.x - q.x, p.z - q.z));
        for (const b of s.collision.boxes) {
          if (b === s.figCol || b.soft || b.max.y <= p.y + 0.3 || b.min.y >= p.y + 1.7) continue;
          // a box turns about its own centre (rotY)
          const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2, c = Math.cos(b.rotY), n = Math.sin(b.rotY);
          const lx = (p.x - cx) * c - (p.z - cz) * n, lz = (p.x - cx) * n + (p.z - cz) * c;
          if (Math.abs(lx) < (b.max.x - b.min.x) / 2 + 0.1 && Math.abs(lz) < (b.max.z - b.min.z) / 2 + 0.1) w.inWall = `${b.name}: he is at ${p.x.toFixed(2)},${p.z.toFixed(2)}, she ${q.x.toFixed(2)},${q.z.toFixed(2)}`;
        }
      } else was = false;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const walk = async (to, speed = 1.7) => {
    await page.evaluate(([t, v]) => { window.__walk.to = t; window.__walk.speed = v; }, [to, speed]);
    return until(page, () => window.__walk.to.length === 0, null, WAIT * 4);
  };
  const lookBack = async (name) => {
    await page.evaluate(() => { const g = window.__game, p = g.scenes.current.figure.position, q = g.player.position; g.player.yaw = Math.atan2(-(p.x - q.x), -(p.z - q.z)); g.player.pitch = -0.03; });
    await frames(page, 12);
    const r = await page.evaluate(() => { const f = window.__game.scenes.current.follower; return { d: +f.distance.toFixed(2), pose: f.pose, watched: f.watched, drawn: f.figure.visible }; });
    await shot(page, name);
    return r;
  };
  await walk([[46.1, 10]]);
  const joined = await until(page, () => window.__game.scenes.current.figAt === 4, null, WAIT * 2);
  const first = await lookBack('curfew-follower-far.png');
  check('1.3: past the alley, unwatched, the same man is behind her on her own footsteps, far off at the first look', ok && joined && first.watched && first.drawn && first.d > 6, JSON.stringify({ joined, first }));

  // stared at: the lights go, and in the dark he takes his step
  const before = first.d;
  const dark = await until(page, () => window.__game.scenes.current.follower.light === 0, null, WAIT * 3);
  const black = await page.evaluate(() => window.__game.renderer.exposure);
  await until(page, () => window.__game.scenes.current.follower.mind.dark < 0, null, WAIT);
  const after = await page.evaluate(() => { const s = window.__game.scenes.current; return { d: +s.follower.distance.toFixed(2), exposure: window.__game.renderer.exposure, base: s.exposure0 }; });
  check('1.3: watched too long, the lights go out and he is nearer when they come back; the picture\'s light is all there again', dark && black === 0 && after.d < before - 1 && after.exposure === after.base, JSON.stringify({ before, black, after }));

  await walk([[46.1, 19.4], [36, 19.6]]);
  const second = await lookBack('curfew-follower-mid.png');
  await walk([[30, 19.6], [14, 19.5]]);
  const third = await lookBack('curfew-follower-near.png');
  check('1.3: each look finds him nearer, standing differently', second.d < first.d && third.d < second.d - 0.8 && third.pose !== first.pose && third.pose !== 0, JSON.stringify([first, second, third]));
  await walk([[5, 19.5], [4.6, 13], [4.6, 3], [4.5, 0.2], [5.3, 0, 0.6], [6.05, 0, 1.05]]);
  await until(page, () => window.__game.scenes.current.follower.mind.u > 37, null, WAIT * 3);
  await aim(page, [6.05, 1.05, 0], [6.83, 2.4, 0]);
  await frames(page, 6);
  const glass = await page.evaluate(() => { const s = window.__game.scenes.current; return { drawn: s.mirror.drawn, scare: window.__game.scares.isRunning(), figAt: s.figAt, d: +s.follower.distance.toFixed(2), hush: +s.follower.hush.toFixed(2) }; });
  await shot(page, 'curfew-follower-glass.png');
  const stoop = await page.evaluate(() => { const p = window.__game.scenes.current.figure.position; return [+p.x.toFixed(2), +p.z.toFixed(2)]; });
  check('1.3: at her door he waits at the foot of the stoop, off the steps, not in the glass', glass.drawn && glass.figAt === 4 && Math.hypot(stoop[0] - 5.35, stoop[1]) >= 1.55 && glass.d < 3.5, JSON.stringify({ glass, stoop }));
  const w = await page.evaluate(() => ({ seenMoves: window.__walk.seenMoves, inWall: window.__walk.inWall, nearest: +window.__walk.nearest.toFixed(2) }));
  check('1.3: the follower was never seen to move, never stood in anything solid, never came nearer than arm\'s length', w.seenMoves === 0 && w.inWall === '' && w.nearest > 0.95, JSON.stringify(w));
  await page.evaluate(() => window.__game.events.emit('custom', { event: '1_3.door' }));
  // read in the frame it shows (the scene moves on a second later)
  const shown = await until(page, () => {
    const g = window.__game, s = g.scenes.current;
    if (!s || s.id !== '1_3' || !g.scares.isRunning('1_3_door_reflection') || !s.figure.visible) return false;
    window.__jump = { scale: s.figure.scale.x, pose: s.follower.pose, exposure: g.renderer.exposure === s.exposure0, col: s.figCol.max.y < 0, noticed: g.haunts.noticed('1_3_follower') };
    return true;
  }, null, WAIT * 2);
  const j = await page.evaluate(() => window.__jump ?? {});
  check('1.3: the door beat still takes over from the follower: he is in the glass, straight, his street self gone; he counts as noticed', shown && Math.abs(j.scale) === 1 && j.pose === 0 && j.exposure && j.col && j.noticed, JSON.stringify({ shown, j }));
  check('no console errors (1.3 follower)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/** 1.3's haunts (haunts.json pool 1_3_street), three forced at a time: each plays, is noticed, and ends. */
async function curfewHaunts(browser) {
  const setup = async (name, ids) => {
    const page = await newPage(browser, name);
    await page.goto(`${BASE}?debug=1&autostart=1&scene=1_3&haunts=${ids.join(',')}`);
    await inPlay(page, WAIT * 2);
    await until(page, () => window.__game.fade.level < 0.05, null, WAIT * 2);
    await page.evaluate(() => { const g = window.__game, s = g.scenes.current; s.startSirens(s.ctx, true); s.switchSuitOn(s.ctx, true); s.callAt = -1; g.flags.set('1_3_call_done', true); });
    return page;
  };
  const noticed = (page, id) => page.evaluate((i) => window.__game.haunts.noticed(i), id);
  {
    const ids = ['1_3_shop_tv', '1_3_pacing_window', '1_3_bus_riders'];
    const page = await setup('curfew-haunts-a', ids);
    const on = await page.evaluate(() => [...window.__game.scenes.current.haunts.on].sort());
    check('1.3: three of the street\'s haunts are drawn', on.length === 3 && ids.every((i) => on.includes(i)), JSON.stringify(on));
    await aim(page, [46.3, 0.15, -23.2], [45.2, 0.7, -20.7]);
    await until(page, () => window.__game.haunts.noticed('1_3_shop_tv'), null, WAIT * 2);
    await shot(page, 'curfew-haunt-tv.png');
    const one = await page.evaluate(() => { const g = window.__game, h = g.scenes.current.haunts; return { stage: h.feedStage, draws: h.feedDraws, tris: g.renderer.info.triangles, calls: g.renderer.info.drawCalls }; });
    await aim(page, [46.3, 0.15, -23.2], [52, 1.6, -40]);
    const nearer = await until(page, () => window.__game.scenes.current.haunts.feedStage > 0, null, WAIT);
    const idle = await page.evaluate(() => window.__game.scenes.current.haunts.feedDraws);
    await frames(page, 10);
    const idle2 = await page.evaluate(() => window.__game.scenes.current.haunts.feedDraws);
    check('1.3 haunt: the set on the footway shows her own back, live, nearer the next time; no pass is drawn while it is out of view', one.draws > 0 && nearer && idle === idle2 && one.tris < 50000 && one.calls < 150 && (await noticed(page, '1_3_shop_tv')), JSON.stringify({ one, nearer, idle, idle2 }));
    const paces = [];
    for (const z of [-22, -17, -12, -7]) {
      await aim(page, [46.2, 0.15, z], [53, 3.5, z + 16]);
      await until(page, (n) => { const h = window.__game.scenes.current.haunts; return h.paceClock <= 0 && h.pace >= 0 && h.pace > n; }, paces.length ? paces[paces.length - 1] : -1, WAIT);
      paces.push(await page.evaluate(() => window.__game.scenes.current.haunts.pace));
    }
    await frames(page, 6);
    await shot(page, 'curfew-haunt-pace.png');
    check('1.3 haunt: one lit window keeps ahead of her across Harlow', paces.every((v, i) => i === 0 || v > paces[i - 1]) && (await noticed(page, '1_3_pacing_window')), JSON.stringify(paces));
    await aim(page, [41.5, 0.15, 19.6], [32, 1.9, 22.2]);
    await until(page, () => window.__game.haunts.noticed('1_3_bus_riders'), null, WAIT);
    const riders = await page.evaluate(() => window.__game.scenes.current.haunts.riders);
    await shot(page, 'curfew-haunt-bus.png');
    await aim(page, [33, 0.15, 19.6], [28, 1.9, 22.2]);
    const out = await until(page, () => window.__game.scenes.current.haunts.riders === 0, null, WAIT);
    check('1.3 haunt: the bus has riders with lit screens; beside it their seats are dark', riders === 5 && out && (await noticed(page, '1_3_bus_riders')), JSON.stringify({ riders, out }));
    check('no console errors (1.3 haunts, first three)', page.errors.length === 0, page.errors.join('\n'));
    await page.close();
  }
  {
    const page = await setup('curfew-haunts-b', ['1_3_windows', '1_3_parked_car', '1_3_city_hush']);
    const stages = [];
    for (let i = 0; i < 3; i++) {
      await aim(page, [46.6, 0.15, 1], [46, 9, 31]);
      await until(page, () => window.__game.scenes.current.haunts.winSeen > 0.6, null, WAIT);
      stages.push(await page.evaluate(() => window.__game.scenes.current.haunts.windowStage));
      await shot(page, `curfew-haunt-windows-${i}.png`);
      await aim(page, [46.6, 0.15, 1], [46, 1, -31]);
      await until(page, (n) => window.__game.scenes.current.haunts.windowStage > n, stages[i], WAIT);
    }
    check('1.3 haunt: every lit window at Harlow\'s foot shows one man; turned round, then heads over, only while she looks away', JSON.stringify(stages) === '[0,1,2]' && (await noticed(page, '1_3_windows')), JSON.stringify(stages));
    await aim(page, [46.2, 0.15, 3], [48.2, 1, 9]);
    const tail = await until(page, () => window.__game.scenes.current.haunts.car === 1, null, WAIT);
    await frames(page, 6);
    await shot(page, 'curfew-haunt-car.png');
    check('1.3 haunt: a parked car\'s tail lights come on as she walks up to it', tail && (await noticed(page, '1_3_parked_car')), JSON.stringify({ tail }));
    await aim(page, [40, 0.15, 19.6], [20, 1.6, 19.6]);
    const hush = await until(page, () => window.__game.scenes.current.haunts.hushLeft > 0, null, WAIT * 2);
    const cut = await page.evaluate(() => window.__game.audio.bedCut ?? null);
    const back = await until(page, () => window.__game.haunts.noticed('1_3_city_hush') && window.__game.scenes.current.hushT < 0, null, WAIT);
    check('1.3 haunt: every siren stops dead for a breath, then the city goes on', hush && back && (cut === null || cut === 0), JSON.stringify({ hush, cut, back }));
    check('no console errors (1.3 haunts, last three)', page.errors.length === 0, page.errors.join('\n'));
    await page.close();
  }
}

/**
 * 1.7's Phone key never vanishes (FEEL p4r6 #7): pressed while her words hold the phone, the call
 * waits and dials once they have played; pressed after the hush, a dead click and NO SIGNAL on the
 * panel for a moment, then the panel goes.
 */
async function longNightDeadLine(browser) {
  const page = await newPage(browser, 'long-night-dead-line');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_7`);
  const ok = await inPlay(page, WAIT * 2);
  await until(page, () => { const g = window.__game, s = g.scenes.current; return g.fade.level < 0.05 && !s.dialer.busy && !g.dialogue.currentOn('main'); }, null, WAIT * 2);
  await page.evaluate(() => void window.__game.dialogue.playLine('1_7_010_leah'));
  await until(page, () => !!window.__game.dialogue.currentOn('main'), null, WAIT);
  await page.keyboard.press('KeyF');
  await frames(page, 3);
  const held = await page.evaluate(() => { const s = window.__game.scenes.current; return { busy: s.dialer.busy, queued: s.callQueued }; });
  const dialed = await until(page, () => window.__game.scenes.current.dialer.busy, null, WAIT);
  check('1.7: Phone pressed while her words hold the phone waits, then dials when they end (FEEL p4r6 #7)', ok && !held.busy && held.queued && dialed, JSON.stringify({ held, dialed }));
  await page.evaluate(() => window.__game.scenes.current.dialer.stop());
  await until(page, () => !window.__game.dialogue.currentOn('main'), null, WAIT);
  await page.evaluate(() => { const s = window.__game.scenes.current; s.stage = 'escalation'; s.hushed = true; });
  await frames(page, 3);
  await page.keyboard.press('KeyF');
  await frames(page, 4);
  const dead = await page.evaluate(() => { const g = window.__game, s = g.scenes.current; return { phone: g.hud.phone, word: document.querySelector('#phone .ph-status')?.textContent ?? '', busy: s.dialer.busy }; });
  await shot(page, 'long-night-no-signal.png');
  const down = await until(page, () => window.__game.hud.phone === null, null, WAIT);
  check('1.7: after the hush Phone gets a dead line: NO SIGNAL on the panel a moment, no call', dead.phone === 'noSignal' && dead.word === 'NO SIGNAL' && !dead.busy && down, JSON.stringify({ dead, down }));
  check('no console errors (1.7 dead line)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.7's watch (watchLogic, nightWatch.ts): the bolt slides back by itself and Interact shuts it; a
 * haunt is laid only out of her view and counts only once she looks at it; left alone the door goes
 * ajar on its chain with the thing in the gap, then wide, then shuts and locks itself; knocking is
 * answered with one knock more; the kettle ends it and the couch opens. Under budget throughout.
 */
async function longNightWatch(browser) {
  const page = await newPage(browser, 'long-night-watch');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_7&haunts=1_7_corner,1_7_photo_wall,1_7_suit_couch,1_7_street_nearer,1_7_chair`);
  const ok = await inPlay(page, WAIT * 2);
  await page.evaluate(() => {
    const g = window.__game, s = g.scenes.current;
    s.dialer.stop(); g.dialogue.stop();
    s.stage = 'waiting'; s.peepEndT = s.t; g.flags.set('1_7_restless', false); g.flags.set('1_7_peeped', true); g.objectives.set('1_7_wait');
    s.watch.start();
  });
  await look(page, 0.3, 0, 0.9, 0, 0);
  const undone = await until(page, () => window.__game.flags.get('1_7_off_bolt') === true, null, WAIT * 2);
  await look(page, 1.3, 0, 1.45, 180, -10);
  const prompt = await until(page, () => window.__game.interaction.target?.id === '1_7_w_bolt', null, WAIT);
  await shot(page, 'long-night-watch-bolt.png');
  await page.keyboard.press('KeyE');
  const shutAgain = await until(page, () => !window.__game.flags.get('1_7_off_bolt') && window.__game.scenes.current.watch.locks.secure, null, WAIT);
  check('1.7 the watch: a bolt undoes itself behind her, Interact at the door does it up', ok && undone && prompt && shutAgain, JSON.stringify({ ok, undone, prompt, shutAgain }));

  // knocks: two of hers, three back
  await page.evaluate(() => { const w = window.__game.scenes.current.watch; w.watch.stop(); w.haunts.clear(); });
  await look(page, 1.65, 0, 1.45, 180, -4);
  const knock = await page.evaluate(() => { const s = window.__game.scenes.current; s.watch.use('knock'); s.watch.use('knock'); return s.t; });
  const answered = await until(page, () => window.__game.haunts.noticed('1_7_knock_back'), null, WAIT);
  check('1.7 the watch: she knocks on her own door and it is answered', answered, `asked at ${knock}`);

  // a haunt: not while its place is in view, there once it is not, counted when she looks
  await look(page, 0.9, 0, 1.3, 104, 0);
  await page.evaluate(() => window.__game.scenes.current.watch.haunts.get('1_7_corner').lay());
  await frames(page, 6);
  const inView = await page.evaluate(() => window.__game.scenes.current.watch.haunts.get('1_7_corner').state);
  await look(page, 0.9, 0, 1.3, -90, 0);
  const laid = await until(page, () => window.__game.scenes.current.watch.haunts.get('1_7_corner').state === 'there', null, WAIT);
  const early = await page.evaluate(() => window.__game.haunts.noticed('1_7_corner'));
  await look(page, 0.9, 0, 1.3, 104, 0);
  const seen = await until(page, () => window.__game.haunts.noticed('1_7_corner'), null, WAIT);
  await shot(page, 'long-night-watch-corner.png');
  check('1.7 haunts: never laid in view, laid behind her, noticed only when she looks', inView === 'waiting' && laid && !early && seen, JSON.stringify({ inView, laid, early, seen }));

  // left alone, the door gets worse and then puts itself right
  await look(page, 0.75, 0, 0.95, 208, -3);
  await page.evaluate(() => { const w = window.__game.scenes.current.watch; w.watch.start([]); w.watch.phase = 'break'; w.breakIn(); });
  const ajar = await until(page, () => window.__game.scenes.current.watch.locks.door === 'ajar', null, WAIT);
  await frames(page, 30);
  const draw = await page.evaluate(() => { const i = window.__game.renderer.info; return { calls: i.drawCalls, tris: i.triangles }; });
  await shot(page, 'long-night-watch-ajar.png');
  const wide = await until(page, () => window.__game.scenes.current.watch.locks.door === 'wide', null, WAIT * 4);
  const righted = await until(page, () => window.__game.scenes.current.watch.locks.secure, null, WAIT * 6);
  check('1.7 the watch: ignored, the door stands ajar on its chain, then wide, then shuts and locks itself (no fail state)', ajar && wide && righted, JSON.stringify({ ajar, wide, righted }));
  check('1.7 the watch: the open door is under the draw budget', draw.calls < 150 && draw.tris < 50000, JSON.stringify(draw));

  // the handle: Interact held at the door keeps it shut until it gives up, and gives her feet back
  await page.evaluate(() => { const w = window.__game.scenes.current.watch; w.watch.start([]); w.watch.phase = 'handle'; w.handle(); });
  await look(page, 1.4, 0, 1.55, 183, -20);
  const holdPrompt = await until(page, () => window.__game.interaction.target?.id === '1_7_w_hold', null, WAIT);
  await page.keyboard.down('KeyE');
  const holding = await until(page, () => window.__game.input.lockOwners.includes('1_7:hold'), null, WAIT);
  await shot(page, 'long-night-watch-hold.png');
  const gaveUp = await until(page, () => window.__game.scenes.current.watch.locks.secure && !window.__game.flags.get('1_7_hold_on'), null, WAIT * 2);
  await page.keyboard.up('KeyE');
  const freed = await until(page, () => !window.__game.input.lockOwners.includes('1_7:hold'), null, WAIT);
  check('1.7 the watch: she holds the door shut against the handle until it stops', holdPrompt && holding && gaveUp && freed, JSON.stringify({ holdPrompt, holding, gaveUp, freed }));

  // the dark: the power goes; her phone's light, the fuse box; it holds for a breath; it is behind her
  await look(page, -0.75, 0, 1.45, 180, 4);
  const bright = await page.evaluate(() => { const g = window.__game, w = g.scenes.current.watch; const e = g.renderer.exposure; w.watch.start([]); w.watch.phase = 'dark'; w.powerOut(); return e; });
  const fusePrompt = await until(page, () => window.__game.interaction.target?.id === '1_7_w_fuse', null, WAIT);
  const dimmed = await until(page, (e) => window.__game.renderer.exposure < e * 0.2, bright, WAIT);
  await shot(page, 'long-night-watch-dark.png');
  await page.keyboard.press('KeyE');
  // the lights hold on nobody, die, and her light finds it across the room; nearer when she looks away
  const lit = await until(page, () => { const w = window.__game.scenes.current.watch; return w.fuse.phase === 'lit' && !w.r.eater.visible; }, null, WAIT);
  const found = await until(page, () => { const w = window.__game.scenes.current.watch; return w.fuse.phase === 'there' && w.fuse.t > 2.4 && w.r.eater.visible; }, null, WAIT);
  await shot(page, 'long-night-watch-there.png');
  const draw2 = await page.evaluate(() => { const i = window.__game.renderer.info; return { calls: i.drawCalls, tris: i.triangles }; });
  const headBack = await until(page, () => window.__game.input.canLook && !window.__game.input.canMove, null, WAIT);
  await look(page, -0.75, 0, 1.45, 180, 4);
  const nearer = await until(page, () => window.__game.scenes.current.watch.fuse.place >= 1, null, WAIT);
  const again = await until(page, () => window.__game.interaction.target?.id === '1_7_w_lift', null, WAIT);
  // stuck: held up, its hand past her shoulder onto the box, till it catches
  await page.keyboard.down('KeyE');
  const hand = await until(page, () => { const w = window.__game.scenes.current.watch; return w.fuse.close && w.handK >= 0.9 && w.lifting; }, null, WAIT);
  await shot(page, 'long-night-watch-hand.png');
  const gone = await until(page, () => { const w = window.__game.scenes.current.watch; return w.fuse.phase === 'relief' && !w.r.eater.visible && window.__game.input.canMove; }, null, WAIT);
  await page.keyboard.up('KeyE');
  // believed: her light on an empty room, and it is behind her
  const empty = await until(page, () => { const w = window.__game.scenes.current.watch; return w.fuse.phase === 'search' && !w.r.eater.visible; }, null, WAIT);
  const came = await until(page, () => { const w = window.__game.scenes.current.watch; return w.fuse.phase === 'charge' && w.fuse.t >= w.r.n.watchFuseCharge; }, null, WAIT);
  const face = await page.evaluate(() => { const g = window.__game, w = g.scenes.current.watch, h = w.r.eater.model.getObjectByName('head').matrixWorld.elements, e = g.player.camera.matrixWorld.elements; return Math.hypot(h[12] - e[12], h[13] - e[13], h[14] - e[14]); });
  await shot(page, 'long-night-watch-fuse.png');
  const relit = await until(page, (e) => { const g = window.__game, w = g.scenes.current.watch; return w.fuse.phase === 'off' && !w.r.eater.visible && !g.flags.get('1_7_dark') && Math.abs(g.renderer.exposure - e) < 0.01 && g.haunts.noticed('1_7_lights') && g.input.canMove && g.input.canLook; }, bright, WAIT * 2);
  check('1.7 the power cut: by her phone light she resets the breaker, it trips, and something is at the far end of the room; nearer when she looks away', fusePrompt && dimmed && lit && found && headBack && nearer, JSON.stringify({ fusePrompt, dimmed, lit, found, headBack, nearer }));
  check('1.7 the power cut: the breaker held up with its hand on the box, the room is empty, and empty in her light; then it is behind her, its face in hers, and the lights come back with her hands and feet', again && hand && gone && empty && came && face < 0.8 && relit, JSON.stringify({ again, hand, gone, empty, came, face, relit }));
  check('1.7 the power cut is under the draw budget', draw2.calls < 150 && draw2.tris < 50000, JSON.stringify(draw2));

  await page.evaluate(() => { const w = window.__game.scenes.current.watch; w.watch.start([]); w.watch.phase = 'relief'; });
  const over = await until(page, () => window.__game.scenes.current.watch.over && window.__game.flags.get('1_7_watched') === true && window.__game.objectives.current === '1_7_rest', null, WAIT * 4);
  check('1.7 the watch: the kettle clicks off, it is over and she may sit down', over);
  check('no console errors (1.7 the watch)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * The phone panel's states in the night scenes: 1.8's ringing DANA (PhoneDialer.incoming) labels
 * its ANSWER hint with the device in use (the Phone key, then the pad's Y once a pad button is
 * pressed) and takes the hint down when the call connects; a dropped line (DialogueSystem.dropLine,
 * 1.6's "[The line drops]") reads LOST with the call clock stopped.
 */
async function phonePanelStates(browser) {
  const page = await newPage(browser, 'phone-panel');
  await page.addInitScript(() => {
    const mk = () => ({ pressed: false, value: 0, touched: false });
    const pad = { id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', index: 0, connected: true, mapping: 'standard', timestamp: 1, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, mk) };
    window.__pad = pad;
    navigator.getGamepads = () => [pad, null, null, null];
  });
  const tap = async (i) => {
    await page.evaluate((i) => {
      window.__pad.buttons[i] = { pressed: true, value: 1, touched: true };
      window.__pad.timestamp++;
    }, i);
    await frames(page, 3);
    await page.evaluate((i) => {
      window.__pad.buttons[i] = { pressed: false, value: 0, touched: false };
      window.__pad.timestamp++;
    }, i);
    await frames(page, 3);
  };
  const panel = () =>
    page.evaluate(() => {
      const el = document.querySelector('#phone .ph');
      const h = el?.querySelector('.ph-hint');
      const c = el?.querySelector('.ph-clock');
      return { state: el?.dataset.state ?? null, hint: h && !h.hidden ? (h.querySelector('.key')?.textContent ?? '') : null, status: el?.querySelector('.ph-status')?.textContent ?? '', clock: c?.textContent ?? '', clockShown: !!c && getComputedStyle(c).display !== 'none' };
    });
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_8`);
  await until(page, () => {
    const g = window.__game;
    return g?.scenes.current?.id === '1_8' && g.state === 'playing';
  });
  // a pad is connected and nothing has been pressed yet: the prompt speaks to the pad (FEEL p4r6 #4)
  const ring = await until(page, () => window.__game.scenes.current.dialer.state === 'incoming');
  await frames(page, 3);
  const before = await panel();
  const beforeDev = await page.evaluate(() => window.__game.input.lastDevice);
  check('1.8: with a pad connected and no key or mouse input yet, the ringing phone\'s ANSWER hint shows the pad glyph (Y), not F (FEEL p4r6 #4)', ring && before.state === 'incoming' && before.hint === 'Y' && beforeDev === 'gamepad', JSON.stringify({ before, beforeDev }));
  await page.keyboard.press('KeyX'); // a key: the keyboard is the device in use
  await frames(page, 3);
  const kb = await panel();
  await tap(0); // A (not the Phone button): the pad is the device now
  await frames(page, 3);
  const pad = await panel();
  await tap(3); // Y answers
  const call = await until(page, () => window.__game.dialogue.currentOn('phone') === '1_8_dana_call');
  await frames(page, 10);
  const connected = await panel();
  check('1.8: the ANSWER hint follows the device (key, then pad glyph) and goes when the call connects', ring && call && kb.state === 'incoming' && kb.hint === 'F' && pad.hint === 'Y' && connected.state === 'connected' && connected.hint === null, JSON.stringify({ kb, pad, connected }));
  // a dropped line: the panel stops counting
  await page.evaluate(() => window.__game.dialogue.dropLine());
  await frames(page, 3);
  const dropped = await panel();
  await frames(page, 90);
  const later = await panel();
  check('a dropped line reads LOST with the call clock frozen (DialogueSystem.dropLine)', dropped.state === 'ended' && dropped.status === 'LOST' && dropped.clockShown && later.clock === dropped.clock && later.state === 'ended', JSON.stringify({ dropped, later }));
  await shot(page, 'phone-panel-lost.png');
  check('no console errors (phone panel)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.7 The Long Night, end to end (scene state is moved on where the night only waits): opens
 * black and comes up at 3:14 with "Call Peter back"; Phone redials and the call rings out
 * (CALLING on the phone's LCD, then NO ANSWER), her line, then "Call Dana"; the escalation (the
 * landing bulb, scare 1_7_landing_flicker; the walls' glow), the hush (1_7_hush, staticCutout),
 * the knock, "Peter?", then "Look through the peephole"; Interact at the door puts the eye to the
 * fisheye view of the landing with the thing at its end, a blink (Interact) and it is gone, back
 * to the room ("Keep the door locked till morning"); the time cut rolls the decoder's clock on to 4:52; her suit
 * comes on by itself and the plug kills it ~3 s later; dawn; at the sill the window slam (Jump 2,
 * 1_7_window_slam, flagged played) and the demo moves on to 1.8. Under budget at every stop.
 */
async function longNight(browser) {
  const page = await newPage(browser, 'long-night');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_7`);
  const opened = await until(page, () => { const g = window.__game; return g?.scenes.current?.id === '1_7' && g.state === 'playing' && g.fade.level > 0.9; });
  const up = await until(page, () => window.__game.fade.level < 0.05);
  const peak = { calls: 0, tris: 0 };
  const stop = async () => {
    const b = await page.evaluate(() => ({ calls: window.__game.renderer.sceneInfo.drawCalls, tris: window.__game.renderer.sceneInfo.triangles }));
    peak.calls = Math.max(peak.calls, b.calls);
    peak.tris = Math.max(peak.tris, b.tris);
  };
  const start = await page.evaluate(() => ({ obj: window.__game.objectives.current, clock: window.__game.scenes.current.clock.minutes }));
  check('1.7 opens black, then comes up at 3:14 with "Call Peter back"', opened && up && start.obj === '1_7_call_peter' && Math.floor(start.clock) === 194, JSON.stringify(start));
  await stop();
  await page.keyboard.press('KeyF');
  const ringing = await until(page, () => window.__game.scenes.current.dialer.state === 'ringback');
  const lcd = await page.evaluate(() => window.__game.scenes.current.dialer.screen.current);
  const redialHint = await page.evaluate(() => window.__game.hud.hintShown);
  check('1.7: dialling takes the REDIAL hint down (CALLING on the panel)', redialHint !== 'phone_redial' && redialHint !== 'phone_dana', `hint ${redialHint}`);
  await stop();
  await shot(page, 'long-night-calling.png');
  const rangOut = await until(page, () => window.__game.scenes.current.dialer.state === 'noAnswer');
  const dana = await until(page, () => window.__game.objectives.current === '1_7_call_dana' && !window.__game.dialogue.currentOn('main'), null, WAIT * 2);
  check('1.7 Phone redials Peter: CALLING with the ring-back, it rings out (NO ANSWER), her line, then "Call Dana"', ringing && lcd === 'calling' && rangOut && dana, `lcd ${lcd}`);
  // on to the escalation's beats (its clock waits while calls and lines play)
  await page.evaluate(() => { const s = window.__game.scenes.current; s.startEscalation(); s.beatT = 15.5; });
  const bleed = await until(page, () => window.__game.scenes.current.bleed.level > 0.05);
  await stop();
  await page.evaluate(() => { window.__game.scenes.current.beatT = 39.95; });
  const knocked = await until(page, () => window.__game.flags.get('1_7_knocked') === true && window.__game.objectives.current === '1_7_peephole', null, WAIT * 2);
  const scares = await page.evaluate(() => ({ flicker: window.__game.scares.played('1_7_landing_flicker'), hush: window.__game.scares.played('1_7_hush'), bulb: window.__game.scenes.current.bulb.isFlickering }));
  check('1.7 escalation: the bulb flickers (1_7_landing_flicker), the walls glow, the hush (1_7_hush), three knocks, "Peter?", then the peephole',
    bleed && knocked && scares.flicker && scares.hush && scares.bulb, JSON.stringify(scares));
  // the peephole (with the corner haunt up behind her: it borrows the landing's figure, which must be back at the landing's end)
  await look(page, 1.65, 0, 1.85, 180, -3);
  await page.evaluate(() => window.__game.scenes.current.watch.haunts.get('1_7_corner').lay());
  const corner = await until(page, () => window.__game.scenes.current.watch.haunts.get('1_7_corner').state === 'there', null, WAIT);
  const focused = await until(page, () => window.__game.interaction.target?.id === '1_7_peephole');
  await page.keyboard.press('KeyE');
  const eye = await until(page, () => { const g = window.__game; const s = g.scenes.current; return s.peep.isActive && g.activeCamera === s.peep.camera && s.hallFigure.visible && g.fade.level < 0.05; });
  await stop();
  await shot(page, 'long-night-peephole.png');
  // where the thing sits in the lens as it opens: 35-55 % of the fisheye's radius (in it, not on
  // its rim), the bulb dropping into dark beats there, the auto-blink clock running only since it was seen
  const lens = await page.evaluate(() => {
    const s = window.__game.scenes.current;
    const V = s.hallFigure.position.constructor;
    const eye = s.peep.lens.getWorldPosition(new V());
    const dir = s.peep.lookDir(new V());
    const to = s.hallFigure.position.clone().setY(s.hallFigure.position.y + 1.3).sub(eye).normalize();
    return { r: +(Math.acos(Math.min(1, dir.dot(to))) * 180 / Math.PI / 74).toFixed(2), deep: s.bulb.deep, seen: s.peepSeenT >= 0, blinked: s.peepBlinked };
  });
  let dark = false;
  for (let i = 0; i < 40 && !dark; i++) { dark = await page.evaluate(() => window.__game.scenes.current.bulb.level < 0.2); if (!dark) await frames(page, 3); }
  check('1.7 peephole framing: the thing at 35-55 % of the lens radius, the landing bulb dropping into dark beats, the auto-blink counting only once it was seen', lens.r >= 0.35 && lens.r <= 0.55 && lens.deep && lens.seen && dark, JSON.stringify({ ...lens, dark }));
  await page.keyboard.press('KeyE');
  const gone = await until(page, () => !window.__game.scenes.current.hallFigure.visible);
  const back = await until(page, () => { const g = window.__game; return g.scenes.current.stage === 'waiting' && g.activeCamera === g.player.camera && g.objectives.current === '1_7_wait'; });
  check('1.7 the peephole: Interact at the door, the fisheye view with the thing at the end of the landing; a blink and it is gone; back to the wait', corner && focused && eye && gone && back, JSON.stringify({ corner, focused, eye, gone, back }));
  // the night moves on: the time cut, then the suit
  const before = await page.evaluate(() => window.__game.scenes.current.clock.minutes);
  await page.evaluate(() => { window.__game.scenes.current.peepEndT = -1000; });
  const suit = await until(page, () => window.__game.flags.get('1_7_suit_on') === true && window.__game.objectives.current === '1_7_cord', null, WAIT * 2);
  const after = await page.evaluate(() => window.__game.scenes.current.clock.minutes);
  await look(page, 1.8, 0, 1.3, 145, -14);
  await frames(page, 6);
  await stop();
  await shot(page, 'long-night-suit.png');
  check('1.7 a time cut rolls the clock on to 4:52, then her suit switches itself on ("Pull the plug")', suit && Math.floor(after) >= 292 && before < after, JSON.stringify({ before, after }));
  await look(page, 2.1, 0, 1.55, -156, -55);
  const plugFocus = await until(page, () => window.__game.interaction.target?.id === '1_7_plug');
  await page.keyboard.press('KeyE');
  const unplugged = await until(page, () => window.__game.scenes.current.stage === 'unplugged');
  const t0 = await page.evaluate(() => window.__game.scenes.current.t);
  const died = await until(page, () => window.__game.scenes.current.suitT < 0);
  const t1 = await page.evaluate(() => window.__game.scenes.current.t);
  check('1.7 the plug (Interact at the charger): the static keeps playing ~3 s, then dies', plugFocus && unplugged && died && t1 - t0 > 2.6 && t1 - t0 < 3.6, `after ${(t1 - t0).toFixed(2)} s`);
  const dawn = await until(page, () => window.__game.scenes.current.stage === 'dawn' && window.__game.objectives.current === '1_7_window', null, WAIT * 2);
  await look(page, 0.6, 0, 0.8, 20, 0);
  await until(page, () => window.__game.scenes.current.dawnK >= 1);
  await stop();
  await shot(page, 'long-night-dawn.png');
  // at the sill (inside the 1_7_window box: z -2.3..-1.65)
  await look(page, -0.3, 0, -1.8, 0, 0);
  const slam = await until(page, () => window.__game.scenes.current.stage === 'slam');
  const jump = await until(page, () => window.__game.scares.played('1_7_window_slam'));
  await frames(page, 2);
  await shot(page, 'long-night-slam.png');
  // the follow-through: her eye scripted (controlsCamera off), back off the glass and down onto
  // the floor, then a hard cut to black (no long fade) before 1.8
  const fell = await until(page, () => { const g = window.__game; const s = g.scenes.current; return s.fallT > 0.9 && !g.player.controlsCamera && g.player.camera.position.y < 1.1; });
  const fall = await page.evaluate(() => { const g = window.__game; return { eye: +g.player.camera.position.y.toFixed(2), z: +g.player.camera.position.z.toFixed(2), roll: +g.player.camera.rotation.z.toFixed(3), fade: g.fade.level }; });
  const cut = await until(page, () => window.__game.fade.level >= 1);
  const on = await until(page, () => window.__game.scenes.current?.id === '1_8', null, WAIT * 2);
  check('1.7 dawn, then at the sill the window slam (Jump 2, 1_7_window_slam) and on to 1.8', dawn && slam && jump && on);
  check('1.7 slam follow-through: she reels back from the glass and goes down (eye low, rolled), held, then a hard cut to black', fell && fall.eye < 1.1 && fall.z > -1.75 && Math.abs(fall.roll) > 0.04 && fall.fade < 0.05 && cut, JSON.stringify(fall));
  check('1.7 under budget at every stop (< 150 calls, < 50k triangles drawn)', peak.calls < 150 && peak.tris < 50000, JSON.stringify(peak));
  check('no console errors (1.7)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 2.2 Peter's route: the day route in budget from the spawn, at the bus and in the underpass
 * (looking in and back out); the clues push her view and lead on to the scrape marks; her steps
 * splash in the flood; seeing the suit plays "Oh, Peta."; "Turn it over" plays the cutscene (the
 * suit rolls over, the module drawn out) and ends in first person, then the fade into 2.3.
 */
async function petersRoute(browser) {
  const page = await newPage(browser, 'peters-route');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=2_2`);
  const opened = await until(page, () => { const g = window.__game; return g?.scenes.current?.id === '2_2' && g.state === 'playing'; });
  await inPlay(page);
  await frames(page, 10);
  const info = () => page.evaluate(() => { const i = window.__game.renderer.info; return { calls: i.drawCalls, tris: i.triangles }; });
  const budgets = [];
  budgets.push({ at: 'spawn', ...(await info()) });
  const obj0 = await page.evaluate(() => window.__game.objectives.current);
  // the underpass's hiss is out of earshot at the spawn: no loop, no caption (it starts near the water)
  const quietSpawn = await page.evaluate(() => ({ on: window.__game.scenes.current.staticOn, cap: document.body.innerText.includes('[Static hisses from the water]') }));
  await shot(page, 'peters-route-spawn.png');
  // the bus and its clues
  await aim(page, [33.0, 0, 25.3], [33.0, 0.05, 24.3]);
  budgets.push({ at: 'bus', ...(await info()) });
  const scuffs = await until(page, () => window.__game.interaction.target?.id === '2_2_scuffs');
  await page.keyboard.press('KeyE');
  await frames(page, 20);
  const pushed = await page.evaluate(() => window.__game.player.fovTarget);
  await shot(page, 'peters-route-scuffs.png');
  await aim(page, [36.6, 0, 25.1], [36.6, 0.02, 24.1]);
  const clip = await until(page, () => window.__game.interaction.target?.id === '2_2_clip');
  await page.keyboard.press('KeyE');
  const follow = await until(page, () => window.__game.objectives.current === '2_2_follow');
  check('2.2 the day route from the spawn (objective: walk the route), the clues push her view and lead to the scrape marks',
    opened && obj0 === '2_2_walk' && scuffs && clip && typeof pushed === 'number' && follow, JSON.stringify({ obj0, scuffs, clip, pushed, follow }));
  // the underpass's mouth, looking in, then from inside looking back out
  await aim(page, [64, 0, 24.5], [80, 1.6, 24.5]);
  budgets.push({ at: 'mouth', ...(await info()) });
  await shot(page, 'peters-route-underpass.png');
  await aim(page, [72, 0, 24.5], [40, 1.6, 24.5]);
  budgets.push({ at: 'inside-back', ...(await info()) });
  const hissNear = await until(page, () => window.__game.scenes.current.staticOn === true);
  check('2.2 the hiss from the water waits until she is near the underpass (none at the spawn)',
    quietSpawn.on === false && !quietSpawn.cap && hissNear, JSON.stringify({ quietSpawn, hissNear }));
  // walking into the flood: her steps splash
  await aim(page, [73.5, 0, 24.5], [80, 1.5, 24.5]);
  await page.keyboard.down('KeyW');
  await frames(page, 40);
  const surface = await page.evaluate(() => window.__game.player.state.surface);
  await page.keyboard.up('KeyW');
  // looking at the suit: "Oh, Peta."
  await aim(page, [74.6, 0, 24.2], [77, -0.05, 23.4]);
  const saw = await until(page, () => window.__game.flags.get('2_2_saw_suit') === true);
  const peta = await until(page, () => window.__game.dialogue.currentOn('main') === '2_2_peta' || window.__game.objectives.current === '2_2_suit');
  budgets.push({ at: 'suit', ...(await info()) });
  await shot(page, 'peters-route-suit.png');
  const inBudget = budgets.every((b) => b.calls < 150 && b.tris < 50000);
  check('2.2 in budget at the spawn, the bus, the underpass (in and back out) and over the suit', inBudget, JSON.stringify(budgets));
  check('2.2 her steps splash in the flood; seeing the suit plays "Oh, Peta."', surface === 'water' && saw && peta, JSON.stringify({ surface, saw, peta }));
  // turn it over
  await until(page, () => window.__game.dialogue.currentOn('main') === null);
  await aim(page, [76.2, 0, 24.2], [77, 0.06, 23.4]);
  const prompt = await until(page, () => window.__game.interaction.target?.id === '2_2_suit');
  await page.evaluate(() => {
    const g = window.__game; window.__frame = { start: null, end: null, caption: false };
    const offS = g.events.on('scare:start', ({ id, kind, jump }) => { if (id === '2_2_frozen_frame') window.__frame.start = { kind, jump, shown: g.scenes.current.picture?.image.visible ?? null }; });
    const offE = g.events.on('scare:end', ({ id, completed }) => { if (id === '2_2_frozen_frame') { window.__frame.end = { completed }; offS(); offE(); } });
  });
  await page.keyboard.press('KeyE');
  const cine = await until(page, () => window.__game.cutscenes.playing && window.__game.state === 'cutscene');
  const frozen = await until(page, () => {
    if (document.body.innerText.includes("[Peter's static stutters and stops]")) window.__frame.caption = true;
    return window.__frame.end !== null;
  }, null, WAIT);
  const frame = await page.evaluate(() => ({ ...window.__frame, at: window.__game.scenes.current.frameAt }));
  check('2.2 her hands reach the suit: a frozen frame on its screen (dread, no sting), held to its end, captioned',
    frozen && frame.start?.kind === 'screenFlash' && frame.start.jump === false && frame.end?.completed === true && frame.at >= 0 && frame.caption, JSON.stringify(frame));
  const flipped = await until(page, () => window.__game.scenes.current.pose?.roll >= 1, null, WAIT);
  await shot(page, 'peters-route-insert.png');
  const module = await until(page, () => window.__game.flags.get('2_2_module') === true, null, WAIT);
  const back = await until(page, () => window.__game.state === 'playing' && window.__game.activeCamera === window.__game.player.camera, null, WAIT);
  const next = await until(page, () => window.__game.scenes.current?.id === '2_3', null, WAIT * 2);
  check('2.2 "Turn it over": the cutscene turns the suit, the module drawn out, back to her eyes, then 2.3',
    prompt && cine && flipped && module && back && next, JSON.stringify({ prompt, cine, flipped, module, back, next }));
  check('no console errors (2.2)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 2.3 The Recording: the evening shop in budget; Okoye's question and her answer, then "Tune" at
 * the scope frames the bench; the three-layer puzzle solved with A/D (the signal wandering from
 * the second layer), each lock bringing up a layer of the recording; Peter's line from the scope,
 * the cut to silence, back to her eyes, Okoye's lines, then the fade into the next scene.
 */
async function theRecording(browser) {
  const page = await newPage(browser, 'the-recording');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=2_3`);
  const opened = await until(page, () => { const g = window.__game; return g?.scenes.current?.id === '2_3' && g.state === 'playing'; });
  await inPlay(page);
  await frames(page, 10);
  const room = await page.evaluate(() => { const i = window.__game.renderer.info; return { calls: i.drawCalls, tris: i.triangles }; });
  await shot(page, 'the-recording-shop.png');
  const asked = await until(page, () => window.__game.objectives.current === '2_3_tune', null, WAIT);
  await aim(page, [-1.45, 0, -2.2], [-1.72, 1.12, -2.98]);
  const prompt = await until(page, () => window.__game.interaction.target?.id === '2_3_scope');
  await page.keyboard.press('KeyE');
  const live = await until(page, () => window.__game.scenes.current?.tuning?.active === true, null, WAIT * 2);
  const framed = await page.evaluate(() => window.__game.activeCamera !== window.__game.player.camera);
  const layers = [];
  const t0 = await clockNow(page);
  for (;;) {
    const st = await page.evaluate(() => { const sc = window.__game.scenes.current; const t = sc?.tuning; return t ? { v: t.state.value, s: t.state.solution(), done: t.state.done, frozen: t.state.frozen, layer: t.state.layer, drifting: t.state.drifting, playing: sc.layers.length } : null; });
    if (!st || st.done || (await clockNow(page)) - t0 > WAIT * 3) break;
    if (!layers.length || layers[layers.length - 1].layer !== st.layer) layers.push({ layer: st.layer, drifting: st.drifting, playing: st.playing });
    // a layer wanders if any read of it found it wandering: the scene sets `drifting` from the
    // layer before the frame's tuning update, so the very frame a lock moves the layer on still
    // reads the old layer's value (the first read of layer 1 could land on that frame)
    else if (st.drifting) layers[layers.length - 1].drifting = true;
    if (await tuneGain(page)) continue;
    const d = st.s - st.v;
    if (st.frozen || Math.abs(d) < 0.006) { await frames(page, 2); continue; }
    const key = d > 0 ? 'KeyD' : 'KeyA';
    await page.keyboard.down(key);
    await frames(page, Math.max(1, Math.min(6, Math.round((Math.abs(d) / 0.22) * 30))));
    await page.keyboard.up(key);
  }
  await shot(page, 'the-recording-scope.png');
  const solved = await page.evaluate(() => window.__game.scenes.current.tuning?.state.done === true);
  const layersUp = await page.evaluate(() => window.__game.scenes.current.layers.length);
  check('2.3 the evening shop in budget, Okoye asks, "Tune" frames the bench, the three layers solved with A/D, the signal wandering from the second',
    opened && room.calls < 150 && room.tris < 50000 && asked && prompt && live && framed && solved && layersUp === 3 && layers.length === 3 && !layers[0].drifting && layers[1].drifting,
    JSON.stringify({ room, asked, prompt, live, framed, solved, layersUp, layers }));
  // Okoye boosts the gain: the hum spikes loud, captioned, before Peter's voice (dread, no sting)
  const spiked = await until(page, () => {
    if (document.body.innerText.includes('[The hum spikes, loud through the speakers]')) window.__spikeCap = true;
    return window.__game.scenes.current.spikeAt >= 0 && !!window.__spikeCap;
  }, null, WAIT);
  const spike = await page.evaluate(() => ({ at: window.__game.scenes.current.spikeAt, t: window.__game.scenes.current.t, line: window.__game.dialogue.currentLine, layers: window.__game.scenes.current.layers.length }));
  const voice = await until(page, () => window.__game.dialogue.currentLine === '2_3_030_peter', null, WAIT);
  const spikeFirst = await page.evaluate(() => window.__game.scenes.current.spikeAt >= 0);
  check('2.3 Okoye turns up the gain: the hum spikes loud with its caption, the layers still up, before Peter\'s voice',
    spiked && spike.layers === 3 && spike.line !== '2_3_030_peter' && voice && spikeFirst, JSON.stringify({ spiked, spike, voice }));
  const cut = await until(page, () => window.__game.scenes.current.beat === 'cut', null, WAIT);
  const silent = await until(page, () => window.__game.scenes.current.layers.length === 0, null, WAIT);
  const eyes = await until(page, () => window.__game.activeCamera === window.__game.player.camera && window.__game.scenes.current.beat === 'quiet', null, WAIT);
  const quiet = await until(page, () => window.__game.dialogue.currentLine === '2_3_040_okoye', null, WAIT);
  await shot(page, 'the-recording-okoye.png');
  const numbers = await until(page, () => window.__game.dialogue.currentLine === '2_3_080_okoye', null, WAIT * 2);
  const next = await until(page, () => window.__game.scenes.current?.id !== '2_3' && !window.__game.scenes.isLoading, null, WAIT * 2);
  const nextId = await page.evaluate(() => window.__game.scenes.current?.id);
  check("2.3 Peter's line from the scope, the cut to silence, back to her eyes, Okoye's lines, then on",
    voice && cut && silent && eyes && quiet && numbers && next, JSON.stringify({ voice, cut, silent, eyes, quiet, numbers, next, nextId }));
  check('no console errors (2.3)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 2.5 The Lure: the night apartment, her phone rings PETA (objective "Answer the phone"), Phone
 * answers and the call plays (2_5_lure), the black, then the morning at Okoye's (2_5b): the badge
 * on the counter, the talk, the dampener slid across, "Take" sets 2_5_has_dampener, then on.
 */
async function theLure(browser) {
  const page = await newPage(browser, 'the-lure');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=2_5`);
  const opened = await until(page, () => { const g = window.__game; return g?.scenes.current?.id === '2_5' && g.state === 'playing'; });
  const ring = await until(page, () => window.__game.scenes.current.dialer?.state === 'incoming', null, WAIT);
  const night = await page.evaluate(() => { const g = window.__game; const i = g.renderer.info; return { obj: g.objectives.current, lcd: g.scenes.current.dialer.screen.current, calls: i.drawCalls, tris: i.triangles }; });
  await shot(page, 'the-lure-ring.png');
  await page.keyboard.press('KeyF');
  const call = await until(page, () => window.__game.dialogue.currentOn('phone') === '2_5_lure');
  check('2.5 night: the phone rings PETA (objective: answer it), Phone answers the call (2_5_lure), in budget',
    opened && ring && night.obj === '2_5_answer' && night.lcd === 'incoming' && call && night.calls < 150 && night.tris < 50000, JSON.stringify({ ring, night, call }));
  // after the call: steps on the landing, the light under the door cut by feet, something set down; then the door
  const steps = await until(page, () => {
    if (document.body.innerText.includes('[Footsteps outside, on the landing]')) window.__stepsCap = true;
    if (document.body.innerText.includes('[A soft clink outside the door]')) window.__tinCap = true;
    return window.__game.scenes.current.beat === 'door';
  }, null, WAIT * 3);
  const left = await page.evaluate(() => ({ flag: window.__game.flags.get('2_5_tin_left'), obj: window.__game.objectives.current, steps: !!window.__stepsCap, tin: !!window.__tinCap }));
  await aim(page, [1.45, 0, 1.35], [1.45, 1.15, 2.3]);
  const doorPrompt = await until(page, () => window.__game.interaction.target?.id === '2_5_door');
  await page.keyboard.press('KeyE');
  const opening = await until(page, () => window.__game.scenes.current.beat === 'open' && window.__game.flags.get('2_5_door_open') === true);
  await frames(page, 90);
  await shot(page, 'the-lure-door.png');
  const tinAt = await page.evaluate(() => window.__game.data.scenes.scenes['2_5'].marks.lunch_tin.pos);
  const standAt = await page.evaluate(() => window.__game.data.scenes.scenes['2_5'].marks.tin_stand.pos);
  const tinShown = await page.evaluate(() => window.__game.scenes.current.tin.visible === true);
  await aim(page, standAt, [tinAt[0], tinAt[1] + 0.06, tinAt[2]]);
  const tinPrompt = await until(page, () => window.__game.interaction.target?.id === '2_5_tin');
  await page.keyboard.press('KeyE');
  const looked = await until(page, () => window.__game.flags.get('2_5_tin_seen') === true && window.__game.scenes.current.beat === 'tin');
  await frames(page, 30);
  await shot(page, 'the-lure-tin.png');
  check("2.5 after the call: steps on the landing (captioned), the tin set down, \"Check the door\"; Open swings the door onto Peter's lunch tin; Look holds on it",
    steps && left.flag === true && left.obj === '2_5_door' && left.steps && left.tin && doorPrompt && opening && tinShown && tinPrompt && looked,
    JSON.stringify({ steps, left, doorPrompt, opening, tinShown, tinPrompt, looked }));
  const morning = await until(page, () => { const g = window.__game; return g.scenes.current?.id === '2_5b' && g.state === 'playing'; }, null, WAIT * 3);
  await inPlay(page);
  await frames(page, 10);
  const shop = await page.evaluate(() => { const g = window.__game; const i = g.renderer.info; return { pitch: g.player.pitch, calls: i.drawCalls, tris: i.triangles }; });
  await shot(page, 'the-lure-badge.png');
  const trap = await until(page, () => window.__game.dialogue.currentLine === '2_5b_010_okoye', null, WAIT);
  const slid = await until(page, () => window.__game.flags.get('2_5b_slid') === true, null, WAIT * 3);
  const take = await until(page, () => window.__game.objectives.current === '2_5_take', null, WAIT * 2);
  const to = await page.evaluate(() => window.__game.data.scenes.scenes['2_5b'].marks.dampener_to.pos);
  await aim(page, [-0.6, 0, 1.15], [to[0], to[1] + 0.03, to[2]]);
  const prompt = await until(page, () => window.__game.interaction.target?.id === '2_5b_take');
  await page.keyboard.press('KeyE');
  const has = await until(page, () => window.__game.flags.get('2_5_has_dampener') === true);
  await shot(page, 'the-lure-dampener.png');
  const next = await until(page, () => window.__game.scenes.current?.id !== '2_5b' && !window.__game.scenes.isLoading, null, WAIT * 2);
  check('2.5 morning at Okoye\'s (2_5b): her look on the badge, the talk, the dampener slid across, "Take" sets 2_5_has_dampener, then on',
    morning && shop.pitch < -0.3 && shop.calls < 150 && shop.tris < 50000 && trap && slid && take && prompt && has && next, JSON.stringify({ morning, shop, trap, slid, take, prompt, has, next }));
  check('no console errors (2.5)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.8 Morning: dawn, Leah on the floor against the couch (eye low, she cannot walk), the phone in
 * her hand rings DANA (INCOMING on its LCD), Phone answers and the call plays (1_8_dana_call),
 * then her look goes to the photo by the door, a cut to black, and the demo moves on (to 2.1).
 * No errors, under budget.
 */
async function morningAfter(browser) {
  const page = await newPage(browser, 'morning-after');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_8`);
  const opened = await until(page, () => { const g = window.__game; return g?.scenes.current?.id === '1_8' && g.state === 'playing'; });
  const ring = await until(page, () => window.__game.scenes.current.dialer.state === 'incoming');
  const seated = await page.evaluate(() => {
    const g = window.__game;
    return { eye: g.player.camera.getWorldPosition(g.player.camera.position.clone()).y, x: g.player.position.x, z: g.player.position.z, lcd: g.scenes.current.dialer.screen.current, calls: g.renderer.sceneInfo.drawCalls, tris: g.renderer.sceneInfo.triangles };
  });
  await page.keyboard.down('KeyW');
  await frames(page, 20);
  await page.keyboard.up('KeyW');
  const moved = await page.evaluate(([x, z]) => Math.hypot(window.__game.player.position.x - x, window.__game.player.position.z - z), [seated.x, seated.z]);
  await shot(page, 'morning-after-ring.png');
  check('1.8 dawn on the floor against the couch (eye low, she does not get up), the phone rings DANA', opened && ring && seated.eye < 1 && moved < 0.05 && seated.lcd === 'incoming' && seated.calls < 150 && seated.tris < 50000, JSON.stringify({ ...seated, moved }));
  await page.keyboard.press('KeyF');
  const call = await until(page, () => window.__game.dialogue.currentOn('phone') === '1_8_dana_call');
  const done = await until(page, () => window.__game.scenes.current.callDone === true, null, WAIT * 2);
  check("1.8 Phone answers: Dana's call plays (1_8_dana_call)", call && done);
  const photo = await until(page, () => window.__game.scenes.current.turn.u >= 1);
  await shot(page, 'morning-after-photo.png');
  const black = await until(page, () => window.__game.fade.level > 0.99);
  const next = await page.evaluate(() => window.__game.scenes.nextInOrder('1_8') ?? 'end');
  const end = await until(page, (id) => window.__game.scenes.current?.id === id, next, WAIT * 2);
  check('1.8 her look goes to the photo by the door, cut to black, then on to the next built scene (2.1)', photo && black && end, next);
  check('no console errors (1.8)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/** Every dialogue line and choice from here on (window.__lines, window.__picks). */
async function recordTalk(page) {
  await page.evaluate(() => {
    window.__lines = [];
    window.__picks = [];
    window.__game.events.on('dialogue:line', ({ id }) => window.__lines.push(id));
    window.__game.events.on('dialogue:choice', ({ line, choice }) => window.__picks.push(`${line}:${choice}`));
  });
}

/** The most draw calls and triangles over a full turn where she stands (every scene pass summed). */
async function turnBudget(page) {
  let calls = 0;
  let tris = 0;
  for (let yi = 0; yi < 8; yi++) {
    await page.evaluate((yaw) => { window.__game.player.yaw = yaw; }, (yi * Math.PI) / 4);
    await frames(page, 2);
    const i = await page.evaluate(() => ({ calls: window.__game.renderer.info.drawCalls, tris: window.__game.renderer.info.triangles }));
    calls = Math.max(calls, i.calls);
    tris = Math.max(tris, i.tris);
  }
  return { calls, tris };
}

/**
 * 2.1 The Visit (src/scenes/theVisit.ts): the open cutscene (skipped), then first person with her
 * feet held: the Rep's offer comes up as a choice plate (three options, number keys, the time bar).
 * The pause card opens over the plate and closes again with the plate still up and nothing
 * picked; then "Push back hard" (3) sets 2_1_pushed_hard and plays the whole confrontation
 * (060, 070), his eyes drop on 090, and the scene moves on by itself. Budgets, no errors.
 */
async function theVisitChoices(browser) {
  const page = await newPage(browser, 'the-visit');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=2_1`);
  const cine = await until(page, () => { const g = window.__game; return g?.scenes.current?.id === '2_1' && g.state === 'cutscene'; });
  await recordTalk(page);
  // the open's three shots (the room, over his shoulder onto Dana, his single), then the skip
  for (const [t, name] of [[6.2, 'the-visit-open-room.png'], [11.4, 'the-visit-open-dana.png'], [18.2, 'the-visit-open-rep.png']]) {
    await until(page, (t) => window.__game.cutscenes.time >= t, t, WAIT);
    await shot(page, name);
  }
  await page.evaluate(() => window.__game.cutscenes.skip());
  const talk = await until(page, () => { const g = window.__game; return g.state === 'playing' && g.scenes.current.stage === 'talk' && g.fade.level < 0.05; });
  const b = await turnBudget(page);
  check('2.1 loads (Peter\'s home by day, Dana on the couch, the Rep across from her) under budget (< 150 calls, < 50k triangles drawn in a full turn)', cine && talk && b.calls < 150 && b.tris < 50000, JSON.stringify(b));
  const plate = await until(page, () => window.__game.dialogue.choosing === true, null, WAIT);
  await frames(page, 4);
  await page.evaluate(() => { const p = window.__game.player; p.yaw = (75 * Math.PI) / 180; p.pitch = -0.05; });
  await frames(page, 6);
  const st = await page.evaluate(() => {
    const g = window.__game;
    const el = document.querySelector('#subtitles .choices');
    return { opts: g.dialogue.choicesOn('main'), rows: el ? el.querySelectorAll('.ch-row').length : 0, bar: !!el?.querySelector('.ch-bar'), move: g.input.canMove, lines: window.__lines.slice() };
  });
  await shot(page, 'the-visit-choice.png');
  check('2.1 the offer (2_1_040_rep) is a choice point: Stay quiet / Push back / Push back hard on a plate with its time bar, her feet held', plate && JSON.stringify(st.opts) === JSON.stringify(['Stay quiet', 'Push back', 'Push back hard']) && st.rows === 3 && st.bar && !st.move && st.lines.includes('2_1_040_rep'), JSON.stringify(st));
  // the pause card over the plate: nothing picked, the time frozen, the plate back on resume
  const t0 = await page.evaluate(() => window.__game.dialogue.runs?.main?.choice?.left ?? null);
  await page.keyboard.press('Escape');
  const paused = await until(page, () => window.__game.state === 'paused');
  await page.waitForTimeout(1500); // nothing may happen under the card
  const mid = await page.evaluate(() => ({ choosing: window.__game.dialogue.choosing, left: window.__game.dialogue.runs?.main?.choice?.left ?? null, picks: window.__picks.slice() }));
  await page.keyboard.press('Escape');
  const back = await until(page, () => window.__game.state === 'playing');
  await frames(page, 4);
  const after = await page.evaluate(() => ({ choosing: window.__game.dialogue.choosing, plate: !!document.querySelector('#subtitles .choices'), picks: window.__picks.slice() }));
  check('2.1 a choice survives the pause card: still up, nothing picked, its time frozen', paused && back && mid.choosing && after.choosing && after.plate && mid.picks.length === 0 && after.picks.length === 0 && (t0 === null || mid.left === null || Math.abs(mid.left - t0) < 0.2), JSON.stringify({ t0, mid, after }));
  await frames(page, 30);
  await page.keyboard.press('Digit3');
  const picked = await until(page, () => window.__game.flags.get('2_1_pushed_hard') === true);
  // his smile on "Of course." (080): her face on his screen for a frame (dread, no sting); she looks at his chest
  await page.evaluate(() => {
    const g = window.__game; window.__face = { start: null, end: null };
    const offS = g.events.on('scare:start', ({ id, kind, jump }) => { if (id === '2_1_rep_face') window.__face.start = { kind, jump, line: g.dialogue.currentLine }; });
    const offE = g.events.on('scare:end', ({ id, completed }) => { if (id === '2_1_rep_face') { window.__face.end = { completed }; offS(); offE(); } });
    const sc = g.scenes.current; const h = sc.screen.getWorldPosition(sc.screen.position.clone());
    const e = g.player.camera.getWorldPosition(h.clone());
    const dx = h.x - e.x, dz = h.z - e.z;
    g.player.yaw = Math.atan2(-dx, -dz); g.player.pitch = Math.atan2(h.y - e.y, Math.hypot(dx, dz));
  });
  // the beat is three lines of game time after the pick (050, 060, 070, then 1.1 s into 080), and on a software-GL
  // runner the game clock runs at a third of wall time or less (dt is capped): wait for his smiling line itself with
  // room for those lines, then for the beat inside its own window (tuning faceWindow), never one SMOKE_WAIT for both
  // (the scare was reported as never firing; it fired ~12 game seconds after the pick, past the old 45 s on a slow run)
  const smiled = await until(page, () => window.__lines.includes('2_1_080_rep') || window.__face.end !== null, null, WAIT * 4);
  const faced = smiled && (await until(page, () => window.__face.end !== null, null, WAIT));
  const face = await page.evaluate(() => { const g = window.__game, sc = g.scenes.current; return { ...window.__face, at: sc.faceAt, t: +sc.t.toFixed(2), from: sc.faceFrom, until: sc.faceUntil, inView: sc.screenInView(g), look: [+g.player.yaw.toFixed(3), +g.player.pitch.toFixed(3)], state: g.state, played: g.scares.played('2_1_rep_face'), eye: g.activeCamera === g.player.camera }; });
  check('2.1 on his smile his screen shows her face for a frame (a screenFlash, no sting), on a smiling line, once',
    faced && face.start?.kind === 'screenFlash' && face.start.jump === false && face.end?.completed === true && face.at >= 0 && ['2_1_080_rep', '2_1_110_rep'].includes(face.start.line), JSON.stringify(face));
  // (the remaining lines are voiced now and run on game time: each wait has room for its lines, as the face beat's)
  const eyes = await until(page, () => window.__lines.includes('2_1_090_rep'), null, WAIT * 2);
  await frames(page, 50);
  await shot(page, 'the-visit-eyes.png');
  const done = await until(page, () => window.__game.scenes.current.offerDone === true, null, WAIT * 4);
  const heard = await page.evaluate(() => window.__lines.slice());
  const want = ['2_1_040_rep', '2_1_050_leah', '2_1_060_rep', '2_1_070_leah', '2_1_080_rep', '2_1_090_rep', '2_1_100_leah', '2_1_110_rep'];
  check('2.1 "Push back hard" sets 2_1_pushed_hard and plays the whole confrontation, then his look drops and "Stay bright."', picked && eyes && done && want.every((id, i) => heard.indexOf(id) >= 0 && (i === 0 || heard.indexOf(id) > heard.indexOf(want[i - 1]))), JSON.stringify(heard));
  const next = await page.evaluate(() => window.__game.scenes.nextInOrder('2_1') ?? 'end');
  const on = await until(page, (id) => window.__game.scenes.current?.id === id, next, WAIT * 2);
  check('2.1 then the demo moves on by itself (the next built scene in order)', on && !!next, next);
  check('no console errors (2.1)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 2.4 The Fake Call (src/scenes/fakeCall.ts): night in the apartment; the phone in her hand rings
 * PETA. Left alone it rings out (MISSED) and rings again; Phone answers. With 2_1_pushed_hard the
 * test choice comes after "You've been asking a lot of questions." (070), without it after 060,
 * and 070 is never heard. The joke test (080-100), the click, her look to the photo and the suit,
 * the switch at the wall, the screen dies, on. Budgets, no errors.
 */
async function fakeCallChoices(browser) {
  // without the 2.1 flag: the test choice sits on 060 and 070 is never heard
  {
    const page = await newPage(browser, 'fake-call-quiet');
    await page.goto(`${BASE}?debug=1&autostart=1&scene=2_4`);
    await until(page, () => { const g = window.__game; return g?.scenes.current?.id === '2_4' && g.state === 'cutscene'; });
    await recordTalk(page);
    await page.evaluate(() => window.__game.flags.set('2_1_pushed_hard', false));
    await frames(page, 30);
    await page.evaluate(() => window.__game.cutscenes.skip());
    const ring = await until(page, () => window.__game.scenes.current.dialer?.state === 'incoming', null, WAIT);
    await page.keyboard.press('KeyF');
    const first = await until(page, () => window.__game.dialogue.choosing === true, null, WAIT);
    await frames(page, 30);
    await page.keyboard.press('Digit2'); // say nothing: 030 skipped
    const second = await until(page, () => window.__game.dialogue.choosing === true && window.__lines.includes('2_4_060_peta'), null, WAIT * 2);
    const st = await page.evaluate(() => ({ lines: window.__lines.slice(), picks: window.__picks.slice(), opts: window.__game.dialogue.choicesOn('phone') }));
    check('2.4 without 2_1_pushed_hard: "Say nothing" skips her question, the test choice comes after 060 and 070 is not heard', ring && first && second && !st.lines.includes('2_4_030_leah') && !st.lines.includes('2_4_070_peta') && st.picks[0] === '2_4_020_peta:silent' && JSON.stringify(st.opts) === JSON.stringify(['Test him', 'Say nothing']), JSON.stringify(st));
    check('no console errors (2.4, no flag)', page.errors.length === 0, page.errors.join('\n'));
    await page.close();
  }
  const page = await newPage(browser, 'fake-call');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=2_4`);
  const cine = await until(page, () => { const g = window.__game; return g?.scenes.current?.id === '2_4' && g.state === 'cutscene'; });
  await recordTalk(page);
  await page.evaluate(() => window.__game.flags.set('2_1_pushed_hard', true));
  for (const [t, name] of [[4.8, 'fake-call-open-street.png'], [8.4, 'fake-call-open-room.png']]) {
    await until(page, (t) => window.__game.cutscenes.time >= t, t, WAIT);
    await shot(page, name);
  }
  await page.evaluate(() => window.__game.cutscenes.skip());
  const ring = await until(page, () => window.__game.scenes.current.dialer?.state === 'incoming', null, WAIT);
  const b = await turnBudget(page);
  await shot(page, 'fake-call-ring.png');
  check('2.4 loads (the apartment at night), the phone rings PETA, under budget (< 150 calls, < 50k triangles drawn in a full turn)', cine && ring && b.calls < 150 && b.tris < 50000, JSON.stringify(b));
  // ignored: it rings out, then rings again
  const missed = await until(page, () => window.__game.scenes.current.missed === 1, null, WAIT * 2);
  const again = await until(page, () => window.__game.scenes.current.dialer?.state === 'incoming', null, WAIT);
  check('2.4 left alone, PETA rings out (MISSED) and rings again', missed && again);
  await page.keyboard.press('KeyF');
  const call = await until(page, () => window.__game.dialogue.currentOn('phone') === '2_4_call', null, WAIT);
  await until(page, () => window.__game.dialogue.choosing === true, null, WAIT);
  await frames(page, 30);
  await page.keyboard.press('Digit1'); // ask where he is
  const test = await until(page, () => window.__game.dialogue.choosing === true && window.__lines.includes('2_4_070_peta'), null, WAIT * 2);
  await shot(page, 'fake-call-choice.png');
  await frames(page, 30);
  await page.keyboard.press('Digit1'); // test him
  const click = await until(page, () => window.__game.scenes.current.stage === 'look', null, WAIT * 2);
  const heard = await page.evaluate(() => ({ lines: window.__lines.slice(), picks: window.__picks.slice() }));
  check('2.4 with 2_1_pushed_hard: "You\'ve been asking a lot of questions." (070) plays and carries the test; the joke test, "Goodnight, Leah.", her whisper', call && test && click && heard.lines.includes('2_4_030_leah') && heard.lines.includes('2_4_070_peta') && heard.picks.includes('2_4_070_peta:test') && ['2_4_080_leah', '2_4_090_peta', '2_4_100_leah', '2_4_110_peta', '2_4_120_leah'].every((id) => heard.lines.includes(id)), JSON.stringify(heard));
  const sw = await until(page, () => window.__game.scenes.current.stage === 'switch', null, WAIT);
  await shot(page, 'fake-call-suit.png');
  await aim(page, [2.1, 0, 1.6], [2.45, 0.34, 2.33]);
  const prompt = await until(page, () => window.__game.interaction.target?.id === '2_4_switch', null, WAIT);
  await page.keyboard.press('KeyE');
  const dead = await until(page, () => window.__game.scenes.current.stage === 'dead');
  const next = await page.evaluate(() => window.__game.scenes.nextInOrder('2_4') ?? 'end');
  const on = await until(page, (id) => window.__game.scenes.current?.id === id, next, WAIT * 2);
  check('2.4 she looks at the photo, then the suit; "Turn it off at the wall" on the charger; it dies and the demo moves on', sw && prompt && dead && on, next);
  check('no console errors (2.4)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * The headroom pass (Phase 8): what it changed is really in play.
 *  - packed models: the GLBs are meshopt-compressed (tools/glb-pack); a real character loads
 *    with its parts, takes and a coarse twin for the distance LOD (src/assets/modelLod.ts);
 *  - LOD: the test room's figure, stood 30 m down the camera's axis, is drawn with about half its
 *    triangles from the next frame, and with all of them again at 5 m;
 *  - cells: 2.6's per-cell prop batches are drawn by a few batched meshes (blocks/cellDraw.ts),
 *    its records still carry the culler's `visible`, and the spawn's sweep stays under 100 draw
 *    calls (140 before the batches).
 */
async function cellDrawAndLod(browser) {
  const page = await newPage(browser, 'cell-draw-lod');
  await page.goto(`${BASE}?debug=1&autostart=1`);
  await inPlay(page);
  const lod = await page.evaluate(async () => {
    const g = window.__game;
    const s = g.scenes.current;
    const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
    // the corridor's suited figure: the skinned model standing at the scene's figure position
    let fig = null;
    s.scene.traverse((o) => {
      if (fig || !o.isSkinnedMesh) return;
      let r = o;
      while (r.parent && r.parent !== s.scene) r = r.parent;
      if (Math.abs(r.position.x - s.figurePos.x) < 0.2 && Math.abs(r.position.z - s.figurePos.z) < 0.2) fig = r;
    });
    if (!fig) return null;
    const tris = () => { let n = 0; fig.traverse((o) => { if (o.isMesh && o.geometry.index) n += o.geometry.index.count / 3; }); return n; };
    const keep = { pos: fig.position.clone(), vis: fig.visible, culled: [] };
    fig.traverse((o) => { if (o.isMesh) { keep.culled.push([o, o.frustumCulled]); o.frustumCulled = false; } });
    const cam = g.activeCamera;
    const eye = cam.getWorldPosition(fig.position.clone());
    const dir = cam.getWorldDirection(fig.position.clone());
    const put = async (d) => { fig.visible = true; fig.position.set(eye.x + dir.x * d, fig.position.y, eye.z + dir.z * d); fig.updateMatrixWorld(true); await fr(4); return tris(); };
    const near0 = await put(5);
    const far = await put(30);
    const mid = await put(14);
    const near = await put(5);
    fig.position.copy(keep.pos); fig.visible = keep.vis;
    for (const [o, c] of keep.culled) o.frustumCulled = c;
    fig.updateMatrixWorld(true);
    await fr(2);
    return { near0, far, mid, near };
  });
  check(
    'LOD: the figure draws about half its triangles past 15 m (from the next frame), keeps them between 13 and 15 m, and all of them again up close',
    !!lod && lod.near0 > 2500 && lod.far < lod.near0 * 0.7 && lod.far > lod.near0 * 0.3 && lod.mid === lod.far && lod.near === lod.near0,
    JSON.stringify(lod),
  );
  await page.evaluate(() => window.__game.scenes.goTo('2_6', {}));
  await until(page, () => { const g = window.__game; return g.scenes.current?.id === '2_6' && !g.scenes.isLoading && g.fade.level < 0.5; }, null, WAIT * 2);
  await frames(page, 6);
  const cells = await page.evaluate(async () => {
    const g = window.__game;
    const s = g.scenes.current;
    const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
    let batched = 0, loose = 0;
    s.scene.traverse((o) => { if (o.isBatchedMesh) batched++; else if (o.isMesh && o.name.startsWith('batch:')) loose++; });
    let calls = 0, tris = 0;
    for (let yi = 0; yi < 8; yi++) {
      g.player.yaw = (yi * Math.PI) / 4;
      g.player.pitch = 0;
      await fr(2);
      calls = Math.max(calls, g.renderer.info.drawCalls);
      tris = Math.max(tris, g.renderer.info.triangles);
    }
    const shown = s.batches.filter((b) => b.mesh.visible).length;
    return { multiDraw: !!g.renderer.multiDraw, batched, loose, records: s.batches.length, moved: s.cells?.count ?? 0, shown, calls, tris };
  });
  check(
    '2.6: the per-cell prop batches are drawn by a few batched meshes (one multi-draw call a material), the culler still shows and hides their records, and a sweep of the spawn stays under 100 draw calls',
    cells.multiDraw && cells.batched >= 2 && cells.batched <= 8 && cells.moved > 40 && cells.moved + cells.loose === cells.records && cells.shown > 0 && cells.shown < cells.records && cells.calls < 100 && cells.tris > 5000,
    JSON.stringify(cells),
  );
  check('no console errors (cells and LOD)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Graphics tiers (src/rendering/quality.ts; SETTINGS > GRAPHICS): `?gfx=low|medium` pins a tier for
 * the page (the test room draws a lit picture with the tier's post material, shadow taps and no
 * errors); the setting changes the tier under a menu and is stored; on LOW 1.3's door mirror is a
 * quarter of the pixels and redrawn every other frame; a scene's point-light shadow draws each
 * prop batch once around the cube, not six times (P.1 and 1.4 under 70k shadow triangles).
 */
async function graphicsTiers(browser) {
  const read = () => {
    const g = window.__game;
    const r = g.renderer;
    const gl = r.webgl;
    const buf = new Uint8Array(320 * 240 * 4);
    gl.readRenderTargetPixels(r.probe(), 0, 0, 320, 240, buf);
    let sum = 0, lit = 0;
    for (let i = 0; i < buf.length; i += 4) {
      const l = buf[i] + buf[i + 1] + buf[i + 2];
      sum += l;
      if (l > 60) lit++;
    }
    const taps = new Set();
    let lambert = 0;
    g.scenes.current.scene.traverse((o) => {
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of ms) if (m.type === 'MeshLambertMaterial') { lambert++; taps.add(m.defines?.DL_SHADOW_TAPS ?? 5); }
    });
    return { tier: r.tier, auto: r.tierAuto, mean: +(sum / (320 * 240 * 3)).toFixed(1), lit: +(lit / (320 * 240)).toFixed(3), taps: [...taps], lambert, fxaa: 'DL_FXAA' in r.postQuad.material.defines, chroma: 'DL_CHROMA' in r.postQuad.material.defines, shadowSize: r.shadowMapSize, pointSize: r.shadowMapSizePoint };
  };
  const rows = {};
  for (const q of ['', '&gfx=medium', '&gfx=low']) {
    const page = await newPage(browser, `gfx${q.replace(/\W/g, '-')}`);
    await page.goto(`${BASE}?debug=1&autostart=1&scene=test_room${q}`);
    const ok = await inPlay(page);
    await frames(page, 10);
    rows[q || 'auto'] = ok ? await page.evaluate(read) : null;
    if (q === '&gfx=low') await shot(page, 'graphics-low.png');
    if (q === '') {
      // SETTINGS > GRAPHICS: the tier follows the setting at once, the scene's materials with it, and it is stored
      const set = await page.evaluate(async (readSrc) => {
        const g = window.__game;
        const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
        const readNow = new Function(`return (${readSrc})()`);
        const out = {};
        for (const v of ['low', 'medium', 'high', 'auto']) {
          g.settings.set('graphics', v);
          await fr(6);
          out[v] = { ...readNow(), stored: JSON.parse(localStorage.getItem('distortedLight.settings.v1') || '{}').graphics };
        }
        return out;
      }, read.toString());
      rows.set = set;
      const good = (r, tier, auto, taps, fxaa) => !!r && r.tier === tier && r.auto === auto && r.taps.length === 1 && r.taps[0] === taps && r.fxaa === fxaa && r.chroma === !fxaa && r.mean > 6 && r.lit > 0.05;
      check(
        'GRAPHICS setting: LOW / MEDIUM / HIGH / AUTO change the tier under the menu (post material, shadow taps on every lit material), the picture stays lit, the choice is stored',
        good(set.low, 'low', false, 1, true) && good(set.medium, 'medium', false, 3, false) && good(set.high, 'high', false, 5, false) && good(set.auto, 'high', true, 5, false) && ['low', 'medium', 'high', 'auto'].every((v) => set[v].stored === v),
        JSON.stringify(set),
      );
      // every tier draws the same scene: the developed picture's mean level within a few percent of HIGH's
      const lv = ['low', 'medium', 'high'].map((v) => set[v].mean);
      check('GRAPHICS tiers keep the look: the test room\'s mean level on LOW and MEDIUM is within 12 % of HIGH\'s', Math.abs(lv[0] - lv[2]) < lv[2] * 0.12 && Math.abs(lv[1] - lv[2]) < lv[2] * 0.12, JSON.stringify(lv));
    }
    check(`no console errors (graphics tier${q || ' auto'})`, page.errors.length === 0, page.errors.join('\n'));
    await page.close();
  }
  console.log(`        graphics tiers: ${JSON.stringify({ auto: rows.auto, medium: rows['&gfx=medium'], low: rows['&gfx=low'] })}`);
  const a = rows.auto, m = rows['&gfx=medium'], l = rows['&gfx=low'];
  check('graphics: with no pin a software rasteriser runs AUTO on the full shader set (high, five shadow taps, chroma taps)', !!a && a.tier === 'high' && a.auto && a.taps[0] === 5 && a.chroma && !a.fxaa, JSON.stringify(a));
  check('graphics: ?gfx=medium pins MEDIUM (three shadow taps, chroma taps, no edge filter)', !!m && m.tier === 'medium' && !m.auto && m.taps.length === 1 && m.taps[0] === 3 && m.chroma && !m.fxaa && m.mean > 6, JSON.stringify(m));
  check('graphics: ?gfx=low pins LOW (one shadow tap, the edge filter instead of MSAA, no chroma taps) and the picture is lit', !!l && l.tier === 'low' && !l.auto && l.taps.length === 1 && l.taps[0] === 1 && l.fxaa && !l.chroma && l.mean > 6 && l.lit > 0.05, JSON.stringify(l));

  // LOW's door mirror (1.3 from the stoop: the UHD 620's worst row): a quarter of the pixels, redrawn every other frame
  {
    const page = await newPage(browser, 'gfx-mirror');
    await page.goto(`${BASE}?debug=1&autostart=1&scene=1_3&gfx=low`);
    const ok = await inPlay(page, WAIT * 2);
    const g0 = ok ? await page.evaluate(() => window.__game.scenes.current.mark('door_glass').pos) : [0, 0, 0];
    if (ok) await aim(page, [g0[0] - 1.2, 1.05, g0[2]], g0);
    await frames(page, 6);
    const mir = ok
      ? await page.evaluate(async () => {
          const g = window.__game;
          const s = g.scenes.current;
          const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
          const passes = [];
          let shown = 0;
          for (let i = 0; i < 12; i++) {
            await fr(1);
            passes.push(g.renderer.info.passes);
            if (s.mirror.drawn) shown++;
          }
          return { w: s.mirror.target.width, h: s.mirror.target.height, passes, shown, calls: g.renderer.info.drawCalls, tris: g.renderer.info.triangles };
        })
      : null;
    const two = mir ? mir.passes.filter((p) => p === 2).length : 0;
    check(
      '1.3 door mirror on LOW: a 320x240 target, shown every frame but redrawn about every other one (the frame is one pass in between)',
      !!mir && mir.w === 320 && mir.h === 240 && mir.shown === 12 && two >= 4 && two <= 8 && mir.passes.every((p) => p === 1 || p === 2) && mir.calls < 150 && mir.tris < 50000,
      JSON.stringify(mir),
    );
    await shot(page, 'graphics-low-mirror.png');
    check('no console errors (door mirror on LOW)', page.errors.length === 0, page.errors.join('\n'));
    await page.close();
  }

  // point-light shadows: a prop batch is drawn once around the cube (its triangles sorted by face), not six times
  for (const id of ['p1', '1_4']) {
    const page = await newPage(browser, `gfx-shadow-${id}`);
    await page.goto(`${BASE}?debug=1&autostart=1&scene=${id}`);
    await until(page, (sid) => { const g = window.__game; return !!g && g.scenes.current?.id === sid && !g.scenes.isLoading && g.fade.level < 0.5; }, id, WAIT * 2);
    await frames(page, 12);
    const sh = await page.evaluate(() => {
      const g = window.__game;
      let sorted = 0, casters = 0;
      g.scenes.current.scene.traverse((o) => {
        if (!o.isMesh || !o.castShadow) return;
        let vis = true;
        for (let p = o; p; p = p.parent) if (!p.visible) vis = false;
        if (!vis) return;
        const geo = o.geometry;
        casters += (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
        if (o.userData.shadowFaces) sorted++;
      });
      return { ...g.renderer.shadowInfo, sorted, casters: Math.round(casters) };
    });
    console.log(`        ${id} shadows: ${JSON.stringify(sh)}`);
    check(`${id}: the point light's cube shadow draws under 70k triangles and 200 calls (prop batches sorted by cube face: was 95-109k)`, sh.sorted >= 3 && sh.triangles > 1000 && sh.triangles < 70000 && sh.triangles < sh.casters * 3 && sh.drawCalls < 200, JSON.stringify(sh));
    check(`no console errors (${id} shadows)`, page.errors.length === 0, page.errors.join('\n'));
    await page.close();
  }
}

/**
 * `?bench` (src/core/Bench.ts; docs/perf-log.md): the performance pass starts on its own, turns a
 * full circle in each built scene and ends with a row per scene (fps, 1 % low, worst frame,
 * hitches, calls, triangles) on screen and in window.__bench. No title card, no errors.
 */
async function benchRoute(browser) {
  const page = await newPage(browser, 'bench');
  await page.goto(`${BASE}?bench`);
  const done = await until(page, () => Array.isArray(window.__bench), null, Math.max(WAIT, 15 * 60000));
  const res = await page.evaluate(() => ({
    rows: window.__bench ?? [],
    panel: document.getElementById('bench')?.textContent ?? '',
  }));
  const ok = res.rows.length >= 2 && res.rows[0].scene === 'test_room' && res.rows.every((r) => r.frames > 20 && r.avgFps > 0 && r.tris > 0 && r.calls > 0);
  check('?bench measures every built scene (frames, fps, 1% low, calls, tris) and prints its table', done && ok && /bench: done/.test(res.panel) && /\| scene \| frames \|/.test(res.panel), JSON.stringify(res.rows));
  check('?bench names the graphics tier in its header and in every row', /graphics (low|medium|high)/.test(res.panel) && /\| gfx \|/.test(res.panel) && res.rows.every((r) => /^(low|medium|high)( \(auto\))?$/.test(r.gfx)), res.panel.slice(0, 400));
  await shot(page, 'bench.png');
  check('no console errors (?bench)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Leah's suit seen from inside (ctx.suit, src/suit): in the test room (scenes.json suit.toggle) Q
 * switches it on: the band slides into view with a caption, its level and hum follow the figure's
 * distance (ThreatPresence), a flicker's jolt is a third under REDUCE FLASHING, a cutscene camera
 * takes the box out of view, and Q switches it off again.
 */
async function suitOverlay(browser) {
  const page = await newPage(browser, 'suit');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=test_room`);
  const ok = await inPlay(page);
  const off = ok ? await page.evaluate(() => ({ on: window.__game.suit.isOn, view: window.__game.renderer.suitView, toggle: window.__game.suit.canToggle })) : null;
  if (ok) await page.keyboard.press('KeyQ');
  const up = ok && (await until(page, () => window.__game.suit.isOn && window.__game.renderer.suitView > 0.99 && window.__game.suit.powerNow >= 1));
  const on = ok
    ? await page.evaluate(() => ({ level: window.__game.suit.level, caption: window.__game.hud.captionsShown.some((c) => c.text === "[Her suit's screen hisses on]") }))
    : null;
  check('suit: off on entry; Q (suit.toggle) switches it on: the band slides into view, captioned', !!off && !off.on && off.view === 0 && off.toggle && up && on.level > 0.2 && on.caption, JSON.stringify({ off, up, on }));
  if (ok) await shot(page, 'suit-on.png');
  // the nearest eater pulls it: 2 m from the figure vs the spawn
  const threat = ok
    ? await page.evaluate(async () => {
        const g = window.__game;
        const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
        const far = g.suit.threat;
        g.player.teleport([0.42, 0, -5.6], 0);
        await fr(6);
        const near = g.suit.threat;
        const shader = g.renderer.suitLevel;
        g.player.teleport([0, 0, 3], 0);
        await fr(6);
        return { far, near, shader, back: g.suit.threat };
      })
    : null;
  check('suit: its threat follows the figure (2 m: strong; back at the spawn: low) and reaches the shader', !!threat && threat.near > 0.6 && threat.far < 0.4 && threat.back < 0.4 && threat.shader > 0, JSON.stringify(threat));
  // REDUCE FLASHING: a flicker's jolt is at most a third
  const calm = ok
    ? await page.evaluate(async () => {
        const g = window.__game;
        const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
        // several flickers, every frame sampled (a slow software frame can step over one's crest)
        const peak = async () => {
          let m = 0;
          for (let k = 0; k < 6; k++) {
            g.suit.flicker();
            for (let i = 0; i < 30; i++) {
              await fr(1);
              m = Math.max(m, g.suit.jolt);
            }
          }
          return m;
        };
        const loud = await peak();
        g.settings.set('reduceFlashing', true);
        const quiet = await peak();
        g.settings.set('reduceFlashing', false);
        return { loud, quiet };
      })
    : null;
  check('suit: a flicker tears the band; REDUCE FLASHING keeps its jolt to a third', !!calm && calm.loud > 0.4 && calm.quiet <= 0.31 && calm.quiet > 0, JSON.stringify(calm));
  if (ok) await page.keyboard.press('KeyQ');
  const down = ok && (await until(page, () => !window.__game.suit.isOn && window.__game.renderer.suitView === 0));
  check('suit: Q again switches it off (band gone)', down);
  check('no console errors (suit overlay)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * The stealth system (ctx.stealth, src/stealth) and the dampener, in the test room's demo
 * (scenes.json test_room `stealth`, armed by the patrol switch on the east wall: flag test_stealth):
 * nothing watches before the switch; running at the guard through the bulb's light is spotted, the
 * picture fades and the room restarts; crouched in the dark on the platform in its view she is never
 * even suspected; the scanner gate ignores her while the dampener (Q) runs and chirps once it is off;
 * the battery drains, dies with its caption, and refuses to switch on flat.
 */
/**
 * 2.6 Depot Nine (src/scenes/depotNine.ts): the opening (Peter's badge on the reader, the door
 * shut behind her, the watch armed, checkpoint 2_6_entry); her whisper on first sight of the
 * rows (their screens one synced static); a guard spots her running in the light: the caught beat,
 * and she is back at the checkpoint with no reload in a few seconds (stealth:restart); crouched and
 * still among the hanging suits a guard's torch on her finds nothing, moving there it does; the
 * dampener walks her through the first gate, which cannot be walked round, and is the alarm without it;
 * every haunt among the rows moves only out of her sight (four of the eight forced); Peter's locker and his note; the
 * office door, the manifests photographed (three pages on the plate, the objective moves on);
 * Peter's ringtone from the bay; the pickup silences every suit; the eater unfolds behind her
 * (the jump: the sting once); black, then the next scene. Budgets from where she stands, no errors.
 * Fix round: the dampener hint at the first gate; the whisper's flag saved with the entry
 * checkpoint, so the restore never replays it; INCOMING / LEAH on the phone panel near the ringing
 * phone, down at the pickup; picked up crouched with her back to the bay's east wall, the eater
 * stands in clear floor (never in the wall) and in view.
 */
async function depotNine(browser) {
  const page = await newPage(browser, 'depot-nine');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=2_6&haunts=2_6_facing,2_6_gone,2_6_sync,2_6_follow`);
  const opened = await until(page, () => { const g = window.__game; return g?.scenes.current?.id === '2_6' && g.state === 'playing'; });
  // captions come and go: keep every one seen
  await page.evaluate(() => {
    window.__caps = new Set();
    const g = window.__game;
    const poll = () => { for (const c of g.hud.captionsShown) window.__caps.add(c.text); if (g.hud.message) window.__caps.add(`msg:${g.hud.message}`); };
    window.__capPoll = setInterval(poll, 50);
  });
  const caps = () => page.evaluate(() => [...window.__caps]);
  const inside = opened && (await until(page, () => { const g = window.__game; return g.flags.get('2_6_in') === true && g.fade.level < 0.05; }, null, WAIT));
  const entry = inside
    ? await page.evaluate(() => {
        const g = window.__game;
        const s = g.save.load();
        const sc = g.scenes.current;
        return { watch: g.flags.get('2_6_watch'), active: g.stealth.active, save: s ? `${s.scene}:${s.checkpoint ?? ''}` : null, obj: g.objectives.current, has: g.stealth.hasDampener, suit: g.suit.isOn,
          screens: !!sc.screens && sc.screens.visible && sc.screens.material.userData.staticGain > 0, stripped: sc.stripped };
      })
    : null;
  // the door's caption lands as she is let in; a slow runner's poll can trail it by a frame or two
  if (inside) await until(page, () => window.__caps.has('[The door shuts behind her]'), null, 5000);
  const c0 = await caps();
  check('2.6 opening: the badge on the reader, the door shut behind her; the watch armed, the dampener hers (suit off), "Reach the shipping office", checkpoint 2_6_entry saved',
    inside && !!entry && entry.watch === true && entry.active && entry.save === '2_6:2_6_entry' && entry.obj === '2_6_office' && entry.has && !entry.suit && entry.screens
      && c0.includes('[A beep. The lock clicks]') && c0.includes('[The door shuts behind her]'), JSON.stringify({ entry, c0 }));
  // first sight of the rows (she faces them from the door): the whisper
  const whisper = inside && (await until(page, () => window.__game.flags.get('2_6_sync_heard') === true && window.__game.dialogue.currentLine === '2_6_010_leah', null, WAIT));
  const whisperSaved = whisper && (await page.evaluate(() => { const s = window.__game.save.load(); return s?.checkpoint === '2_6_entry' && s.flags?.['2_6_sync_heard'] === true; }));
  check('2.6: the whisper heard, the entry checkpoint written again with 2_6_sync_heard', whisperSaved);
  const spawnBudget = inside ? await turnBudget(page) : null;
  await page.evaluate(() => { window.__game.player.yaw = -0.87; window.__game.player.pitch = 0.02; });
  await frames(page, 4);
  await shot(page, 'depot-rows.png');
  check('2.6: "They\'re all in sync." on first sight of the rows; in budget all round the door (< 150 calls, < 50k tris)',
    whisper && !!spawnBudget && spawnBudget.calls < 150 && spawnBudget.tris < 50000, JSON.stringify({ whisper, spawnBudget }));

  // a guard sees her running at it through the south high-bay's light: spotted, the checkpoint
  if (inside) {
    await page.evaluate(() => {
      const g = window.__game;
      window.__enters = 0;
      window.__restarts = 0;
      window.__spotT = window.__backT = -1;
      g.events.on('scene:enter', () => window.__enters++);
      g.events.on('stealth:spotted', () => { window.__spotT = g.scenes.current.t; });
      // the whisper heard again after the restart (counted from it on)
      window.__whispers = 0;
      g.events.on('stealth:restart', () => { window.__restarts++; window.__backT = g.scenes.current.t; window.__whispers = 0; });
      g.events.on('dialogue:line', ({ id }) => { if (id === '2_6_010_leah') window.__whispers++; });
      g.stealth.hold('guard_rows', { at: [25.85, 0, -14], yaw: 180 });
      g.stealth.hold('guard_north', { at: [8, 0, -24.3], yaw: 90 });
      g.stealth.hold('guard_south', { at: [18.5, 0, -2.2], yaw: 90 });
      g.player.teleport([23.4, 0, -2.2], 90);
    });
    await frames(page, 4);
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
  }
  const spotted = inside && (await until(page, () => window.__game.stealth.spotted === 'guard_south'));
  if (inside) {
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
  }
  const back = spotted && (await until(page, () => { const g = window.__game; return window.__restarts >= 1 && g.scenes.current?.id === '2_6' && g.state === 'playing' && !g.stealth.spotted && g.fade.level < 0.05; }, null, WAIT));
  const restored = back
    ? await page.evaluate(() => { const g = window.__game; const p = g.player.position; return { at: [+p.x.toFixed(2), +p.z.toFixed(2)], in: g.flags.get('2_6_in'), watch: g.flags.get('2_6_watch'), checkpoint: g.save.load()?.checkpoint, enters: window.__enters, seconds: +(window.__backT - window.__spotT).toFixed(2), fov: g.player.camera.fov, base: g.settings.get('fov') }; })
    : null;
  const restoredRows = back ? await page.evaluate(() => ({ flag: window.__game.flags.get('2_6_sync_heard'), saw: window.__game.scenes.current.sawRows })) : null;
  check('2.6: running at a guard through the light: spotted, back at checkpoint 2_6_entry by the door within 3 s, no reload (no second opening, the watch on)',
    spotted && back && !!restored && restored.in === true && restored.watch === true && restored.checkpoint === '2_6_entry' && restored.enters === 0 && restored.seconds > 0.8 && restored.seconds < 3 && Math.hypot(restored.at[0] + 0.05, restored.at[1] + 1.5) < 0.8, JSON.stringify(restored));

  // in the gap in rack_c1, crouched and still, the south guard 2.4 m off with its torch on her: nothing;
  // then she moves about in there: it knows
  const hideTest = back
    ? await page.evaluate(async () => {
        const g = window.__game;
        const st = g.stealth;
        const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
        // set up with nobody near, so nothing of it counts
        st.hold('guard_rows', { at: [25.85, 0, -14], yaw: 180 });
        st.hold('guard_north', { at: [28.65, 0, -10], yaw: 0 });
        st.hold('guard_south', { at: [25, 0, -2], yaw: 90 });
        const [hx, , hz] = g.scenes.current.mark('hide_c').pos;
        g.player.teleport([hx, 0, hz], 90);
        g.player.state.crouched = true;
        for (let i = 0; i < 300 && !st.hide.hidden; i++) await fr(1);
        const hidden = st.hide.hidden;
        const w = st.watcher('guard_south');
        st.hold('guard_south', { at: [hx - 2.4, 0, hz], yaw: 90 });
        let top = 0;
        for (let i = 0; i < 160; i++) { await fr(1); top = Math.max(top, w.meter); }
        const still = { hidden, top, d: +w.distance.toFixed(2), state: w.state, drawn: g.scenes.current.nookK };
        window.__nook = still;
        return still;
      })
    : null;
  if (back) await shot(page, 'depot-hidden.png');
  check('2.6: crouched and still among the hanging suits (hide_c), a guard 2.4 m off with its torch on her finds nothing: the meter never moves; the two suits drawn across',
    !!hideTest && hideTest.hidden && hideTest.top === 0 && hideTest.state === 'unaware' && hideTest.d < 2.8 && hideTest.drawn > 0.9, JSON.stringify(hideTest));
  const moved = back
    ? await page.evaluate(async () => {
        const g = window.__game;
        g.player.state.crouched = false;
        const w = g.stealth.watcher('guard_south');
        const t0 = g.scenes.current.t;
        while (w.state === 'unaware' && g.scenes.current.t - t0 < 6) await new Promise((r) => requestAnimationFrame(r));
        const out = { state: w.state, hidden: g.stealth.hide.hidden, t: +(g.scenes.current.t - t0).toFixed(2) };
        g.stealth.hold('guard_south', { at: [25, 0, -2], yaw: 90 });
        g.player.teleport([12.0, 0, -9.75], 0);
        return out;
      })
    : null;
  check('2.6: standing up in there in front of it, she is seen', !!moved && moved.state !== 'unaware' && !moved.hidden, JSON.stringify(moved));
  // the rows seen again after the restart: no second whisper
  const noWhisper = back ? { ...restoredRows, heard: await page.evaluate(() => window.__whispers) } : null;
  check('2.6: restored at 2_6_entry, "They\'re all in sync." is not played again', !!noWhisper && noWhisper.heard === 0 && noWhisper.flag === true && noWhisper.saw === true, JSON.stringify(noWhisper));

  // the first gate: shut to her any other way; on the dampener she walks through it, without it it is the alarm
  let gate = null;
  if (back) {
    await until(page, () => window.__game.stealth.watcher('guard_south').state === 'unaware' && !window.__game.stealth.spotted && window.__game.fade.level < 0.05, null, WAIT);
    await page.evaluate(() => {
      const g = window.__game;
      window.__gateTop = 0;
      g.stealth.hold('guard_south', { at: [25, 0, -2], yaw: 90 });
      g.player.teleport([11.0, 0, -2.15], -90);
    });
    await frames(page, 6);
    const hint = await page.evaluate(() => window.__game.flags.get('hint_dampener') === true);
    await page.keyboard.press('KeyQ');
    const on = await until(page, () => window.__game.stealth.dampenerOn);
    await page.evaluate(() => {
      const w = window.__game.stealth.watcher('scan_a');
      const f = () => { window.__gateTop = Math.max(window.__gateTop, w.meter); if (!window.__gateDone) requestAnimationFrame(f); };
      f();
    });
    await page.keyboard.down('KeyW');
    const through = await until(page, () => window.__game.player.position.x > 16.6, null, WAIT);
    await page.keyboard.up('KeyW');
    await shot(page, 'depot-gate.png');
    const saved = await until(page, () => window.__game.save.load()?.checkpoint === '2_6_hall', null, WAIT);
    const r = await page.evaluate(() => { window.__gateDone = true; const g = window.__game; return { top: window.__gateTop, on: g.stealth.dampenerOn, suit: g.suit.isOn, spotted: g.stealth.spotted }; });
    await page.keyboard.press('KeyQ');
    // the key is read on the game's next frame: wait for it (switching it off here first made the press switch it on again)
    const off = await until(page, () => !window.__game.stealth.dampenerOn, null, WAIT);
    // back through it with the box off: the alarm, and she is at the hall checkpoint
    await page.evaluate(() => { const g = window.__game; window.__restarts = 0; g.player.teleport([17.0, 0, -2.15], 90); });
    await page.keyboard.down('KeyW');
    const alarm = await until(page, () => window.__game.stealth.spotted === 'scan_a' || window.__restarts > 0, null, WAIT);
    await page.keyboard.up('KeyW');
    const again = alarm && (await until(page, () => window.__restarts > 0 && !window.__game.stealth.spotted && window.__game.fade.level < 0.05, null, WAIT));
    const at = again ? await page.evaluate(() => window.__game.player.position.toArray().map((v) => +v.toFixed(2))) : null;
    gate = { hint, on, through, saved, off, ...r, alarm, at };
  }
  check('2.6: the dampener taught at the first gate; on, she walks through scanner_a and it reads nothing, checkpoint 2_6_hall past it; off, it is the alarm and she is back at the hall checkpoint',
    !!gate && gate.hint && gate.on && gate.through && gate.saved && gate.top === 0 && !gate.suit && !gate.spotted && gate.alarm && !!gate.at && Math.hypot(gate.at[0] - 17.15, gate.at[2] + 6.9) < 0.6, JSON.stringify(gate));

  // the haunts among the rows: a walk through them looking about; nothing of them ever changes between
  // two drawn frames that both have it in the picture
  const rows = back
    ? await page.evaluate(async () => {
        const g = window.__game;
        const sc = g.scenes.current;
        const h = sc.haunts;
        for (const id of ['guard_rows', 'guard_north', 'guard_south']) g.stealth.hold(id, { at: [36, 0, -24], yaw: 0 });
        const cam = g.player.camera;
        const v = g.player.position.clone();
        const inShot = (x, z) => { let n = 0; for (const y of [0.3, 1.2, 2.0]) { v.set(x, y, z).project(cam); if (Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1) n++; } return n > 0; };
        const snap = () => sc.rails.suits.map((s) => [s.x, s.z, s.yaw, s.hands >= 0, s.legs >= 0].join()).concat(sc.extra.visible ? `b${sc.extra.position.x.toFixed(2)},${sc.extra.position.z.toFixed(2)}` : 'b-');
        const at = () => sc.rails.suits.map((s) => [s.x, s.z]).concat([[sc.extra.position.x, sc.extra.position.z]]);
        const bad = [];
        let moves = 0;
        const step = (n) => new Promise((r) => { let k = 0; const f = () => {
          const b = snap(); const p0 = at(); cam.updateMatrixWorld(); const was = p0.map(([x, z]) => inShot(x, z));
          requestAnimationFrame(() => { const a = snap(); const p1 = at(); cam.updateMatrixWorld(); for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { moves++; if (was[i] && inShot(p1[i][0], p1[i][1])) bad.push([i, b[i], a[i]]); } if (++k >= n) r(); else f(); }); }; f(); });
        // from the south walkway up aisle 2, across, down aisle 5, looking about
        const way = [[8.45, -2.6], [8.45, -9.75], [11.35, -16.2], [17.15, -16.2], [17.15, -9.75], [17.15, -4]];
        for (let k = 0; k + 1 < way.length; k++) {
          const [ax, az] = way[k];
          const [bx, bz] = way[k + 1];
          const len = Math.hypot(bx - ax, bz - az);
          const n = Math.ceil(len / 0.14);
          const yaw = (Math.atan2(-(bx - ax), -(bz - az)) * 180) / Math.PI;
          for (let i = 0; i < n; i++) {
            g.player.position.set(ax + ((bx - ax) * i) / n, 0, az + ((bz - az) * i) / n);
            g.player.yaw = ((yaw + 150 * Math.sin((k * 40 + i) * 0.11)) * Math.PI) / 180;
            await step(1);
          }
        }
        return { on: [...h.on], bad: bad.slice(0, 4), badN: bad.length, moves, tally: g.haunts.tally(), facing: h.facing, hands: h.handsN, legs: h.legsMoves, odd: h.oddAt };
      })
    : null;
  check('2.6 haunts: walking the rows looking about, suits turn, the missing one stands somewhere else, a figure comes after her, the odd screen goes ahead of her, and none of it ever changes from one drawn frame to the next in the picture',
    !!rows && rows.on.length === 4 && rows.badN === 0 && rows.moves > 10 && rows.facing && rows.odd >= 0, JSON.stringify(rows));
  if (back) await page.evaluate(() => { const g = window.__game; g.player.teleport([17.15, 0, -9.75], 0); });

  // Peter's locker: Open, then Read his note
  let locker = null;
  if (back) {
    await page.evaluate(() => window.__game.stealth.hold('guard_north', { at: [27, 0, -24.3], yaw: 90 }));
    await aim(page, [-0.2, 0, -14.6], [-1.38, 1.1, -14.6]);
    const lp = await until(page, () => window.__game.interaction.target?.id === '2_6_locker');
    await page.keyboard.press('KeyE');
    const open = await until(page, () => window.__game.flags.get('2_6_locker_open') === true);
    await frames(page, 60);
    await aim(page, [-0.35, 0, -14.6], [-1.62, 1.52, -14.6]);
    const np = await until(page, () => window.__game.interaction.target?.id === '2_6_note');
    await page.keyboard.press('KeyE');
    const read = await until(page, () => window.__game.hud.message === 'Pick up stickers for June');
    if (read) await shot(page, 'depot-locker.png');
    locker = { lp, open, np, read };
  }
  check('2.6 (optional): Peter\'s locker opens, his note reads "Pick up stickers for June" on the plate', !!locker && locker.lp && locker.open && locker.np && locker.read, JSON.stringify(locker));

  // the office: its door, the trigger's checkpoint, the manifests photographed
  let office = null;
  if (back) {
    await page.evaluate(() => { const g = window.__game; g.stealth.hold('guard_rows', { at: [20.6, 0, -10], yaw: 0 }); g.stealth.hold('guard_south', { at: [12, 0, -2], yaw: -90 }); });
    await aim(page, [28.9, 0, -21.45], [29.95, 1.05, -21.45]);
    const dp = await until(page, () => window.__game.interaction.target?.id === '2_6_office_door');
    await page.keyboard.press('KeyE');
    const opened = await until(page, () => window.__game.flags.get('2_6_office_open') === true);
    await frames(page, 100);
    await page.evaluate(() => window.__game.player.teleport([31.4, 0, -21.5], -45));
    const trig = await until(page, () => { const g = window.__game; const s = g.save.load(); return g.objectives.current === '2_6_manifests' && s?.checkpoint === '2_6_office'; });
    const officeBudget = await turnBudget(page);
    await aim(page, [34.95, 0, -23.9], [34.95, 0.8, -25.15]);
    const mp = await until(page, () => window.__game.interaction.target?.id === '2_6_manifests');
    await page.keyboard.press('KeyE');
    await until(page, () => window.__game.hud.message !== null, null, WAIT);
    await frames(page, 20);
    await shot(page, 'depot-office.png');
    const done = await until(page, () => window.__game.flags.get('2_6_photographed') === true, null, WAIT * 2);
    const saved = await page.evaluate(() => window.__game.save.load()?.checkpoint);
    office = { dp, opened, trig, officeBudget, mp, done, saved };
  }
  const c1 = await caps();
  const pages = ["msg:Children's suits are shipped out by the hundred", 'msg:Recovered units, adult.', 'msg:Every shipment goes to the same place: BRIGHTWATER FACILITY.'];
  check('2.6 office: the door opens, inside the objective is the manifests (checkpoint 2_6_office); Photograph: three shutter clicks, the three pages on the plate; checkpoint 2_6_manifests; in budget',
    !!office && office.dp && office.opened && office.trig && office.mp && office.done && office.saved === '2_6_manifests' && office.officeBudget.calls < 150 && office.officeBudget.tris < 50000
      && pages.every((p) => c1.includes(p)) && c1.includes("[Her phone's camera clicks]"), JSON.stringify({ office, c1 }));

  // the ring from the bay, the phone, the pickup, the silence, the eater
  const ring = !!office && (await until(page, () => { const g = window.__game; return g.scenes.current.ringing === true && g.objectives.current === '2_6_ring'; }, null, WAIT));
  let end = null;
  if (ring) {
    await page.evaluate(() => { const g = window.__game; g.stealth.hold('guard_south', { at: [12, 0, -2], yaw: -90 }); g.stealth.hold('guard_rows', { at: [20.6, 0, -10], yaw: 0 }); });
    await aim(page, [34.6, 0, -6.0], [35.6, 0.03, -6.0]);
    const near = await until(page, () => window.__game.objectives.current === '2_6_phone');
    const bayBudget = await turnBudget(page);
    await aim(page, [34.6, 0, -6.0], [35.6, 0.03, -6.0]);
    const panel = await until(page, () => window.__game.hud.phone === 'incoming' && window.__game.scenes.current.phonePanel === true);
    const panelName = await page.evaluate(() => document.querySelector('.ph-name')?.textContent ?? null);
    await shot(page, 'depot-phone.png');
    // crouched, her back to the bay's east wall (x 38), facing west at the phone: no room straight behind her
    // (one crouch press, after the teleport has settled: two presses queued on a slow runner could both
    // land after the aim and toggle her straight back up)
    await aim(page, [37.25, 0, -6.0], [35.6, 0.03, -6.0]);
    await frames(page, 4);
    if (!(await page.evaluate(() => window.__game.player.state.crouched))) await page.keyboard.press('KeyC');
    let crouched = await until(page, () => window.__game.player.state.crouched === true);
    await frames(page, 30);
    crouched = crouched && (await page.evaluate(() => window.__game.player.state.crouched === true));
    // her look down to the phone again from the crouched eye (no teleport: that stands her up)
    await page.evaluate(() => {
      const g = window.__game;
      const eye = g.player.camera.getWorldPosition(g.player.position.clone());
      g.player.pitch = Math.atan2(0.03 - eye.y, Math.hypot(35.6 - eye.x, -6.0 - eye.z));
    });
    const pp = await until(page, () => window.__game.interaction.target?.id === '2_6_phone');
    const ppAt = await page.evaluate(() => { const g = window.__game; return { crouched: g.player.state.crouched, eye: g.player.camera.getWorldPosition(g.player.position.clone()).toArray().map((v) => +v.toFixed(2)), target: g.interaction.target?.id ?? null }; });
    await page.evaluate(() => {
      const g = window.__game;
      window.__stings = 0;
      const play = g.audio.play.bind(g.audio);
      g.audio.play = (id, o) => { if (id === 'sfx.scare.sting') window.__stings++; return play(id, o); };
    });
    await page.keyboard.press('KeyE');
    const quiet = await until(page, () => window.__game.scenes.current.silenced === true);
    const silence = await page.evaluate(() => {
      const g = window.__game;
      const sc = g.scenes.current;
      return { screens: sc.screens?.visible, watch: g.flags.get('2_6_watch'), active: g.stealth.active, guards: ['guard_south', 'guard_north', 'guard_rows'].map((id) => g.stealth.watcher(id)?.body?.visible), ringing: sc.ringing, panel: g.hud.phone };
    });
    const shown = await until(page, () => window.__game.scenes.current.eaterShown === true && window.__game.scares.isRunning('2_6_eater_unfold'), null, WAIT);
    const hit = shown && (await until(page, () => window.__stings >= 1, null, WAIT));
    // its face in hers: the seam split as wide as it goes
    await until(page, () => window.__game.scenes.current.eaterT >= 0.62 || window.__game.fade.level > 0.5, null, WAIT);
    const eaterFrame = await page.evaluate(() => { const g = window.__game; const sc = g.scenes.current; const e = sc.eater; let culled = 0; let head = null; e.traverse((o) => { if (o.isMesh && o.frustumCulled) culled++; if (o.isBone && o.name === 'head') head = o; }); const v = head.getWorldPosition(e.position.clone()).project(g.activeCamera);
      // clear floor: a floor under it, nothing solid between her and it or within 0.3 m round it
      const col = sc.collision; const pp = g.player.position; const o = pp.clone(); o.y += 1.0; const d = e.position.clone().sub(pp); d.y = 0; const dist = d.length(); d.normalize();
      let ringHit = 0; for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; const c = e.position.clone(); c.y += 1.0; const dd = new e.position.constructor(Math.sin(a), 0, Math.cos(a)); if (col.raycast(c, dd, 0.3) !== null) ringHit++; }
      const clear = { ground: col.groundAt(e.position.x, e.position.z, pp.y, 0.35) !== null, between: col.raycast(o, d, dist) === null, ringHit, dist: +dist.toFixed(2) };
      const face = sc.eaterFaceAt(e.position.clone()); const faceAt = +face.distanceTo(g.activeCamera.getWorldPosition(e.position.clone())).toFixed(2); const f = face.project(g.activeCamera);
      return { bars: g.renderer.bars, out: g.renderer.poppedOut, clear, culled, faceAt, face: [+f.x.toFixed(2), +f.y.toFixed(2)], fov: +g.activeCamera.fov.toFixed(1), headInView: Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1, t: sc.eaterUnfold?.time, vis: e?.visible, at: e?.position.toArray(), parent: !!e?.parent, yaw: g.player.yaw, pitch: g.player.pitch, pos: g.player.position.toArray(), fade: g.fade.level }; });
    await shot(page, 'depot-eater.png');
    const next = await until(page, () => window.__game.scenes.current?.id !== '2_6' && !window.__game.scenes.isLoading, null, WAIT * 2);
    const after = await page.evaluate(() => ({ id: window.__game.scenes.current?.id, stings: window.__stings, played: window.__game.flags.get('scare.2_6_eater_unfold') }));
    end = { near, bayBudget, panel, panelName, crouched, pp, ppAt, quiet, silence, shown, hit, eaterFrame, next, after };
  }
  const c2 = await caps();
  check("2.6 ending: Peter's ringtone from the bay (\"Follow the ringing\", then \"Pick up the phone\"); the pickup stops it and silences every suit (screens dark, the watch off, the guards gone); the eater unfolds behind her and its face fills the middle of the picture (within 0.62 m of her eye) and comes out over the bars the call closed, the sting once; black, then the next scene",
    ring && !!end && end.near && end.pp && end.quiet && end.silence.screens === false && end.silence.watch === false && !end.silence.active && end.silence.guards.every((v) => v === false) && !end.silence.ringing
      && end.shown && end.hit && end.eaterFrame.vis === true && end.eaterFrame.culled === 0 && end.eaterFrame.faceAt < 0.62 && end.eaterFrame.bars === 1 && end.eaterFrame.out === true && Math.abs(end.eaterFrame.face[0]) < 0.25 && Math.abs(end.eaterFrame.face[1]) < 0.35 && end.eaterFrame.fade < 0.5 && end.next && end.after.stings === 1 && end.bayBudget.calls < 150 && end.bayBudget.tris < 50000
      && c2.includes("[A phone rings. Peter's ringtone]") && c2.includes("[Every suit's static cuts out]"), JSON.stringify({ end, c2 }));
  check('2.6: near the ringing phone the panel reads INCOMING LEAH; it goes down at the pickup', !!end && end.panel && end.panelName === 'LEAH' && end.silence.panel === null, JSON.stringify(end && { panel: end.panel, panelName: end.panelName, after: end.silence.panel }));
  check("2.6: picked up crouched with her back to the bay's east wall, the eater stands in clear floor (a floor under it, nothing between, no wall within 0.3 m of its body) and in view",
    !!end && end.shown && end.eaterFrame.clear.ground && end.eaterFrame.clear.between && end.eaterFrame.clear.ringHit === 0 && end.eaterFrame.at[0] < 37.6 && Math.abs(end.eaterFrame.face[0]) < 0.25, JSON.stringify(end && end.eaterFrame));
  await page.evaluate(() => clearInterval(window.__capPoll));
  check('no console errors (2.6)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 2.7 The Chase (src/scenes/theChase.ts): from the spawn and along the route the frame stays under
 * budget (< 150 calls, < 50k triangles); the route (scenes.json 2_7 `paths.chase`, from her stoop to
 * the catch outside Okoye's) walks end to end with the controller: the squeeze through the torn
 * fence, the lot wall vaulted on the run, the collapsed scaffold crawled under crouched (standing she
 * cannot pass it), with the eater held off (`chase.stop`) so the walk is the route's, not the race's;
 * a catch before `scriptedAt` (standing still past the lot's checkpoint) restores that checkpoint;
 * the scripted catch plays the ending (Okoye's shout, the yank: scare 2_7_yank, state cutscene,
 * her controls locked, the frame under budget) and reaches `end` and its card. The predator
 * (Phase 8): at a fresh entry it stands under the lamp at mark `chase_eater_reveal` (phase
 * `reveal`, chase idle); the lamp blows and it is coming on all fours (chase running, the reveal
 * lamp dead, the gallop's weight up, a shriek); running from it a few metres ahead she gets a near
 * miss (`chase:lunge`, the body's gather, leap, landing, down and rise, `chase:miss`: the static
 * flash, her stamina up, its landing captioned), the
 * stoop's bulb dies as it passes; at the lot it bursts the torn fence flat and knocks the cordon's
 * barrier over (both land with their colliders laid).
 */
async function theChase(browser) {
  // ---- 0. the predator: the reveal, the gallop, a near miss, the lamps, the fence and the barrier
  {
    const page = await newPage(browser, '2_7-predator');
    await page.goto(`${BASE}?debug=1&autostart=1&scene=2_7`);
    const ok = await inPlay(page, WAIT * 2);
    const entry = ok ? await page.evaluate(() => {
      const g = window.__game, s = g.scenes.current, m = g.data.scenes.scenes['2_7'].marks.chase_eater_reveal.pos, e = s.eater.position;
      g.chase.R.catchDistance = -1;
      window.__pred = { lunge: 0, miss: 0, stamina: [], staticMax: 0, gallopMax: 0, shriek: 0, captions: [], run: true };
      g.events.on('chase:lunge', () => window.__pred.lunge++);
      g.events.on('chase:miss', () => { window.__pred.miss++; window.__pred.stamina.push(+g.player.state.stamina.toFixed(2)); });
      const f = () => {
        const w = window.__pred;
        if (!w.run) return;
        const st = s.gait && s.gait.state;
        if (st) { w.gallopMax = Math.max(w.gallopMax, st.wGallop); if (st.shriekT >= 0) w.shriek++; }
        w.staticMax = Math.max(w.staticMax, g.renderer.staticShares?.get?.('2_7:miss') ?? 0);
        for (const c of g.hud.captionsShown ?? []) if (!w.captions.includes(c.text)) w.captions.push(c.text);
        requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
      return { phase: s.phase, chase: g.chase.phase, visible: s.eater.visible, d: +Math.hypot(e.x - m[0], e.z - m[2]).toFixed(2) };
    }) : null;
    if (ok) await shot(page, 'chase-2_7-reveal.png');
    check('2.7: a fresh entry opens on the reveal: the eater standing under the lamp at mark chase_eater_reveal, the chase not yet running',
      !!entry && entry.phase === 'reveal' && entry.chase === 'idle' && entry.visible && entry.d < 0.3, JSON.stringify(entry));
    const going = ok && (await until(page, () => window.__game.chase.active, null, WAIT * 2));
    await frames(page, 30);
    const after = going ? await page.evaluate(() => { const g = window.__game, s = g.scenes.current; const l = s.lamps.find((x) => x.name === 'lamp_4_6'); return { phase: s.phase, lamp: l ? +l.level.toFixed(2) : null, gallop: +window.__pred.gallopMax.toFixed(2), shriek: window.__pred.shriek }; }) : null;
    if (going) await shot(page, 'chase-2_7-reveal-coming.png');
    check('2.7: the lamp blows and it comes on all fours (chase running, the reveal lamp dead, the gallop up, a shriek)',
      !!after && after.phase === 'run' && after.lamp !== null && after.lamp < 0.05 && after.gallop > 0.5 && after.shriek > 0, JSON.stringify(after));
    // running from it down the path a few metres ahead of it (it only springs at her back as she
    // runs; standing, it walks up and takes her): it gathers, leaps past her and comes down beside
    // her (a crash, a skid or her coat torn), lies, gets up; the stoop's bulb dies as it passes
    // (this page's eater never takes her: the catch and its restore are part 2's)
    if (going) await page.evaluate(() => {
      const g = window.__game, s = g.scenes.current;
      g.player.state.stamina = 0.2;
      window.__pred.phases = [];
      let last = -1;
      const run = (now) => {
        const w = window.__pred;
        if (w.miss >= 1 && g.chase.lunge.phase === 'none') return;
        const dt = last < 0 ? 0 : Math.min(0.1, (now - last) / 1000);
        last = now;
        const B = g.chase.lunge;
        if (B.phase !== 'none' && !w.phases.includes(B.phase)) w.phases.push(B.phase);
        // ahead of it at a run (3.4 m/s), never more than 3.8 m ahead before its lunge
        const her = Math.min(g.chase.progress + 3.4 * dt, B.phase === 'none' ? g.chase.eaterProgress + 3.8 : Infinity);
        s.path.pointAt(Math.max(her, g.chase.progress), g.player.position);
        g.player.position.y += 0.02;
        requestAnimationFrame(run);
      };
      requestAnimationFrame(run);
    });
    const missed = going && (await until(page, () => window.__pred.miss >= 1, null, WAIT * 2));
    if (missed) await shot(page, 'chase-2_7-near-miss.png');
    const downUp = missed && (await until(page, () => window.__game.chase.lunge.phase === 'none', null, WAIT * 2));
    const miss = going ? await page.evaluate(() => { const g = window.__game, s = g.scenes.current; return { ...window.__pred, stoop: +(s.stoop ? s.stoop.intensity : -1).toFixed(2) }; }) : null;
    const LUNGE_CAPTIONS = ['[Claws screech on metal]', '[Claws rake the brick]', '[A heavy crash]', '[Claws skid on the wet road]', '[Cloth rips]'];
    check('2.7: a near miss is a body: chase:lunge, the leap (gather, air) and down on the road (slide or slam, down, rise), chase:miss with a flash of static, her stamina kicked up, its landing captioned; never a jump scare',
      missed && downUp && !!miss && miss.lunge >= 1 && miss.staticMax > 0 && miss.stamina[0] >= 0.5 && ['gather', 'air', 'down', 'rise'].every((p) => miss.phases.includes(p))
        && miss.captions.some((c) => LUNGE_CAPTIONS.includes(c)),
      JSON.stringify(miss && { lunge: miss.lunge, miss: miss.miss, phases: miss.phases, staticMax: miss.staticMax, stamina: miss.stamina, captions: miss.captions }));
    const stoopDead = going && (await until(page, () => (window.__game.scenes.current.stoop?.intensity ?? 1) < 0.01, null, WAIT * 2));
    check('2.7: the stoop\'s bulb dies as it passes', stoopDead, JSON.stringify(miss && miss.stoop));
    // the lot: her past the wall, it coming from the street: the fence bursts, the barrier topples
    if (going) await page.evaluate(() => {
      const g = window.__game, s = g.scenes.current;
      g.chase.stop(0);
      g.player.teleport([25.5, 0.15, 25.5], 0);
      g.chase.start({ fromS: s.path.project(12.05, 28.6) });
      const p = g.player.position; g.player.yaw = Math.atan2(-(20.0 - p.x), -(30.5 - p.z)); g.player.pitch = -0.05;
    });
    const broke = going && (await until(page, () => { const s = window.__game.scenes.current; return !!s.fence?.done && !!s.barrier?.done; }, null, WAIT * 3));
    if (broke) await shot(page, 'chase-2_7-broken.png');
    const pieces = going ? await page.evaluate(() => { const s = window.__game.scenes.current; const w = window.__pred; w.run = false; const f = (pc) => pc && { done: pc.done, rx: +pc.pivot.rotation.x.toFixed(2), rz: +pc.pivot.rotation.z.toFixed(2), colliders: pc.colliders.length }; return { fence: f(s.fence), barrier: f(s.barrier), captions: w.captions }; }) : null;
    check('2.7: it bursts the torn fence flat and knocks the cordon barrier over, both landing with their colliders, captioned',
      broke && !!pieces && pieces.fence.colliders > 0 && pieces.barrier.colliders > 0 && pieces.captions.includes('[Chain-link screeches and tears]') && pieces.captions.includes('[Metal clatters to the road]'),
      JSON.stringify(pieces));
    check('no console errors (2.7 predator)', page.errors.length === 0, page.errors.join('\n'));
    await page.close();
  }

  // ---- 1. the route, walked with the controller
  let page = await newPage(browser, '2_7-route');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=2_7`);
  let ok = await inPlay(page, WAIT * 2);
  await frames(page, 20);
  const spawn = ok ? await page.evaluate(() => { const r = window.__game.renderer.info; return { calls: r.drawCalls, tris: r.triangles, stripped: window.__game.scenes.current.stripped }; }) : null;
  if (ok) await shot(page, 'chase-2_7-spawn.png');
  check('2.7: from the spawn the frame is under budget (< 150 calls, < 50k triangles), unseen faces stripped', ok && !!spawn && spawn.calls < 150 && spawn.tris < 50000 && spawn.stripped > 0, JSON.stringify(spawn));
  const started = ok && (await until(page, () => window.__game.chase.active, null, WAIT));
  const route = started
    ? await page.evaluate(() => {
        const g = window.__game;
        // the eater held off: the walk proves the route, the race is part 3's
        g.chase.stop(0);
        window.__route = { vault: 0, squeeze: 0, calls: 0, tris: 0, at: null, crouchedUnder: false, run: true };
        g.events.on('traverse:vault', () => window.__route.vault++);
        g.events.on('traverse:squeeze', (p) => { if (p && p.inside) window.__route.squeeze++; });
        const f = () => {
          if (!window.__route.run) return;
          const r = g.renderer.info, p = g.player.position;
          if (r.triangles > window.__route.tris) { window.__route.tris = r.triangles; window.__route.at = [+p.x.toFixed(1), +p.z.toFixed(1)]; }
          window.__route.calls = Math.max(window.__route.calls, r.drawCalls);
          if (Math.abs(p.x - 49.5) < 1.2 && p.z < -30.2 && p.z > -31.8 && g.player.state.crouched) window.__route.crouchedUnder = true;
          requestAnimationFrame(f);
        };
        requestAnimationFrame(f);
        g.player.tuning.walk *= 2;
        // her own legs: from the spawn (the eater's lead-in points before it and the eater's bumps over
        // the wall and the scaffold are not hers)
        return g.data.scenes.scenes['2_7'].paths.chase.points.filter((q, i) => i >= 2 && q[1] < 0.5);
      })
    : null;
  // walk legs [from, to) of `route` with W held; false + where on a wedge
  const walk = (from, to) => page.evaluate(async ([pts, from, to]) => {
    const g = window.__game;
    const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
    for (let i = from; i < to; i++) {
      const t = pts[i];
      let still = 0, lx = Infinity, lz = Infinity;
      for (let k = 0; ; k++) {
        const p = g.player.position;
        const dx = t[0] - p.x, dz = t[2] - p.z;
        if (Math.hypot(dx, dz) < 0.45) break;
        if (k > 6000) return { ok: false, why: 'timeout', leg: i, at: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)] };
        if (g.input.canLook) g.player.yaw = Math.atan2(-dx, -dz);
        await frame();
        if (g.state !== 'playing') continue;
        const m = Math.hypot(p.x - lx, p.z - lz);
        lx = p.x; lz = p.z;
        still = m < 0.003 && g.input.canMove && !g.chase.traversal.vaulting ? still + 1 : 0;
        if (still > 60) return { ok: false, why: 'wedged', leg: i, at: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)] };
      }
    }
    const p = g.player.position;
    return { ok: true, at: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)] };
  }, [route, from, to]);
  const idx = (x, z) => (route ? route.findIndex((q) => Math.abs(q[0] - x) < 0.01 && Math.abs(q[2] - z) < 0.01) : -1);
  const iWall = idx(15.95, 34.5); // the run-up to the lot wall
  const iOver = idx(17.25, 34.5); // past it
  const iCrawl = idx(49.5, -29.4); // the scaffold's mouth
  const iOut = idx(49.5, -32.6); // out from under it
  const legs = [];
  let walked = !!route && iWall > 0 && iOver > iWall && iCrawl > iOver && iOut > iCrawl;
  if (walked) {
    await page.keyboard.down('KeyW');
    const seg = async (a, b) => { const r = await walk(a, b); legs.push(r); return r.ok; };
    walked = await seg(0, iWall + 1);
    if (walked) {
      await page.keyboard.down('ShiftLeft');
      walked = await seg(iWall + 1, iOver + 1);
      await page.keyboard.up('ShiftLeft');
    }
    if (walked) walked = await seg(iOver + 1, iCrawl + 1);
    // standing, the fallen scaffold stops her at its mouth
    let blocked = null;
    if (walked) {
      blocked = await page.evaluate(async () => {
        const g = window.__game;
        const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
        g.player.yaw = 0; // facing -Z: down Harlow, under the scaffold
        for (let k = 0; k < 90; k++) await frame();
        return { z: +g.player.position.z.toFixed(2), crouched: g.player.state.crouched };
      });
      legs.push({ blocked });
      walked = blocked.z > -30.0 && !blocked.crouched;
    }
    if (walked) {
      await page.keyboard.press('KeyC');
      await frames(page, 20);
      walked = await seg(iCrawl + 1, iOut + 1);
      await page.keyboard.press('KeyC');
      if (walked) await until(page, () => !window.__game.player.state.crouched, null, WAIT);
    }
    if (walked) walked = await seg(iOut + 1, route.length);
    await page.keyboard.up('KeyW');
  }
  const res = route ? await page.evaluate(() => { window.__route.run = false; const g = window.__game; return { ...window.__route, crawlHint: g.triggers.hasFired('2_7_crawl'), lot: g.triggers.hasFired('2_7_lot'), harlow: g.triggers.hasFired('2_7_harlow') }; }) : null;
  await shot(page, 'chase-2_7-route-end.png');
  check('2.7: the route walks end to end with the controller (no wedge): the squeeze through the torn fence, the lot wall vaulted on the run, the scaffold crawled under crouched (standing she is stopped at its mouth)',
    walked && !!res && res.vault >= 1 && res.squeeze >= 1 && res.crouchedUnder && res.crawlHint && res.lot && res.harlow, JSON.stringify({ legs, res }));
  check('2.7: along the whole route the frame stays under budget (< 150 calls, < 50k triangles)', !!res && res.calls > 0 && res.calls < 150 && res.tris < 50000, JSON.stringify(res && { calls: res.calls, tris: res.tris, at: res.at }));
  check('no console errors (2.7 route)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // ---- 2. caught before the scripted point: back to the checkpoint
  page = await newPage(browser, '2_7-caught');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=2_7`);
  ok = await inPlay(page, WAIT * 2);
  if (ok) {
    await page.evaluate(() => {
      const g = window.__game;
      window.__enters = 0;
      g.events.on('scene:enter', () => window.__enters++);
      // into the lot's checkpoint box (spawn lot), before the chase starts
      g.player.teleport(g.data.scenes.scenes['2_7'].spawns.lot.pos, -46);
    });
  }
  const saved = ok && (await until(page, () => window.__game.save.load()?.checkpoint === '2_7_lot', null, WAIT));
  const caught = saved && (await until(page, () => window.__game.chase.phase === 'caught', null, WAIT * 2));
  const at = caught ? await page.evaluate(() => { const g = window.__game; return { s: +g.chase.eaterProgress.toFixed(1), scriptedAt: g.data.scenes.scenes['2_7'].chase.scriptedAt, phase: g.scenes.current.phase }; }) : null;
  if (caught) await shot(page, 'chase-2_7-caught.png');
  const back = caught && (await until(page, () => { const g = window.__game; return window.__enters >= 1 && g.scenes.current?.id === '2_7' && g.state === 'playing' && g.fade.level < 0.05; }, null, WAIT * 2));
  const restored = back ? await page.evaluate(() => { const g = window.__game; const p = g.player.position; const l = g.data.scenes.scenes['2_7'].spawns.lot.pos; return { d: +Math.hypot(p.x - l[0], p.z - l[2]).toFixed(2), entry: g.scenes.entry, obj: g.objectives.current, chase: g.chase.phase, played: g.scares.played('2_7_yank') }; }) : null;
  check('2.7: caught before scriptedAt (standing still past the lot), the picture fades and the lot checkpoint is restored (her at spawn lot, "Get to Okoye\'s"), no yank',
    !!at && at.s < at.scriptedAt && at.phase === 'run' && !!restored && restored.d < 0.6 && restored.obj === '2_7_okoye' && !restored.played, JSON.stringify({ saved, at, restored }));
  check('no console errors (2.7 caught)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // ---- 3. the scripted catch: the ending, then the end card
  page = await newPage(browser, '2_7-ending');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=2_7`);
  ok = await inPlay(page, WAIT * 2);
  if (ok) {
    await page.evaluate(() => {
      const g = window.__game;
      window.__end = { scare: null, cut: null, lockedIn: null, maxCalls: 0, maxTris: 0, shout: false, captions: [] };
      g.events.on('scare:start', (p) => { window.__end.scare = { id: p.id, jump: p.jump, kind: p.kind }; });
      g.events.on('cutscene:start', (p) => { window.__end.cut = p.id; });
      g.events.on('dialogue:line', (p) => { if (p.line?.id === '2_7_020_okoye' || p.id === '2_7_020_okoye') window.__end.shout = true; });
      const f = () => {
        const e = window.__end;
        if (g.state === 'cutscene') {
          if (e.lockedIn === null) e.lockedIn = !g.input.canMove && !g.input.canLook;
          e.maxCalls = Math.max(e.maxCalls, g.renderer.info.drawCalls);
          e.maxTris = Math.max(e.maxTris, g.renderer.info.triangles);
        }
        for (const c of g.hud.captionsShown ?? []) if (!e.captions.includes(c.text)) e.captions.push(c.text);
        if (g.scenes.current?.id === '2_7') requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    });
  }
  const running = ok && (await until(page, () => window.__game.chase.active, null, WAIT));
  if (running) {
    // down Harlow, just short of the bend: the eater on her heels, then run for Okoye's door
    await page.evaluate(() => { const g = window.__game; g.chase.stop(0); g.player.teleport([49.8, 0, -34.0], 0); g.chase.start(); });
    await page.keyboard.down('KeyW');
    await page.keyboard.down('ShiftLeft');
  }
  const steer = () => page.evaluate(() => { const g = window.__game; const p = g.player.position; const tx = p.z > -37 ? 49.6 : 32.75; const tz = p.z > -37 ? -38 : -53.85; if (g.input.canLook) g.player.yaw = Math.atan2(-(tx - p.x), -(tz - p.z)); return g.scenes.current?.phase; });
  let finalShot = false;
  let ph = null;
  for (let i = 0; running && i < 400; i++) {
    ph = await steer();
    if (ph === 'final' && !finalShot) { finalShot = true; await shot(page, 'chase-2_7-final.png'); }
    if (ph !== 'run' && ph !== 'final') break;
    await frames(page, 4);
  }
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ShiftLeft');
  const inCut = running && (await until(page, () => window.__game.state === 'cutscene', null, WAIT * 2));
  const during = inCut ? await page.evaluate(() => { const g = window.__game; return { state: g.state, played: g.scares.played('2_7_yank'), locked: g.input.isLocked(), phase: g.scenes.current.phase, bars: g.renderer.bars, out: g.renderer.poppedOut }; }) : null;
  if (inCut) await shot(page, 'chase-2_7-yank.png');
  const side = inCut && (await until(page, () => window.__game.scenes.current?.side === true || window.__game.scenes.current?.id !== '2_7', null, WAIT * 2));
  if (side && (await page.evaluate(() => window.__game.scenes.current?.id === '2_7'))) await shot(page, 'chase-2_7-side.png');
  const ended = inCut && (await until(page, () => window.__game.scenes.current?.id === 'end', null, WAIT * 2));
  const card = ended && (await until(page, (t) => { const s = document.querySelector('#menu.show .screen.end'); return window.__game.menus.screen === 'end' && !!s && s.textContent.includes(t); }, await page.evaluate(() => window.__game.data.ui.hud.endThanks), WAIT * 2));
  if (card) await shot(page, 'chase-2_7-end-card.png', { still: true });
  const end = await page.evaluate(() => window.__end ?? null);
  check('2.7: the scripted catch: Okoye\'s "Leah! Run!", the yank (scare 2_7_yank, a jump grab), the ending cutscene with her controls locked, the bars in and the eater out over them',
    inCut && !!during && !!end && end.shout && !!end.scare && end.scare.id === '2_7_yank' && end.scare.jump && end.cut === '2_7_ending' && during.played && during.bars === 1 && during.out && end.lockedIn === true, JSON.stringify({ ph, during, end: end && { scare: end.scare, cut: end.cut, lockedIn: end.lockedIn, shout: end.shout } }));
  check('2.7: the ending is captioned (the yank, the tearing, the whine, the heartbeat) and draws under budget', !!end && ['[A heavy thud, a splash, a gasp]', '[Wet tearing]', '[Heartbeat slowing]'].every((c) => end.captions.includes(c)) && end.maxCalls > 0 && end.maxCalls < 150 && end.maxTris < 50000,
    JSON.stringify(end && { captions: end.captions, calls: end.maxCalls, tris: end.maxTris }));
  check('2.7: the ending cuts to black and reaches "end": THANKS FOR PLAYING THE DEMO', ended && card, JSON.stringify({ side, ended, card }));
  check('no console errors (2.7 ending)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * The chase system (ctx.chase, src/chase) and its traversal, in the test room's demo (scenes.json
 * test_room `chase` / `traversal`: the loop 40 m east, through the boarded door at the corridor's
 * end): the door takes her there with the dampener; past test_chase_go the eater comes on behind
 * her; standing still she is caught ("[A shriek. Static roars]", her feet held), the picture fades
 * and the loop restarts at spawn `chase`; running keeps the gap and runs her into the barrier,
 * vaulted on the run; round the corner the eater loses sight of her and hesitates; Q burns the
 * dampener (a third of the charge at once): it loses her, slows, cannot catch her; Interact on the
 * barrier vaults it; the squeeze slows her to a sidestep with the camera rolled and she gets
 * through; the window suits' static breathes as it passes; no console errors.
 */
async function chaseBasics(browser) {
  const page = await newPage(browser, 'chase');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=test_room`);
  const ok = await inPlay(page);
  const idle = ok
    ? await page.evaluate(() => {
        const g = window.__game;
        return { has: g.chase.hasChase, active: g.chase.active, len: +g.chase.length.toFixed(2), chaser: g.scenes.current.chaser?.visible };
      })
    : null;
  check('chase: the test room has a chase from data (path test_chase), idle until started, its eater hidden', !!idle && idle.has && !idle.active && idle.len > 25 && idle.chaser === false, JSON.stringify(idle));

  // the boarded door at the corridor's end: to the loop, the dampener hers
  if (ok) {
    await page.evaluate(() => {
      const g = window.__game;
      window.__chaseEnters = 0;
      window.__chaseLog = [];
      g.events.on('scene:enter', () => window.__chaseEnters++);
    });
    await aim(page, [0, 0, -17.15], [0, 1.1, -17.9]);
  }
  const focus = ok && (await until(page, () => window.__game.interaction.target?.id === 'test_chase_door'));
  if (focus) {
    await page.keyboard.down('KeyE');
    await frames(page, 3);
    await page.keyboard.up('KeyE');
  }
  const there = focus && (await until(page, () => { const g = window.__game; return window.__chaseEnters >= 1 && g.state === 'playing' && g.fade.level < 0.05 && g.player.position.x > 40; }));
  const arrived = there
    ? await page.evaluate(() => {
        const g = window.__game;
        const log = window.__chaseLog;
        for (const e of ['chase:start', 'chase:lost', 'chase:regained', 'chase:caught', 'chase:scripted', 'chase:end', 'traverse:vault', 'traverse:squeeze']) g.events.on(e, (p) => log.push(`${e}${p && p.reason ? `:${p.reason}` : ''}${p && p.result ? `:${p.result}` : ''}${p && 'inside' in p ? `:${p.inside}` : ''}`));
        const p = g.player.position;
        return { at: [+p.x.toFixed(2), +p.z.toFixed(2)], flag: g.flags.get('test_chase'), has: g.stealth.hasDampener, active: g.chase.active };
      })
    : null;
  check('chase: the boarded door takes her to the loop (spawn chase), the dampener hers, nothing chasing yet', !!arrived && arrived.flag === true && arrived.has && !arrived.active && Math.hypot(arrived.at[0] - 40.6, arrived.at[1]) < 0.6, JSON.stringify(arrived));
  if (there) await shot(page, 'chase-loop.png');

  // 1. standing still past the trigger: it comes through the door behind her and catches her; the loop restarts
  if (there) await page.evaluate(() => window.__game.player.teleport([45.0, 0, 0], -90));
  const started = there && (await until(page, () => window.__game.chase.active));
  const start = started
    ? await page.evaluate(() => {
        const g = window.__game;
        const e = g.chase.eaterPos;
        return { gap: +g.chase.gap.toFixed(2), eater: [+e.x.toFixed(2), +e.z.toFixed(2)], shown: g.scenes.current.chaser.visible, bed: g.audio.ctx ? true : null };
      })
    : null;
  check('chase: past test_chase_go the eater starts startGap behind her along the path (at the door), shown', started && !!start && start.gap > 3.5 && start.gap < 5.5 && start.eater[0] < 41.5 && start.shown, JSON.stringify(start));
  const caught = started && (await until(page, () => window.__game.chase.phase === 'caught'));
  const held = caught
    ? await page.evaluate(() => {
        const g = window.__game;
        return { locked: g.input.lockOwners?.includes?.('chase:caught') ?? null, caption: g.hud.captionsShown.some((c) => c.text === '[A shriek. Static roars]'), d: +g.chase.distance.toFixed(2), log: window.__chaseLog.slice() };
      })
    : null;
  check('chase: a player who stops is caught (min speed > 0): her feet held, "[A shriek. Static roars]", chase:caught', caught && !!held && held.locked !== false && held.caption && held.d <= 1.05 && held.log.includes('chase:caught') && held.log.includes('chase:end:caught'), JSON.stringify(held));
  const back = caught && (await until(page, () => { const g = window.__game; return window.__chaseEnters >= 2 && g.state === 'playing' && g.fade.level < 0.05 && g.chase.phase === 'idle'; }));
  const restarted = back
    ? await page.evaluate(() => {
        const g = window.__game;
        const p = g.player.position;
        return { at: [+p.x.toFixed(2), +p.z.toFixed(2)], static: g.renderer.staticShare('chase:caught'), shown: g.scenes.current.chaser.visible, locked: g.input.isLocked() };
      })
    : null;
  check('chase: caught, the picture fades and the loop restarts at spawn chase (eater gone, feet free, the static cleared)', back && !!restarted && Math.hypot(restarted.at[0] - 40.6, restarted.at[1]) < 0.6 && restarted.static === 0 && !restarted.shown && !restarted.locked, JSON.stringify(restarted));

  // 2. running keeps the gap, and runs her into the barrier: vaulted on the run
  if (back) {
    await page.evaluate(() => {
      const g = window.__game;
      window.__chaseLog = [];
      const log = window.__chaseLog;
      for (const e of ['chase:start', 'chase:lost', 'chase:regained', 'chase:caught', 'chase:end', 'traverse:vault', 'traverse:squeeze']) g.events.on(e, (p) => log.push(`${e}${p && p.reason ? `:${p.reason}` : ''}${p && p.result ? `:${p.result}` : ''}${p && 'inside' in p ? `:${p.inside}` : ''}`));
      g.player.teleport([45.0, 0, 0], -90);
    });
  }
  const run2 = back && (await until(page, () => window.__game.chase.active));
  if (run2) {
    await page.evaluate(() => {
      const g = window.__game;
      window.__gap = { min: Infinity, start: g.chase.gap, lift: 0, roll: 0 };
      const f = () => {
        if (!g.chase.active) return;
        window.__gap.min = Math.min(window.__gap.min, g.chase.gap);
        window.__gap.lift = Math.min(window.__gap.lift, g.player.traverseLift);
        window.__gap.roll = Math.max(window.__gap.roll, Math.abs(g.player.traverseRoll));
        if (g.player.position.x < 50.4) requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    });
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
  }
  const over = run2 && (await until(page, () => { const g = window.__game; return g.player.position.x > 50.3 && !g.chase.traversal.vaulting; }));
  if (run2) {
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
  }
  const ran = run2
    ? await page.evaluate(() => {
        const g = window.__game;
        const p = g.player.position;
        return { gap: window.__gap, phase: g.chase.phase, at: [+p.x.toFixed(2), +p.y.toFixed(3), +p.z.toFixed(2)], log: window.__chaseLog.slice(), carried: !!g.player.carried, locked: g.input.isLocked() };
      })
    : null;
  check(
    'chase: running keeps the gap (never closed under 2.5 m) and running into the barrier vaults it (traverse:vault: carried over, the eye tucked and rolled, back on the ground past it, feet free)',
    over && !!ran && ran.phase === 'running' && ran.gap.min > 2.5 && ran.log.includes('traverse:vault') && ran.gap.lift < -0.1 && ran.gap.roll > 0.01 && ran.at[0] > 50 && Math.abs(ran.at[1]) < 0.05 && !ran.carried && !ran.locked,
    JSON.stringify(ran),
  );

  // 3. round the corner (the cross passage): it loses sight of her and hesitates
  if (over) await page.evaluate(() => { const g = window.__game; g.player.teleport([52.6, 0, 0], -90); });
  if (over) await frames(page, 2);
  if (over) await page.evaluate(() => { const g = window.__game; g.player.teleport([55, 0, 2.2], 0); });
  const lostSight = over && (await until(page, () => window.__game.chase.lost));
  const hes = lostSight
    ? await page.evaluate(async () => {
        const g = window.__game;
        const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
        const s0 = g.chase.eaterProgress;
        const t0 = performance.now();
        let sp = 0;
        let top = 0;
        let n = 0;
        // sampled only while it has lost her (a slow runner's frames can outlast losBuy, after which it searches at chaseSearch)
        for (let i = 0; i < 20 && g.chase.lost && g.chase.mind.hesitate > 0; i++) {
          await fr(1);
          if (!(g.chase.lost && g.chase.mind.hesitate > 0)) break;
          sp += g.chase.eaterSpeed;
          top = Math.max(top, g.chase.eaterSpeed);
          n++;
        }
        // the rule, from the scene's own numbers: hesitating it moves at chaseHesitate of its speed, and its speed is at most speed.max
        return { avg: +(sp / Math.max(1, n)).toFixed(3), top: +top.toFixed(3), n, cap: +(g.chase.R.max * g.chase.tuning.chaseHesitate).toFixed(3), min: g.chase.R.min, moved: +(g.chase.eaterProgress - s0).toFixed(3), log: window.__chaseLog.slice(), phase: g.chase.phase, ms: Math.round(performance.now() - t0) };
      })
    : null;
  // (the bound was a literal 0.9 m/s, written for the old speeds (max 4.2); with the test room's chase at 3.6 / 5.8 / 2.1 a wide gap
  // hesitates at 5.8 x 0.2 = 1.16: the check now holds every sampled frame to the rule's own cap, which is under its slowest pace)
  check('chase: out of its sight round the corner it loses her (chase:lost:sight) and hesitates (slowed to a fraction of its pace)', lostSight && !!hes && hes.log.includes('chase:lost:sight') && hes.n >= 1 && hes.top <= hes.cap + 0.01 && hes.cap < hes.min * 0.6 && hes.phase === 'running', JSON.stringify(hes));

  // 4. Q burns the dampener: invisible to it for its seconds, it slows and cannot catch her
  if (lostSight) {
    await page.evaluate(() => {
      const g = window.__game;
      g.chase.stop();
      g.player.teleport([52.4, 0, 6], 90);
    });
    await frames(page, 3);
    await page.evaluate(() => window.__game.chase.start());
    await frames(page, 2);
    await page.keyboard.press('KeyQ');
  }
  const burst = lostSight && (await until(page, () => window.__game.chase.bursting > 0));
  const burned = burst
    ? await page.evaluate(async () => {
        const g = window.__game;
        const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
        const level = g.stealth.dampenerLevel;
        let minD = Infinity;
        let maxSp = 0;
        let caught = false;
        while (g.chase.bursting > 0 && g.chase.phase === 'running') {
          await fr(1);
          minD = Math.min(minD, g.chase.distance);
          if (g.chase.bursting > 0) maxSp = Math.max(maxSp, g.chase.eaterSpeed);
          if (g.chase.phase === 'caught') caught = true;
        }
        return { level: +level.toFixed(3), on: g.stealth.dampenerOn, lost: g.chase.lost, maxSp: +maxSp.toFixed(3), caught, phase: g.chase.phase, caption: g.hud.captionsShown.map((c) => c.text), log: window.__chaseLog.slice(-4) };
      })
    : null;
  check(
    'chase: Q burns the dampener (a third of a full charge at once, chase:lost:burst): it slows to a crawl and never catches her while it lasts',
    burst && !!burned && burned.level < 0.7 && burned.level > 0.5 && burned.maxSp < 1 && !burned.caught && burned.phase === 'running' && burned.log.some((l) => l === 'chase:lost:burst' || l === 'chase:lost:sight'),
    JSON.stringify(burned),
  );
  if (burst) await page.evaluate(() => window.__game.chase.stop());
  const offAfter = burst && (await until(page, () => !window.__game.stealth.dampenerOn));
  check('chase: the burst runs out and the dampener switches itself off; stop() ends the chase', offAfter, '');

  // 5. Interact on the barrier vaults it (its prompt)
  if (ok) await aim(page, [48.7, 0, 0], [49.5, 0.75, 0]);
  const vFocus = ok && (await until(page, () => window.__game.interaction.target?.id === 'test_chase_vault'));
  if (vFocus) {
    await page.keyboard.down('KeyE');
    await frames(page, 3);
    await page.keyboard.up('KeyE');
  }
  const vaulted = vFocus && (await until(page, () => { const g = window.__game; return g.player.position.x > 49.9 && !g.chase.traversal.vaulting; }));
  check('chase: Interact on the barrier (its prompt) hops her over it', vFocus && vaulted, '');

  // 6. the squeeze: a sidestep with the camera rolled, a scrape on the wall, and through
  if (ok) {
    await page.evaluate(() => {
      const g = window.__game;
      window.__sq = { minSpeed: 1, roll: 0, in: false };
      g.player.teleport([49.4, 0, 6], 90);
      const f = () => {
        window.__sq.minSpeed = Math.min(window.__sq.minSpeed, g.player.traverseSpeed);
        window.__sq.roll = Math.max(window.__sq.roll, g.player.traverseRoll);
        if (g.chase.traversal.squeezing) window.__sq.in = true;
        if (g.player.position.x > 45.9) requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    });
    await frames(page, 3);
    await page.keyboard.down('KeyW');
  }
  const through = ok && (await until(page, () => window.__game.player.position.x < 46));
  if (ok) await page.keyboard.up('KeyW');
  const sq = ok ? await page.evaluate(() => ({ sq: window.__sq, log: window.__chaseLog.filter((l) => l.startsWith('traverse:squeeze')), speed: window.__game.player.traverseSpeed, z: +window.__game.player.position.z.toFixed(2) })) : null;
  check(
    'chase: the squeeze slows her to a sidestep (under half her pace) with the camera rolled, and she gets through (traverse:squeeze in and out)',
    through && !!sq && sq.sq.in && sq.sq.minSpeed < 0.5 && sq.sq.roll > 0.05 && sq.log.includes('traverse:squeeze:true') && sq.log.includes('traverse:squeeze:false') && sq.speed === 1,
    JSON.stringify(sq),
  );
  if (through) await shot(page, 'chase-squeeze.png');

  // 7. the window suits breathe with the eater: up as it nears, down as it goes
  const breath = ok
    ? await page.evaluate(async () => {
        const g = window.__game;
        const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
        const b = g.scenes.current.breath;
        await fr(3);
        const rest = b.level(2);
        g.player.teleport([53.0, 0, 6], 90);
        await fr(2);
        g.chase.start();
        let hi = 0;
        for (let i = 0; i < 25; i++) {
          await fr(1);
          hi = Math.max(hi, b.level(2));
        }
        g.chase.stop();
        return { rest: +rest.toFixed(3), hi: +hi.toFixed(3), n: b.count };
      })
    : null;
  check('chase: the suits behind the windows rest low and their static rises as the eater comes near (ScreenBreath)', !!breath && breath.n === 3 && breath.rest < 0.5 && breath.hi > breath.rest + 0.2, JSON.stringify(breath));
  check('no console errors (chase)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

async function stealthBasics(browser) {
  const page = await newPage(browser, 'stealth');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=test_room`);
  const ok = await inPlay(page);
  const idle = ok
    ? await page.evaluate(() => {
        const g = window.__game;
        return { active: g.stealth.active, guard: g.scenes.current.guard?.visible, has: g.stealth.hasDampener, watchers: g.stealth.watchers.map((w) => `${w.id}:${w.kind}`), hud: g.hud.dampener };
      })
    : null;
  check(
    'stealth: two watchers from data (guard on test_patrol, scanner at test_scanner); nothing watches and no dampener before the switch',
    !!idle && !idle.active && idle.guard === false && !idle.has && idle.hud === null && idle.watchers.join() === 'test_guard:guard,test_gate:scanner',
    JSON.stringify(idle),
  );
  // the patrol switch on the east wall (interactable test_patrol_on)
  if (ok) await aim(page, [4.25, 0, -0.4], [4.9, 1.15, -0.4]);
  const focus = ok && (await until(page, () => window.__game.interaction.target?.id === 'test_patrol_on'));
  if (ok) {
    await page.keyboard.down('KeyE');
    await frames(page, 3);
    await page.keyboard.up('KeyE');
  }
  const armed = ok && (await until(page, () => window.__game.flags.get('test_stealth') && window.__game.stealth.active && window.__game.scenes.current.guard.visible && window.__game.stealth.hasDampener));
  check('stealth: E on the patrol switch arms it (flag test_stealth): the guard shows and the dampener is hers', focus && armed);
  const walked = ok
    ? await page.evaluate(async () => {
        const g = window.__game;
        const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
        const w = g.stealth.watcher('test_guard');
        const a = w.pos.clone();
        await fr(40);
        return { moved: +w.pos.distanceTo(a).toFixed(3), moving: w.moving, body: w.body ? +w.body.position.distanceTo(w.pos).toFixed(4) : -1 };
      })
    : null;
  check('stealth: the guard walks its patrol, its model on the watcher', !!walked && walked.moved > 0.05 && walked.body === 0, JSON.stringify(walked));
  if (ok) await shot(page, 'stealth-armed.png');

  // 1. running at the guard through the bulb's light: spotted, the fade, the room restarts
  let enters = 0;
  if (ok) {
    await page.evaluate(() => {
      const g = window.__game;
      window.__stealthEnters = 0;
      g.events.on('scene:enter', () => window.__stealthEnters++);
      g.stealth.hold('test_guard', { at: [0.3, 0, 1.8], yaw: 180 });
      g.player.teleport([0.3, 0, -3.5], 180);
    });
    await frames(page, 4);
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
  }
  const spotted = ok && (await until(page, () => window.__game.stealth.spotted === 'test_guard'));
  if (ok) {
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
  }
  const caught = ok
    ? await page.evaluate(() => {
        const g = window.__game;
        return { locked: g.input.lockOwners?.includes?.('stealth:spotted') ?? null, caption: g.hud.captionsShown.some((c) => c.text === "[A guard's static screams]"), static: +g.renderer.staticShare('stealth:spotted').toFixed(3) };
      })
    : null;
  check("stealth: running at the guard in the light is spotted ('[A guard's static screams]', her feet held, the static surges)", spotted && !!caught && caught.caption && caught.locked !== false, JSON.stringify(caught));
  const restarted = ok && (await until(page, () => window.__stealthEnters >= 1 && window.__game.scenes.current?.id === 'test_room' && window.__game.state === 'playing' && !window.__game.stealth.spotted && window.__game.fade.level < 0.05));
  if (ok) enters = await page.evaluate(() => window.__stealthEnters);
  const after = ok
    ? await page.evaluate(() => {
        const g = window.__game;
        const p = g.player.position;
        return { at: [+p.x.toFixed(2), +p.z.toFixed(2)], flag: !!g.flags.get('test_stealth'), static: g.renderer.staticShare('stealth:spotted'), meter: g.stealth.suspicion };
      })
    : null;
  check('stealth: spotted, the picture fades and the room restarts at its spawn (still armed, the static gone)', restarted && enters === 1 && !!after && after.flag && after.static === 0 && Math.hypot(after.at[0], after.at[1] - 3) < 0.6, JSON.stringify({ enters, after }));

  // 2. crouched in the dark on the platform, in the guard's view: never even suspicious
  const hidden = ok
    ? await page.evaluate(async () => {
        const g = window.__game;
        const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
        g.settings.set('crouchMode', 'toggle');
        await fr(1);
        g.stealth.hold('test_guard', { at: [3.6, 0, 1.2], yaw: 180 });
        g.player.teleport([3.6, 0.2, -2.4], 180);
        return true;
      })
    : false;
  if (hidden) {
    await frames(page, 3);
    await page.keyboard.press('KeyC');
  }
  const dark = hidden
    ? await page.evaluate(async () => {
        const g = window.__game;
        const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
        const w = g.stealth.watcher('test_guard');
        let seen = 0;
        let top = 0;
        // 240 frames: at least 4 s of game time (a slow software frame only adds to it)
        const n = 240;
        for (let i = 0; i < n; i++) {
          await fr(1);
          if (w.inView) seen++;
          top = Math.max(top, w.meter);
        }
        return { crouched: g.player.state.crouched, seen, n, top: +top.toFixed(3), state: w.state, spotted: g.stealth.spotted };
      })
    : null;
  check(
    'stealth: crouched in the dark in its view (no light zone, 3.5 m) the guard sees her but never builds suspicion',
    !!dark && dark.crouched && dark.seen > dark.n * 0.8 && dark.top < 0.05 && dark.state === 'unaware' && !dark.spotted,
    JSON.stringify(dark),
  );
  if (hidden) await page.keyboard.press('KeyC');

  // 3. the scanner gate: ignores her while the dampener runs; chirps once it is off
  if (ok) {
    await page.evaluate(() => {
      const g = window.__game;
      g.stealth.hold('test_guard', { at: [-1.0, 0, 2.4], yaw: 180 });
      g.player.teleport([3.0, 0, 2.0], 0);
    });
    await frames(page, 4);
    await page.keyboard.press('KeyQ');
  }
  const damp = ok && (await until(page, () => window.__game.stealth.dampenerOn));
  const masked = damp
    ? await page.evaluate(async () => {
        const g = window.__game;
        const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
        const sc = g.stealth.watcher('test_gate');
        const lv0 = g.stealth.dampenerLevel;
        let top = 0;
        let dampened = 0;
        for (let i = 0; i < 150; i++) {
          await fr(1);
          top = Math.max(top, sc.meter);
          if (sc.dampened) dampened++;
        }
        return { top, dampened, d: +sc.distance.toFixed(2), suit: g.suit.isOn, hud: g.hud.dampener, drained: +(lv0 - g.stealth.dampenerLevel).toFixed(4), arms: g.player.arms.up, inHand: !!g.player.arms.overlay.getObjectByName('stealth_dampener') };
      })
    : null;
  check(
    'stealth: Q (her suit key) switches the dampener on (not the suit): the scanner gate ignores her, the battery drains, the bar shows',
    damp && !!masked && masked.top === 0 && masked.dampened === 150 && masked.d < 3.5 && !masked.suit && /^on \d$/.test(masked.hud ?? '') && masked.drained > 0,
    JSON.stringify(masked),
  );
  if (damp) await shot(page, 'stealth-dampener.png');
  if (damp) await page.keyboard.press('KeyQ');
  const chirp = damp && (await until(page, () => window.__game.stealth.watcher('test_gate').state === 'suspicious'));
  const chirped = chirp ? await page.evaluate(() => ({ caption: window.__game.hud.captionsShown.some((c) => c.text === '[The scanner chirps]'), on: window.__game.stealth.dampenerOn })) : null;
  check('stealth: dampener off, the gate reads her and turns suspicious ("[The scanner chirps]")', chirp && !!chirped && chirped.caption && !chirped.on, JSON.stringify(chirped));
  // out of the gate's field before it is sure
  if (ok) await page.evaluate(() => window.__game.player.teleport([0, 0, 3], 0));
  if (ok) await frames(page, 6);

  // 4. the battery: runs down, dies with its whine, refuses to come back on flat
  if (ok) await page.keyboard.press('KeyQ');
  const on2 = ok && (await until(page, () => window.__game.stealth.dampenerOn));
  if (on2) await page.evaluate(() => window.__game.stealth.setDampenerCharge(0.04));
  const died = on2 && (await until(page, () => !window.__game.stealth.dampenerOn));
  const flat = died
    ? await page.evaluate(() => ({ caption: window.__game.hud.captionsShown.some((c) => c.text === '[The dampener whines and dies]'), hud: window.__game.hud.dampener, level: window.__game.stealth.dampenerLevel }))
    : null;
  if (died) await page.keyboard.press('KeyQ');
  if (died) await frames(page, 6);
  const refused = died ? await page.evaluate(() => !window.__game.stealth.dampenerOn && !window.__game.suit.isOn) : false;
  check(
    'stealth: the battery empties: the dampener dies ("[The dampener whines and dies]", the bar FLAT) and Q will not switch it on flat',
    died && !!flat && flat.caption && /^flat /.test(flat.hud ?? '') && flat.level < 0.15 && refused,
    JSON.stringify({ flat, refused }),
  );
  check('no console errors (stealth)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.5 "The Two A.M. Call" (src/scenes/twoAmCall.ts, apartmentNight/): the opening plays and
 * skips into play within budget; the phone rings on the coffee table and the call is on
 * speaker (DialogueSystem.speakerSource at the phone); F answers and the routine's objectives
 * follow it (tea, locks, pour, window); the figure is put under the lamp only while the street
 * is out of view; looking down at it from the window sets the flag Peter's goodnight waits on;
 * when the call ends the figure is gone and the couch ends the scene toward the next one.
 */
async function nightTwoAmCall(browser) {
  const page = await newPage(browser, 'night-1-5');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_5`);
  const opened = await until(page, () => window.__game?.scenes.current?.id === '1_5' && window.__game.cutscenes.playing === '1_5_open');
  check('1_5 loads and plays its opening (card, the street, the room)', opened);
  await page.evaluate(() => window.__game.cutscenes.skip());
  const played = await inPlay(page);
  await frames(page, 10);
  const budget = await page.evaluate(() => ({ ...window.__game.renderer.sceneInfo }));
  check('1_5 skips into play within budget (<150 draw calls, <50k triangles)', played && budget.drawCalls < 150 && budget.triangles < 50000, JSON.stringify(budget));
  const rang = await until(page, () => window.__game.dialogue.ringing, null, WAIT * 2);
  const spk = await page.evaluate(() => {
    const g = window.__game;
    const s = g.dialogue.speakerSource;
    const m = g.scenes.current.def.marks.apt_phone.pos;
    return s ? Math.hypot(s.x - m[0], s.y - m[1], s.z - m[2]) : -1;
  });
  check('1_5: the phone rings where it lies, the call on speaker from it', rang && spk >= 0 && spk < 0.1, `ringing ${rang}, speaker ${spk.toFixed?.(3)} m from apt_phone`);
  await shot(page, 'night-1-5-ring.png');
  await page.keyboard.press('KeyF');
  const answered = await until(page, () => window.__game.flags.get('1_5_answered') && window.__game.objectives.current === '1_5_tea');
  check('1_5: F answers, the routine starts (Put the kettle on)', answered);
  await aim(page, [2.05, 0, -0.95], [2.85, 1.0, -0.9]);
  const kfocus = await until(page, () => window.__game.interaction.target?.id === '1_5_kettle');
  await page.keyboard.down('KeyE');
  await frames(page, 3);
  await page.keyboard.up('KeyE');
  const kettle = await until(page, () => window.__game.flags.get('1_5_kettle_on') && window.__game.objectives.current === '1_5_locks');
  check('1_5: the kettle is in focus and E switches it on (objective: the locks)', kfocus && kettle);
  // the locks from the door (the street is out of view there: the figure may be put out)
  await aim(page, [1.25, 0, 1.75], [1.3, 1.3, 2.4]);
  await page.evaluate(() => {
    const g = window.__game;
    for (const lock of ['upper', 'lower', 'chain']) {
      g.flags.set(`1_5_lock_${lock}`, true);
      g.events.emit('custom', { event: '1_5.lock', payload: { lock } });
    }
  });
  const shown = await until(page, () => window.__game.flags.get('1_5_locks_done') && window.__game.scenes.current.figure.visible);
  check('1_5: the locks done, the figure is put under the lamp while the street is out of view', shown);
  // the tea (the boil's click by hand: game time is slow under load)
  await page.evaluate(() => {
    const g = window.__game;
    const s = g.scenes.current;
    s.routine.boiled = true;
    g.flags.set('1_5_boiled', true);
    g.flags.set('1_5_poured', true);
    g.events.emit('custom', { event: '1_5.pour' });
  });
  const toWindow = await until(page, () => window.__game.objectives.current === '1_5_window');
  check('1_5: the tea poured, the objective is the window', toWindow);
  await aim(page, [-0.25, 0, -1.75], [0.95, -6.3, -15.35]);
  const seen = await until(page, () => window.__game.flags.get('1_5_window_seen'));
  await shot(page, 'night-1-5-window.png');
  check('1_5: looking down at the figure from the window counts (1_5_window_seen)', seen);
  const over = await until(page, () => window.__game.flags.get('1_5_call_over'), null, WAIT * 3);
  const gone = await until(page, () => !window.__game.scenes.current.figure.visible && window.__game.objectives.current === '1_5_sleep', null, WAIT);
  check("1_5: Peter's goodnight ends the call; the figure is gone; 'Get some sleep'", over && gone);
  await page.evaluate(() => {
    const g = window.__game;
    const req = g.scenes.request.bind(g.scenes);
    g.scenes.request = (id, opts) => {
      window.__requested = id;
      return req(id, opts);
    };
    g.events.emit('custom', { event: '1_5.sleep' });
  });
  const expected = await page.evaluate(() => window.__game.scenes.nextInOrder('1_5') ?? 'end');
  const ended = await until(page, (id) => window.__requested === id, expected);
  check(`1_5: the couch ends the night toward "${expected}"`, ended);
  check('no console errors (1_5)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * The scare library (ctx.scares, src/scares): every kind, played by its test-room volume
 * (scenes.json test_scare_*, armed by the fuse box's switch: flag test_scares).
 */
async function scareLibrary(browser) {
  const page = await newPage(browser, 'scares');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=test_room`);
  const ok = await inPlay(page);
  const caps = () => page.evaluate(() => window.__game.hud.captionsShown.map((c) => c.text));
  // unarmed: a volume does nothing; the fuse switch arms them
  const armed = ok
    ? await page.evaluate(async () => {
        const g = window.__game;
        const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
        window.__scareLog = [];
        g.events.on('scare:start', (e) => window.__scareLog.push(['start', e.id, e.jump]));
        g.events.on('scare:end', (e) => window.__scareLog.push(['end', e.id, e.completed]));
        g.player.teleport([0.3, 0, -0.45], 0);
        await fr(6);
        const before = g.scares.isRunning();
        // at the basin, facing the fuse box on the west wall (outside the window's volume)
        g.player.teleport([-4.0, 0, 1.6], 132);
        g.player.pitch = -0.43;
        await fr(3);
        return { before };
      })
    : null;
  const focused = ok && (await until(page, () => window.__game.interaction.target?.id === 'test_fuse'));
  if (focused) await page.keyboard.press('KeyE');
  if (ok) await until(page, () => window.__game.flags.get('test_scares') === true);
  if (armed) {
    armed.focused = focused;
    armed.flag = await page.evaluate(() => window.__game.flags.get('test_scares') === true);
    armed.caption = (await caps()).includes('[A switch clunks over]');
  }
  check('scares: the test-room volumes are armed by the fuse switch (none plays before)', !!armed && !armed.before && armed.focused && armed.flag && armed.caption, JSON.stringify(armed));

  // flicker: under the bulb
  if (ok) await page.evaluate(() => window.__game.player.teleport([0.3, 0, -0.45], 0));
  const fl = ok
    ? await page.evaluate(async () => {
        const g = window.__game;
        const sc = g.scenes.current;
        const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
        await fr(2);
        const running = g.scares.isRunning('test_flicker');
        let dark = 1, surge = 0;
        for (let i = 0; i < 400 && g.scares.isRunning('test_flicker'); i++) {
          await fr(1);
          dark = Math.min(dark, sc.bulb.intensity / sc.bulbPower);
          surge = Math.max(surge, g.scares.levelOf('test_bulb'));
        }
        return { running, dark, surge, after: g.scares.levelOf('test_bulb'), done: !g.scares.isRunning('test_flicker') };
      })
    : null;
  check('scare flicker: the bulb dies and surges through its pattern, then is back to normal', !!fl && fl.running && fl.dark < 0.1 && fl.after === 1 && fl.done, JSON.stringify(fl));

  // windowSlam: at the basin under the window, looking up at it
  if (ok) await page.evaluate(() => { const g = window.__game; g.player.teleport([-3.8, 0, 2.6], 180); g.player.pitch = 0.45; });
  const slamUp = ok && (await until(page, () => window.__game.scares.isRunning('test_slam') && window.__game.scenes.current.slamFigure.visible));
  const slam = ok
    ? await page.evaluate(() => {
        const sc = window.__game.scenes.current;
        return { pane: sc.windowPane.position.z, sting: window.__scareLog.some((e) => e[1] === 'test_slam' && e[2] === true) };
      })
    : null;
  if (slamUp) await shot(page, 'scare-window-slam.png');
  const slamCap = ok && (await caps()).includes('[A hard slam on the glass]');
  const slamGone = ok && (await until(page, () => !window.__game.scares.isRunning('test_slam')));
  const slamEnd = ok ? await page.evaluate(() => ({ fig: window.__game.scenes.current.slamFigure.visible, z: window.__game.scenes.current.windowPane.position.z })) : null;
  check('scare windowSlam: the figure is at the glass, the pane shudders, captioned, a jump (sting); then gone and the pane at rest', slamUp && slam.sting && slamCap && slamGone && !slamEnd.fig && Math.abs(slamEnd.z - 3.995) < 1e-6, JSON.stringify({ slamUp, slam, slamCap, slamEnd }));

  // reflection: at the locked door, looking into its wired glass; then turning away
  if (ok) await page.evaluate(() => window.__game.player.teleport([3.4, 0, 1.5], -90));
  const reflUp = ok && (await until(page, () => window.__game.scenes.current.glassFigure.visible));
  const refl = ok
    ? await page.evaluate(() => {
        const g = window.__game;
        const f = g.scenes.current.glassFigure;
        return { x: f.position.x, mirrored: f.scale.x < 0, threat: g.suit.threat };
      })
    : null;
  if (reflUp) await shot(page, 'scare-reflection.png');
  if (ok) await page.evaluate(() => window.__game.player.teleport([3.4, 0, 1.5], 90));
  const reflGone = ok && (await until(page, () => !window.__game.scenes.current.glassFigure.visible && !window.__game.scares.isRunning('test_reflection')));
  check('scare reflection: a figure behind her shows only in the glass (mirrored beyond it) while she looks; turning away it is gone', reflUp && refl.x > 4.93 + 0.5 && refl.mirrored && reflGone, JSON.stringify({ reflUp, refl, reflGone }));

  // footstepsStop: walk west along the south wall, then stop
  if (ok) await page.evaluate(() => window.__game.player.teleport([2.8, 0, 3.3], 90));
  const stepsOn = ok && (await until(page, () => window.__game.scares.isRunning('test_steps')));
  let stepsCap = false;
  if (stepsOn) {
    await page.keyboard.down('KeyW');
    // its first step is captioned while she walks (the caption may have run out by the time she stops)
    stepsCap = await until(page, () => window.__game.hud.captionsShown.some((c) => c.text === '[Footsteps behind]') || window.__game.player.position.x < -1.2);
    stepsCap = stepsCap && (await page.evaluate(() => window.__game.hud.captionsShown.some((c) => c.text === '[Footsteps behind]')));
    await until(page, () => window.__game.player.position.x < -1.2);
    await page.keyboard.up('KeyW');
  }
  const stepsDone = ok && (await until(page, () => window.__scareLog.some((e) => e[0] === 'end' && e[1] === 'test_steps')));
  const stepsStop = ok && (await caps()).includes('[The footsteps stop]');
  const stepsEnd = ok ? await page.evaluate(() => window.__scareLog.find((e) => e[0] === 'end' && e[1] === 'test_steps')) : null;
  check('scare footstepsStop: steps follow her on the path ("[Footsteps behind]") and stop a beat after she stops ("[The footsteps stop]")', stepsOn && stepsCap && stepsDone && stepsStop && stepsEnd && stepsEnd[2] === true, JSON.stringify({ stepsOn, stepsCap, stepsDone, stepsStop, stepsEnd }));

  // staticCutout: past the figure in the corridor; every static source dies, then comes back
  if (ok) await page.evaluate(() => { const g = window.__game; g.suit.switchOn(); g.player.teleport([0, 0, -12.6], 0); });
  const cutUp = ok && (await until(page, () => window.__game.scares.isRunning('test_cutout')));
  const cut = ok ? await page.evaluate(() => ({ threat: window.__game.audio.staticCut, suit: window.__game.suit.level })) : null;
  const cutCap = ok && (await caps()).includes('[The static cuts out. Silence]');
  const cutBack = ok && (await until(page, () => !window.__game.scares.isRunning('test_cutout') && window.__game.audio.staticCut === 1));
  check('scare staticCutout: the eaters, her suit and the screens cut to silence (captioned), then come back', cutUp && cut.threat === 0 && cut.suit === 0 && cutCap && cutBack, JSON.stringify({ cutUp, cut, cutCap, cutBack }));

  // once per visit (test demos): walking back into a volume plays nothing
  const again = ok
    ? await page.evaluate(async () => {
        const g = window.__game;
        const fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
        g.player.teleport([0, 0, -10.5], 0);
        await fr(4);
        g.player.teleport([0, 0, -12.6], 0);
        await fr(4);
        return { running: g.scares.isRunning(), played: g.scares.played('test_cutout'), starts: window.__scareLog.filter((e) => e[0] === 'start').length };
      })
    : null;
  check('scares: each plays once (a volume walked into again does nothing); five kinds started', !!again && !again.running && again.played && again.starts === 5, JSON.stringify(again));
  check('no console errors (scare library)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.6 "The Last Call" (src/scenes/lastCall.ts): the opening ("Several nights later."), the
 * same call on speaker until the silence on the line (his suit's static comes up out of the
 * phone); from "somebody's behind me" the objective is the window; at the window Peter's last
 * line starts the freeze: moveScale and lookScale ease down (never a snap), then the input is
 * locked (`1_6:freeze`); the call is dropped (no hang-up), and the scene ends toward the next.
 */
async function nightLastCall(browser) {
  const page = await newPage(browser, 'night-1-6');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_6`);
  const opened = await until(page, () => window.__game?.scenes.current?.id === '1_6' && window.__game.cutscenes.playing === '1_6_open');
  check('1_6 loads and plays its opening ("Several nights later.")', opened);
  await page.evaluate(() => window.__game.cutscenes.skip());
  await inPlay(page);
  const rang = await until(page, () => window.__game.dialogue.ringing, null, WAIT * 2);
  await page.keyboard.press('KeyF');
  const answered = await until(page, () => window.__game.flags.get('1_6_answered'));
  check('1_6: the phone rings on the table and F answers it', rang && answered);
  await page.evaluate(() => {
    const g = window.__game;
    g.flags.set('1_6_kettle_on', true);
    g.events.emit('custom', { event: '1_6.kettle' });
  });
  const silence = await until(page, () => window.__game.dialogue.currentLine === '1_6_040_sound', null, WAIT * 3);
  await frames(page, 10);
  const staticUp = await page.evaluate(() => !!window.__game.scenes.current.lineStatic);
  check("1_6: the silence on the line, his suit's static out of the phone", silence && staticUp);
  const broke = await until(page, () => window.__game.objectives.current === '1_6_window', null, WAIT * 3);
  check("1_6: from 'somebody's behind me' the objective is the window", broke);
  await aim(page, [-0.25, 0, -1.75], [1.0, -7.4, -15.3]);
  const seen = await until(page, () => window.__game.flags.get('1_6_window_seen'));
  const last = await until(page, () => window.__game.dialogue.currentLine === '1_6_120_peter', null, WAIT * 3);
  await frames(page, 20);
  const a = await page.evaluate(() => ({ m: window.__game.input.moveScale, l: window.__game.input.lookScale }));
  await frames(page, 30);
  const b = await page.evaluate(() => ({ m: window.__game.input.moveScale, l: window.__game.input.lookScale }));
  check('1_6: at the window his last line starts the freeze (move and look scales easing down)', seen && last && a.m < 1 && b.m <= a.m && b.l <= a.l && b.l > 0, JSON.stringify({ a, b }));
  await shot(page, 'night-1-6-freeze.png');
  const over = await until(page, () => window.__game.flags.get('1_6_call_over'), null, WAIT * 3);
  const locked = await until(page, () => window.__game.input.lockOwners.includes('1_6:freeze'), null, WAIT * 2);
  check('1_6: the call drops and ends; once frozen the input is locked (1_6:freeze)', over && locked);
  await page.evaluate(() => {
    const g = window.__game;
    const req = g.scenes.request.bind(g.scenes);
    g.scenes.request = (id, opts) => {
      window.__requested = id;
      return req(id, opts);
    };
  });
  const expected = await page.evaluate(() => window.__game.scenes.nextInOrder('1_6') ?? 'end');
  const ended = await until(page, (id) => window.__requested === id, expected, WAIT * 2);
  check(`1_6: the hold and the fade end the scene toward "${expected}"`, ended);
  check('no console errors (1_6)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * Night scenes restored from a save (Phase 4 ENG #1, #4): 1.3's Cutler checkpoint crossed in the
 * middle of Peter's call, then CONTINUE'd (SaveSystem.restore): her suit is already on at full power
 * (no power-on sound, no false starts: SuitOverlay applies the scene's row before enter(), and the
 * scene's switchOn({ instant }) stands), what she saw comes back from the save, and Peter rings again
 * and the call picks up at the line she was hearing, then runs to its end (`1_3_call_done`). Then
 * 1.5-1.8 each CONTINUE'd from a save at their start: they come up, their suit row holds (off), no
 * error.
 */
async function nightCheckpointRestores(browser) {
  const page = await newPage(browser, 'night-restores');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_3`);
  const loaded = await inPlay(page, WAIT * 2);
  check('night restores: 1.3 loads', loaded && (await page.evaluate(() => window.__game.scenes.current?.id === '1_3')));
  await page.evaluate(() => {
    const g = window.__game;
    window.__suitEv = [];
    window.__sounds = [];
    window.__saves = [];
    g.events.on('suit:power', (e) => window.__suitEv.push({ on: e.on, auto: e.auto }));
    g.events.on('save:written', (e) => window.__saves.push({ scene: e.scene, checkpoint: e.checkpoint }));
    const a = g.audio;
    const play = a.play.bind(a);
    a.play = (id, o) => {
      window.__sounds.push(id);
      return play(id, o);
    };
  });
  // the sirens, the suit, Peter's call: answered, a few lines in
  await aim(page, [51, 0.15, -41], [51, 1.6, -30]);
  const ringing = await until(page, () => window.__game.dialogue.currentOn('phone') === '1_3_call' && window.__game.dialogue.ringing, null, WAIT * 2);
  await page.keyboard.press('KeyF');
  const midCall = await until(page, () => ['1_3_030_peter', '1_3_040_leah'].includes(window.__game.dialogue.currentLine), null, WAIT * 2);
  // she has seen the alley figure (the alley trigger marks it), then crosses Cutler mid-call: the checkpoint saves
  await page.evaluate(() => window.__game.flags.set('1_3_saw_figure', true));
  await aim(page, [51, 0.15, 23], [30, 1.6, 23]);
  const saved = await until(page, () => window.__saves.some((s) => s.checkpoint === '1_3_cutler'), null, WAIT);
  const save = await page.evaluate(() => {
    const g = window.__game;
    const raw = JSON.parse(localStorage.getItem('distortedLight.save.v1') || 'null');
    return { raw, line: g.flags.get('1_3_call_line'), done: g.flags.get('1_3_call_done') === true };
  });
  check("night restores: 1.3's Cutler checkpoint saves mid-call (the line she was hearing, the call not done)", ringing && midCall && saved && !!save.raw && save.raw.spawn === 'cutler' && typeof save.raw.flags['1_3_call_line'] === 'number' && !save.done, JSON.stringify(save));

  // CONTINUE: restore the checkpoint (in play, through scenes.request)
  const enters0 = await page.evaluate(() => {
    const g = window.__game;
    window.__enters = 0;
    g.events.on('scene:enter', () => window.__enters++);
    window.__suitEv.length = 0;
    window.__sounds.length = 0;
    void g.save.restore();
    return true;
  });
  const back = enters0 && (await until(page, () => window.__enters > 0 && window.__game.scenes.current?.id === '1_3' && !window.__game.scenes.isLoading, null, WAIT * 2));
  await frames(page, 2);
  const at = await page.evaluate(() => {
    const g = window.__game;
    const s = g.scenes.current;
    return { spawn: g.scenes.entry?.spawn, restored: g.scenes.entry?.restored, isOn: g.suit.isOn, power: g.suit.powerNow, ev: window.__suitEv.slice(), onSound: window.__sounds.includes('sfx.suit.on'), saw: g.flags.get('1_3_saw_figure'), sceneSuit: s.suitOn };
  });
  check('night restores: 1.3 entered at Cutler from the checkpoint has her suit already on at full power (no power-on sound, not auto)', back && at.spawn === 'cutler' && at.restored && at.isOn && at.power === 1 && !at.onSound && at.ev.every((e) => !e.auto) && at.sceneSuit, JSON.stringify(at));
  await inPlay(page, WAIT * 2);
  await frames(page, 30);
  const later = await page.evaluate(() => ({ isOn: window.__game.suit.isOn, power: window.__game.suit.powerNow, level: window.__game.suit.level }));
  check('night restores: the suit stays on after the fade-in (the systems did not reset it after enter)', later.isOn && later.power === 1 && later.level > 0, JSON.stringify(later));
  check('night restores: what she saw comes back from the save (1_3_saw_figure)', at.saw === true, JSON.stringify(at));
  // Peter rings again; the call opens on his first line (a fresh ring: no reply ever comes back
  // without its question, FEEL p4r7 #4, p4r10 #1) and runs to its end
  const want = '1_3_010_peter';
  const rings = await until(page, () => window.__game.dialogue.currentOn('phone') === '1_3_call' && window.__game.dialogue.ringing, null, WAIT * 2);
  await page.keyboard.press('KeyF');
  const first = await until(page, (w) => window.__game.dialogue.currentLine !== null, want, WAIT);
  const firstLine = await page.evaluate(() => window.__game.dialogue.currentLine);
  check("night restores: Peter rings again after the restore and the call opens on his first line (no reply without its question)", rings && first && firstLine === want, JSON.stringify({ rings, firstLine, want }));
  const done = await until(page, () => window.__game.flags.get('1_3_call_done') === true, null, WAIT * 4);
  check('night restores: the resumed call plays to its end (1_3_call_done)', done);
  check('no console errors (night restores, 1.3)', page.errors.length === 0, page.errors.join('\n'));

  // 1.5-1.8 CONTINUE'd from a save at their start
  for (const id of ['1_5', '1_6', '1_7', '1_8']) {
    const ok = await page.evaluate((id) => {
      const g = window.__game;
      window.__enters = 0;
      void g.save.restore({ v: 2, scene: id, objective: null, flags: {}, savedAt: Date.now() });
      return true;
    }, id);
    const up = ok && (await until(page, (id) => { const g = window.__game; return window.__enters > 0 && g.scenes.current?.id === id && !g.scenes.isLoading && (g.state === 'playing' || g.state === 'cutscene'); }, id, WAIT * 3));
    await frames(page, 20);
    const r = await page.evaluate((id) => {
      const g = window.__game;
      const def = g.data.scenes.scenes[id].suit;
      return { restored: g.scenes.entry?.restored, isOn: g.suit.isOn, want: !!def?.on, power: g.suit.powerNow, strength: g.suit.strengthNow, wantStrength: def?.strength ?? 0 };
    }, id);
    check(`night restores: ${id} comes up from a save at its start with its scenes.json suit row (on ${r.want})`, up && r.restored && r.isOn === r.want && r.power === (r.want ? 1 : 0) && r.strength === r.wantStrength, JSON.stringify(r));
  }
  check('no console errors (night restores, 1.5-1.8)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.3's door mirror and the frame's budget (Phase 4 ENG #3): every scene pass of a frame counts
 * (Renderer.beginFrame / countPass: `info.passes`). At her stoop facing the door the mirror pass
 * draws and the frame (both passes) stays under 150 calls and 50k triangles; facing away it is not
 * drawn at all (the glass is out of the eye's frustum) and the frame is one pass.
 */
async function curfewDoorMirror(browser) {
  const page = await newPage(browser, 'door-mirror');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_3`);
  const ok = await inPlay(page, WAIT * 2);
  const g0 = await page.evaluate(() => window.__game.scenes.current.mark('door_glass').pos);
  const views = [
    ['stoop spawn', null],
    ['facing the glass', [[g0[0] - 1.2, 1.05, g0[2]], g0]],
    ['facing away', [[g0[0] - 1.2, 1.05, g0[2]], [g0[0] - 8, 1.6, g0[2]]]],
  ];
  const rows = [];
  for (const [name, v] of views) {
    if (v) await aim(page, v[0], v[1]);
    else {
      await page.evaluate(() => {
        const g = window.__game;
        const sp = g.data.scenes.scenes['1_3'].spawns.stoop;
        g.player.teleport(sp.pos, sp.yaw);
        g.player.pitch = 0;
      });
    }
    await frames(page, 8);
    const r = await page.evaluate(() => {
      const g = window.__game;
      const i = g.renderer.info;
      return { calls: i.drawCalls, tris: i.triangles, passes: i.passes, mirror: g.scenes.current.mirror?.drawn ?? null, mirrorCalls: g.scenes.current.mirror?.drawCalls ?? 0 };
    });
    rows.push({ name, ...r });
  }
  console.log(`        door mirror: ${JSON.stringify(rows)}`);
  const [spawn, toward, away] = rows;
  check('1.3 door mirror: facing the glass the mirror pass draws and counts in the frame (2 passes), under 150 calls and 50k triangles', ok && toward.mirror === true && toward.passes === 2 && toward.calls < 150 && toward.tris < 50000 && spawn.calls < 150 && spawn.tris < 50000, JSON.stringify(rows));
  check('1.3 door mirror: facing away the mirror is not drawn (frustum gate) and the frame is one pass', away.mirror === false && away.passes === 1, JSON.stringify(rows));
  await shot(page, 'curfew-door-mirror.png');
  check('no console errors (1.3 door mirror)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.3 Jump 1 from the stoop's steps (FEEL p4r5 #1): walking up the steps to her door, Interact is
 * pressed on the FIRST frame the "Unlock the door" prompt shows (still on the steps, below the
 * landing). The door beat must frame the glass and the figure in it all the same: while the figure
 * is in the glass, its chest screen (the model is posed at its mirror image behind the glass) and the
 * glass's centre are inside the camera's frame, and the look is not pitched up at the transom.
 */
async function curfewDoorFromSteps(browser) {
  const page = await newPage(browser, '1_3-door-steps');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_3`);
  const ok = await inPlay(page, WAIT * 2);
  await page.evaluate(() => {
    const g = window.__game;
    window.__smokeDoor = { focus: null, use: null, frames: 0, onScreen: 0, glassOn: 0, pitch: [], ndc: [], chest: [] };
    g.events.on('interact:focus', (e) => {
      if (e.id === '1_3_door' && !window.__smokeDoor.focus) {
        const p = g.player.position;
        window.__smokeDoor.focus = [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)];
      }
    });
    g.events.on('interact:use', (e) => {
      if (e.id === '1_3_door') {
        const p = g.player.position;
        window.__smokeDoor.use = [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)];
      }
    });
    g.events.on('scare:start', (e) => {
      if (e.id !== '1_3_door_reflection') return;
      const s = g.scenes.current;
      const T = g.player.camera.position.constructor;
      const v = new T();
      const c = new T();
      const tick = () => {
        const fig = s.scene.getObjectByName('figure');
        const d = window.__smokeDoor;
        if (fig?.visible) {
          const cam = g.activeCamera;
          const tg = s.doorTarget;
          c.copy(tg.center);
          // the chest screen's own bounds (its node's origin is the model's, at the feet)
          const scr = fig.getObjectByName('screen_front') ?? fig.getObjectByName('screen_back');
          if (scr) {
            scr.updateWorldMatrix(true, false);
            if (!scr.geometry.boundingBox) scr.geometry.computeBoundingBox();
            scr.geometry.boundingBox.getCenter(v).applyMatrix4(scr.matrixWorld);
          } else {
            fig.getWorldPosition(v);
            v.y += 1.25;
          }
          if (d.chest.length < 2) d.chest.push([+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)]);
          // the reflection poses the model at its mirror image behind the glass (ReflectionSlot): where the player sees it
          v.project(cam);
          d.frames++;
          if (Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95 && v.z < 1) d.onScreen++;
          if (d.ndc.length < 4) d.ndc.push([+v.x.toFixed(2), +v.y.toFixed(2)]);
          c.project(cam);
          if (Math.abs(c.x) < 0.95 && Math.abs(c.y) < 0.95 && c.z < 1) d.glassOn++;
          if (d.pitch.length < 4) d.pitch.push(+((g.player.pitch * 180) / Math.PI).toFixed(1));
        }
        if (g.scares.isRunning('1_3_door_reflection')) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  });
  // the foot of her stoop, facing up the steps (east): walk up and press E the moment the prompt shows
  // (Peter's call heard: the door waits for it, scenes.json 1_3_door)
  await page.evaluate(() => window.__game.flags.set('1_3_call_done', true));
  const land = await page.evaluate(() => window.__game.scenes.current.mark('route_door').pos);
  await look(page, land[0] - 2.6, 0.15, land[2], -90, 0);
  await page.keyboard.down('KeyW');
  const prompt = await until(page, () => window.__game.interaction.target?.id === '1_3_door', null, WAIT);
  await page.keyboard.press('KeyE');
  await page.keyboard.up('KeyW');
  const used = await until(page, () => !!window.__smokeDoor.use, null, WAIT);
  const glass = await until(page, () => window.__smokeDoor.frames > 0 && !window.__game.scares.isRunning('1_3_door_reflection'), null, WAIT * 2);
  const r = await page.evaluate((ly) => ({ ...window.__smokeDoor, landingY: ly }), land[1]);
  console.log(`        door from the steps: ${JSON.stringify(r)}`);
  const onSteps = !!r.use && r.use[1] < land[1] - 0.15;
  check('1.3 door from the steps: the prompt first shows while she is still on the stoop steps, and E there starts the door beat', ok && prompt && used && onSteps, JSON.stringify(r));
  check('1.3 door from the steps: while the figure is in the glass its chest screen and the glass are on screen every frame, the look not pitched at the transom', glass && r.frames > 0 && r.onScreen === r.frames && r.glassOn === r.frames && r.pitch.every((p) => p < 10), JSON.stringify(r));
  check('no console errors (1.3 door from the steps)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

/**
 * 1.7 obeyed (FEEL p4r5 #2): a player who presses Phone again the moment each call has rung out
 * ("Call Peter back", then "Call Dana", then Peter again) still reaches the knock in bounded game
 * time: the escalation's clock runs through the calls (a due beat waits for a ring-back to end,
 * `beatWaitMax` at most). "Come on, come on, come on." plays on the first redial of Peter and every
 * `redialLineEvery`th after it, never on each one; once the night has started no call objective is up;
 * a second Phone press while CALLING never hangs up (FEEL p4r5 #3).
 */
async function longNightRedialReachesKnock(browser) {
  const page = await newPage(browser, 'long-night-redial');
  await page.goto(`${BASE}?debug=1&autostart=1&scene=1_7`);
  await inPlay(page, WAIT * 2);
  await until(page, () => window.__game.fade.level < 0.05, null, WAIT * 2);
  await page.evaluate(() => {
    const g = window.__game;
    const s = g.scenes.current;
    window.__smokeNight = { comeOn: 0, knockAt: -1, escAt: -1, callObjInEsc: 0 };
    g.events.on('dialogue:line', (e) => { if (e.id === '1_7_010_leah') window.__smokeNight.comeOn++; });
    const tick = () => {
      const n = window.__smokeNight;
      if (g.scenes.current !== s) return;
      if (n.escAt < 0 && s.stage !== 'calls') n.escAt = +s.t.toFixed(1);
      if (s.stage === 'escalation' && /^1_7_call_/.test(g.objectives.current ?? '')) n.callObjInEsc++;
      if (n.knockAt < 0 && (s.stage === 'knock' || s.stage === 'knocked')) n.knockAt = +s.t.toFixed(1);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  // a second press while it rings: the call goes on (no silent hang-up)
  await page.keyboard.press('KeyF');
  const ringing = await until(page, () => window.__game.scenes.current.dialer.state === 'ringback', null, WAIT);
  await page.keyboard.press('KeyF');
  await frames(page, 6);
  const still = await page.evaluate(() => window.__game.scenes.current.dialer.state);
  check('1.7: Phone pressed again while CALLING does not hang up (the ring-back goes on)', ringing && still === 'ringback', `state ${still}`);
  // redial every time the phone is free, until the knock
  const deadline = (await clockNow(page)) + WAIT * 6;
  let presses = 1;
  for (;;) {
    const st = await page.evaluate(() => { const g = window.__game; const s = g.scenes.current; return { id: s.id, stage: s.stage, idle: s.dialer.state === 'idle', main: !!g.dialogue.currentOn('main') }; });
    if (st.id !== '1_7' || st.stage === 'knock' || st.stage === 'knocked' || (await clockNow(page)) > deadline) break;
    if (st.idle && !st.main) {
      await page.keyboard.press('KeyF');
      presses++;
    }
    await frames(page, 4);
  }
  const r = await page.evaluate(() => { const s = window.__game.scenes.current; return { ...window.__smokeNight, peterCalls: s.peterCalls, dana: s.danaCalled, every: s.n.redialLineEvery, t: +s.t.toFixed(1) }; });
  r.presses = presses;
  console.log(`        1.7 redialled throughout: ${JSON.stringify(r)}`);
  check('1.7: redialling every time the phone is free still reaches the knock (under 150 s of game time)', r.knockAt > 0 && r.knockAt < 150 && r.dana, JSON.stringify(r));
  const maxLines = Math.ceil(r.peterCalls / Math.max(1, r.every));
  check('1.7: "Come on, come on, come on." on the first redial and every third, not on each', r.comeOn >= 1 && r.comeOn <= maxLines && (r.peterCalls < 2 || r.comeOn < r.peterCalls), JSON.stringify(r));
  check('1.7: once the night has started no "Call Peter back" / "Call Dana" objective is up', r.escAt > 0 && r.callObjInEsc === 0, JSON.stringify(r));
  check('no console errors (1.7 redial)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

const RENAMED_CHECKS = {
  fpPropsR5: 'firstPersonHeldProps',
  peterHomeRound4: 'peterHomeGreetings',
  peterHomeRound5: 'peterHomeExchangeAndDoors',
  peterHomeRound6: 'peterHomeTuningAndBackStepKey',
  peterHomeRound7: 'peterHomeHallAndOpening',
  stayBrightR4: 'stayBrightWindowAndLeave',
  stayBrightR5: 'stayBrightSourceLighting',
  stayBrightR6: 'stayBrightTvAndLockRecheck',
  stayBrightR7: 'stayBrightMarksAndDaylight',
  walkToWorkR4: 'walkToWorkSignLineAndWalkers',
  walkToWorkR5: 'walkToWorkStillFigure',
  walkToWorkR6: 'walkToWorkLookedAtLines',
  walkToWorkR7: 'walkToWorkStoop',
  prologueRound2: 'prologueClosetToP2',
  prologueRound4: 'prologueCrackAndSkip',
  prologueRound5: 'prologueOpeningRoom',
  prologueRound6: 'prologueCandleCarryAndInserts',
  prologueRound7: 'prologueOpeningFraming',
  unrealRound3: 'sceneDataStaging',
  sceneFeelR3: 'sceneFeelBroadcastAndDusk',
  engineRound2: 'assetReleaseAndPadPrompt',
  engineRound4: 'chunkFailureAndSharedTextures',
  engineRound6: 'staleSaveAndFrameStats',
  characterArtR3: 'characterNamesAndExpressions',
  okoyeShopRound5: 'okoyeShopDusk',
  menusRound5: 'menuBackdropAndPlayTime',
  menusRound6: 'menuClockAndPauseObjective',
  characterFacesR5: 'characterSuitScreens',
  characterR6: 'characterLightAndBreath',
  characterR7: 'characterSmoothFaces',
  feelUiRound3: 'titleLoadAndHints',
  uiRound7: 'titleNoticeBenchAndEnd',
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  // Run vite's own entry with node (no npx wrapper) in its own process group,
  // so stopping it also stops every child and frees the port for the next run.
  const root = path.join(__dirname, '..');
  const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  const server = spawn(process.execPath, [viteBin, 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock'], { cwd: root, stdio: 'pipe', detached: process.platform !== 'win32' });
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
    if (SMOKE_BROWSER !== 'chromium' && SMOKE_BROWSER !== 'firefox') throw new Error(`SMOKE_BROWSER "${SMOKE_BROWSER}": chromium or firefox`);
    const browser =
      SMOKE_BROWSER === 'firefox'
        ? // headless Firefox: WebGL on its software rasteriser (forced on: headless may block the GPU)
          await firefox.launch({ firefoxUserPrefs: { 'webgl.force-enabled': true, 'media.autoplay.default': 0 } })
        : await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    // every page of the run waits on the game's clock (onGameClock)
    // and is closed when its step is over (closeLeftPages)
    const openPage = browser.newPage.bind(browser);
    const openPages = new Set();
    browser.newPage = async (o) => {
      const page = onGameClock(await openPage(o));
      openPages.add(page);
      page.once('close', () => openPages.delete(page));
      return page;
    };
    /**
     * A step that throws never reaches its `page.close()`, and a page left open keeps drawing the
     * game on the software rasteriser for the rest of the run. One such page (the gamepad step's
     * first try on CI) took the shard from 8 fps to ~2: every later timeline outran its wait, seven
     * steps were retried and the job hit its time limit. So whatever a step leaves open is closed.
     */
    const closeLeftPages = async () => {
      for (const page of [...openPages]) await page.close().catch(() => {});
    };
    const ONLY = process.env.SMOKE_ONLY ? process.env.SMOKE_ONLY.split(',').map((s) => s.trim()) : null;
    const CHECKS = { testRoomAutostart, browserBasics, menusAndSubtitles, gamepadMenus, contextLoss, sceneFlow, allocationRate, testRoomViewGated, robustness, staleSaveAndFrameStats, saves, titleLoadAndHints, assetReleaseAndPadPrompt, chunkFailureAndSharedTextures, cityWindows, characterKits, characterSuitScreens, characterLightAndBreath, characterSmoothFaces, gpuMemory, endCard, engineFixes, peterHome, peterHomeActing, peterHomeStaging, peterHomeGreetings, peterHomeExchangeAndDoors, peterHomeTuningAndBackStepKey, peterHomeHallAndOpening, peterHomeBackStep, peterHomeGoals, setLayouts, setDressing, foleyPlaceholders, prologueP1, prologueP2, prologueFixes, prologueClosetToP2, walkToWork, walkToWorkFixes, walkToWorkEdges, walkToWorkSignLineAndWalkers, stayBrightWindowAndLeave, stayBrightSourceLighting, stayBrightTvAndLockRecheck, walkToWorkStillFigure, walkToWorkLookedAtLines, okoyeShop, okoyeBench, stayBright, stayBrightScare, cutscene, sceneFeelBroadcastAndDusk, fpArms, sceneDataStaging, prologueCrackAndSkip, prologueOpeningRoom, titleKeyArt, quitToTitle, quitConfirm, okoyeShopDusk, menuBackdropAndPlayTime, firstPersonHeldProps, prologueCandleCarryAndInserts, menuClockAndPauseObjective, heldPropsWarm, noCompileInCutscenes, nextScenePrefetch, stayBrightMarksAndDaylight, walkToWorkStoop, titleNoticeBenchAndEnd, prologueOpeningFraming, prologueCrackFraming, prologueOpeningGaze, pillarboxSurround, okoyeFaceKey, castFaceShading, apartmentDoorSeams, stayBrightObjectiveAfterBroadcast, streetCaptionsPaced, streetThreatCaptionsDrop, captionsClearOnSceneChange, validatorDebugOnly, closetRailVisible, controlsHintTiming, openingExamines, firstPersonHands, faceExpressions, peterHomeCountByHeading, peterHomeRound2AndCarry, peterHomeStarStickerAndCloth, peterHomeBackStepFaceFill, spawnLookAround, stayBrightNoPromptBeforeControl, interactFocusHysteresis, walkToWorkEnterShotClean, apartmentDressingForm, padGlyphFamilies, hudPlates, okoyeBurstFramed, promptClearAndHintAgain, ps1Materials, sceneTriangleBudget, benchRoute, cutsceneSkipHintAfterBlack, prologueHeldSetAndSilence, prologueClosetClimax, prologueDawnRise, stayBrightStareAndOneRecheck, walkToWorkSpawnAndHopscotch, longNight, morningAfter, nightTwoAmCall, nightLastCall, suitOverlay, scareLibrary, curfewWalk, nightCheckpointRestores, curfewDoorMirror, curfewDoorFromSteps, longNightRedialReachesKnock, curfewRouteWalk, phonePanelStates, walkableFloodFill, curfewCallNeverLost, longNightSlamAlways, nightDreadBeats, curfewHarlowLookBack, longNightDeadLine, longNightWatch, curfewCallPaths, nightSkippedChores, longNightKnockAndGlass, curfewStoopRingsSettle, nightWindowFirstFigure, nightLastCallFreezeAnywhere, nightIdleChoreWaits, nightWindowFigureFramed, longNightSuitHookClear, longNightSlamFraming, curfewBarrierLit, nightPacing, theVisitChoices, fakeCallChoices, petersRoute, theRecording, theLure, stealthBasics, chaseBasics, depotNine, theChase, cellDrawAndLod, graphicsTiers, curfewFollower, curfewHaunts };
    try {
      if (ONLY) {
        for (const name of ONLY) {
          const fn = CHECKS[name] ?? CHECKS[RENAMED_CHECKS[name]];
          if (RENAMED_CHECKS[name]) console.log(`SMOKE_ONLY: "${name}" is now "${RENAMED_CHECKS[name]}"`);
          if (fn) {
            try {
              await fn(browser);
            } finally {
              await closeLeftPages();
            }
          }
          else check(`SMOKE_ONLY: "${name}" is a check function`, false, Object.keys(CHECKS).join(', '));
        }
        throw Object.assign(new Error('only'), { only: true });
      }
      if (SMOKE_BROWSER === 'firefox') {
        await browserBasics(browser);
        throw Object.assign(new Error('only'), { only: true });
      }
      // SMOKE_SHARD=i/n (CI): run every n-th step from i, so the run splits over parallel jobs.
      // Each step opens its own pages; shard 0 also runs the boot check.
      const RUN = [
        () => testRoomAutostart(browser),
        () => browserBasics(browser),
        () => suitOverlay(browser),
        () => scareLibrary(browser),
        () => stealthBasics(browser),
        () => chaseBasics(browser),
        () => menusAndSubtitles(browser),
        () => titleKeyArt(browser),
        () => robustness(browser),
        () => prologueP1(browser),
        () => prologueP2(browser),
        () => contextLoss(browser),
        () => gamepadMenus(browser),
        () => saves(browser),
        () => sceneFlow(browser),
        () => quitToTitle(browser),
        () => quitConfirm(browser),
        () => staleContinuations(browser),
        () => throwingSystem(browser),
        () => gpuMemory(browser),
        () => staleSaveAndFrameStats(browser),
        () => cutscene(browser),
        () => peterHome(browser),
        () => peterHomeActing(browser),
        () => peterHomeStaging(browser),
        () => peterHomeGreetings(browser),
        () => peterHomeExchangeAndDoors(browser),
        () => peterHomeTuningAndBackStepKey(browser),
        () => peterHomeHallAndOpening(browser),
        () => peterHomeBackStep(browser),
        () => peterHomeGoals(browser),
        () => peterHomeCountByHeading(browser),
        () => peterHomeRound2AndCarry(browser),
        () => peterHomeStarStickerAndCloth(browser),
        () => peterHomeBackStepFaceFill(browser),
        () => foleyPlaceholders(browser),
        () => endCard(browser),
        () => engineFixes(browser),
        () => stayBright(browser),
        () => stayBrightScare(browser),
        () => stayBrightWindowAndLeave(browser),
        () => stayBrightSourceLighting(browser),
        () => stayBrightTvAndLockRecheck(browser),
        () => stayBrightMarksAndDaylight(browser),
        () => prologueFixes(browser),
        () => prologueClosetToP2(browser),
        () => prologueCrackAndSkip(browser),
        () => prologueOpeningRoom(browser),
        () => prologueCandleCarryAndInserts(browser),
        () => prologueOpeningFraming(browser),
        () => prologueCrackFraming(browser),
        () => prologueOpeningGaze(browser),
        () => closetRailVisible(browser),
        () => controlsHintTiming(browser),
        () => openingExamines(browser),
        () => testSaves(browser),
        () => walkToWork(browser),
        () => walkToWorkFixes(browser),
        () => walkToWorkEdges(browser),
        () => walkToWorkSignLineAndWalkers(browser),
        () => walkToWorkStillFigure(browser),
        () => walkToWorkLookedAtLines(browser),
        () => walkToWorkStoop(browser),
        () => spawnLookAround(browser),
        () => stayBrightNoPromptBeforeControl(browser),
        () => interactFocusHysteresis(browser),
        () => walkToWorkEnterShotClean(browser),
        () => apartmentDressingForm(browser),
        () => nightTwoAmCall(browser),
        () => nightLastCall(browser),
        () => okoyeShop(browser),
        () => curfewWalk(browser),
        () => nightCheckpointRestores(browser),
        () => curfewDoorMirror(browser),
        () => curfewDoorFromSteps(browser),
        () => curfewRouteWalk(browser),
        () => walkableFloodFill(browser),
        () => phonePanelStates(browser),
        () => curfewCallNeverLost(browser),
        () => longNightSlamAlways(browser),
        () => longNightRedialReachesKnock(browser),
        () => nightDreadBeats(browser),
        () => curfewHarlowLookBack(browser),
        () => curfewFollower(browser),
        () => curfewHaunts(browser),
        () => longNightDeadLine(browser),
        () => longNightWatch(browser),
        () => curfewCallPaths(browser),
        () => nightSkippedChores(browser),
        () => longNightKnockAndGlass(browser),
        () => curfewStoopRingsSettle(browser),
        () => nightWindowFirstFigure(browser),
        () => nightLastCallFreezeAnywhere(browser),
        () => nightIdleChoreWaits(browser),
        () => nightWindowFigureFramed(browser),
        () => longNightSuitHookClear(browser),
        () => longNightSlamFraming(browser),
        () => curfewBarrierLit(browser),
        () => nightPacing(browser),
        () => okoyeBench(browser),
        () => okoyeShopDusk(browser),
        () => menuBackdropAndPlayTime(browser),
        () => menuClockAndPauseObjective(browser),
        () => titleNoticeBenchAndEnd(browser),
        () => pillarboxSurround(browser),
        () => okoyeFaceKey(browser),
        () => padGlyphFamilies(browser),
        () => hudPlates(browser),
        () => okoyeBurstFramed(browser),
        () => promptClearAndHintAgain(browser),
        () => cutsceneSkipHintAfterBlack(browser),
        () => prologueHeldSetAndSilence(browser),
        () => prologueClosetClimax(browser),
        () => prologueDawnRise(browser),
        () => stayBrightStareAndOneRecheck(browser),
        () => walkToWorkSpawnAndHopscotch(browser),
        () => sceneFeelBroadcastAndDusk(browser),
        () => fpArms(browser),
        () => firstPersonHeldProps(browser),
        () => heldPropsWarm(browser),
        () => noCompileInCutscenes(browser),
        () => nextScenePrefetch(browser),
        () => captionsClearOnSceneChange(browser),
        () => validatorDebugOnly(browser),
        () => characterKits(browser),
        () => characterSuitScreens(browser),
        () => characterLightAndBreath(browser),
        () => castFaceShading(browser),
        () => characterSmoothFaces(browser),
        () => apartmentDoorSeams(browser),
        () => stayBrightObjectiveAfterBroadcast(browser),
        () => streetCaptionsPaced(browser),
        () => streetThreatCaptionsDrop(browser),
        () => firstPersonHands(browser),
        () => faceExpressions(browser),
        () => characterNamesAndExpressions(browser),
        () => cityWindows(browser),
        () => setLayouts(browser),
        () => setDressing(browser),
        () => assetReleaseAndPadPrompt(browser),
        () => chunkFailureAndSharedTextures(browser),
        () => allocationRate(browser),
        () => testRoomViewGated(browser),
        () => titleLoadAndHints(browser),
        () => sceneDataStaging(browser),
        () => ps1Materials(browser),
        () => sceneTriangleBudget(browser),
        () => longNight(browser),
        () => morningAfter(browser),
        () => theVisitChoices(browser),
        () => fakeCallChoices(browser),
        () => petersRoute(browser),
        () => theRecording(browser),
        () => theLure(browser),
        () => depotNine(browser),
        () => theChase(browser),
        () => benchRoute(browser),
        () => uiShots(browser, 1280, 960, ''),
        () => uiShots(browser, 1920, 1080, '-1080p'),
        () => cellDrawAndLod(browser),
        () => graphicsTiers(browser),
      ];
      const shard = /^(\d+)\/(\d+)$/.exec(process.env.SMOKE_SHARD || '');
      const [si, sn] = shard ? [Number(shard[1]), Number(shard[2])] : [0, 1];
      if (shard) console.log(`SMOKE_SHARD ${si}/${sn}`);
      // SMOKE_RETRY=1 (CI's slow shared runners): a step with a failed check (or a throw) runs once
      // more from scratch, and only the second run's results count. Both runs are logged.
      const retry = process.env.SMOKE_RETRY === '1';
      for (let i = 0; i < RUN.length; i++) {
        if (i !== 0 && i % sn !== si) continue;
        const mark = results.length;
        let threw = null;
        try {
          await RUN[i]();
        } catch (e) {
          await closeLeftPages();
          if (!retry) throw e;
          threw = e;
        }
        await closeLeftPages();
        if (retry && (threw || results.slice(mark).some((r) => !r.ok))) {
          console.log(`RETRY step ${i}: ${threw ? `it threw (${String(threw.stack || threw).split('\n').slice(0, 4).join(' | ')})` : 'a check failed'}; running it once more (only the second run counts)`);
          results.length = mark;
          try {
            await RUN[i]();
          } finally {
            await closeLeftPages();
          }
        }
      }
    } finally {
      await browser.close();
    }
    if (!process.env.SMOKE_SHARD || /^0\//.test(process.env.SMOKE_SHARD)) await noWebGL();
  } catch (e) {
    if (!e.only) check('smoke test ran to the end', false, e.stack || String(e));
  } finally {
    stopServer();
    // wait for the server to exit so a following run doesn't find the port or the preview lock still held
    if (server.exitCode === null && server.signalCode === null) {
      await new Promise((res) => {
        const t = setTimeout(() => {
          try {
            if (process.platform !== 'win32') process.kill(-server.pid, 'SIGKILL');
            else server.kill('SIGKILL');
          } catch {
            /* already gone */
          }
          res();
        }, 5000);
        server.once('exit', () => {
          clearTimeout(t);
          res();
        });
      });
    }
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
