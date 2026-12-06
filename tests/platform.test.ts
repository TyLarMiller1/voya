import { describe, expect, it, vi } from 'vitest';
import { Loop, type FrameScheduler } from '../src/core/Loop';
import { Fade } from '../src/core/Fade';
import { PauseController, type PauseHost } from '../src/core/PauseController';
import type { GameState } from '../src/core/types';
import { CaptionStack } from '../src/ui/captionStack';
import { SummedShares } from '../src/rendering/Renderer';
import { balancePlate, hudScale } from '../src/ui/Hud';

// ---------------------------------------------------------------------- Loop
/** A fake requestAnimationFrame: frames run when the test says so; cancel really cancels. */
function fakeFrames() {
  let id = 0;
  let now = 0;
  const pending = new Map<number, (t: number) => void>();
  const sched: FrameScheduler = {
    request: (cb) => {
      pending.set(++id, cb);
      return id;
    },
    cancel: (i) => void pending.delete(i),
    now: () => now,
  };
  /** Advance one display frame of `ms`: every callback pending at that moment runs once. */
  const frame = (ms = 1000 / 60) => {
    now += ms;
    const due = [...pending.entries()];
    pending.clear();
    for (const [, cb] of due) cb(now);
  };
  return { sched, frame, pending };
}

describe('Loop', () => {
  it('ticks once per frame with a clamped dt', () => {
    const { sched, frame } = fakeFrames();
    const dts: number[] = [];
    const loop = new Loop((dt) => dts.push(dt), sched);
    loop.start();
    frame(16);
    frame(200); // a hitch: the simulation step is clamped to 50 ms
    expect(dts.length).toBe(2);
    expect(dts[0]).toBeCloseTo(0.016);
    expect(dts[1]).toBeCloseTo(0.05);
    expect(loop.rawDt).toBeCloseTo(0.2);
  });

  it('stop() then start() before the pending frame fires never runs two loops (review: double speed after a context restore)', () => {
    const { sched, frame, pending } = fakeFrames();
    let ticks = 0;
    const loop = new Loop(() => ticks++, sched);
    loop.start();
    frame();
    loop.stop();
    loop.start(); // the old frame was still pending here
    expect(pending.size).toBe(1);
    for (let i = 0; i < 60; i++) frame();
    expect(ticks).toBe(61); // one tick per frame, not two
    loop.stop();
    frame();
    expect(ticks).toBe(61);
    expect(pending.size).toBe(0);
  });

  it('a tick that stops and restarts the loop leaves exactly one chain', () => {
    const { sched, frame, pending } = fakeFrames();
    let ticks = 0;
    const loop = new Loop(() => {
      ticks++;
      if (ticks === 2) {
        loop.stop();
        loop.start();
      }
    }, sched);
    loop.start();
    for (let i = 0; i < 10; i++) frame();
    expect(ticks).toBe(10);
    expect(pending.size).toBe(1);
  });

  it('a tick that throws never stops the loop: logged once per distinct error, the next frame still runs (review p3)', () => {
    const { sched, frame, pending } = fakeFrames();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    let ticks = 0;
    const loop = new Loop(() => {
      ticks++;
      if (ticks <= 3) throw new Error('one bad frame in a scene script');
      if (ticks === 4) throw new TypeError('another bug');
    }, sched);
    loop.start();
    for (let i = 0; i < 10; i++) frame();
    expect(ticks).toBe(10);
    expect(pending.size).toBe(1);
    expect(loop.failures).toBe(0); // good frames since
    // the same error thrown three times is logged once; a different one once more
    expect(err.mock.calls.filter((c) => String(c[0]).startsWith('[loop] a frame threw')).length).toBe(2);
    err.mockRestore();
  });

  it('after maxFailures throwing frames in a row: onFault once; a good frame: onRecover', () => {
    const { sched, frame } = fakeFrames();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    let broken = true;
    let ticks = 0;
    const calls: string[] = [];
    const loop = new Loop(
      () => {
        ticks++;
        if (broken) throw new Error('every frame');
      },
      sched,
      { maxFailures: 5, onFault: () => calls.push('fault'), onRecover: () => calls.push('recover') },
    );
    loop.start();
    for (let i = 0; i < 4; i++) frame();
    expect(calls).toEqual([]);
    for (let i = 0; i < 20; i++) frame();
    expect(calls).toEqual(['fault']); // once, not every frame
    expect(loop.isFaulted).toBe(true);
    expect(ticks).toBe(24); // still ticking
    broken = false;
    frame();
    expect(calls).toEqual(['fault', 'recover']);
    expect(loop.isFaulted).toBe(false);
    err.mockRestore();
  });
});

