/**
 * Action-based input over keyboard + mouse and a standard-mapping gamepad.
 * Gameplay code asks for actions ("run", "interact"), never for raw keys.
 *
 * Feel notes
 * - Mouse look is raw (no smoothing, no acceleration): any filtering on a mouse
 *   reads as lag. Weight comes from the body (PlayerController), not the aim.
 * - Sticks use a RADIAL deadzone (per-axis deadzones snap diagonals to the
 *   axes and make slow turns feel "notchy"), rescaled so output starts at 0
 *   right at the deadzone edge, plus a small outer deadzone because worn
 *   sticks rarely reach 1.0.
 * - Right stick: power curve for precision near the centre, then a gentle
 *   ramp ("turn boost") when the stick is held at the rim, so a 180 is
 *   possible without making small adjustments twitchy.
 * - Left stick click (Run) LATCHES on a pad: holding a stick down while
 *   pushing it is tiring and imprecise. The latch drops when the stick
 *   returns towards centre, when L3 is clicked again, or when crouching.
 *
 * Robustness
 * - Keys/buttons are released on window blur, tab hide and pointer-lock loss,
 *   so nothing stays "held" after alt-tab.
 * - Tab, Space and arrow keys never reach the browser (no focus hopping, no
 *   page scroll). Keys typed into form fields are ignored.
 * - Huge single mousemove deltas (a known Chrome pointer-lock glitch) are dropped.
 * - If a pointer-lock request is refused (Chrome blocks re-locking for ~1 s
 *   after Esc), the next click on the canvas retries.
 * - No allocations per frame: getMove/getLook return reused objects.
 *
 * Settings (applied live through attachSettings): keyBindings (rebinding, see
 * resolveKeyMap), runMode 'toggle' (a key press latches running, like L3 on a
 * pad), padSensitivity (right stick only; the mouse uses `sensitivity`).
 */
import type { BindableAction, SettingsData } from './Settings';
import type { EventBus } from './EventBus';
import type { GameEvents } from './events';

export type Action = 'run' | 'crouch' | 'interact' | 'phone' | 'suit' | 'pause' | 'objective';
/** What a keyboard key can do: an action, or one of the four movement directions. */
export type KeyAction = Action | 'forward' | 'back' | 'left' | 'right';

/**
 * Default keys per bindable action (CLAUDE.md Controls). The first is the
 * primary key, which a rebinding replaces; the rest are alternates (arrow
 * keys, right Shift) that stay unless another binding claims them.
 */
export const DEFAULT_KEYS: Readonly<Record<BindableAction, readonly string[]>> = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  run: ['ShiftLeft', 'ShiftRight'],
  crouch: ['KeyC'],
  interact: ['KeyE'],
  phone: ['KeyF'],
  suit: ['KeyQ'],
  objective: ['Tab'],
};
/** Keys that can't be rebound or taken: Esc always pauses, Tab always shows the objective. */
export const FIXED_KEYS: Readonly<Record<string, Action>> = { Escape: 'pause', Tab: 'objective' };
const BINDABLE: readonly BindableAction[] = ['forward', 'back', 'left', 'right', 'run', 'crouch', 'interact', 'phone', 'suit', 'objective'];

/**
 * Keyboard map (KeyboardEvent.code -> action) for a set of rebinding overrides.
 * Pure, so it is unit-tested.
 *  - An override replaces the action's primary key; its alternates stay.
 *    (Tab is objective's primary and fixed: an objective override is added beside it.)
 *  - The overriding key is taken from whatever had it by default.
 *  - Escape and Tab can't be bound; empty/invalid codes are ignored.
 *  - Two overrides on one key: the first in BINDABLE order keeps it, the other
 *    falls back to its default primary (if that is still free).
 */
