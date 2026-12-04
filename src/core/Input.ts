/**
 * Action-based input over keyboard + mouse and a standard-mapping gamepad.
 * Gameplay code asks for actions ("run", "interact"), never for raw keys.
 */
export type Action = 'run' | 'crouch' | 'interact' | 'phone' | 'suit' | 'pause' | 'objective';

const KEY_MAP: Record<string, Action> = {
  ShiftLeft: 'run',
  ShiftRight: 'run',
  KeyC: 'crouch',
  KeyE: 'interact',
  KeyF: 'phone',
  KeyQ: 'suit',
  Escape: 'pause',
  Tab: 'objective',
};

// Standard gamepad mapping: https://w3c.github.io/gamepad/#remapping
const PAD_MAP: Record<number, Action> = {
  10: 'run', // left stick click
  1: 'crouch', // B / Circle
  0: 'interact', // A / Cross
  3: 'phone', // Y / Triangle
  2: 'suit', // X / Square
  9: 'pause', // Start
  8: 'objective', // Select / Back
};

const DEADZONE = 0.15;
const PAD_LOOK_RATE = 2.6; // radians per second at full deflection

function dz(v: number): number {
  if (Math.abs(v) < DEADZONE) return 0;
  return Math.sign(v) * ((Math.abs(v) - DEADZONE) / (1 - DEADZONE));
}

export class Input {
  moveScale = 1;
  lookScale = 1;
  lastDevice: 'kbm' | 'gamepad' = 'kbm';

  private keys = new Set<string>();
  private kbDown = new Set<Action>();
  private padDown = new Set<Action>();
  private pressed = new Set<Action>();
  private rawPressed = new Set<string>();
  private mouseDX = 0;
  private mouseDY = 0;
  private padMove = { x: 0, y: 0 };
  private padLook = { x: 0, y: 0 };
  private moveEnabled = true;
  private lookEnabled = true;
  private _locked = false;
  /** Fired when pointer lock is lost (used to pause). */
  onUnlock: (() => void) | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.kbDown.clear();
    });
    document.addEventListener('mousemove', (e) => {
      if (!this._locked) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
      this.lastDevice = 'kbm';
    });
    document.addEventListener('pointerlockchange', () => {
      const was = this._locked;
      this._locked = document.pointerLockElement === this.canvas;
      if (was && !this._locked) this.onUnlock?.();
    });
  }

  get locked(): boolean {
    return this._locked;
  }

  requestPointerLock(): void {
    try {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      p?.catch?.(() => {});
    } catch {
      /* headless or unsupported */
    }
  }

  exitPointerLock(): void {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  setEnabled(move: boolean, look: boolean): void {
    this.moveEnabled = move;
    this.lookEnabled = look;
  }

  /** Call once at the start of each frame. */
  poll(): void {
    this.padMove.x = this.padMove.y = 0;
    this.padLook.x = this.padLook.y = 0;
    const pads = navigator.getGamepads?.() ?? [];
    const prev = new Set(this.padDown);
    this.padDown.clear();
    for (const pad of pads) {
      if (!pad || pad.mapping !== 'standard') continue;
      const mx = dz(pad.axes[0] ?? 0);
      const my = dz(pad.axes[1] ?? 0);
      const lx = dz(pad.axes[2] ?? 0);
      const ly = dz(pad.axes[3] ?? 0);
      if (mx || my || lx || ly) this.lastDevice = 'gamepad';
      this.padMove.x += mx;
      this.padMove.y += -my;
      this.padLook.x += lx;
      this.padLook.y += ly;
      for (const [idx, action] of Object.entries(PAD_MAP)) {
        if (pad.buttons[+idx]?.pressed) {
          this.padDown.add(action);
          this.lastDevice = 'gamepad';
        }
      }
      // D-pad doubles as movement
      if (pad.buttons[12]?.pressed) this.padMove.y += 1;
      if (pad.buttons[13]?.pressed) this.padMove.y -= 1;
      if (pad.buttons[14]?.pressed) this.padMove.x -= 1;
      if (pad.buttons[15]?.pressed) this.padMove.x += 1;
    }
    for (const a of this.padDown) if (!prev.has(a)) this.pressed.add(a);
  }

  /** Call once at the end of each frame. */
  endFrame(): void {
    this.pressed.clear();
    this.rawPressed.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
  }

  /** x = strafe right, y = forward; each -1..1. */
  getMove(): { x: number; y: number } {
    if (!this.moveEnabled) return { x: 0, y: 0 };
    let x = this.padMove.x;
    let y = this.padMove.y;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x: x * this.moveScale, y: y * this.moveScale };
  }

  /** Look delta in radians for this frame (before invert-Y). dx = yaw right, dy = pitch down. */
  getLook(dt: number, sensitivity: number): { dx: number; dy: number } {
    if (!this.lookEnabled) return { dx: 0, dy: 0 };
    const mouseRad = 0.0022 * sensitivity;
    const padRad = PAD_LOOK_RATE * sensitivity * dt;
    return {
      dx: (this.mouseDX * mouseRad + this.padLook.x * padRad) * this.lookScale,
      dy: (this.mouseDY * mouseRad + this.padLook.y * padRad) * this.lookScale,
    };
  }

  isDown(a: Action): boolean {
    return this.kbDown.has(a) || this.padDown.has(a);
  }

  wasPressed(a: Action): boolean {
    return this.pressed.has(a);
  }

  /** Raw key query, for debug keys only. */
  keyPressedRaw(code: string): boolean {
    return this.rawPressed.has(code);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    this.lastDevice = 'kbm';
    if (e.code === 'Tab') e.preventDefault();
    if (e.repeat) return;
    this.keys.add(e.code);
    this.rawPressed.add(e.code);
    const a = KEY_MAP[e.code];
    if (a) {
      this.kbDown.add(a);
      this.pressed.add(a);
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    const a = KEY_MAP[e.code];
    if (a && !Object.entries(KEY_MAP).some(([k, v]) => v === a && this.keys.has(k))) this.kbDown.delete(a);
  };
}