// ---------------------------------------------------------------------- Fade
describe('Fade (ctx.fade)', () => {
  const target = () => {
    const t = { fade: 0, colors: [] as string[], setFadeColor: (c: string) => t.colors.push(c) };
    return t;
  };

  it('fades on game time and resolves on arrival', async () => {
    const out = target();
    const f = new Fade(out, 0);
    let done: boolean | null = null;
    void f.to(1, 1).then((r) => (done = r));
    f.update(0.5);
    expect(out.fade).toBeCloseTo(0.5);
    await Promise.resolve();
    expect(done).toBeNull();
    f.update(0.6);
    expect(out.fade).toBe(1);
    await Promise.resolve();
    expect(done).toBe(true);
  });

  it('a hard cut is instant; a new fade supersedes the old one (which resolves false)', async () => {
    const out = target();
    const f = new Fade(out, 0);
    const first = f.to(1, 2);
    f.update(0.5);
    f.cut(1, '#ffffff');
    expect(out.fade).toBe(1);
    expect(await first).toBe(false);
    expect(out.colors.at(-1)).toBe('#ffffff');
    expect(f.active).toBe(false);
  });

  it('a colour belongs to its fade: a later fade from clear without one goes to black; a fade in keeps the colour it lifts (ENG r4 #2)', async () => {
    const out = target();
    const f = new Fade(out, 0);
    f.cut(1, '#ffffff'); // a white flash
    void f.to(0, 0.5); // lifts the white
    expect(f.color).toBe('#ffffff');
    f.update(0.6);
    expect(out.fade).toBe(0);
    // the next scene change / QUIT TO TITLE / skip fades out with no colour: black
    void f.to(1, 0.6);
    expect(f.color).toBe('#000000');
    expect(out.colors.at(-1)).toBe('#000000');
    f.update(0.7);
    // a red fade, back in, then a plain cut from clear
    f.cut(0);
    void f.to(1, 1, '#8a0000');
    f.update(0.5);
    void f.to(0, 0.5); // mid-way back in: still red
    expect(f.color).toBe('#8a0000');
    f.update(0.6);
    f.cut(1);
    expect(f.color).toBe('#000000');
  });

  it('hold() waits game seconds: no update (paused), no progress', async () => {
    const f = new Fade(target(), 1);
    let held = false;
    void f.hold(1).then(() => (held = true));
    f.update(0.4);
    await Promise.resolve();
    expect(held).toBe(false);
    f.update(0.7);
    await Promise.resolve();
    expect(held).toBe(true);
  });

  it('dropHolds() (scene exit) resolves every pending hold false; a hold that elapses resolves true', async () => {
    const f = new Fade(target(), 0);
    const dropped = f.hold(2);
    f.dropHolds();
    expect(await dropped).toBe(false);
    const kept = f.hold(0.5);
    f.update(0.6);
    expect(await kept).toBe(true);
    expect(await f.hold(0)).toBe(true);
  });

  it('the ending: hard cut to black, one second, then fade in', async () => {
    const out = target();
    const f = new Fade(out, 0);
    const steps: string[] = [];
    const run = (async () => {
      f.cut(1);
      steps.push(`cut ${out.fade}`);
      await f.hold(1);
      steps.push('held');
      await f.to(0, 2);
      steps.push(`in ${out.fade}`);
    })();
    for (let i = 0; i < 4 * 60; i++) {
      f.update(1 / 60);
      await Promise.resolve();
    }
    await run;
    expect(steps).toEqual(['cut 1', 'held', 'in 0']);
  });
});

