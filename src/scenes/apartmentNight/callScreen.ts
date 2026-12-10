import * as THREE from 'three';
import { createPS1Material } from '../../rendering/ps1Material';
import { SMART, SMART_H, SMART_W, smartCaller, smartCanvas, smartClock, smartDisc, smartFit, smartGround, smartHandset, smartText, smartTexture } from '../shared/smartScreen';

/**
 * Leah's phone's screen through the long night (1.7), the morning call (1.8) and Act 2's calls: the
 * call pages of her 2017 smartphone (shared/smartScreen.ts: the one look of every phone screen),
 * put on the first-person rig's `phone_screen` while the phone is in her hand.
 *
 * Pages (`show(page, name)`), each drawn once when it changes, never per frame:
 *  - 'calling'   the number going out: the name, CALLING and three dots that step (2 Hz), the end button
 *  - 'incoming'  a call coming in: the name, INCOMING, the answer button pulsing (2 Hz) beside decline
 *  - 'connected' the name over the call clock (MM:SS, one redraw a second), the end button
 *  - 'noAnswer'  the name, NO ANSWER (the ring-back ran out)
 *  - 'idle'      the lock screen: the time of night large (`setClock`)
 * The words come from ui.json (`hud.phone*`), the names from dialogue.json speakers.
 * Unreal: a canvas render target on the phone's screen slot (or a UMG widget component), the
 * pages as widget switcher states.
 */

export const CALL_LCD_W = SMART_W;
export const CALL_LCD_H = SMART_H;

export type CallPage = 'calling' | 'incoming' | 'connected' | 'noAnswer' | 'idle';

export interface CallWords {
  calling: string;
  incoming: string;
  noAnswer: string;
}

export class CallScreen {
  readonly canvas: HTMLCanvasElement;
  readonly texture: THREE.CanvasTexture;
  readonly material: THREE.MeshLambertMaterial;
  private readonly g: CanvasRenderingContext2D;
  private mesh: THREE.Mesh | null = null;
  private prev: THREE.Material | THREE.Material[] | null = null;
  private page: CallPage = 'idle';
  private name = '';
  /** The page's clock: seconds shown (connected), the animation step (calling, incoming). */
  private t = 0;
  private drawnKey = -1;
  private clockMin = 0;

  constructor(private readonly words: CallWords) {
    [this.canvas, this.g] = smartCanvas();
    this.texture = smartTexture(this.canvas);
    const m = createPS1Material({ color: '#000000', emissive: '#ffffff', noSnap: true }) as THREE.MeshLambertMaterial;
    m.emissiveMap = this.texture;
    this.material = m;
    this.redraw();
  }

  /** Put the screen on `mesh` (the rig's `phone_screen`), mapping its UV rectangle onto the canvas. */
  attach(mesh: THREE.Mesh | null): void {
    this.detach();
    if (!mesh) return;
    smartFit(this.texture, mesh);
    this.prev = mesh.material;
    mesh.material = this.material;
    this.mesh = mesh;
  }

  /** Give the rig its own screen material back. */
  detach(): void {
    if (this.mesh && this.prev) this.mesh.material = this.prev;
    this.mesh = null;
    this.prev = null;
  }

  /** The time of night on the idle page (minutes after midnight). */
  setClock(minutes: number): void {
    const m = Math.floor(minutes);
    if (m === this.clockMin) return;
    this.clockMin = m;
    if (this.page === 'idle') this.redraw();
  }

  /** Show a page for `name` (a call's other end; ignored on 'idle'). The page's clock starts at 0. */
  show(page: CallPage, name = ''): void {
    this.page = page;
    this.name = name.slice(0, 14);
    this.t = 0;
    this.redraw();
  }

  get current(): CallPage {
    return this.page;
  }

  /** Per frame while shown: steps the dots / the bell (2 Hz) and the call clock (1 Hz); redraws only on a change. */
  update(dt: number): void {
    this.t += dt;
    const key = this.page === 'connected' ? Math.floor(this.t) : this.page === 'calling' || this.page === 'incoming' ? Math.floor(this.t * 2) : 0;
    if (key !== this.drawnKey) this.redraw();
  }

  private redraw(): void {
    const g = this.g;
    const cx = SMART_W / 2;
    // one bar of signal at night in her flat (the dead spot she tells herself he is in)
    smartGround(g, 2);
    switch (this.page) {
      case 'calling': {
        const step = Math.floor(this.t * 2);
        this.drawnKey = step;
        smartCaller(g, this.name);
        smartText(g, this.words.calling + '.'.repeat(step % 4), cx, 132, 11, SMART.soft);
        this.endButton();
        break;
      }
      case 'incoming': {
        const step = Math.floor(this.t * 2);
        this.drawnKey = step;
        smartCaller(g, this.name);
        smartText(g, this.words.incoming, cx, 132, 11, SMART.soft);
        smartDisc(g, 34, 214, 17, SMART.decline);
        smartHandset(g, 34, 214, SMART.ink, true);
        smartDisc(g, SMART_W - 34, 214, step % 2 === 0 ? 17 : 19, SMART.answer);
        smartHandset(g, SMART_W - 34, 214, SMART.ink);
        break;
      }
      case 'connected': {
        const s = Math.floor(this.t);
        this.drawnKey = s;
        smartCaller(g, this.name);
        smartText(g, smartClock(s), cx, 134, 15, SMART.soft);
        this.endButton();
        break;
      }
      case 'noAnswer': {
        this.drawnKey = 0;
        smartCaller(g, this.name);
        smartText(g, this.words.noAnswer, cx, 132, 11, SMART.decline, 'center', 600);
        break;
      }
      case 'idle': {
        this.drawnKey = 0;
        const h = Math.floor(this.clockMin / 60) % 24;
        const m = this.clockMin % 60;
        smartText(g, `${h < 10 ? '0' : ''}${h}:${m < 10 ? '0' : ''}${m}`, cx, 70, 38, SMART.ink, 'center', 300);
        break;
      }
    }
    this.texture.needsUpdate = true;
  }

  private endButton(): void {
    smartDisc(this.g, SMART_W / 2, 214, 17, SMART.decline);
    smartHandset(this.g, SMART_W / 2, 214, SMART.ink, true);
  }

  dispose(): void {
    this.detach();
    this.texture.dispose();
    this.material.dispose();
  }
}
