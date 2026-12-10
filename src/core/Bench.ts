import type { GameContext } from './Game';
import type { System } from './types';

/**
 * `?bench`: a fixed, repeatable performance pass over every built scene, for the real-hardware
 * number CLAUDE.md asks for each round ("60 fps on a mid-range laptop"; docs/perf-log.md).
 * Open the deployed build (or `npm run preview`) with `?bench` on the machine to measure: it
 * starts like `?autostart` (no title, no pointer lock, no pause on a hidden tab), then, for the
 * test room and each scene of scenes.json `order` that has a file (not `end`):
 *   - loads it (`scenes.request`, no autosave), waits for its fade-in and BENCH_SETTLE s more,
 *   - turns Leah's view a full circle in BENCH_SWEEP s from her spawn (yaw only, level), so every
 *     heading of the spawn is drawn, whatever the scene's opening does meanwhile,
 *   - records every frame's real interval (performance.now between updates: one rAF chain).
 * After its default spawn a scene is swept again from each spawn of BENCH_SPAWNS (the places
 * where a scene draws an extra pass: 1.3's stoop, in front of the door glass's mirror).
 * Per scene: average fps, the 1 % low (fps at the 99th-percentile frame time), the worst frame,
 * frames over HITCH_MS, and the most draw calls / triangles of a frame (every scene pass of the
 * frame summed: Renderer.info), the graphics tier (quality.ts; `(auto)` when AUTO chose it: it may
 * step down during the run) and, for the worst frame, when in the sweep it fell and what the
 * renderer did in it (`worst at`: seconds, then `p` a shader program linked, `t` a texture
 * uploaded, `r` the render scale stepped, `g` the tier stepped; none: nothing the renderer can
 * see, e.g. the browser, a GC pause or the game's own code). A frame during which the scene
 * reloads (2.7: left alone, the eater catches her and the checkpoint restores) is a load, not a
 * frame: it is left out, with the fade around it. The table shows
 * in a panel on screen and in the console as markdown rows ready for docs/perf-log.md, with the
 * GPU's name (WEBGL_debug_renderer_info) and the browser; `window.__bench` holds the rows.
 * Allocation-free per frame (a preallocated sample buffer; the rows are built once per scene).
 * Unreal: the same pass is a Gauntlet / `-benchmark` run with `stat unit` over a camera spline.
 */
export const BENCH_SETTLE = 1.5;
/** Extra sweeps: a scene's spawn (scenes.json spawns) where it draws an extra pass. */
export const BENCH_SPAWNS: readonly { scene: string; spawn: string }[] = [{ scene: '1_3', spawn: 'stoop' }];
export const BENCH_SWEEP = 8;
const HITCH_MS = 50;
const MAX_SAMPLES = 4096;

export interface BenchRow {
  scene: string;
  frames: number;
  avgFps: number;
  lowFps: number;
  worstMs: number;
  hitches: number;
  calls: number;
  tris: number;
  /** The most shadow-map draw calls / triangles of a frame (renderer.shadowInfo). */
  shadowCalls: number;
  shadowTris: number;
  /** The scene target's size when the sweep ended (the dynamic resolution may have stepped). */
  res: string;
  /** The graphics tier when the sweep ended (`low (auto)` when AUTO chose it). */
  gfx: string;
  /** The worst frame: seconds into the sweep, and what the renderer did in it (see the module comment). */
  worstAt: string;
}

/** Frame statistics over `n` intervals (ms) in `buf` (sorted in place). Pure: tested in tests/bench.test.ts. */
export function benchStats(buf: Float32Array, n: number): { avgFps: number; lowFps: number; worstMs: number; hitches: number } {
  if (n <= 0) return { avgFps: 0, lowFps: 0, worstMs: 0, hitches: 0 };
  let sum = 0;
  let hitches = 0;
  for (let i = 0; i < n; i++) {
    sum += buf[i];
    if (buf[i] > HITCH_MS) hitches++;
  }
  const sorted = buf.subarray(0, n).sort();
  const p99 = sorted[Math.min(n - 1, Math.floor(n * 0.99))];
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return { avgFps: r1(1000 / (sum / n)), lowFps: r1(1000 / p99), worstMs: r1(sorted[n - 1]), hitches };
}

