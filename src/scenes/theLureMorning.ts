import * as THREE from 'three';
import type { GameContext } from '../core/Game';
import { createPS1Material } from '../rendering/ps1Material';
import { ShopVisit, shopVisitAssets } from './shop/shopVisit';

/**
 * 2.5 The Lure, the morning (script.md 2.5: "Next morning. Okoye's."). A scene of its own,
 * 2_5b, after the night's call (2_5, theLure.ts): the night is her apartment and this is the
 * shop by day, two sets, so two scenes in scenes.json `order`.
 *
 * Okoye's shop by day (shop/shopVisit.ts, the lights of scenes.json 2_5b: 1.2's daylight), Okoye
 * behind his counter (cast okoye, mark okoye), Leah at the counter's front (spawn) with Peter's
 * Depot Nine badge under her hand, face up on the counter (mark badge_counter: in her hand is a
 * grip take the arms do not have yet, docs/backlog.md); her look starts down on it (`badgeLook`,
 * degrees of pitch) and is hers to move.
 *  1. 2_5b_trap (timer trigger, a progression sequence): "It's a trap..." to "...Just not where
 *     they expect." (word for word).
 *  2. 2_5b_dampener follows it: on his line "A signal dampener..." (after its long beat) he sets
 *     the small device down and slides it across to her (marks dampener_from -> dampener_to,
 *     `slideAt` s into the line, over `slideSeconds`; flag 2_5b_slid). Its end sets the
 *     objective "Take the dampener".
 *  3. "Take" (interactable 2_5b_take: flag 2_5_has_dampener, emit 2_5b.taken): it goes into her
 *     pocket; a held beat (`endHold`), the fade (`endFade`) and on (2.6).
 *
 * Unreal: the shop level's day lighting scenario; the slide a Level Sequence keyed on the line.
 */

const _v = new THREE.Vector3();

export default class TheLureMorning extends ShopVisit {
  readonly assets = [...shopVisitAssets(this), 'model.peterhome.badge', 'model.prop.dampener', 'sfx.shop.slide', 'sfx.voice.murmur'];

  private readonly n: Record<string, number> = {};
  private dampener!: THREE.Object3D;
  private slideT = -1;
  private t = 0;
  private ending = false;
  private readonly from = this.mark('dampener_from');
  private readonly to = this.mark('dampener_to');
  /** The dampener is on her side of the counter (smoke). */
  slid = false;

  constructor(ctx: GameContext) {
    super('2_5b', ctx);
  }

  async load(ctx: GameContext): Promise<void> {
    void ctx;
    for (const [k, f] of TUNING) this.n[k] = this.tuningValue(k, f);
    // by day the scope's tube is dark
    const scope = this.own(createPS1Material({ color: '#000000', emissive: '#141816' }));
    this.buildShop(0, scope);
    // Peter's badge, lying face up on the counter (the model stands upright, front +Z: laid back flat)
    const b = this.mark('badge_counter');
    const badge = this.addModel('model.peterhome.badge', [0, 0, 0], 0);
    const holder = new THREE.Group();
    holder.position.set(b.pos[0], b.pos[1], b.pos[2]);
    holder.rotation.y = THREE.MathUtils.degToRad(b.yaw);
    badge.rotation.set(-Math.PI / 2, 0, 0);
    holder.add(badge);
    this.scene.add(holder);
    this.dampener = this.addModel('model.prop.dampener', this.from.pos, this.from.yaw);
    this.flushProps();
  }

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    this.t = 0;
    this.slideT = -1;
    this.ending = false;
    this.registerSpeaker('okoye', this.okoye, 1.3);
    this.okoyeFace?.set('neutral');
    this.startBeds(0.07, 0.09);
    // where the flags put the dampener
    const taken = !!ctx.flags.get('2_5_has_dampener');
    this.slid = !!ctx.flags.get('2_5b_slid');
    this.place(this.slid ? 1 : 0);
    this.dampener.visible = !taken;
    // her look down on the badge under her hand
    ctx.player.pitch = THREE.MathUtils.degToRad(this.n.badgeLook);
    this.on('dialogue:sequenceEnd', ({ id }) => {
      if (id === '2_5b_trap' && this.alive) void ctx.dialogue.play('2_5b_dampener');
      // cut short before the slide: it is still on her side, never stranded
      if (id === '2_5b_dampener' && !this.slid && this.slideT < 0) this.startSlide();
    });
    this.on('dialogue:line', ({ id }) => {
      if (id === '2_5b_010_okoye') this.okoyeFace?.set('sad');
      else if (id === '2_5b_080_okoye') this.okoyeFace?.set('smile');
      else if (id === '2_5b_060_okoye') {
        this.okoyeFace?.set('neutral');
        void this.slideOnLine();
      }
    });
    this.on('custom', ({ event }) => {
      if (event === '2_5b.taken') void this.taken(ctx);
    });
  }

  private async slideOnLine(): Promise<void> {
    if (this.slid || this.slideT >= 0) return;
    if (!(await this.wait(this.n.slideAt))) return;
    if (!this.slid && this.slideT < 0) this.startSlide();
  }

  private startSlide(): void {
    this.slideT = 0;
    this.ctx.audio.play('sfx.shop.slide', { volume: 0.6, position: _v.set(this.from.pos[0], this.from.pos[1], this.from.pos[2]), refDistance: 1.5 });
  }

  private place(k: number): void {
    const a = this.from;
    const b = this.to;
    this.dampener.position.set(a.pos[0] + (b.pos[0] - a.pos[0]) * k, a.pos[1] + (b.pos[1] - a.pos[1]) * k, a.pos[2] + (b.pos[2] - a.pos[2]) * k);
    this.dampener.rotation.y = THREE.MathUtils.degToRad(a.yaw + (b.yaw - a.yaw) * k);
  }

  /** In her pocket: a held beat, the fade, on. */
  private async taken(ctx: GameContext): Promise<void> {
    if (this.ending) return;
    this.ending = true;
    this.dampener.visible = false;
    ctx.objectives.clear();
    if (!(await this.wait(this.n.endHold))) return;
    await ctx.fade.to(1, this.n.endFade);
    if (!this.alive) return;
    void this.advance({ fadeOut: 0 });
  }

  update(dt: number, ctx: GameContext): void {
    this.t += dt;
    if (this.slideT >= 0) {
      this.slideT += dt;
      const k = Math.min(1, this.slideT / Math.max(0.1, this.n.slideSeconds));
      this.place(1 - (1 - k) * (1 - k) * (1 - k));
      if (k >= 1) {
        this.slideT = -1;
        this.slid = true;
        ctx.flags.set('2_5b_slid', true);
      }
    }
  }
}

/** scenes.json 2_5b `tuning` keys and their fallbacks. */
const TUNING: [string, number][] = [['badgeLook', -34], ['slideSeconds', 1.3], ['slideAt', 1.6], ['endHold', 1.8], ['endFade', 2.2]];