export function resolveKeyMap(bindings: Partial<Record<BindableAction, string>> | null | undefined): Record<string, KeyAction> {
  const claimed = new Map<string, BindableAction>();
  const primary = {} as Record<BindableAction, string | null>;
  for (const a of BINDABLE) {
    const code = bindings?.[a];
    const ok = typeof code === 'string' && code.length > 0 && !(code in FIXED_KEYS) && !claimed.has(code);
    if (ok) claimed.set(code, a);
    primary[a] = ok ? code : null;
  }
  const map: Record<string, KeyAction> = {};
  const give = (code: string, a: KeyAction): void => {
    if (code in map || code in FIXED_KEYS) return;
    const owner = claimed.get(code);
    if (owner !== undefined && owner !== a) return; // an override took it
    map[code] = a;
  };
  for (const a of BINDABLE) if (primary[a]) give(primary[a]!, a);
  for (const a of BINDABLE) {
    const keys = DEFAULT_KEYS[a];
    for (let i = 0; i < keys.length; i++) {
      if (i === 0 && primary[a] && a !== 'objective') continue; // replaced
      give(keys[i], a);
    }
  }
  for (const code in FIXED_KEYS) map[code] = FIXED_KEYS[code];
  return map;
}

/** The key currently doing an action's job (the override, else the default primary): for prompts and menus. */
export function primaryKey(bindings: Partial<Record<BindableAction, string>> | null | undefined, a: BindableAction): string {
  const map = resolveKeyMap(bindings);
  const want = bindings?.[a];
  if (want && map[want] === a) return want;
  for (const k of DEFAULT_KEYS[a]) if (map[k] === a) return k;
  return DEFAULT_KEYS[a][0];
}

