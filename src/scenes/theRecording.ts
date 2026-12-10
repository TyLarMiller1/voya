import * as THREE from 'three';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import type { TuningBenchDef, TuningCueDef, TuningCueOn } from '../data/schema';
import { createPS1Material } from '../rendering/ps1Material';
import { TuningMinigame } from '../minigames/tuning/TuningMinigame';
import { ShotMover, type ShotKey } from '../cutscenes/ShotMover';
import { REC_CUT_AT } from '../audio/recordingFoley';
import { ShopVisit, shopVisitAssets } from './shop/shopVisit';
import { recordingLayerSound } from './shop/recordingLogic';

/**
 * 2.3 The Recording (script.md 2.3). Okoye's shop at the blue hour, the evening after the
 * underpass: Peter's memory module on the bench, clipped to the scope.
 *
 * STAGING: the script puts this in Okoye's back workshop; the demo stages it at the shop's bench
 * (the back room is not built: docs/backlog.md). The shop is 1.2's (shop/shopVisit.ts) with the
 * evening's lights (scenes.json 2_3: the window's last blue, the batten warm, the bench lamp the
 * key, the sodium lamp lit across the road) and Okoye standing at her right shoulder (cast okoye,
 * mark okoye_bench).
 *
 * FLOW (dialogue.json 2_3_*, tuning.json 2_3_recording, scenes.json 2_3 tuning):
 *  1. She is at the bench (spawn). Okoye: "Where did you get this?" / "Underpass on Fifth..."
 *     (timer trigger 2_3_where, a progression sequence; its end sets 2_3_asked and the objective
 *     "Pull the recording out of the static").
 *  2. "Tune" at the scope: the bench framing (tuning.json bench cues: a glide from her eyes onto
 *     the bench, then onto the tube as the dial goes live), input locked as `tuning:2_3`. The
 *     puzzle has three layers, harder than 1.2's (a tighter window, the signal wandering from the
 *     second layer: `driftFrom`); each lock brings one layer of the recording up out of the
 *     noise, looping at the scope (recordingLayerSound): footsteps on wet concrete
 *     (`recSteps`), breathing, fast and scared (`recBreath`), then the low wet hum (`recHum`).
 *  3. All three locked: the minigame's sound goes, a hush (`hush`); Okoye boosts the gain (a
 *     detent at the scope, sfx.2_3.gain) and the hum spikes suddenly loud through the speakers
 *     (script.md Scare map, 2.3: `humSpike` x its level in `spikeAttack` s, held `spikeHold`,
 *     ridden back over `spikeBack`; captioned by sfx.2_3.hum.spike; a jump in level, not a jump
 *     scare: no sting, its peak under the gameplay ceiling, the recording cut stays the loudest
 *     sound of the scene), then a breath (`spikeAfter`) and Peter's voice from the
 *     scope (2_3_recording, a broadcast line at the scope) while the hum swells under it
 *     (`humRise` times its level over the line); after it the cut (sfx.2_3.rec.cut: the hum
 *     swells into a click at REC_CUT_AT s): every layer stops dead on the click. Silence
 *     (`afterCut`).
 *  4. The bench shot glides back into her eyes (`glideBack`), her look eases round to Okoye
 *     (`lookTurn`); "Play the static again. Just the static." (2_3_quiet); the static replays at
 *     the scope (`replay`) and he listens, writing (pencil strokes every `pencilEvery` s for
 *     `writeFor` s) for `listenHold` s; the numbers talk (2_3_numbers) with the static under it
 *     (`replayUnder`). A held beat (`endHold`), the fade (`endFade`), the next scene in order.
 *
 * Unreal: the shop level's evening lighting scenario; the bench as 1.2's (TuningMinigame ->
 * WBP/Actor BP_TuningScope), the recording layers a MetaSound with three gated stems.
 */

const PUZZLE = '2_3_recording';
const _v = new THREE.Vector3();
const _d = new THREE.Vector3();

export default class TheRecording extends ShopVisit {
  readonly assets = [
    ...shopVisitAssets(this),
    'model.prop.memory_module',
    'sfx.tuning.static', 'sfx.tuning.tone', 'sfx.tuning.tick', 'sfx.tuning.lock',
    'amb.2_3.rec.steps', 'amb.2_3.rec.breath', 'amb.2_3.rec.hum', 'sfx.2_3.rec.cut', 'amb.2_3.replay', 'sfx.2_3.pencil',
    'sfx.2_3.gain', 'sfx.2_3.hum.spike',
    'sfx.voice.murmur',
  ];

