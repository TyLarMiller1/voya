import * as THREE from 'three';
import { createPS1Material } from '../../rendering/ps1Material';
import { DEFAULT_RING_PATTERN } from '../../dialogue/DialogueSystem';
import { SMART, SMART_W, smartCaller, smartCanvas, smartClock, smartDisc, smartGround, smartHandset, smartOff, smartText, smartTexture } from '../shared/smartScreen';

/**
 * Leah's phone lying face up on the coffee table on speaker (1.5, 1.6): the prop
 * (art/props/build_night_props.py SM_Apt_Phone, assets.json `model.apt.phone`) on the scene's
 * mark `apt_phone`, its LCD drawn live, the point the call is heard from.
 *
 *  - The screen (`emit_screen`, UV 0..1 across the glass): her 2017 smartphone's touchscreen
 *    (shared/smartScreen.ts, the look every phone of the demo shares). Pages: `dark` (the glass
 *    off), `ringing` (the caller, the answer and decline buttons), `call` (the caller, SPEAKER,
 *    the call clock), `ended` (CALL ENDED, then the screen times out after ENDED_HOLD s). Redrawn
 *    only when the page or the clock's second changes; nothing allocated per frame.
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

/** Seconds CALL ENDED stays lit before the screen times out. */
const ENDED_HOLD = 6;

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
  private caller = 'Peter';
  /** The ring's on/off pattern (s) the buzz and the backlight follow (a landline's double ring by default; 2.6: Peter's ringtone). */
  pattern: readonly number[] = DEFAULT_RING_PATTERN;
  /** Seconds the call has been connected (drives the clock). */
  callSeconds = 0;

  constructor(root: THREE.Object3D, own: <T extends THREE.Material>(m: T) => T) {
    this.root = root;
    this.restYaw = root.rotation.y;
    [this.canvas, this.g] = smartCanvas();
    this.texture = smartTexture(this.canvas);
    this.material = own(createPS1Material({ color: '#000000', emissive: '#ffffff', noSnap: true }) as THREE.MeshLambertMaterial);
    this.material.emissiveMap = this.texture;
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
    this.caller = name.slice(0, 14);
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
    const cx = SMART_W / 2;
    if (this.page === 'dark') {
      smartOff(g);
      this.texture.needsUpdate = true;
      return;
    }
    smartGround(g);
    if (this.page === 'ringing') {
      smartCaller(g, this.caller);
      smartDisc(g, 34, 214, 17, SMART.decline);
      smartHandset(g, 34, 214, SMART.ink, true);
      smartDisc(g, SMART_W - 34, 214, 17, SMART.answer);
      smartHandset(g, SMART_W - 34, 214, SMART.ink);
    } else if (this.page === 'call') {
      smartCaller(g, this.caller);
      smartText(g, smartClock(this.shownSecond), cx, 134, 15, SMART.soft);
      // on speaker: the lit speaker key over the end button
      smartDisc(g, cx, 170, 12, SMART.ink);
      g.fillStyle = SMART.top;
      g.fillRect(cx - 6, 167, 4, 6);
      g.beginPath();
      g.moveTo(cx - 2, 167);
      g.lineTo(cx + 4, 162);
      g.lineTo(cx + 4, 178);
      g.lineTo(cx - 2, 173);
      g.fill();
      smartDisc(g, cx, 222, 15, SMART.decline);
      smartHandset(g, cx, 222, SMART.ink, true);
    } else {
      smartText(g, 'CALL ENDED', cx, 120, 17, SMART.ink, 'center', 600);
      smartText(g, this.caller, cx, 144, 12, SMART.soft);
    }
    this.texture.needsUpdate = true;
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