// ------------------------------------------------------------ pause machine
function pauseHarness(initial: GameState = 'playing') {
  const log: string[] = [];
  let state: GameState = initial;
  let card: (() => void) | null = null;
  const host: PauseHost = {
    getState: () => state,
    setState: (s) => {
      state = s;
      log.push(`state:${s}`);
    },
    onHold: (held, reason) => log.push(`audio:${held ? 'held' : 'free'}(${reason})`),
    showPauseCard: (resume) => {
      card = resume;
      log.push('card');
    },
    hideCard: () => {
      card = null;
      log.push('nocard');
    },
    pointerLock: (on) => log.push(`lock:${on}`),
    noSignal: (on) => log.push(`nosignal:${on}`),
  };
  const pc = new PauseController(host);
  return { pc, log, state: () => state, card: () => card };
}

describe('PauseController (Game pause / hidden / context state machine)', () => {
  it('pause card: playing -> paused -> playing, audio held and released, the resume key swallowed', () => {
    const h = pauseHarness();
    h.pc.pause();
    expect(h.state()).toBe('paused');
    expect(h.log).toEqual(['state:paused', 'lock:false', 'audio:held(menu)', 'card']);
    h.card()!();
    expect(h.state()).toBe('playing');
    expect(h.pc.swallowPause).toBe(true);
    expect(h.log.slice(4)).toEqual(['nocard', 'audio:free(menu)', 'lock:true', 'state:playing']);
  });

  it('pausing a cutscene returns to the cutscene', () => {
    const h = pauseHarness('cutscene');
    h.pc.pause();
    h.pc.resume();
    expect(h.state()).toBe('cutscene');
  });

  it('pause does nothing on the title card', () => {
    const h = pauseHarness('menu');
    h.pc.pause();
    expect(h.state()).toBe('menu');
    expect(h.log).toEqual([]);
  });

  it('hidden tab holds audio and opens the pause card (not under autostart)', () => {
    const h = pauseHarness();
    h.pc.onHidden(true, true);
    expect(h.state()).toBe('paused');
    h.pc.onHidden(false, true);
    expect(h.state()).toBe('paused'); // comes back to the card, not mid-action
    expect(h.pc.holds.has('menu')).toBe(true);
    const a = pauseHarness();
    a.pc.onHidden(true, false);
    expect(a.state()).toBe('playing');
    expect(a.log).toEqual(['audio:held(hidden)']);
  });

  it('context loss in play: paused behind NO SIGNAL, no card; restore resumes exactly where it was', () => {
    const h = pauseHarness();
    h.pc.onContextLost();
    expect(h.state()).toBe('paused');
    expect(h.log).toEqual(['state:paused', 'audio:held(context)', 'nosignal:true']);
    h.pc.onContextLost(); // twice is once
    expect(h.log.length).toBe(3);
    h.pc.onContextRestored();
    expect(h.state()).toBe('playing');
    expect(h.log.slice(3)).toEqual(['nosignal:false', 'audio:free(context)', 'lock:true', 'state:playing']);
  });

  it('context loss while the pause card is up: closing the card keeps NO SIGNAL until restore', () => {
    const h = pauseHarness();
    h.pc.pause();
    h.pc.onContextLost();
    h.pc.resume();
    expect(h.state()).toBe('paused');
    expect(h.pc.holds.has('context')).toBe(true);
    h.pc.onContextRestored();
    expect(h.state()).toBe('playing');
  });

  it('restore while the pause card is up stays on the card', () => {
    const h = pauseHarness();
    h.pc.onContextLost();
    h.pc.pause(); // e.g. the pointer was released during the loss
    expect(h.card()).not.toBeNull();
    h.pc.onContextRestored();
    expect(h.state()).toBe('paused');
    h.pc.resume();
    expect(h.state()).toBe('playing');
  });

  it('context loss on the title card only shows NO SIGNAL; starting play then waits behind it', () => {
    const h = pauseHarness('menu');
    h.pc.onContextLost();
    expect(h.state()).toBe('menu');
    h.pc.startPlay('playing');
    expect(h.state()).toBe('paused');
    h.pc.onContextRestored();
    expect(h.state()).toBe('playing');
  });

  it('audio is held while any reason holds it', () => {
    const h = pauseHarness();
    h.pc.onHidden(true, false);
    h.pc.onContextLost();
    h.pc.onContextRestored();
    expect(h.log.filter((l) => l.startsWith('audio'))).toEqual(['audio:held(hidden)']);
    h.pc.onHidden(false, false);
    expect(h.log.filter((l) => l.startsWith('audio'))).toEqual(['audio:held(hidden)', 'audio:free(hidden)']);
  });
});

