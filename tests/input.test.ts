import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import { DEFAULT_SETTINGS, type SettingsData } from '../src/core/Settings';

/**
 * Input as pure logic: window/document are stand-ins that record listeners, so
 * keys are "pressed" by calling the keydown/keyup listeners directly, and pads
 * come from a stubbed navigator.getGamepads.
 */
type Listener = (e: unknown) => void;
const winL = new Map<string, Listener[]>();
const docL = new Map<string, Listener[]>();
const on = (m: Map<string, Listener[]>) => (type: string, fn: Listener) => m.set(type, [...(m.get(type) ?? []), fn]);
let pads: Array<{ connected: boolean; axes: number[]; buttons: { pressed: boolean }[] } | null> = [];

beforeEach(() => {
  winL.clear();
  docL.clear();
  pads = [];
  vi.stubGlobal('window', { addEventListener: on(winL), removeEventListener() {} });
  vi.stubGlobal('document', { addEventListener: on(docL), removeEventListener() {}, hidden: false, pointerLockElement: null, exitPointerLock() {} });
  vi.stubGlobal('navigator', { getGamepads: () => pads });
});
afterEach(() => vi.unstubAllGlobals());

const { Input, STICK } = await import('../src/core/Input');

const canvas = { addEventListener() {}, requestPointerLock() {} } as unknown as HTMLCanvasElement;
const fire = (m: Map<string, Listener[]>, type: string, e: unknown) => (m.get(type) ?? []).forEach((f) => f(e));
const key = (type: 'keydown' | 'keyup', code: string) => fire(winL, type, { code, target: null, repeat: false, metaKey: false, preventDefault() {} });
const down = (code: string) => key('keydown', code);
const up = (code: string) => key('keyup', code);
const pad = (axes: number[], pressed: number[] = []) => {
  const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) }));
  pads = [{ connected: true, axes, buttons }];
};
/** One frame: poll, then endFrame (what Game does). Returns what fn read in between. */
const frame = <T>(inp: InstanceType<typeof Input>, fn: () => T): T => {
  inp.poll();
  const r = fn();
  inp.endFrame();
  return r;
};

function settingsWith(over: Partial<SettingsData>) {
  const data = { ...DEFAULT_SETTINGS, ...over } as SettingsData;
  return { data, get: <K extends keyof SettingsData>(k: K) => data[k] };
}

describe('Input: sticks', () => {
  it('radial deadzone: inside it nothing, just outside a small value, diagonals keep their direction', () => {
    const inp = new Input(canvas);
    pad([0.1, 0.1, 0, 0]); // |0.14| < 0.18
    expect(frame(inp, () => ({ ...inp.getMove() }))).toEqual({ x: 0, y: 0 });
    pad([0, -0.2, 0, 0]); // just past the deadzone: rescaled from 0
    const m = frame(inp, () => ({ ...inp.getMove() }));
    expect(m.x).toBe(0);
    expect(m.y).toBeGreaterThan(0);
    expect(m.y).toBeLessThan(0.05);
    // a diagonal that each axis alone would clip stays a 45-degree diagonal
    pad([0.5, -0.5, 0, 0]);
    const d = frame(inp, () => ({ ...inp.getMove() }));
    expect(d.x).toBeCloseTo(d.y, 6);
    // full deflection past the outer deadzone is exactly 1
    pad([0, -0.97, 0, 0]);
    expect(frame(inp, () => inp.getMove().y)).toBeCloseTo(1, 6);
  });

  it('look stick: deadzone, then a power curve (fine near centre)', () => {
    const inp = new Input(canvas);
    pad([0, 0, 0.1, 0]);
    expect(frame(inp, () => inp.getLook(1 / 60, 1).dx)).toBe(0);
    pad([0, 0, 0.5, 0]);
    const half = frame(inp, () => inp.getLook(1 / 60, 1).dx);
    const s = (0.5 - STICK.lookDeadzone) / (STICK.outer - STICK.lookDeadzone);
    expect(half).toBeCloseTo(Math.pow(s, STICK.lookCurve) * STICK.yawRate * (1 / 60), 6);
  });

  it('southpaw swaps the sticks (padLayout), buttons unchanged', () => {
    const inp = new Input(canvas);
    const st = settingsWith({ padLayout: 'southpaw' } as Partial<SettingsData>);
    inp.attachSettings(st, new EventBus<GameEvents>());
    pad([0.9, 0, 0, -0.9], [0]);
    const r = frame(inp, () => ({ move: { ...inp.getMove() }, look: inp.getLook(1 / 60, 1).dx, interact: inp.wasPressed('interact') }));
    expect(r.move.y).toBeGreaterThan(0.9); // right stick up = forward
    expect(r.move.x).toBeCloseTo(0, 6);
    expect(r.look).toBeGreaterThan(0); // left stick right = turn right
    expect(r.interact).toBe(true);
  });

  it('padInvertY flips only the right stick vertical, live on settings:changed', () => {
    const inp = new Input(canvas);
    const st = settingsWith({ padInvertY: false });
    const ev = new EventBus<GameEvents>();
    inp.attachSettings(st, ev);
    pad([0, 0, 0, 0.9]);
    const normal = frame(inp, () => inp.getLook(1 / 60, 1).dy);
    expect(normal).toBeGreaterThan(0);
    st.data.padInvertY = true;
    ev.emit('settings:changed', { key: 'padInvertY' });
    pad([0, 0, 0, 0.9]);
    expect(frame(inp, () => inp.getLook(1 / 60, 1).dy)).toBeCloseTo(-normal, 6);
  });
});