export class Bench implements System {
  readonly rows: BenchRow[] = [];
  private readonly queue: { scene: string; spawn: string | null }[];
  private target: string | null = null;
  private spawn: string | null = null;
  private phase: 'load' | 'settle' | 'sweep' | 'done' = 'load';
  private t = 0;
  /** Game seconds spent waiting for the target scene (a scene that never comes up is skipped). */
  private waited = 0;
  private last = 0;
  private n = 0;
  private calls = 0;
  private tris = 0;
  private shCalls = 0;
  private shTris = 0;
  /** The worst frame so far in this sweep: its length (ms), when (s) and what happened in it. */
  private worst = 0;
  private worstAt = 0;
  private worstWhy = '';
  /** The renderer's state at the frame before (what changed since is this frame's doing). */
  private programs = 0;
  private textures = 0;
  private resW = 0;
  private tier = '';
  /** True while the scene is away (a reload mid-sweep): the next frame's interval is not counted. */
  private away = false;
  private readonly buf = new Float32Array(MAX_SAMPLES);
  private readonly panel: HTMLPreElement;

  constructor(private readonly ctx: GameContext) {
    const order = ctx.data.scenes.order.filter((id) => id !== 'end' && ctx.scenes.has(id));
    const ids = ['test_room', ...order.filter((id) => id !== 'test_room')].filter((id) => ctx.scenes.has(id));
    this.queue = [];
    for (const id of ids) {
      this.queue.push({ scene: id, spawn: null });
      for (const b of BENCH_SPAWNS) if (b.scene === id && ctx.data.scenes.scenes[id]?.spawns?.[b.spawn]) this.queue.push({ scene: id, spawn: b.spawn });
    }
    this.panel = document.createElement('pre');
    this.panel.id = 'bench';
    this.panel.style.cssText = 'position:fixed;left:8px;top:8px;z-index:50;margin:0;padding:6px 8px;background:rgba(0,0,0,.8);color:#c8d4dc;font:12px monospace;white-space:pre;pointer-events:none';
    document.body.appendChild(this.panel);
    this.show('bench: starting');
  }

  private show(status: string): void {
    const head = '| scene | frames | avg fps | 1% low | worst ms | worst at | hitches | calls | tris | shadow calls | shadow tris | res | gfx |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |';
    const body = this.rows.map((r) => `| ${r.scene} | ${r.frames} | ${r.avgFps} | ${r.lowFps} | ${r.worstMs} | ${r.worstAt} | ${r.hitches} | ${r.calls} | ${(r.tris / 1000).toFixed(1)}k | ${r.shadowCalls} | ${(r.shadowTris / 1000).toFixed(1)}k | ${r.res} | ${r.gfx} |`).join('\n');
    this.panel.textContent = `${status}\n${gpuName(this.ctx)} · graphics ${tierName(this.ctx)} · ${navigator.userAgent}\n${head}${body ? '\n' + body : ''}`;
  }

  /** Remember the renderer's state at the end of this frame (the next frame's changes are its own). */
  private snapshot(): void {
    const r = this.ctx.renderer;
    this.programs = r.webgl.info.programs?.length ?? 0;
    this.textures = r.webgl.info.memory.textures;
    this.resW = r.internalSize.w;
    this.tier = r.tier;
  }