  private readonly n: Record<string, number> = {};
  private tuning: TuningMinigame | null = null;
  private bench: TuningBenchDef | null = null;
  private readonly shots = new Map<string, ShotKey>();
  private cueAt: number[] = [];
  private readonly cam = new THREE.PerspectiveCamera(50, 4 / 3, 0.05, 60);
  private readonly move = new ShotMover(this.cam);
  private readonly scopePos = new THREE.Vector3();
  private readonly eyeShot: ShotKey = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 65 };
  private layers: AudioHandle[] = [];
  private replayH: AudioHandle | null = null;
  private t = 0;
  private running = false;
  private benchCam = false;
  private tuningOn = false;
  private tailStarted = false;
  /** Her look easing to Okoye: the yaw it eases to and the seconds left (-1: not easing). */
  private lookYaw = 0;
  private lookLeft = -1;
  private pencilNext = -1;
  private pencilUntil = -1;
  private pencilCaptioned = false;
  /** The bench shot the camera is on or moving to (tuning.json shots), or null. Read by the smoke test. */
  shotId: string | null = null;
  /** The recording's beat reached (smoke): 'tune' | 'spike' | 'voice' | 'cut' | 'quiet' | 'numbers' | 'end'. */
  beat = '';
  /** The scene time Okoye boosted the gain and the hum spiked (-1 not yet; read by the smoke test). */
  spikeAt = -1;

  constructor(ctx: GameContext) {
    super('2_3', ctx);
  }

  async load(ctx: GameContext): Promise<void> {
    for (const [k, f] of TUNING) this.n[k] = this.tuningValue(k, f);
    this.tuning = new TuningMinigame(ctx, PUZZLE, { at: this.scopePos });
    const scopeMat = this.own(createPS1Material({ color: '#000000', emissive: '#ffffff' }));
    scopeMat.emissiveMap = this.tuning.scope.texture;
    this.buildShop(1, scopeMat);
    const sc = this.setPos('okoye_shop', 'scope');
    this.scopePos.set(sc[0] - 0.09, sc[1] + 0.14, sc[2] + 0.2);
    this.tuning.knob = this.knob;
    this.tuning.gainKnob = this.gainKnob;
    this.bench = ctx.data.tuning?.puzzles[PUZZLE]?.bench ?? null;
    for (const [name, s] of Object.entries(this.bench?.shots ?? {})) {
      this.shots.set(name, { pos: new THREE.Vector3(...s.pos), look: new THREE.Vector3(...s.lookAt), fov: s.fov, light: null });
    }
    this.cueAt = (this.bench?.cues ?? []).map(() => -1);
    // Peter's module on the bench, its lead to the scope
    const m = this.mark('module_bench');
    this.addModel('model.prop.memory_module', m.pos, m.yaw);
    this.flushProps();
  }

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    this.t = 0;
    this.running = this.benchCam = this.tuningOn = this.tailStarted = false;
    this.layers = [];
    this.replayH = null;
    this.lookLeft = this.pencilNext = this.pencilUntil = -1;
    this.pencilCaptioned = false;
    this.shotId = null;
    this.beat = '';
    this.spikeAt = -1;
    for (let i = 0; i < this.cueAt.length; i++) this.cueAt[i] = -1;
    this.registerSpeaker('okoye', this.okoye, 1.3);
    this.okoyeFace?.set('neutral');
    this.startBeds(0.07, 0.05);
    this.on('custom', ({ event }) => {
      if (event === '2_3.tune') void this.run();
    });
    this.on('dialogue:line', ({ id }) => {
      if (id === '2_3_040_okoye' || id === '2_3_080_okoye') this.okoyeFace?.set('sad');
      else if (id === '2_3_050_okoye') this.okoyeFace?.set('neutral');
      if (this.running) this.armCues('line', id);
    });
  }

  // ---- the bench direction: tuning.json cues (as 1.2) ----

  private armCues(on: TuningCueOn, line?: string): void {
    const cues = this.bench?.cues;
    if (!cues) return;
    for (let i = 0; i < cues.length; i++) {
      const c = cues[i];
      if (c.on === on && (c.line ?? undefined) === line) this.cueAt[i] = this.t + (c.delay ?? 0);
    }
  }

  private runCues(): void {
    const cues = this.bench?.cues;
    if (!cues) return;
    for (let i = 0; i < cues.length; i++) {
      if (this.cueAt[i] < 0 || this.t < this.cueAt[i]) continue;
      this.cueAt[i] = -1;
      this.runCue(cues[i]);
    }
  }

  private runCue(c: TuningCueDef): void {
    if (c.shot) {
      const s = this.shots.get(c.shot);
      if (s) {
        this.move.to(s, c.move ?? 0, c.ease ?? 'inOut');
        this.shotId = c.shot;
      }
    }
    if (c.dial === 'start') this.startTuning();
    else if (c.dial === 'hold' && this.tuning) this.tuning.state.frozen = true;
    else if (c.dial === 'free' && this.tuning) this.tuning.state.frozen = false;
    if (c.emit) this.ctx.events.emit('custom', { event: c.emit });
  }

  /** "Tune": the bench framing, the dial live on its cue. */
  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    const ctx = this.ctx;
    ctx.input.lock('tuning:2_3', { move: true, look: true });
    ctx.player.controlsCamera = false;
    this.move.from(ctx.player.camera, ctx.player.camera.fov);
    ctx.activeCamera = this.cam;
    this.benchCam = true;
    ctx.hud.setFramed(true);
    this.armCues('start');
    // without a "dial: start" cue the dial goes live once the glide has settled
    if (!(await this.wait(2))) return;
    this.startTuning();
  }

  private startTuning(): void {
    const tune = this.tuning;
    if (!tune || this.tuningOn || !this.alive) return;
    this.tuningOn = true;
    this.beat = 'tune';
    tune.onLock = (layer) => this.layerUp(layer);
    tune.start();
  }

  /** A layer locked: that layer of the recording comes up out of the noise, looping at the scope. */
  private layerUp(layer: number): void {
    const s = recordingLayerSound(layer);
    if (!s) return;
    const vol = this.n[s.level];
    this.layers.push(this.ctx.audio.play(s.id, { loop: true, volume: vol, position: this.scopePos, refDistance: 1.2, fadeIn: 0.6, offset: Math.random() * 3 }));
  }

  /** All three layers locked: Peter's voice, the hum swelling, the cut; back to her eyes; Okoye. */
  private async tail(): Promise<void> {
    const ctx = this.ctx;
    const tune = this.tuning!;
    tune.stop(0.4);
    ctx.objectives.clear();
    this.armCues('lock');
    if (!(await this.wait(this.n.hush))) return;

    // Okoye boosts the gain to find the voice: the hum jumps, suddenly loud through the
    // speakers, and he rides it back down (script.md Scare map, 2.3; dread, not a jump)
    const hum = this.layers[2];
    this.beat = 'spike';
    this.spikeAt = this.t;
    ctx.audio.play('sfx.2_3.gain', { volume: this.n.gainClick, position: this.scopePos, refDistance: 1.2 });
    ctx.audio.play('sfx.2_3.hum.spike');
    hum?.setVolume(this.n.recHum * this.n.humSpike, this.n.spikeAttack);
    if (!(await this.wait(this.n.spikeHold))) return;
    hum?.setVolume(this.n.recHum, this.n.spikeBack);
    if (!(await this.wait(this.n.spikeBack + this.n.spikeAfter))) return;

    // Peter from the scope's speaker; the hum swells under him
    this.beat = 'voice';
    ctx.dialogue.broadcastSource = this.scopePos;
    const line = this.lineSeconds('2_3_030_peter');
    hum?.setVolume(this.n.recHum * this.n.humRise, line + REC_CUT_AT);
    const spoke = await ctx.dialogue.play('2_3_recording');
    if (!this.alive) return;
    void spoke;
    // the cut: the hum swells into a click, and everything on the tape stops dead on it
    this.beat = 'cut';
    ctx.audio.play('sfx.2_3.rec.cut', { volume: this.n.recCut, position: this.scopePos, refDistance: 1.2 });
    if (!(await this.wait(REC_CUT_AT))) return;
    for (let i = 0; i < this.layers.length; i++) this.layers[i].stop(0.004);
    this.layers = [];
    if (!(await this.wait(this.n.afterCut))) return;

    // back to her eyes, her look round to Okoye
    const p = ctx.player;
    p.camera.updateMatrixWorld();
    p.camera.getWorldPosition(this.eyeShot.pos);
    p.camera.getWorldDirection(_d);
    this.eyeShot.look.copy(this.eyeShot.pos).add(_d);
    this.eyeShot.fov = p.camera.fov;
    this.move.to(this.eyeShot, this.n.glideBack, 'inOut');
    this.shotId = null;
    if (!(await this.wait(this.n.glideBack))) return;
    this.benchCam = false;
    ctx.activeCamera = p.camera;
    p.controlsCamera = true;
    ctx.hud.setFramed(false);
    ctx.input.unlock('tuning:2_3');
    this.okoye.getWorldPosition(_v);
    this.lookYaw = Math.atan2(-(_v.x - p.position.x), -(_v.z - p.position.z));
    this.lookLeft = this.n.lookTurn;

    this.beat = 'quiet';
    await ctx.dialogue.play('2_3_quiet');
    if (!this.alive) return;
    // the static again, just the static; he listens and writes
    this.replayH = this.loop('amb.2_3.replay', { volume: this.n.replay, position: this.scopePos, refDistance: 1.2, fadeIn: 0.3 });
    this.pencilNext = this.t + 0.6;
    this.pencilUntil = this.t + this.n.writeFor;
    if (!(await this.wait(this.n.listenHold))) return;
    this.replayH.setVolume(this.n.replayUnder, 1.2);
    this.beat = 'numbers';
    await ctx.dialogue.play('2_3_numbers');
    if (!this.alive) return;
    this.beat = 'end';
    if (!(await this.wait(this.n.endHold))) return;
    this.replayH.setVolume(0, this.n.endFade);
    await ctx.fade.to(1, this.n.endFade);
    if (!this.alive) return;
    void this.advance({ fadeOut: 0 });
  }

  private lineSeconds(id: string): number {
    const seqs = this.ctx.data.dialogue.sequences;
    for (const k in seqs) {
      const lines = seqs[k].lines;
      for (let i = 0; i < lines.length; i++) if (lines[i].id === id) return lines[i].duration ?? 4;
    }
    return 4;
  }

  update(dt: number, ctx: GameContext): void {
    this.t += dt;
    if (this.running) this.runCues();
    if (this.benchCam) this.move.update(dt);
    const tune = this.tuning;
    if (tune) {
      const st = tune.state;
      // the signal wanders from the second layer on
      st.drifting = this.tuningOn && !st.done && st.layer >= this.n.driftFrom;
      tune.update(dt);
      if (this.tuningOn && st.done && !this.tailStarted) {
        this.tailStarted = true;
        void this.tail();
      }
    }
    // her look easing round to Okoye (never a lock: the mouse still moves it)
    if (this.lookLeft > 0) {
      this.lookLeft -= dt;
      const p = ctx.player;
      let d = this.lookYaw - p.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      const k = Math.min(1, dt * 3);
      p.yaw += d * k;
      p.pitch += (-0.05 - p.pitch) * k;
    }
    // his pencil on the pad while the static replays
    if (this.pencilNext >= 0 && this.t >= this.pencilNext) {
      if (this.t > this.pencilUntil) this.pencilNext = -1;
      else {
        this.pencilNext = this.t + this.n.pencilEvery * (0.6 + 0.8 * Math.random());
        this.okoye.getWorldPosition(_v);
        ctx.audio.play('sfx.2_3.pencil', { volume: 0.5, position: _v.setY(1.0), refDistance: 1.2, noCaption: this.pencilCaptioned });
        this.pencilCaptioned = true;
      }
    }
  }

  exit(ctx: GameContext): void {
    this.tuning?.stop(0.2);
    this.layers = [];
    this.replayH = null;
    this.benchCam = false;
    this.running = false;
    ctx.hud.setFramed(false);
    ctx.dialogue.broadcastSource = null;
  }

  dispose(): void {
    super.dispose();
    this.tuning?.dispose();
    this.tuning = null;
  }
}

/** scenes.json 2_3 `tuning` keys and their fallbacks. */
const TUNING: [string, number][] = [
  ['recSteps', 0.32], ['recBreath', 0.3], ['recHum', 0.26], ['humRise', 2.2], ['recCut', 0.8], ['hush', 1.4], ['afterCut', 2.4],
  ['glideBack', 1.4], ['lookTurn', 1.6], ['replay', 0.14], ['replayUnder', 0.06], ['listenHold', 5.5], ['pencilEvery', 1.1],
  ['writeFor', 4.5], ['endHold', 2.2], ['endFade', 2.6], ['driftFrom', 1],
  ['humSpike', 3.2], ['spikeAttack', 0.03], ['spikeHold', 0.9], ['spikeBack', 0.7], ['spikeAfter', 0.5], ['gainClick', 0.7],
];
