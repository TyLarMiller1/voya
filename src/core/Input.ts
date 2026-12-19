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
 * Settings (applied live through attachSettings): padBindings (pad button
 * remapping: resolvePadButtons in Settings; Start always pauses), keyBindings (rebinding: the
 * keyboard map comes from Settings' resolveKeyMap, which owns the default
 * keys, alternates, fixed and reserved keys), runMode 'toggle' (a key press latches running, like L3 on a
 * pad), padSensitivity (right stick only; the mouse uses `sensitivity`),
 * padLayout ('southpaw' swaps the sticks; the run latch stays on L3, the
 * Run button, whichever stick moves).
 */
import { PadPresence } from '../menus/padPresence';
import { PAD_ACTIONS, PAD_PAUSE_BUTTON, padSticks, resolveKeyMap, resolvePadButtons, type BindableAction, type PadAction, type PadLayout, type SettingsData } from './Settings';
import type { EventBus } from './EventBus';
import type { GameEvents } from './events';

export type Action = 'run' | 'crouch' | 'interact' | 'phone' | 'suit' | 'pause' | 'objective';
/** What a keyboard key can do: an action, or one of the four movement directions. */
export type KeyAction = Action | BindableAction;

/** Keys whose browser default (focus change, scroll) must never fire in game. */
const SWALLOW = new Set(['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

/**
 * Pad button -> action pairs for a set of remapping overrides (standard
 * mapping: https://w3c.github.io/gamepad/#remapping; defaults match the
 * Controls table in CLAUDE.md). Start always pauses. Rebuilt only when the
 * bindings change.
 */
function padButtonMap(bindings: Partial<Record<PadAction, number>> | null | undefined): Array<readonly [number, Action]> {
  const b = resolvePadButtons(bindings);
  const out: Array<readonly [number, Action]> = PAD_ACTIONS.map((a) => [b[a], a] as const);
  out.push([PAD_PAUSE_BUTTON, 'pause']);
  return out;
}
const ACTIONS: ReadonlyArray<Action> = ['run', 'crouch', 'interact', 'phone', 'suit', 'pause', 'objective'];
/** Number keys that pick a choice-plate option (choiceNav): the row above the letters and the keypad, 1-9. */
const DIGIT_CODES: ReadonlyArray<readonly [string, string]> = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [`Digit${n}`, `Numpad${n}`] as const);
/** Keys that confirm the focused choice-plate option besides Interact. */
const CONFIRM_CODES: ReadonlyArray<string> = ['Enter', 'NumpadEnter', 'Space'];
/** The moving stick's y past which a flick moves a choice plate's focus (edge-triggered, back under half of it to re-arm). */
const NAV_STICK = 0.6;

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
  /** Yaw / pitch rate at full deflection, rad/s (before the sensitivity setting): ~137 deg/s. */
  yawRate: 2.4,
  pitchRate: 1.6,
  /** Extra yaw multiplier reached while the stick is held at the rim: top turn PI rad/s = 180 deg/s (a 180 in about a second, for the chase). */
  boost: Math.PI / 2.4,
  /** Seconds at the rim to reach full boost (eased in: small corrections never feel it). */
  boostTime: 0.3,
  /** Stick magnitude below which the pad run latch releases. */
  runRelease: 0.35,
};

/** Radians per mouse count at sensitivity 1 (~0.075 degrees): unhurried, a slow horror look. */
const MOUSE_RAD = 0.0013;
/** Single-event mouse deltas larger than this are glitches, not hand motion. */
const MOUSE_SPIKE = 350;
/** Pixels of mouse movement in one event that count as using the mouse (lastDevice 'kbm'). */
const MOUSE_DEVICE_MIN = 2;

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

/**
 * Owner-keyed input locks. Movement / look are allowed only while NO owner
 * locks them, so one owner releasing (a lockInput dialogue ending) never
 * undoes another's lock (a cutscene). Locking again with the same owner
 * replaces that owner's lock. Pure; unit-tested. Allocates only the first
 * time an owner appears.
 */