describe('Input: the two invert settings are independent (FEEL r2 #17)', () => {
  it('MOUSE INVERT Y flips the mouse only, PAD INVERT Y the stick only, through PlayerController.applyLook', async () => {
    const { applyLook } = await import('../src/player/PlayerController');
    for (const invertY of [false, true]) {
      for (const padInvertY of [false, true]) {
        const inp = new Input(canvas);
        inp.attachSettings(settingsWith({ invertY, padInvertY }), new EventBus<GameEvents>());
        // stick down only: the view pitches down unless PAD INVERT Y
        pad([0, 0, 0, 0.9]);
        const look = frame(inp, () => ({ ...inp.getLook(1 / 60, 1) }));
        const o = { yaw: 0, pitch: 0 };
        applyLook(o, look.dx, look.dy, invertY, null);
        expect(Math.sign(o.pitch)).toBe(padInvertY ? 1 : -1);
      }
    }
  });
});

describe('Input: run latch / toggle, crouch, releaseAll, key map', () => {
  it('pad L3 latches run while the stick is pushed; it drops near centre or on crouch', () => {
    const inp = new Input(canvas);
    pad([0, -0.9, 0, 0], [10]);
    expect(frame(inp, () => inp.isDown('run'))).toBe(true);
    pad([0, -0.9, 0, 0]); // L3 released: still running
    expect(frame(inp, () => inp.isDown('run'))).toBe(true);
    pad([0, -0.2, 0, 0]); // stick back towards centre
    expect(frame(inp, () => inp.isDown('run'))).toBe(false);
    pad([0, -0.9, 0, 0], [10]);
    frame(inp, () => 0);
    pad([0, -0.9, 0, 0], [1]); // crouch
    expect(frame(inp, () => inp.isDown('run'))).toBe(false);
  });

  it('runMode hold: Shift held = run; toggle: a press latches, again unlatches, crouch and idling drop it', () => {
    const inp = new Input(canvas);
    down('ShiftLeft');
    expect(frame(inp, () => inp.isDown('run'))).toBe(true);
    up('ShiftLeft');
    expect(frame(inp, () => inp.isDown('run'))).toBe(false);

    const st = settingsWith({ runMode: 'toggle' });
    inp.attachSettings(st, new EventBus<GameEvents>());
    down('KeyW');
    down('ShiftLeft');
    up('ShiftLeft');
    expect(frame(inp, () => inp.isDown('run'))).toBe(true); // latched with Shift released
    down('ShiftLeft');
    up('ShiftLeft');
    expect(frame(inp, () => inp.isDown('run'))).toBe(false); // second press unlatches
    down('ShiftLeft');
    up('ShiftLeft');
    down('KeyC'); // crouching drops it
    expect(frame(inp, () => inp.isDown('run'))).toBe(false);
    up('KeyC');
    inp.cancelRun();
    expect(frame(inp, () => inp.isDown('run'))).toBe(false);
  });

  it('crouch: wasPressed for one frame only, isDown while held (hold mode reads it)', () => {
    const inp = new Input(canvas);
    down('KeyC');
    expect(frame(inp, () => [inp.wasPressed('crouch'), inp.isDown('crouch')])).toEqual([true, true]);
    expect(frame(inp, () => [inp.wasPressed('crouch'), inp.isDown('crouch')])).toEqual([false, true]);
    up('KeyC');
    expect(frame(inp, () => inp.isDown('crouch'))).toBe(false);
  });

  it('releaseAll (blur, hidden tab, lost pointer lock) forgets held keys and latches', () => {
    const inp = new Input(canvas);
    inp.attachSettings(settingsWith({ runMode: 'toggle' }), new EventBus<GameEvents>());
    down('KeyW');
    down('ShiftLeft');
    expect(frame(inp, () => [inp.getMove().y, inp.isDown('run')])).toEqual([1, true]);
    fire(winL, 'blur', {});
    expect(frame(inp, () => [inp.getMove().y, inp.isDown('run')])).toEqual([0, false]);
  });

  it('a rebinding applies live, and a key held across the change is re-read', () => {
    const inp = new Input(canvas);
    const bus = new EventBus<GameEvents>();
    const st = settingsWith({});
    inp.attachSettings(st, bus);
    down('KeyZ');
    expect(frame(inp, () => inp.getMove().y)).toBe(0);
    st.data.keyBindings = { forward: 'KeyZ' };
    bus.emit('settings:changed', { key: 'keyBindings' } as GameEvents['settings:changed']);
    expect(frame(inp, () => inp.getMove().y)).toBe(1); // Z still held: now forward
    up('KeyZ');
    down('KeyW'); // W lost forward to Z
    expect(frame(inp, () => inp.getMove().y)).toBe(0);
    down('ArrowUp'); // the alternate stays
    expect(frame(inp, () => inp.getMove().y)).toBe(1);
  });
});

