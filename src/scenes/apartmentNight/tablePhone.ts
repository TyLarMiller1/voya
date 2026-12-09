import * as THREE from 'three';
import { createPS1Material } from '../../rendering/ps1Material';
import { DEFAULT_RING_PATTERN } from '../../dialogue/DialogueSystem';

/**
 * Leah's phone lying face up on the coffee table on speaker (1.5, 1.6): the prop
 * (art/props/build_night_props.py SM_Apt_Phone, assets.json `model.apt.phone`) on the scene's
 * mark `apt_phone`, its LCD drawn live, the point the call is heard from.
 *
 *  - The LCD (`emit_screen`, UV 0..1 across the glass): a 32 x 28 canvas in the 3x5 pixel
 *    type of the 1.2 phone, backlit yellow-green, nearest-filtered so it reads as LCD pixels.
 *    Pages: `dark` (backlight off: the glass a dead green-black), `ringing` (a bell and the
 *    caller, the backlight on), `call` (the caller, a speaker glyph, the call clock), `ended`
 *    (CALL ENDED, then the backlight times out after ENDED_HOLD s). Redrawn only when the page
 *    or the clock's second changes; nothing allocated per frame.
 *  - While it rings it buzzes on the table: a few millimetres of yaw shiver in step with the
 *    ring pattern's bursts (DialogueSystem DEFAULT_RING_PATTERN, game time from the ring's
 *    start), a calm half with REDUCE FLASHING (the backlight then stays steady too).
 *  - `speaker`: the loudspeaker grille's world position (SOCKET_Speaker); the scene hands it
 *    to DialogueSystem.speakerSource and plays the line's own sounds (his footsteps, the
 *    static, the attack) from it through the handset chain.
 *
 * Unreal: BP_AptPhone (a static mesh, a UMG widget component on the screen slot for the LCD
 * pages, an Audio Component at the Speaker socket that the dialogue subsystem routes the
 * caller's voice to).
 */

export type PhonePage = 'dark' | 'ringing' | 'call' | 'ended';

const W = 32;
const H = 28;
const GROUND = '#9fb47a';
const GROUND_EDGE = '#869c64';
const INK = '#1a2412';
const DEAD = '#141a12';
/** Seconds CALL ENDED stays lit before the backlight times out. */
const ENDED_HOLD = 6;

/** 3x5 glyphs (high bit left), only what the pages print. */
const GLYPHS: Record<string, readonly number[]> = {
  A: [2, 5, 7, 5, 5], C: [3, 4, 4, 4, 3], D: [6, 5, 5, 5, 6], E: [7, 4, 6, 4, 7], H: [5, 5, 7, 5, 5], L: [4, 4, 4, 4, 7],
  N: [6, 5, 5, 5, 5], P: [6, 5, 6, 4, 4], R: [6, 5, 6, 5, 5], T: [7, 2, 2, 2, 2], ':': [0, 2, 0, 2, 0], ' ': [0, 0, 0, 0, 0],
  '0': [7, 5, 5, 5, 7], '1': [2, 6, 2, 2, 7], '2': [6, 1, 2, 4, 7], '3': [6, 1, 2, 1, 6], '4': [5, 5, 7, 1, 1],
  '5': [7, 4, 6, 1, 6], '6': [3, 4, 7, 5, 7], '7': [7, 1, 2, 2, 2], '8': [7, 5, 7, 5, 7], '9': [7, 5, 7, 1, 6],
};
const DIGITS = '0123456789';

const _m = new THREE.Matrix4();

export class TablePhone {
  readonly root: THREE.Object3D;
  /** The loudspeaker (SOCKET_Speaker), world metres. */
  readonly speaker = new THREE.Vector3();
  readonly material: THREE.MeshLambertMaterial;
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  private page: PhonePage = 'dark';
  private shownSecond = -1;
  private pageT = 0;
  private restYaw = 0;
  private caller = 'PETER';
  /** The ring's on/off pattern (s) the buzz and the backlight follow (a landline's double ring by default; 2.6: Peter's ringtone). */
  pattern: readonly number[] = DEFAULT_RING_PATTERN;
  /** Seconds the call has been connected (drives the clock). */
  callSeconds = 0;