  update(dt: number): void {
    const ctx = this.ctx;
    if (this.phase === 'done') return;
    if (this.phase === 'load') {
      const next = this.queue.shift();
      if (next === undefined) {
        this.phase = 'done';
        this.show('bench: done (paste the rows into docs/perf-log.md)');
        console.log(`[bench] ${gpuName(ctx)} · ${navigator.userAgent}\n${this.panel.textContent}`);
        (window as unknown as { __bench: BenchRow[] }).__bench = this.rows;
        return;
      }
      this.target = next.scene;
      this.spawn = next.spawn;
      this.phase = 'settle';
      this.t = 0;
      this.waited = 0;
      this.show(`bench: loading ${next.scene}${next.spawn ? ` at ${next.spawn}` : ''}`);
      if (ctx.scenes.current?.id !== next.scene || next.spawn) ctx.scenes.request(next.scene, next.spawn ? { spawn: next.spawn } : {});
      return;
    }
    const here = ctx.scenes.current?.id === this.target && !ctx.scenes.isLoading && ctx.fade.level < 0.05;
    if (this.phase === 'settle') {
      this.t = here ? this.t + dt : 0;
      this.waited += dt;
      if (this.waited > 90) {
        console.warn(`[bench] ${this.target} never came up: skipped`);
        this.phase = 'load';
        return;
      }
      if (this.t >= BENCH_SETTLE) {
        this.phase = 'sweep';
        this.t = 0;
        this.n = 0;
        this.calls = 0;
        this.tris = 0;
        this.shCalls = 0;
        this.shTris = 0;
        this.worst = 0;
        this.worstAt = 0;
        this.worstWhy = '';
        this.away = false;
        this.snapshot();
        this.last = performance.now();
        this.show(`bench: measuring ${this.target}`);
      }
      return;
    }
    // sweep: one full turn, every frame's real interval
    const now = performance.now();
    const cur = ctx.scenes.current?.id;
    if (!here && (cur === undefined || cur === this.target || ctx.scenes.isLoading)) {
      // the scene went away and came back (a restore reloads it): a load and its fades, not frames
      this.away = true;
      this.last = now;
      this.snapshot();
      return;
    }
    if (this.away) {
      this.away = false;
      this.last = now;
      this.snapshot();
      return;
    }
    const ms = now - this.last;
    if (this.n < MAX_SAMPLES) this.buf[this.n++] = ms;
    this.last = now;
    if (ms > this.worst) {
      this.worst = ms;
      this.worstAt = this.t;
      const gl = ctx.renderer.webgl.info;
      this.worstWhy = `${(gl.programs?.length ?? 0) > this.programs ? 'p' : ''}${gl.memory.textures > this.textures ? 't' : ''}${ctx.renderer.internalSize.w !== this.resW ? 'r' : ''}${ctx.renderer.tier !== this.tier ? 'g' : ''}`;
    }
    this.snapshot();
    const info = ctx.renderer.info;
    if (info.drawCalls > this.calls) this.calls = info.drawCalls;
    if (info.triangles > this.tris) this.tris = info.triangles;
    const sh = ctx.renderer.shadowInfo;
    if (sh.drawCalls > this.shCalls) this.shCalls = sh.drawCalls;
    if (sh.triangles > this.shTris) this.shTris = sh.triangles;
    ctx.player.yaw += (Math.PI * 2 * dt) / BENCH_SWEEP;
    ctx.player.pitch = 0;
    this.t += dt;
    // the scene's own story may move on (an opening that ends in a scene change): keep what was measured
    if (this.t >= BENCH_SWEEP || ctx.scenes.current?.id !== this.target) {
      const s = benchStats(this.buf, this.n);
      this.rows.push({ scene: `${this.target ?? '?'}${this.spawn ? ` (${this.spawn})` : ''}`, frames: this.n, ...s, calls: this.calls, tris: this.tris, shadowCalls: this.shCalls, shadowTris: this.shTris, res: `${ctx.renderer.internalSize.w}x${ctx.renderer.internalSize.h}`, gfx: tierName(ctx), worstAt: `${this.worstAt.toFixed(1)}s${this.worstWhy ? ' ' + this.worstWhy : ''}` });
      this.phase = 'load';
    }
  }
}

/** The graphics tier in effect, `(auto)` when AUTO chose it. */
function tierName(ctx: GameContext): string {
  return `${ctx.renderer.tier}${ctx.renderer.tierAuto ? ' (auto)' : ''}`;
}

function gpuName(ctx: GameContext): string {
  const gl = ctx.renderer.webgl.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
}