export class InputLocks {
  /** Movement allowed (no owner locks it). */
  move = true;
  /** Look allowed (no owner locks it). */
  look = true;
  private map = new Map<string, { move: boolean; look: boolean }>();

  lock(owner: string, what: { move?: boolean; look?: boolean } = {}): void {
    let l = this.map.get(owner);
    if (!l) {
      l = { move: true, look: true };
      this.map.set(owner, l);
    }
    l.move = what.move ?? true;
    l.look = what.look ?? true;
    this.apply();
  }

  unlock(owner: string): void {
    if (this.map.delete(owner)) this.apply();
  }

  clear(): void {
    this.map.clear();
    this.apply();
  }

  isLocked(owner?: string): boolean {
    return owner === undefined ? this.map.size > 0 : this.map.has(owner);
  }

  get owners(): string[] {
    return [...this.map.keys()];
  }

  private apply(): void {
    let move = true;
    let look = true;
    for (const l of this.map.values()) {
      if (l.move) move = false;
      if (l.look) look = false;
    }
    this.move = move;
    this.look = look;
  }
}

export class Input {
  /** Scales movement (scene 1.6 slowly locks Leah's controls). */
  moveScale = 1;
  /** Scales look (same). */
  lookScale = 1;
  private _lastDevice: 'kbm' | 'gamepad' = 'kbm';
  /** A key or a real mouse move has come since load (or code said so: lastDevice = 'kbm'). */
  private kbmUsed = false;
  /** Whether a pad is connected (poll): a pad player sees pad prompts before their first press. */
  private readonly presence = new PadPresence();
  /**
   * The device prompts and hints speak to. Assigning 'kbm' (a key, a mouse move, a menu's own key
   * handler) also records that the keyboard/mouse has been used. Until it has, a connected pad
   * takes the prompts at once, before its first press (FEEL p4r6 #4: "F ANSWER" until a pad press),
   * and its going away hands them back to the keyboard.
   */
  get lastDevice(): 'kbm' | 'gamepad' {
    return this._lastDevice;
  }
  set lastDevice(d: 'kbm' | 'gamepad') {
    if (d === 'kbm') this.kbmUsed = true;
    this._lastDevice = d;
  }
  /** 'toggle': a run key press latches running until she stops, crouches or is winded. */
  runMode: 'hold' | 'toggle' = 'hold';
  /** Right-stick look multiplier (the mouse uses the `sensitivity` passed to getLook). */
  padSensitivity = 1;
  /**
   * The two invert settings are independent: `invertY` (MOUSE INVERT Y)
   * flips the mouse only, `padInvertY` (PAD INVERT Y) the right stick only. PlayerController
   * flips the whole look delta by `invertY` (applyLook), so getLook pre-flips the stick's term
   * whenever `mouseInvertY` is on: the stick ends up inverted exactly when padInvertY is.
   * Unreal: two Enhanced Input modifiers (Negate Y) on the mouse and the stick mappings.
   */
  padInvertY = false;
  /** settings.invertY (see padInvertY). */
  mouseInvertY = false;
  /** Pad preset: 'southpaw' swaps the sticks (left looks, right moves); buttons are unchanged. */
  get padLayout(): PadLayout {
    return this._padLayout;
  }
  set padLayout(l: PadLayout) {
    this._padLayout = l === 'southpaw' ? 'southpaw' : 'standard';
    const s = padSticks(this._padLayout);
    this.moveAxis = s.move === 'left' ? 0 : 2;
    this.lookAxis = s.look === 'left' ? 0 : 2;
  }
  private _padLayout: PadLayout = 'standard';
  /** First axis of the moving / looking stick (from padLayout; set once, read every poll). */
  private moveAxis = 0;
  private lookAxis = 2;