  constructor(root: THREE.Object3D, own: <T extends THREE.Material>(m: T) => T) {
    this.root = root;
    this.restYaw = root.rotation.y;
    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.g = this.canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
    const t = new THREE.CanvasTexture(this.canvas);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.flipY = false;
    t.colorSpace = THREE.SRGBColorSpace;
    this.texture = t;
    this.material = own(createPS1Material({ color: '#000000', emissive: '#ffffff', noSnap: true }) as THREE.MeshLambertMaterial);
    this.material.emissiveMap = t;
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && o.name.startsWith('emit_screen')) (o as THREE.Mesh).material = this.material;
    });
    root.updateMatrixWorld(true);
    const sock = root.getObjectByName('SOCKET_Speaker');
    if (sock) sock.getWorldPosition(this.speaker);
    else this.speaker.copy(root.position).setY(root.position.y + 0.02);
    this.draw();
  }

  setCaller(name: string): void {
    this.caller = name.toUpperCase().slice(0, 7);
  }

  show(page: PhonePage): void {
    if (this.page === page) return;
    this.page = page;
    this.pageT = 0;
    this.shownSecond = -1;
    if (page === 'call') this.callSeconds = 0;
    this.draw();
  }

  get current(): PhonePage {
    return this.page;
  }

  /** Per frame: the clock, the buzz on the table, the backlight timing out after CALL ENDED. */
  update(dt: number, calm: boolean): void {
    this.pageT += dt;
    if (this.page === 'call') {
      this.callSeconds += dt;
      const s = Math.floor(this.callSeconds);
      if (s !== this.shownSecond) {
        this.shownSecond = s;
        this.draw();
      }
    } else if (this.page === 'ended' && this.pageT >= ENDED_HOLD) this.show('dark');
    // the buzz: a shiver of yaw while a burst of the ring pattern sounds
    let yaw = this.restYaw;
    let lit = this.page === 'dark' ? 0.18 : 1;
    if (this.page === 'ringing') {
      const p = this.pattern;
      let cyc = 0;
      for (let i = 0; i < p.length; i++) cyc += p[i];
      let u = this.pageT % cyc;
      let on = false;
      for (let i = 0; i < p.length; i++) {
        if (u < p[i]) {
          on = (i & 1) === 0;
          break;
        }
        u -= p[i];
      }
      if (on) {
        yaw += Math.sin(this.pageT * 170) * (calm ? 0.004 : 0.009);
        // the backlight pulses with the bursts (steady with REDUCE FLASHING)
        if (!calm) lit = 1.15;
      } else if (!calm) lit = 0.85;
    }
    this.root.rotation.y = yaw;
    this.material.emissiveIntensity = lit;
  }

  private draw(): void {
    const g = this.g;
    if (this.page === 'dark') {
      g.fillStyle = DEAD;
      g.fillRect(0, 0, W, H);
      this.texture.needsUpdate = true;
      return;
    }
    g.fillStyle = GROUND;
    g.fillRect(0, 0, W, H);
    g.fillStyle = GROUND_EDGE;
    g.fillRect(0, 0, W, 1);
    g.fillRect(0, H - 1, W, 1);
    g.fillRect(0, 0, 1, H);
    g.fillRect(W - 1, 0, 1, H);
    g.fillStyle = INK;
    // signal bars
    for (let i = 0; i < 4; i++) g.fillRect(2 + i * 2, 5 - i, 1, 1 + i);
    if (this.page === 'ringing') {
      // a bell
      g.fillRect(14, 3, 4, 1);
      g.fillRect(13, 4, 6, 3);
      g.fillRect(12, 7, 8, 1);
      g.fillRect(15, 8, 2, 1);
      this.text(this.caller, centre(this.caller.length), 14);
    } else if (this.page === 'call') {
      this.text(this.caller, centre(this.caller.length), 9);
      // the speaker glyph: a cone and two arcs
      g.fillRect(24, 3, 1, 3);
      g.fillRect(25, 2, 1, 5);
      g.fillRect(27, 3, 1, 3);
      g.fillRect(29, 2, 1, 5);
      // mm:ss
      const s = Math.max(0, this.shownSecond);
      const mm = Math.floor(s / 60) % 100;
      const ss = s % 60;
      const x = centre(5);
      this.glyph(DIGITS[Math.floor(mm / 10)], x, 18);
      this.glyph(DIGITS[mm % 10], x + 4, 18);
      this.glyph(':', x + 8, 18);
      this.glyph(DIGITS[Math.floor(ss / 10)], x + 12, 18);
      this.glyph(DIGITS[ss % 10], x + 16, 18);
    } else {
      this.text('CALL', centre(4), 8);
      this.text('ENDED', centre(5), 15);
    }
    this.texture.needsUpdate = true;
  }

  private text(s: string, x: number, y: number): void {
    for (let i = 0; i < s.length; i++) this.glyph(s[i], x + i * 4, y);
  }

  private glyph(ch: string, x: number, y: number): void {
    const rows = GLYPHS[ch] ?? GLYPHS[' '];
    const g = this.g;
    for (let r = 0; r < 5; r++) {
      const b = rows[r];
      if (b & 4) g.fillRect(x, y + r, 1, 1);
      if (b & 2) g.fillRect(x + 1, y + r, 1, 1);
      if (b & 1) g.fillRect(x + 2, y + r, 1, 1);
    }
  }

  /** The phone's world matrix moved (never at runtime: it lies still): recompute the speaker. */
  refreshSpeaker(): void {
    this.root.updateMatrixWorld(true);
    const sock = this.root.getObjectByName('SOCKET_Speaker');
    if (sock) this.speaker.setFromMatrixPosition(_m.copy(sock.matrixWorld));
  }

  dispose(): void {
    this.texture.dispose();
  }
}

function centre(chars: number): number {
  return Math.round((W - chars * 4 + 1) / 2);
}