describe('Input: owner-keyed locks', () => {
  it('InputLocks: allowed only while no owner locks; one owner releasing never frees another; same owner replaces', async () => {
    const { InputLocks } = await import('../src/core/Input');
    const l = new InputLocks();
    expect([l.move, l.look]).toEqual([true, true]);
    l.lock('cutscene');
    l.lock('dialogue:main');
    expect([l.move, l.look]).toEqual([false, false]);
    l.unlock('dialogue:main');
    expect([l.move, l.look]).toEqual([false, false]); // the cutscene still holds it
    l.lock('cutscene', { move: true, look: false }); // replaced: look comes back
    expect([l.move, l.look]).toEqual([false, true]);
    l.lock('scene', { move: false, look: true });
    expect([l.move, l.look]).toEqual([false, false]);
    l.unlock('nobody'); // no-op
    expect(l.owners.sort()).toEqual(['cutscene', 'scene']);
    l.clear();
    expect([l.move, l.look, l.isLocked()]).toEqual([true, true, false]);
  });

  it('Input.lock zeroes move/look and drops the pad run latch; unlock gives them back', () => {
    const inp = new Input(canvas);
    pad([0, -1, 0, 0], [10]); // full forward + L3: run latched
    frame(inp, () => 0);
    pad([0, -1, 0, 0]); // L3 released: the latch holds the run
    expect(frame(inp, () => inp.isDown('run'))).toBe(true);
    inp.lock('cutscene');
    const m = frame(inp, () => ({ ...inp.getMove(), run: inp.isDown('run') }));
    expect(m).toEqual({ x: 0, y: 0, run: false });
    expect(inp.isLocked('cutscene')).toBe(true);
    inp.unlock('cutscene');
    expect(frame(inp, () => inp.getMove().y)).toBeGreaterThan(0.9);
    inp.lock('a');
    inp.lock('b', { look: false });
    inp.clearLocks();
    expect([inp.canMove, inp.canLook, inp.lockOwners]).toEqual([true, true, []]);
  });
});