  private keyMap: Record<string, KeyAction> = resolveKeyMap(null);
  /** Pad button -> action pairs (padBindings); read every poll, rebuilt only on change. */
  private padMap: Array<readonly [number, Action]> = padButtonMap(null);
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
  /** Wheel notches this frame (+ = away from the player / scroll up turns a dial right). */
  private wheel = 0;
  /** Right trigger minus left trigger (pad buttons 7 and 6, analog 0..1), this poll. */
  private padTrig = 0;
  private readonly dialOut = { mouse: 0, wheel: 0, keys: 0, stick: 0, triggers: 0, mouseY: 0, keysY: 0, stickY: 0 };
  private padMove = { x: 0, y: 0 };
  private padLook = { x: 0, y: 0 };
  private padMoveMag = 0;
  private padRunLatch = false;
  private lookBoost = 0;
  /** Owner-keyed input locks (see lock()). */
  private readonly locks = new InputLocks();
  private _locked = false;
  private wantLock = false;
  private _lockMissing = false;
  private lastPoll = 0;
  private readonly moveOut = { x: 0, y: 0 };
  private readonly lookOut = { dx: 0, dy: 0 };
  private readonly tmp = { x: 0, y: 0 };
  /** choiceNav(): this frame's focus moves from the movement keys (forward = up), a left click (pointer locked). */
  private navKb = 0;
  private clicked = false;
  /** Pad d-pad / stick focus moves: last poll's direction (-1 up, 1 down, 0 none) and this poll's edge. */
  private padNavPrev = 0;
  private padNav = 0;
  private readonly navOut = { step: 0, digit: 0, confirm: false };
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
      // only a real move hands the prompts back to the keyboard: browsers send zero-movement
      // mousemoves of their own (pointer lock granted, layout under the cursor), and one of
      // those flipped a pad player's prompts back to "E" (the prompt stayed on the key)
      if (Math.abs(e.movementX) + Math.abs(e.movementY) >= MOUSE_DEVICE_MIN) this.lastDevice = 'kbm';
    });
    // the tuning dial reads the wheel (dialInput); the page itself never scrolls
    window.addEventListener(
      'wheel',
      (e) => {
        if (e.deltaY) this.wheel += e.deltaY < 0 ? 1 : -1;
      },
      { passive: true },
    );
    // a left click while the pointer is locked confirms a choice plate's focused option (choiceNav)
    document.addEventListener('mousedown', (e) => {
      if (this._locked && e.button === 0) this.clicked = true;
    });
    document.addEventListener('pointerlockchange', () => {
      const was = this._locked;
      this._locked = document.pointerLockElement === this.canvas;
      // Deltas queued around the transition are meaningless.
      this.mouseDX = this.mouseDY = 0;
      if (this._locked) this._lockMissing = false;
      if (was && !this._locked) {
        if (this.wantLock) this._lockMissing = true;
        this.releaseAll();
        this.onUnlock?.();
      }
    });
    document.addEventListener('pointerlockerror', () => {
      if (this.wantLock && !this._locked) this._lockMissing = true;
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
   * The game wants the pointer but has not got it, and no request is on its
   * way: the last one was refused (pointerlockerror) or the lock was lost
   * after it was granted (Esc, alt-tab) and nothing has asked again. A request
   * still waiting for the browser's answer is not missing. Game shows the
   * "click to look around" hint when play starts in this state (Esc pressed
   * while CONTINUE / NEW GAME was loading); the canvas click asks again.
   */
  get lockMissing(): boolean {
    return this._lockMissing && this.wantLock && !this._locked;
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
      this.setPadBindings(settings.get('padBindings'));
      this.runMode = settings.get('runMode') === 'toggle' ? 'toggle' : 'hold';
      if (this.runMode === 'hold') this.kbRunLatch = false;
      const ps = Number(settings.get('padSensitivity'));
      this.padSensitivity = Number.isFinite(ps) && ps > 0 ? ps : 1;
      this.padLayout = settings.get('padLayout');
      this.padInvertY = settings.get('padInvertY') === true;
      this.mouseInvertY = settings.get('invertY') === true;
    };
    apply();
    events.on('settings:changed', ({ key }) => {
      if (key === 'keyBindings' || key === 'padBindings' || key === 'runMode' || key === 'padSensitivity' || key === 'padLayout' || key === 'padInvertY' || key === 'invertY') apply();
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

  /** Replace the pad button map (see resolvePadButtons). Buttons held now are re-read next poll. */
  setPadBindings(bindings: Partial<Record<PadAction, number>> | null | undefined): void {
    this.padMap = padButtonMap(bindings);
    this.padDown.clear();
    this.padPrev.clear();
    this.padRunLatch = false;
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
    this._lockMissing = false;
    try {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      p?.catch?.(() => {
        /* refused: the canvas click handler retries */
        if (this.wantLock && !this._locked) this._lockMissing = true;
      });
    } catch {
      /* headless or unsupported */
      this._lockMissing = true;
    }
  }

  exitPointerLock(): void {
    this.wantLock = false;
    if (document.pointerLockElement) document.exitPointerLock();
  }

  /**
   * Take an input lock for `owner` (a cutscene, a lockInput dialogue, a scene
   * freezing Leah): see InputLocks. Default: movement and look both locked.
   */
  lock(owner: string, what?: { move?: boolean; look?: boolean }): void {
    this.locks.lock(owner, what);
    if (!this.locks.move) this.padRunLatch = false;
  }

  /** Release `owner`'s lock (no-op if it holds none). */
  unlock(owner: string): void {
    this.locks.unlock(owner);
  }

  /** Release every owner's lock (SceneManager.resetSceneState, between scenes). */
  clearLocks(): void {
    this.locks.clear();
  }

  /** True while `owner` holds a lock; with no owner, while anyone does. */
  isLocked(owner?: string): boolean {
    return this.locks.isLocked(owner);
  }

  /** Owners holding a lock right now (debug overlay, tests). */
  get lockOwners(): string[] {
    return this.locks.owners;
  }

  /** Movement / look allowed right now (no owner locks them). */
  get canMove(): boolean {
    return this.locks.move;
  }
  get canLook(): boolean {
    return this.locks.look;
  }

  /** Short controller rumble (no-op without a pad or support). Strengths 0..1. */
  rumble(ms: number, strong: number, weak = strong * 0.5): void {
    if (this.lastDevice !== 'gamepad') return;
    const pads = navigator.getGamepads?.() ?? [];
    for (let pi = 0; pi < pads.length; pi++) {
      const pad = pads[pi];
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
    this.padTrig = 0;
    // swap prev/current without allocating
    const prev = this.padPrev;
    this.padPrev = this.padDown;
    this.padDown = prev;
    // Set.clear() allocates a fresh table in V8 even when empty: clear only what holds something
    if (this.padDown.size) this.padDown.clear();

    const pads = navigator.getGamepads?.() ?? [];
    let anyPad = false;
    for (let pi = 0; pi < pads.length; pi++) if (pads[pi]?.connected) anyPad = true;
    const presence = this.presence.poll(anyPad);
    if (presence && !this.kbmUsed) this._lastDevice = presence;
    let lookMag = 0;
    // which axes move and which look (padLayout): left stick = axes 0/1, right = 2/3
    const mv = this.moveAxis;
    const lk = this.lookAxis;
    for (let pi = 0; pi < pads.length; pi++) {
      const pad = pads[pi];
      if (!pad || !pad.connected) continue;
      // Non-standard pads: sticks on axes 0-3 and the face buttons are near-universal; use them best-effort.
      const t = this.tmp;
      const mm = radial(t, pad.axes[mv] ?? 0, pad.axes[mv + 1] ?? 0, STICK.moveDeadzone, STICK.outer);
      if (mm > this.padMoveMag) {
        this.padMove.x = t.x;
        this.padMove.y = -t.y;
        this.padMoveMag = mm;
      }
      const lm = radial(t, pad.axes[lk] ?? 0, pad.axes[lk + 1] ?? 0, STICK.lookDeadzone, STICK.outer);
      if (lm > lookMag) {
        // response curve on the magnitude keeps the direction exact
        const curved = Math.pow(lm, STICK.lookCurve) / lm;
        this.padLook.x = t.x * curved;
        this.padLook.y = t.y * curved;
        lookMag = lm;
      }
      const trig = (pad.buttons[7]?.value ?? 0) - (pad.buttons[6]?.value ?? 0);
      if (Math.abs(trig) > 0.08 && Math.abs(trig) > Math.abs(this.padTrig)) {
        this.padTrig = trig;
        this.lastDevice = 'gamepad';
      }
      const map = this.padMap;
      for (let i = 0; i < map.length; i++) {
        const [idx, action] = map[i];
        if (pad.buttons[idx]?.pressed) this.padDown.add(action);
      }
      // D-pad doubles as movement
      if (pad.buttons[12]?.pressed) this.padMove.y = 1;
      if (pad.buttons[13]?.pressed) this.padMove.y = -1;
      if (pad.buttons[14]?.pressed) this.padMove.x = -1;
      if (pad.buttons[15]?.pressed) this.padMove.x = 1;
      // any button counts (the d-pad, a button nothing is bound to), not only a bound action
      let anyButton = this.padDown.size > 0;
      for (let b = 0; !anyButton && b < pad.buttons.length; b++) anyButton = !!pad.buttons[b]?.pressed;
      if (mm || lm || anyButton) this.lastDevice = 'gamepad';
    }
    // a choice plate's focus moves on the d-pad's up/down or a flick of the moving stick: edges only
    let nav = 0;
    for (let pi = 0; pi < pads.length; pi++) {
      const pad = pads[pi];
      if (!pad || !pad.connected) continue;
      const sy = pad.axes[mv + 1] ?? 0;
      if (pad.buttons[12]?.pressed || sy < -NAV_STICK) nav = -1;
      else if (pad.buttons[13]?.pressed || sy > NAV_STICK) nav = 1;
      else if (this.padNavPrev !== 0 && Math.abs(sy) > NAV_STICK * 0.5) nav = this.padNavPrev; // still past the re-arm line
    }
    this.padNav = nav !== 0 && nav !== this.padNavPrev ? nav : 0;
    this.padNavPrev = nav;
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
    // (Set.clear() allocates a new table even on an empty set: skip the empty ones, every frame)
    if (this.pressed.size) this.pressed.clear();
    if (this.rawPressed.size) this.rawPressed.clear();
    this.navKb = 0;
    this.clicked = false;
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
  }

  /**
   * Raw input for a dial (the tuning minigame), read whatever input locks are held
   * (the minigame locks move and look, then turns its knob with them): mouse x
   * (pixels this frame, pointer locked), wheel notches this frame, keys (right - left
   * held: D / A or their rebinds, -1..1), the right stick's x (-1..1, its look curve)
   * and the triggers (right - left, -1..1). The second knob (GAIN): `mouseY` (pixels up this
   * frame), `keysY` (forward - back held: W / S or their rebinds), `stickY` (the right stick's y,
   * up = +1). Reused object: read, don't keep.
   */
  dialInput(): { readonly mouse: number; readonly wheel: number; readonly keys: number; readonly stick: number; readonly triggers: number; readonly mouseY: number; readonly keysY: number; readonly stickY: number } {
    const o = this.dialOut;
    o.mouse = this.mouseDX;
    o.wheel = this.wheel;
    o.keys = (this.kbDown.has('right') ? 1 : 0) - (this.kbDown.has('left') ? 1 : 0);
    o.stick = this.padLook.x;
    o.triggers = this.padTrig;
    // the second knob (the minigame's GAIN): up = more. Mouse px up, forward / back held, the stick's y
    o.mouseY = -this.mouseDY;
    o.keysY = (this.kbDown.has('forward') ? 1 : 0) - (this.kbDown.has('back') ? 1 : 0);
    o.stickY = -this.padLook.y;
    return o;
  }

  /**
   * Input for a dialogue choice plate (DialogueSystem), read whatever input locks are held (a
   * choice locks movement and then moves its focus with the same keys): `step` -1 / +1 moves the
   * focus up / down (forward / back keys, W S or the arrows or their rebinds; the d-pad or a flick
   * of the moving stick; the wheel), `digit` a number key pressed this frame (1-9, the keypad too;
   * 0 none), `confirm` Interact (E / the pad's interact button), Enter, Space or a left click with
   * the pointer locked. Edges only: a held key moves once. Reused object: read, don't keep.
   */
  choiceNav(): { readonly step: number; readonly digit: number; readonly confirm: boolean } {
    const o = this.navOut;
    o.step = this.navKb !== 0 ? this.navKb : this.padNav !== 0 ? this.padNav : this.wheel > 0 ? -1 : this.wheel < 0 ? 1 : 0;
    o.digit = 0;
    const raw = this.rawPressed;
    if (raw.size) {
      for (let i = 0; i < DIGIT_CODES.length && !o.digit; i++) if (raw.has(DIGIT_CODES[i][0]) || raw.has(DIGIT_CODES[i][1])) o.digit = i + 1;
    }
    let confirm = this.pressed.has('interact') || this.clicked;
    for (let i = 0; !confirm && raw.size && i < CONFIRM_CODES.length; i++) confirm = raw.has(CONFIRM_CODES[i]);
    o.confirm = confirm;
    return o;
  }

  /** x = strafe right, y = forward; each -1..1, magnitude <= 1. Reused object: read, don't keep. */
  getMove(): { readonly x: number; readonly y: number } {
    const out = this.moveOut;
    if (!this.locks.move) {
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
   * Look delta in radians for this frame, before PlayerController's invert-Y (the stick's
   * term already carries its own: see padInvertY). dx = yaw right, dy = pitch down. Reused object.
   * `sensitivity` scales the mouse; the right stick uses padSensitivity.
   */
  getLook(dt: number, sensitivity: number): { readonly dx: number; readonly dy: number } {
    const out = this.lookOut;
    if (!this.locks.look) {
      out.dx = out.dy = 0;
      return out;
    }
    const mouseRad = MOUSE_RAD * sensitivity;
    const boost = 1 + (STICK.boost - 1) * this.lookBoost * this.lookBoost;
    const padSens = this.padSensitivity;
    const yawRad = STICK.yawRate * boost * padSens * dt;
    const pitchRad = STICK.pitchRate * padSens * dt;
    out.dx = (this.mouseDX * mouseRad + this.padLook.x * yawRad) * this.lookScale;
    // the stick's sign: its own invert only (the global invertY PlayerController applies is undone here)
    const padPitch = this.padInvertY !== this.mouseInvertY ? -pitchRad : pitchRad;
    out.dy = (this.mouseDY * mouseRad + this.padLook.y * padPitch) * this.lookScale;
    return out;
  }

  /**
   * How hard the player is pushing to move (0..1: the move keys, the left stick or the d-pad),
   * whatever locks the move: a scene that holds her still reads the push (P.1's closet, where
   * moving is what gives her away). Allocation-free.
   */
  moveIntent(): number {
    const kb = this.kbDown;
    if (kb.has('forward') || kb.has('back') || kb.has('left') || kb.has('right')) return 1;
    return Math.min(1, Math.hypot(this.padMove.x, this.padMove.y));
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
      else if (a === 'forward') this.navKb = -1;
      else if (a === 'back') this.navKb = 1;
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