// ------------------------------------------------------------ caption stack
describe('CaptionStack (subtitle band priorities)', () => {
  const make = () => {
    const removed: string[] = [];
    const st = new CaptionStack<string>((e) => removed.push(e.text));
    const texts = () => st.entries.map((e) => e.text);
    return { st, removed, texts };
  };

  it('never evicts a threat for ambience (review: "[Static hisses]" pushed off by "[Water drips]")', () => {
    const { st, texts } = make();
    st.push('line', 'LEAH: Is anyone there?', 4, 'l');
    st.push('threat', '[Static hisses]', 3, 's');
    const r = st.push('ambience', '[Water drips]', 2, 'd');
    expect(r.entry).toBeNull();
    expect(texts()).toEqual(['LEAH: Is anyone there?', '[Static hisses]']);
  });

  it('beside a dialogue line only one sound caption stays, the most important', () => {
    const { st, texts } = make();
    st.push('info', '[A siren, far off]', 3, 'a');
    st.push('threat', '[Static hisses]', 3, 'b');
    expect(st.sfx).toBe(2);
    st.push('line', 'LEAH: Hello?', 3, 'c');
    expect(texts()).toEqual(['[Static hisses]', 'LEAH: Hello?']);
  });

  it('at most one ambience caption: a new one replaces the old; info pushes ambience off', () => {
    const { st, texts } = make();
    st.push('ambience', '[A low electrical hum]', 3, 'a');
    st.push('ambience', '[Water drips]', 3, 'b');
    expect(texts()).toEqual(['[Water drips]']);
    st.push('info', '[A siren, far off]', 3, 'c');
    st.push('info', '[Leah breathes hard]', 3, 'd');
    expect(texts()).toEqual(['[A siren, far off]', '[Leah breathes hard]']);
  });

  it('ambience stands alone: refused beside an info caption, taken down by one (FEEL r8 #5)', () => {
    const { st, texts, removed } = make();
    st.push('info', '[The street door shuts behind her]', 3, 'a');
    expect(st.push('ambience', '[Wind in the overhead wires]', 4, 'b').entry).toBeNull();
    expect(texts()).toEqual(['[The street door shuts behind her]']);
    st.update(3.1);
    st.push('ambience', '[Birds on the rooftops]', 4, 'c');
    expect(texts()).toEqual(['[Birds on the rooftops]']);
    st.push('threat', '[Static hisses]', 3, 'd');
    expect(texts()).toEqual(['[Static hisses]']);
    expect(removed).toContain('[Birds on the rooftops]');
  });

  it('equal priority: the newest replaces the oldest; lines cap at two', () => {
    const { st, texts } = make();
    st.push('threat', 'A', 3, '');
    st.push('threat', 'B', 3, '');
    st.push('threat', 'C', 3, '');
    expect(texts()).toEqual(['B', 'C']);
    st.push('line', '1', 3, '');
    st.push('line', '2', 3, '');
    st.push('line', '3', 3, '');
    expect(st.lines).toBe(2);
    expect(texts()).toEqual(['C', '2', '3']);
  });

  it('the same caption is not stacked: its time is extended, on game time', () => {
    const { st, removed } = make();
    st.push('info', '[Static crackles]', 2, '');
    st.update(1.5);
    const again = st.push('info', '[Static crackles]', 2, '');
    expect(again.added).toBe(false);
    expect(st.entries.length).toBe(1);
    st.update(1); // 0.5 + 1 < 2: still up (a pause would not have counted either)
    expect(st.entries.length).toBe(1);
    st.update(1.1);
    expect(st.entries.length).toBe(0);
    expect(removed).toEqual(['[Static crackles]']);
  });
});