describe('Input: pad button remap and turn boost', () => {
  it('reads remapped buttons live (padBindings), Start always pauses, the old button no longer acts', () => {
    const inp = new Input(canvas);
    const settings = settingsWith({});
    const events = new EventBus<GameEvents>();
    inp.attachSettings(settings, events);
    pad([0, 0, 0, 0], [0]); // A: interact by default
    expect(frame(inp, () => inp.wasPressed('interact'))).toBe(true);
    pad([0, 0, 0, 0]);
    frame(inp, () => 0);
    settings.data.padBindings = { interact: 5, phone: 0 }; // Interact on RB, Phone on A
    events.emit('settings:changed', { key: 'padBindings' });
    pad([0, 0, 0, 0], [0]);
    expect(frame(inp, () => [inp.wasPressed('interact'), inp.wasPressed('phone')])).toEqual([false, true]);
    pad([0, 0, 0, 0], [5]);
    expect(frame(inp, () => inp.wasPressed('interact'))).toBe(true);
    pad([0, 0, 0, 0], [9]);
    expect(frame(inp, () => inp.wasPressed('pause'))).toBe(true);
  });

  it('full tilt on the look stick turns ~137 deg/s at once and eases up to 180 deg/s within ~0.3 s', () => {
    vi.spyOn(performance, 'now').mockImplementation(() => t);
    let t = 1000;
    const inp = new Input(canvas);
    pad([0, 0, 1, 0]);
    const rate = () => {
      t += 1000 / 60;
      return frame(inp, () => inp.getLook(1 / 60, 1).dx) * 60 * (180 / Math.PI);
    };
    rate();
    const first = rate();
    expect(first).toBeGreaterThan(130);
    expect(first).toBeLessThan(150);
    let last = 0;
    for (let i = 0; i < 30; i++) last = rate(); // half a second at the rim
    expect(last).toBeCloseTo(180, 0);
    vi.restoreAllMocks();
  });
});

describe('PadPresence: prompts follow a connected pad before it presses anything (FEEL r2 #7)', () => {
  it('switches to the pad the poll one appears, back to keys when the last goes, and never fights a key press in between', async () => {
    const { PadPresence } = await import('../src/menus/padPresence');
    const p = new PadPresence();
    expect(p.poll(false)).toBeNull(); // nothing there: PRESS ANY KEY stays
    expect(p.poll(true)).toBe('gamepad'); // a pad appeared (gamepadconnected / getGamepads): the pad prompt, no press needed
    expect(p.connected).toBe(true);
    // still connected: no change every poll (a key pressed meanwhile keeps the key prompt)
    for (let i = 0; i < 10; i++) expect(p.poll(true)).toBeNull();
    expect(p.poll(false)).toBe('kbm'); // unplugged
    expect(p.poll(false)).toBeNull();
    expect(p.poll(true)).toBe('gamepad'); // plugged back in
  });
});

describe('Input.lockMissing (ENG r4 #6: Esc / alt-tab while CONTINUE or NEW GAME loads)', () => {
  const lockable = () => {
    const c = { addEventListener() {}, requestPointerLock: () => Promise.resolve() };
    return c as unknown as HTMLCanvasElement;
  };
  const setLock = (el: unknown) => {
    (document as unknown as { pointerLockElement: unknown }).pointerLockElement = el;
    fire(docL, 'pointerlockchange', {});
  };

  it('a request on its way is not missing; granted then lost (Esc during the load) is; a new request or the lock clears it', () => {
    const c = lockable();
    const inp = new Input(c);
    inp.requestPointerLock();
    expect(inp.lockMissing).toBe(false); // the browser has not answered yet: no hint flash
    setLock(c);
    expect(inp.locked).toBe(true);
    expect(inp.lockMissing).toBe(false);
    setLock(null); // Esc / alt-tab while the scene loads
    expect(inp.lockMissing).toBe(true);
    inp.requestPointerLock(); // the canvas click asks again
    expect(inp.lockMissing).toBe(false);
    setLock(c);
    expect(inp.lockMissing).toBe(false);
  });

  it('a refused request is missing; the game letting go of the pointer (pause) is not', () => {
    const inp = new Input(lockable());
    inp.requestPointerLock();
    fire(docL, 'pointerlockerror', {});
    expect(inp.lockMissing).toBe(true);
    inp.exitPointerLock();
    expect(inp.lockMissing).toBe(false);
  });
});