/** Keys whose browser default (focus change, scroll) must never fire in game. */
const SWALLOW = new Set(['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

// Standard gamepad mapping: https://w3c.github.io/gamepad/#remapping
// Matches the Controls table in CLAUDE.md.
const PAD_BUTTONS: ReadonlyArray<readonly [number, Action]> = [
  [10, 'run'], // left stick click
  [1, 'crouch'], // B / Circle
  [0, 'interact'], // A / Cross
  [3, 'phone'], // Y / Triangle
  [2, 'suit'], // X / Square
  [9, 'pause'], // Start / Options
  [8, 'objective'], // Select / Back / Share
];
const ACTIONS: ReadonlyArray<Action> = ['run', 'crouch', 'interact', 'phone', 'suit', 'pause', 'objective'];

/** Stick tuning. Exposed so a settings screen can tweak them later. */
export const STICK = {
  /** Radial inner deadzone, left stick (movement). */
  moveDeadzone: 0.18,
  /** Radial inner deadzone, right stick (look). */
  lookDeadzone: 0.14,
  /** Magnitude treated as full deflection. */
  outer: 0.95,
  /** Look response exponent (1 = linear). 1.5 gives fine aim near centre without a dead-feeling middle. */
  lookCurve: 1.5,
  /** Yaw / pitch rate at full deflection, rad/s (before the sensitivity setting). */
  yawRate: 2.4,
  pitchRate: 1.6,
  /** Extra yaw multiplier reached after holding the stick at the rim. */
  boost: 1.6,
  /** Seconds at the rim to reach full boost. */
  boostTime: 0.45,
  /** Stick magnitude below which the pad run latch releases. */
  runRelease: 0.35,
};

/** Radians per mouse count at sensitivity 1 (~0.075 degrees): unhurried, a slow horror look. */
const MOUSE_RAD = 0.0013;
/** Single-event mouse deltas larger than this are glitches, not hand motion. */
const MOUSE_SPIKE = 350;

/** Radial deadzone + rescale into out[0..1]. Writes the result to v. */
function radial(v: { x: number; y: number }, x: number, y: number, inner: number, outer: number): number {
  const m = Math.hypot(x, y);
  if (m <= inner) {
    v.x = v.y = 0;
    return 0;
  }
  const s = Math.min(1, (m - inner) / (outer - inner));
  v.x = (x / m) * s;
  v.y = (y / m) * s;
  return s;
}

export class Input {
  /** Scales movement (scene 1.6 slowly locks Leah's controls). */
  moveScale = 1;
  /** Scales look (same). */
  lookScale = 1;
  lastDevice: 'kbm' | 'gamepad' = 'kbm';
  /** 'toggle': a run key press latches running until she stops, crouches or is winded. */
  runMode: 'hold' | 'toggle' = 'hold';
  /** Right-stick look multiplier (the mouse uses the `sensitivity` passed to getLook). */
  padSensitivity = 1;

  private keyMap: Record<string, KeyAction> = resolveKeyMap(null);
  private keys = new Set<string>();
  private kbDown = new Set<KeyAction>();
  private kbRunLatch = false;
  /** Seconds the keyboard has had no movement held (drops the toggle-run latch). */
  private kbIdle = 0;
  private attached = false;
  private padDown = new Set<Action>();
  private padPrev = new Set<Action>();
  private pressed = new Set<Action>();
  private rawPressed = new Set<string>();
  private mouseDX = 0;
  private mouseDY = 0;
  private padMove = { x: 0, y: 0 };
  private padLook = { x: 0, y: 0 };
  private padMoveMag = 0;
  private padRunLatch = false;
  private lookBoost = 0;
  private moveEnabled = true;
  private lookEnabled = true;
  private _locked = false;
  private wantLock = false;
  private lastPoll = 0;
  private readonly moveOut = { x: 0, y: 0 };
  private readonly lookOut = { dx: 0, dy: 0 };
  private readonly tmp = { x: 0, y: 0 };
  /** Fired when pointer lock is lost (used to pause). */
  onUnlock: (() => void) | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.releaseAll);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.releaseAll();
    });
    window.addEventListener('gamepaddisconnected', () => {
      this.padDown.clear();
      this.padPrev.clear();
      this.padRunLatch = false;
    });
    document.addEventListener('mousemove', (e) => {
      if (!this._locked) return;
      // Drop the occasional huge jump some browsers report on lock/unlock.
      if (Math.abs(e.movementX) > MOUSE_SPIKE || Math.abs(e.movementY) > MOUSE_SPIKE) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
      this.lastDevice = 'kbm';
    });
    document.addEventListener('pointerlockchange', () => {
      const was = this._locked;
      this._locked = document.pointerLockElement === this.canvas;
      // Deltas queued around the transition are meaningless.
      this.mouseDX = this.mouseDY = 0;
      if (was && !this._locked) {
        this.releaseAll();
        this.onUnlock?.();
      }
    });
    // A refused lock request (e.g. within ~1 s of pressing Esc) is retried on the next click.
    canvas.addEventListener('click', () => {
      if (this.wantLock && !this._locked) this.requestPointerLock();
    });
  }

  get locked(): boolean {
    return this._locked;
  }

  /**
   * Follow the player's settings: key bindings, run mode and pad sensitivity
   * now and on every 'settings:changed' (live, also mid-hold). Idempotent.
   */
  attachSettings(settings: { get<K extends keyof SettingsData>(k: K): SettingsData[K] }, events: EventBus<GameEvents>): void {
    if (this.attached) return;
    this.attached = true;
    const apply = (): void => {
      this.setKeyBindings(settings.get('keyBindings'));
      this.runMode = settings.get('runMode') === 'toggle' ? 'toggle' : 'hold';
      if (this.runMode === 'hold') this.kbRunLatch = false;
      const ps = Number(settings.get('padSensitivity'));
      this.padSensitivity = Number.isFinite(ps) && ps > 0 ? ps : 1;
    };
    apply();
    events.on('settings:changed', ({ key }) => {
      if (key === 'keyBindings' || key === 'runMode' || key === 'padSensitivity') apply();
    });
  }

  /** Replace the keyboard map (see resolveKeyMap). Keys held right now are re-read under the new map. */
  setKeyBindings(bindings: Partial<Record<BindableAction, string>> | null | undefined): void {
    this.keyMap = resolveKeyMap(bindings);
    this.kbDown.clear();
    for (const code of this.keys) {
      const a = this.keyMap[code];
      if (a) this.kbDown.add(a);
    }
  }

  /** Drop a latched run (toggle mode or pad L3), e.g. when she is winded. */
  cancelRun(): void {
    this.kbRunLatch = false;
    this.padRunLatch = false;
  }

  /** Magnitude of analogue movement this frame (0..1); 1 for keyboard. */
  get moveMagnitude(): number {
    const m = this.getMove();
    return Math.min(1, Math.hypot(m.x, m.y));
  }

  requestPointerLock(): void {
    this.wantLock = true;
    if (this._locked) return;
    try {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      p?.catch?.(() => {
        /* refused: the canvas click handler retries */
      });
    } catch {
      /* headless or unsupported */
    }
  }

  exitPointerLock(): void {
    this.wantLock = false;
    if (document.pointerLockElement) document.exitPointerLock();
  }

  setEnabled(move: boolean, look: boolean): void {
    this.moveEnabled = move;
    this.lookEnabled = look;
    if (!move) this.padRunLatch = false;
  }

  /** Short controller rumble (no-op without a pad or support). Strengths 0..1. */
  rumble(ms: number, strong: number, weak = strong * 0.5): void {
    if (this.lastDevice !== 'gamepad') return;
    const pads = navigator.getGamepads?.() ?? [];
    for (const pad of pads) {
      const act = (pad as (Gamepad & { vibrationActuator?: { playEffect?: (t: string, p: object) => Promise<unknown> } }) | null)?.vibrationActuator;
      act?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak })?.catch?.(() => {});
    }
  }

  /** Call once at the start of each frame. */
  poll(): void {
    const now = performance.now();
    const dt = this.lastPoll ? Math.min(0.1, (now - this.lastPoll) / 1000) : 0;
    this.lastPoll = now;

    this.padMove.x = this.padMove.y = 0;
    this.padLook.x = this.padLook.y = 0;
    this.padMoveMag = 0;
    // swap prev/current without allocating
    const prev = this.padPrev;
    this.padPrev = this.padDown;
    this.padDown = prev;
    this.padDown.clear();

    const pads = navigator.getGamepads?.() ?? [];
    let lookMag = 0;
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      // Non-standard pads: sticks on axes 0-3 and the face buttons are near-universal; use them best-effort.
      const t = this.tmp;
      const mm = radial(t, pad.axes[0] ?? 0, pad.axes[1] ?? 0, STICK.moveDeadzone, STICK.outer);
      if (mm > this.padMoveMag) {
        this.padMove.x = t.x;
        this.padMove.y = -t.y;
        this.padMoveMag = mm;
      }
      const lm = radial(t, pad.axes[2] ?? 0, pad.axes[3] ?? 0, STICK.lookDeadzone, STICK.outer);
      if (lm > lookMag) {
        // response curve on the magnitude keeps the direction exact
        const curved = Math.pow(lm, STICK.lookCurve) / lm;
        this.padLook.x = t.x * curved;
        this.padLook.y = t.y * curved;
        lookMag = lm;
      }
      for (let i = 0; i < PAD_BUTTONS.length; i++) {
        const [idx, action] = PAD_BUTTONS[i];
        if (pad.buttons[idx]?.pressed) this.padDown.add(action);
      }
      // D-pad doubles as movement
      if (pad.buttons[12]?.pressed) this.padMove.y = 1;
      if (pad.buttons[13]?.pressed) this.padMove.y = -1;
      if (pad.buttons[14]?.pressed) this.padMove.x = -1;
      if (pad.buttons[15]?.pressed) this.padMove.x = 1;
      if (mm || lm || this.padDown.size) this.lastDevice = 'gamepad';
    }
    const padMoveLen = Math.hypot(this.padMove.x, this.padMove.y);
    if (padMoveLen > this.padMoveMag) this.padMoveMag = Math.min(1, padMoveLen);

    // turn boost: ramps up only while the right stick is pinned near the rim
    if (lookMag > 0.92) this.lookBoost = Math.min(1, this.lookBoost + dt / STICK.boostTime);
    else this.lookBoost = Math.max(0, this.lookBoost - dt * 6);

    for (let i = 0; i < ACTIONS.length; i++) {
      const a = ACTIONS[i];
      if (this.padDown.has(a) && !this.padPrev.has(a)) this.pressed.add(a);
    }

    // pad run latch
    if (this.pressed.has('run') && this.padDown.has('run')) this.padRunLatch = !this.padRunLatch;
    if (this.padMoveMag < STICK.runRelease || this.padDown.has('crouch')) this.padRunLatch = false;

    // keyboard toggle-run latch: drops after ~0.4 s with no movement key (a quick W -> A change keeps it)
    const kbMoving = this.kbDown.has('forward') || this.kbDown.has('back') || this.kbDown.has('left') || this.kbDown.has('right');
    this.kbIdle = kbMoving ? 0 : this.kbIdle + dt;
    if (this.kbRunLatch && (this.kbIdle > 0.4 || this.kbDown.has('crouch'))) this.kbRunLatch = false;
  }

  /** Call once at the end of each frame. */
  endFrame(): void {
    this.pressed.clear();
    this.rawPressed.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
  }

  /** x = strafe right, y = forward; each -1..1, magnitude <= 1. Reused object: read, don't keep. */
  getMove(): { readonly x: number; readonly y: number } {
    const out = this.moveOut;
    if (!this.moveEnabled) {
      out.x = out.y = 0;
      return out;
    }
    let x = this.padMove.x;
    let y = this.padMove.y;
    const kb = this.kbDown;
    if (kb.has('right')) x += 1;
    if (kb.has('left')) x -= 1;
    if (kb.has('forward')) y += 1;
    if (kb.has('back')) y -= 1;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    out.x = x * this.moveScale;
    out.y = y * this.moveScale;
    return out;
  }

  /**
   * Look delta in radians for this frame (before invert-Y). dx = yaw right, dy = pitch down. Reused object.
   * `sensitivity` scales the mouse; the right stick uses padSensitivity.
   */
  getLook(dt: number, sensitivity: number): { readonly dx: number; readonly dy: number } {
    const out = this.lookOut;
    if (!this.lookEnabled) {
      out.dx = out.dy = 0;
      return out;
    }
    const mouseRad = MOUSE_RAD * sensitivity;
    const boost = 1 + (STICK.boost - 1) * this.lookBoost * this.lookBoost;
    const padSens = this.padSensitivity;
    const yawRad = STICK.yawRate * boost * padSens * dt;
    const pitchRad = STICK.pitchRate * padSens * dt;
    out.dx = (this.mouseDX * mouseRad + this.padLook.x * yawRad) * this.lookScale;
    out.dy = (this.mouseDY * mouseRad + this.padLook.y * pitchRad) * this.lookScale;
    return out;
  }

  isDown(a: Action): boolean {
    if (a === 'run') {
      if (this.padRunLatch) return true;
      if (this.runMode === 'toggle') return this.kbRunLatch;
    }
    return this.kbDown.has(a) || this.padDown.has(a);
  }

  wasPressed(a: Action): boolean {
    return this.pressed.has(a);
  }

  /** Raw key query, for debug keys only. */
  keyPressedRaw(code: string): boolean {
    return this.rawPressed.has(code);
  }

  /** Forget everything held (focus loss, tab hidden, pointer lock lost). */
  releaseAll = (): void => {
    this.keys.clear();
    this.kbDown.clear();
    this.padRunLatch = false;
    this.kbRunLatch = false;
    this.mouseDX = this.mouseDY = 0;
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    const typing = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
    if (typing && e.code !== 'Escape') return;
    if (SWALLOW.has(e.code)) e.preventDefault();
    this.lastDevice = 'kbm';
    if (e.repeat) return;
    // Cmd+key on macOS never delivers the keyup: don't let it stick.
    if (e.metaKey && e.code !== 'MetaLeft' && e.code !== 'MetaRight') return;
    this.keys.add(e.code);
    this.rawPressed.add(e.code);
    const a = this.keyMap[e.code];
    if (a) {
      this.kbDown.add(a);
      if (a !== 'forward' && a !== 'back' && a !== 'left' && a !== 'right') this.pressed.add(a);
      if (a === 'run' && this.runMode === 'toggle') {
        this.kbRunLatch = !this.kbRunLatch;
        this.kbIdle = 0; // Shift then W: a moment's grace to start moving
      }
      if (a === 'crouch') this.kbRunLatch = false;
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (e.code === 'MetaLeft' || e.code === 'MetaRight') {
      // see onKeyDown: anything pressed alongside Cmd may have lost its keyup
      this.releaseAll();
      return;
    }
    const a = this.keyMap[e.code];
    if (!a) return;
    for (const k of this.keys) if (this.keyMap[k] === a) return; // another key for it is still held
    this.kbDown.delete(a);
  };
}