// ------------------------------------------------------------- screen static
describe('SummedShares (renderer.setStatic owners)', () => {
  it('owners add up, clamp to 1, release with 0, and clear', () => {
    const s = new SummedShares();
    expect(s.set('figure', 0.12)).toBeCloseTo(0.12);
    expect(s.set('suit', 0.3)).toBeCloseTo(0.42);
    expect(s.set('figure', 0.05)).toBeCloseTo(0.35); // replacing a share, not adding to it
    expect(s.set('cutscene', 2)).toBe(1);
    expect(s.set('cutscene', 0)).toBeCloseTo(0.35);
    expect(s.set('suit', -1)).toBeCloseTo(0.05);
    expect(s.get('suit')).toBe(0);
    s.clear();
    expect(s.total).toBe(0);
    expect(s.get('figure')).toBe(0);
  });
});

// ---------------------------------------------------------------- HUD scale
describe('hudScale (integer pixel-font scale)', () => {
  it('is a whole number of CSS pixels per HUD pixel for every common window', () => {
    expect(hudScale(960, 720)).toBe(3); // 720p
    expect(hudScale(1280, 960)).toBe(4); // 960 lines
    expect(hudScale(1440, 1080)).toBe(4); // 1080p (not 4.5)
    expect(hudScale(1920, 1440)).toBe(6);
    expect(hudScale(300, 200)).toBe(1);
  });
});

describe('balancePlate (subtitle plates without one-word widows)', () => {
  /** A fake plate: words of pixel widths, wrapped greedily at the plate's width; 11 px a line plus 3 px padding. */
  function plate(words: number[], natural: number) {
    const space = 6;
    const style = { maxWidth: '' };
    const width = () => (style.maxWidth ? Math.min(natural, parseFloat(style.maxWidth)) : natural);
    const lines = () => {
      let n = 1;
      let x = 0;
      for (const w of words) {
        if (x > 0 && x + space + w > width()) {
          n++;
          x = w;
        } else x += (x > 0 ? space : 0) + w;
      }
      return n;
    };
    return {
      style,
      get offsetWidth() {
        return width();
      },
      get offsetHeight() {
        return lines() * 11 + 3;
      },
      lines,
    } as unknown as HTMLElement & { lines(): number };
  }

  it('narrows a wrapped plate to the least width with the same line count (lines come out even), in whole units', () => {
    vi.stubGlobal('getComputedStyle', () => ({ lineHeight: '11px' }));
    // "PETER: Leah? It's me. Just testing the line." in a 240 px plate: 2 lines, the second a widow
    const el = plate([36, 30, 24, 12, 24, 42, 18, 30], 240);
    expect(el.lines()).toBe(2);
    balancePlate(el, 4);
    const w = parseFloat(el.style.maxWidth);
    expect(el.lines()).toBe(2); // never an extra line
    expect(w % 4).toBe(0);
    expect(w).toBeLessThan(240);
    expect(w).toBeGreaterThanOrEqual(120);
    // a unit narrower would wrap to 3 lines: it is the tightest
    el.style.maxWidth = `${w - 4}px`;
    expect(el.lines()).toBe(3);
    vi.unstubAllGlobals();
  });

  it('leaves a one-line plate and a plate with no layout alone', () => {
    vi.stubGlobal('getComputedStyle', () => ({ lineHeight: '11px' }));
    const one = plate([30, 30], 300);
    balancePlate(one, 4);
    expect(one.style.maxWidth).toBe('');
    const none = { style: { maxWidth: '' }, offsetWidth: 0, offsetHeight: 0 } as unknown as HTMLElement;
    balancePlate(none, 4);
    expect(none.style.maxWidth).toBe('');
    vi.unstubAllGlobals();
  });
});

