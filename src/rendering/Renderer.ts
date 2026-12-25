import * as THREE from 'three';
import { createPostUniforms, developFragment, postFragment, postVertex, TAPE_BLACK } from './postShader';
import { DynamicResolution } from './dynamicResolution';
import { SHADOW_QUALITY, followSunShadows, gateShadowCasters, prepareShadows } from './lighting';
import { ps1Uniforms, setShadowTaps, setSkyLift } from './ps1Material';
import { QUALITY, TierGovernor, loadLearnedTier, parseTierParam, resolveTier, saveLearnedTier, setQuality, tierBelow, type GraphicsSetting, type GraphicsTier } from './quality';

export { TAPE_BLACK };

/** The probe picture's size (probe(): the developed frame for warm-up syncs, tests and the smoke's pixel checks). */
export const PROBE_W = 320;
export const PROBE_H = 240;
/**
 * The picture's shape follows the window between these (width / height): a 4:3 window to a 16:9
 * one is filled edge to edge, a taller or an ultrawide one gets the surround. Every camera's `fov`
 * is vertical, so a wider picture shows more at the sides and nothing of a shot's height is lost.
 */
export const MIN_ASPECT = 4 / 3;
export const MAX_ASPECT = 16 / 9;

/** The view's rect in a window of ww x wh (CSS pixels): as large as fits at an aspect in MIN_ASPECT..MAX_ASPECT, centred. */
export function fitView(ww: number, wh: number): { x: number; y: number; w: number; h: number } {
  let w = ww;
  let h = wh;
  if (ww / wh > MAX_ASPECT + 0.002) w = Math.round(wh * MAX_ASPECT);
  else if (ww / wh < MIN_ASPECT - 0.002) h = Math.round(ww / MIN_ASPECT);
  return { x: Math.floor((ww - w) / 2), y: Math.floor((wh - h) / 2), w, h };
}

/** The bars top and bottom (setBars), each this share of the picture's height: a 16:9 picture is left at about 2.35:1. */
export const BAR_SHARE = 0.12;
/** ...and how much of what they cover the lens gives back by opening a little as they close (0: a plain crop, 1: all of it). */
export const BAR_LENS = 0.5;

/** The three.js layer a figure that breaks out of the bars (setPopOut), and every light, are also on. */
export const POP_LAYER = 7;

/** The display's pixel ratio is used up to this (a 4K laptop panel at 2x would quadruple the pixel cost for little). */
export const MAX_PIXEL_RATIO = 1.5;
/** A software rasteriser (SwiftShader, llvmpipe: no GPU, the headless test runs) draws this many rows, no MSAA, small shadow maps. */
export const SOFTWARE_ROWS = 240;
/** ...and its drawing buffer (the post pass) is at most this many rows. */
export const SOFTWARE_BUFFER_ROWS = 480;
/** Shadow map sizes: a spot or directional light's square map, a point light's cube face. */
/** A software rasteriser redraws its shadow maps every this many frames (every frame on a GPU): their passes are most of its frame. */
export const SOFTWARE_SHADOW_EVERY = 8;
export const SHADOW_MAP = 1024;
export const SHADOW_MAP_POINT = 512;
export const SHADOW_MAP_SOFTWARE = 256;

/**
 * Render pipeline (Phase 8: late-PS2 / early-PS3; the 320x240 PS1 stages are gone), three passes:
 *   scene -> linear HDR target at the display's resolution (the canvas's CSS size x
 *            min(devicePixelRatio, MAX_PIXEL_RATIO, the tier's) x the dynamic render scale; half
 *            float, MSAA by tier), real-time shadows from the scene's key lights
 *   -> develop pass at that same size (ACES tone mapping, sRGB, brightness, grade) -> RGBA8
 *   -> display pass (edge filter on the low tier, suit band, light grain, static, fade) -> canvas.
 * The canvas fills the window from 4:3 to 16:9 (fitView) and the HUD is sized to the same rect.
 *
 * Dynamic resolution (dynamicResolution.ts): the render scale steps down when frames run slow
 * and back up when they hold 60; `?res=<0.25..1>` pins it (screenshots, profiling). A software
 * rasteriser is pinned to SOFTWARE_ROWS rows with no MSAA.
 *
 * Graphics tiers (quality.ts): `setGraphics(setting)` (SETTINGS > GRAPHICS; `?gfx=` pins one)
 * applies a tier's row. Live at once: MSAA, the display pass's variant (both compiled at boot),
 * the pixel ratio, the render scale's floor, how often shadow maps are redrawn, the detail grain.
 * Applied to a scene's graph by `syncGraph` (enterScene, under a load's black; at once when the
 * player changes the setting in a menu): shadow tap count (a recompile), shadow map sizes,
 * texture anisotropy. On AUTO the governor steps a tier down when frames stay slow at the render
 * scale's floor, and remembers it for this GPU.
 *
 * Shadows: lights with `castShadow` (lighting.ts: a light def's `shadow`) are drawn into their
 * maps once a frame, in render(), before the main pass (a scene's extra passes reuse them);
 * `shadowInfo` counts those draws apart from `info` (the view's budget).
 *
 * Context loss: rendering pauses while `contextLost` is true; Game hooks onContextLost /
 * onContextRestored to pause behind a NO SIGNAL card and resume. Nothing is rebuilt by
 * hand: on restore Three re-creates its GL state and re-uploads every geometry, texture,
 * program and render target the next time they are drawn, so the scene simply carries on.
 * If WebGL is unavailable the constructor throws (THREE.WebGLRenderer does); main.ts catches.
 */
export class PS1Renderer {
  readonly webgl: THREE.WebGLRenderer;
  /** The scene target's size in pixels now (changes on resize and with the render scale; mutated in place). */
  readonly internalSize = { w: PROBE_W * 2, h: PROBE_H * 2 };
  readonly target: THREE.WebGLRenderTarget;
  /** Rect of the view inside the window, CSS pixels. */
  readonly viewRect = { x: 0, y: 0, w: 640, h: 480 };
  /** probe()'s 320x240 RGBA8 picture. */
  readonly probeTarget: THREE.WebGLRenderTarget;
  /** True on a software rasteriser (no GPU): fixed low resolution, no MSAA, small shadow maps. */
  readonly software: boolean;
  /**
   * True when the browser has WEBGL_multi_draw (Chrome, Edge, Firefox, Safari 15+): many ranges
   * of one buffer in a single draw call. A scene laid in cells batches them with it
   * (src/scenes/blocks/cellDraw.ts); without it the cells stay plain meshes.
   */
  readonly multiDraw: boolean;
  /** The scene target's type (half float where the GPU renders to it, else bytes): a scene's own HDR pass matches it. */
  readonly targetType: THREE.TextureDataType;
  /** Side of a spot / directional shadow map and of a point light's cube face on this machine. */
  shadowMapSize = SHADOW_MAP;
  shadowMapSizePoint = SHADOW_MAP_POINT;
  /** The lit material's shared uniforms (sky lift, direct / baked gains): for the debug console and probes. */
  readonly materialUniforms = ps1Uniforms;
  private readonly dynRes: DynamicResolution;
  /** The GPU's name (WEBGL_debug_renderer_info; '' when hidden). */
  readonly gpu: string;
  /** The developed picture (RGBA8, the scene target's size): the display pass's input. */
  private readonly devTarget: THREE.WebGLRenderTarget;
  private readonly devScene = new THREE.Scene();
  private postQuad!: THREE.Mesh;
  /** The display pass's two variants: [0] chroma taps (medium, high), [1] edge filter (low). */
  private readonly postMaterials: THREE.ShaderMaterial[] = [];
  /** SETTINGS > GRAPHICS as last given (setGraphics). */
  private graphics: GraphicsSetting = 'auto';
  /** `?gfx=`: the tier is pinned for this page load. */
  private readonly pinnedTier: GraphicsTier | null;
  private readonly governor = new TierGovernor();
  private governorWindows = 0;
  /** Called when AUTO steps a tier down while playing (Game logs it; `?bench` shows the tier per row). */
  onTierStep: ((tier: GraphicsTier) => void) | null = null;
  /** `?res=`: the render scale is pinned (no dynamic steps). */
  private readonly pinnedScale: number | null;
  private lastFrameAt = 0;
  private pixelRatio = 1;
  onResize: ((rect: { x: number; y: number; w: number; h: number }) => void) | null = null;
  /** True between 'webglcontextlost' and 'webglcontextrestored'; render() is a no-op meanwhile. */
  contextLost = false;
  /** Called once when the GL context is lost (GPU reset, driver crash, too many contexts). */
  onContextLost: (() => void) | null = null;
  /** Called once the browser has restored the context and Three has rebuilt its state. */
  onContextRestored: (() => void) | null = null;

  private postScene = new THREE.Scene();
  private postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  /** Post uniforms, plus uExertion (see `exertion`), which this class adds to the post shader itself. */
  private uniforms = createPostUniforms();
  private sceneInfo = { drawCalls: 0, triangles: 0, passes: 1 };
  private shadowStats = { drawCalls: 0, triangles: 0, lights: 0 };
  /** What this frame's passes spent on shadow maps (taken out of `info`). */
  private frameShadow = { drawCalls: 0, triangles: 0 };
  private shadowFrame = 0;
  private shadowEvery = 1;
  /** Extra scene passes counted since beginFrame. */
  private framePasses = 0;
  /** warm()'s one-pixel read-back (a GPU sync point). */
  private warmPixel = new Uint8Array(4);
  /**
   * Drawn after the world into the same target with the depth cleared (ViewArms:
   * Leah's first-person arms and what they hold), so it never clips into the world and
   * still goes through the post pass. Counted in `info`. Null: none.
   */
  overlay: { scene: THREE.Scene; camera: THREE.Camera } | null = null;

  /**
   * The bars (the owner: "black bars on the phone call scene or any scenes like that so it makes it
   * different than regular game play"): play fills the picture; while any owner holds setBars, two
   * bars close in from its top and bottom, like a film's, the lens opening a little with them
   * (BAR_LENS, in fitCamera: every camera alike, so a hand-over between two never jumps). They mean she is held: a cutscene, a call taken at home (scenes.json
   * `framedCalls`), P.1's closet. And one thing comes out over them (setPopOut: "make certain things
   * seem like they pop out of the screen, like the eater jump scare"): the figure's coverage is
   * drawn alone into popTarget (its own materials, POP_LAYER, the scene's lights so no program
   * changes) and the display pass keeps the picture wherever it covers, bars or not.
   * Unreal: two UMG bars, or the post material's; the figure kept by its custom stencil.
   */
  private readonly barOwners = new Set<string>();
  private barK = 0;
  private barRate = 0;
  private popRoot: THREE.Object3D | null = null;
  private readonly popTarget: THREE.WebGLRenderTarget;

  constructor(private canvas: HTMLCanvasElement, graphics: GraphicsSetting = 'auto') {
    this.webgl = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.webgl.setPixelRatio(1); // the drawing buffer's size is set in pixels by resize()
    this.webgl.autoClear = true;
    // info is reset by hand once per frame (beginFrame, before any of the frame's passes) and
    // captured after the scene pass, so the debug overlay, ?bench and the smoke budgets report
    // every scene pass of the frame (a scene's extra passes in beforeRender: a mirror, the
    // peephole's lens) and not the post pass's single triangles.
    this.webgl.info.autoReset = false;
    // Real-time shadows from the scene's key lights. Updated by hand, once a frame (render()): three
    // would redraw every map on each of the frame's passes (a mirror, the arms overlay).
    this.webgl.shadowMap.enabled = true;
    this.webgl.shadowMap.type = THREE.PCFShadowMap;
    this.webgl.shadowMap.autoUpdate = false;
    {
      // count the shadow passes apart from the view's draws (info / shadowInfo)
      const sm = this.webgl.shadowMap;
      const draw = sm.render.bind(sm);
      const stats = this.frameShadow;
      const info = this.webgl.info.render;
      sm.render = (lights: THREE.Light[], scene: THREE.Scene, camera: THREE.Camera): void => {
        const c0 = info.calls;
        const t0 = info.triangles;
        draw(lights, scene, camera);
        if (info.calls !== c0) {
          stats.drawCalls += info.calls - c0;
          stats.triangles += info.triangles - t0;
        }
      };
    }
    // Scene renders in linear space into the target; the post pass encodes for display.
    this.webgl.outputColorSpace = THREE.LinearSRGBColorSpace;

    const gl = this.webgl.getContext();
    const halfFloatOK =
      this.webgl.capabilities.isWebGL2 && !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const gpuName = String((dbg && gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '');
    this.gpu = gpuName;
    this.software = isSoftwareRenderer(gpuName);
    this.multiDraw = this.webgl.capabilities.isWebGL2 && this.webgl.extensions.has('WEBGL_multi_draw');
    this.targetType = halfFloatOK ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const search = typeof location !== 'undefined' ? location.search : '';
    this.pinnedScale = parsePinnedScale(search);
    this.pinnedTier = parseTierParam(search);
    this.graphics = graphics;
    this.dynRes = new DynamicResolution();
    // the tier's row before anything is sized from it (applyTier below does the rest once the targets exist)
    setQuality(this.tierFor(graphics));

    this.target = new THREE.WebGLRenderTarget(this.internalSize.w, this.internalSize.h, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      // the scare library's reflections mask a figure to a pane of glass with the stencil (src/scares/reflectionSlot.ts)
      stencilBuffer: true,
      generateMipmaps: false,
      samples: this.software ? 0 : QUALITY.msaa,
      type: this.targetType,
    });
    this.uniforms.tScene.value = this.target.texture;
    this.devTarget = new THREE.WebGLRenderTarget(this.internalSize.w, this.internalSize.h, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      generateMipmaps: false,
      samples: 0,
      type: THREE.UnsignedByteType,
    });
    this.uniforms.tDev.value = this.devTarget.texture;

    this.popTarget = new THREE.WebGLRenderTarget(16, 16, {
      depthBuffer: true,
      generateMipmaps: false,
      samples: this.software ? 0 : 4,
      type: THREE.UnsignedByteType,
    });
    this.uniforms.tPop.value = this.popTarget.texture;

    this.probeTarget = new THREE.WebGLRenderTarget(PROBE_W, PROBE_H, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
      generateMipmaps: false,
      samples: 0,
      type: THREE.UnsignedByteType,
    });

    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    const pass = (fragmentShader: string, defines: Record<string, string>): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        defines,
        vertexShader: postVertex,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
      });
    const quad = (mat: THREE.Material, scene: THREE.Scene): THREE.Mesh => {
      const q = new THREE.Mesh(tri, mat);
      q.frustumCulled = false;
      scene.add(q);
      return q;
    };
    quad(pass(developFragment, {}), this.devScene);
    this.postMaterials.push(pass(postFragment, { DL_CHROMA: '' }), pass(postFragment, { DL_FXAA: '' }));
    this.postQuad = quad(this.postMaterials[0], this.postScene);
    // every post program linked now, under LOADING: a tier change in play swaps the display pass with no compile
    this.webgl.compile(this.devScene, this.postCamera);
    for (let i = this.postMaterials.length - 1; i >= 0; i--) {
      this.postQuad.material = this.postMaterials[i];
      this.webgl.compile(this.postScene, this.postCamera);
    }

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault(); // lets the browser restore the context
      if (this.contextLost) return;
      this.contextLost = true;
      this.onContextLost?.();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      if (!this.contextLost) return;
      this.contextLost = false;
      this.resize();
      this.onContextRestored?.();
    });

    this.vignetteBase = this.uniforms.uVignette.value;
    this.postDefaults = this.capturePost();

    window.addEventListener('resize', () => this.resize());
    this.applyTier(QUALITY.tier, true);
  }

  // ----- graphics tier (quality.ts) -----
  /** The tier in effect. */
  get tier(): GraphicsTier { return QUALITY.tier; }
  /** True when the tier is AUTO's to change (the setting is AUTO and nothing pins it). */
  get tierAuto(): boolean { return this.graphics === 'auto' && this.pinnedTier === null; }

  private tierFor(setting: GraphicsSetting): GraphicsTier {
    // a software rasteriser has its own pins (rows, no MSAA, small shadow maps): AUTO keeps the full shader features there
    if (this.software && setting === 'auto' && this.pinnedTier === null) return 'high';
    return resolveTier(setting, this.gpu, setting === 'auto' ? loadLearnedTier(this.gpu) : null, this.pinnedTier);
  }

  /**
   * SETTINGS > GRAPHICS changed (or the game starts): apply the tier it means. `auto` chosen by
   * the player (`chosen`) forgets what AUTO learned on this GPU (a fresh guess). `root` (the scene
   * on screen, a menu over it) is synced at once; without it the next enterScene does it.
   */
  setGraphics(setting: GraphicsSetting, root?: THREE.Object3D | null, chosen = false): void {
    if (chosen && setting === 'auto') saveLearnedTier(this.gpu, null);
    this.graphics = setting;
    this.governor.reset();
    this.applyTier(this.tierFor(setting), false);
    if (root) {
      this.syncGraph(root);
      if (this.overlay) this.syncGraph(this.overlay.scene);
    }
  }

  private applyTier(tier: GraphicsTier, first: boolean): void {
    const changed = QUALITY.tier !== tier;
    setQuality(tier);
    const samples = this.software ? 0 : QUALITY.msaa;
    if (this.target.samples !== samples) {
      this.target.samples = samples;
      this.target.dispose(); // three allocates it again, with the new sample count, on its next use
    }
    this.postQuad.material = this.postMaterials[QUALITY.fxaa ? 1 : 0];
    this.shadowEvery = this.software ? SOFTWARE_SHADOW_EVERY : QUALITY.shadowEvery;
    this.shadowMapSize = this.software ? SHADOW_MAP_SOFTWARE : QUALITY.shadowSize;
    this.shadowMapSizePoint = this.software ? SHADOW_MAP_SOFTWARE : QUALITY.shadowPointSize;
    SHADOW_QUALITY.size = this.shadowMapSize;
    SHADOW_QUALITY.pointSize = this.shadowMapSizePoint;
    ps1Uniforms.uDetail.value = QUALITY.detail ? 1 : 0;
    if (first || changed) this.dynRes.configure(QUALITY.scaleMin, QUALITY.scaleStart);
    this.governorWindows = this.dynRes.windows;
    this.resize();
  }

  /**
   * The tier's shader-level state on a scene graph: every lit material's shadow tap count (a
   * recompile when it changes), every world texture's anisotropy, every casting light's map size.
   * Under a load's black (enterScene) or a menu, never in play. Cheap when nothing changed.
   */
  syncGraph(root: THREE.Object3D): void {
    const taps = QUALITY.shadowTaps;
    const aniso = QUALITY.anisotropy;
    const size = this.shadowMapSize;
    const point = this.shadowMapSizePoint;
    const mat = (m: THREE.Material): void => {
      setShadowTaps(m, taps);
      const map = (m as THREE.MeshLambertMaterial).map;
      if (map && map.anisotropy > 1 && map.anisotropy !== aniso) {
        map.anisotropy = aniso;
        map.needsUpdate = true;
      }
    };
    root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (m) {
        if (Array.isArray(m)) for (let i = 0; i < m.length; i++) mat(m[i]);
        else mat(m);
      }
      const l = o as THREE.PointLight;
      if (l.isLight && l.castShadow && l.shadow) {
        const want = l.isPointLight ? point : size;
        if (l.shadow.mapSize.x !== want) {
          l.shadow.mapSize.set(want, want);
          const map = l.shadow.map;
          if (map) {
            map.depthTexture?.dispose();
            map.dispose();
            l.shadow.map = null;
          }
          l.shadow.needsUpdate = true;
        }
      }
    });
  }

  /** AUTO's governor, once per dynamic-resolution window: a tier down when frames stay slow at the scale's floor. */
  private govern(): void {
    if (this.dynRes.windows === this.governorWindows) return;
    this.governorWindows = this.dynRes.windows;
    if (!this.tierAuto || !this.governor.window(this.dynRes.lastSlow, this.dynRes.atFloor)) return;
    const next = tierBelow(QUALITY.tier);
    if (!next) return;
    saveLearnedTier(this.gpu, next);
    this.applyTier(next, false);
    this.onTierStep?.(next);
  }

  // ----- post parameters (later phases animate these) -----
  get strength(): number { return this.uniforms.uStrength.value; }
  set strength(v: number) { this.uniforms.uStrength.value = v; }
  get brightness(): number { return this.uniforms.uBrightness.value; }
  set brightness(v: number) { this.uniforms.uBrightness.value = v; }
  /** REDUCE FLASHING (player setting, only Game writes it): the tape's one-frame dropouts stop. */
  get calm(): boolean { return this.uniforms.uCalm.value > 0.5; }
  set calm(v: boolean) { this.uniforms.uCalm.value = v ? 1 : 0; }
  /** Total suit static on screen: the base value plus every owner's share (see setStatic). */
  get staticAmount(): number { return this.uniforms.uStatic.value; }
  /** Sets the base share (cutscene "post" tracks use this); owner shares stay. */
  set staticAmount(v: number) { this.setStatic('base', v); }
  private staticShares = new SummedShares();
  /**
   * Each source of screen static (a nearby suited figure, the suit overlay,
   * a cutscene) owns its share; the uniform is their sum, clamped to 0..1.
   * Set 0 to release a share. Allocates only the first time an owner appears.
   * Every share is released when a scene exits (SceneManager.resetSceneState
   * calls renderer.resetPost(), which calls clearStatic()), so a scene never
   * leaves static behind in the next one.
   */
  setStatic(owner: string, amount: number): void {
    this.uniforms.uStatic.value = this.staticShares.set(owner, amount) * this.staticCutK;
  }
  private staticCutK = 1;
  /**
   * Every share of screen static at once x `k` (1 normal, 0 none): the scare library's static
   * cut-out. Shares keep their values; resetPost puts it back to 1.
   */
  setStaticCut(k: number): void {
    this.staticCutK = k < 0 ? 0 : k > 1 ? 1 : k;
    this.uniforms.uStatic.value = this.staticShares.total * this.staticCutK;
  }
  /** One owner's share (0 if it has none). */
  staticShare(owner: string): number {
    return this.staticShares.get(owner);
  }
  /** Release every share (scene exit). */
  clearStatic(): void {
    this.staticShares.clear();
    this.uniforms.uStatic.value = 0;
  }
  /**
   * Leah's suit screen at the bottom of her view (SuitOverlay drives it every frame; postShader
   * suitBand draws it over the developed picture): `view` how far the box is in view (0 = off,
   * nothing drawn), `power` the tube's power-on 0..1, `level` the static's brightness, `threat`
   * an eater's nearness 0..1, `look` the camera pitch -1 up .. +1 down, `flick` a flicker's
   * jolt 0..1, `time` the suit's clock (s, game time). Cleared by resetPost (scene exit).
   */
  setSuit(view: number, power: number, level: number, threat: number, look: number, flick: number, time: number): void {
    const u = this.uniforms;
    u.uSuit.value = view;
    u.uSuitPower.value = power;
    u.uSuitLevel.value = level;
    u.uSuitThreat.value = threat;
    u.uSuitLook.value = look;
    u.uSuitFlick.value = flick;
    u.uSuitTime.value = time;
  }
  /** How far the suit screen is in view now (0 = off; see setSuit). */
  get suitView(): number { return this.uniforms.uSuit.value; }
  /** The suit screen's static brightness now (see setSuit). */
  get suitLevel(): number { return this.uniforms.uSuitLevel.value * this.uniforms.uSuitPower.value; }
  get desaturate(): number { return this.uniforms.uDesaturate.value; }
  set desaturate(v: number) { this.uniforms.uDesaturate.value = v; }
  get fade(): number { return this.uniforms.uFade.value; }
  set fade(v: number) { this.uniforms.uFade.value = v; }
  get fadeColor(): THREE.Color { return this.uniforms.uFadeColor.value; }
  /** Fade colour as CSS hex. Game's Fade (ctx.fade) drives fade and colour: use that, not these. */
  setFadeColor(hex: string): void { this.uniforms.uFadeColor.value.set(hex); }
  get scanlines(): number { return this.uniforms.uScanlines.value; }
  set scanlines(v: number) { this.uniforms.uScanlines.value = v; }
  /** Extra VHS damage (tracking, jitter, dropouts) on top of strength: 0 none, 1 chewed tape. */
  get tapeDamage(): number { return this.uniforms.uTapeDamage.value; }
  set tapeDamage(v: number) { this.uniforms.uTapeDamage.value = v; }
  /** CRT edge darkening, 0..1: the scene's own value (cutscene posts, scene code); owner shares (setVignetteShare) add to it. */
  get vignette(): number { return this.vignetteBase; }
  set vignette(v: number) {
    this.vignetteBase = v;
    this.uniforms.uVignette.value = v + this.vignetteShares.total;
  }
  private vignetteBase = 0;
  private vignetteShares = new SummedShares();
  /**
   * An owner's added share of the vignette (the stealth system's suspicion pulse), summed over the
   * scene's own value; 0 releases it. Every share is released by resetPost (scene exit).
   */
  setVignetteShare(owner: string, amount: number): void {
    this.uniforms.uVignette.value = this.vignetteBase + this.vignetteShares.set(owner, amount);
  }
  /** The vignette as drawn now (the scene's value plus every share). */
  get vignetteShown(): number { return this.uniforms.uVignette.value; }
  /**
   * Exertion darkening, 0..1 (fraction of light taken away, more at the edges
   * than the centre). PlayerController drives it from breath intensity (0-15 %).
   * Independent of PS1 strength, vignette and camera-motion settings, so it is
   * a stamina cue that survives every accessibility option.
   */
  get exertion(): number { return this.uniforms.uExertion.value; }
  set exertion(v: number) { this.uniforms.uExertion.value = Math.min(1, Math.max(0, v)); }
  /** Horizontal VHS colour smear, 0..1. */
  get chromaBleed(): number { return this.uniforms.uChromaBleed.value; }
  set chromaBleed(v: number) { this.uniforms.uChromaBleed.value = v; }
  /** Colour grade amount (cold shadows, drained mids), 0..1. Independent of strength. */
  get grade(): number { return this.uniforms.uGrade.value; }
  set grade(v: number) { this.uniforms.uGrade.value = v; }
  /** Colour the shadows lean toward; mutate in place (e.g. renderer.shadowTint.set(...)). */
  get shadowTint(): THREE.Color { return this.uniforms.uShadowTint.value; }
  /** Exposure ahead of the tone mapper (postShader EXPOSURE at rest). */
  get exposure(): number { return this.uniforms.uExposure.value; }
  set exposure(v: number) { this.uniforms.uExposure.value = v; }
  /** The share of the display's pixels drawn now (dynamic resolution, or `?res=`). */
  get renderScale(): number { return this.scaleNow(); }

  /** Post parameters as the renderer was built (resetPost puts them back). */
  private readonly postDefaults: PostState;

  private capturePost(): PostState {
    return {
      desaturate: this.desaturate,
      scanlines: this.scanlines,
      tapeDamage: this.tapeDamage,
      vignette: this.vignette,
      chromaBleed: this.chromaBleed,
      grade: this.grade,
      shadowTint: this.shadowTint.getHex(),
      exposure: this.exposure,
    };
  }

  /**
   * Every scene-animated post parameter back to its default: static (all
   * shares), desaturate, scanlines, tape damage, vignette, chroma bleed,
   * grade, shadow tint, exposure and exertion. SceneManager calls it
   * between scenes (resetSceneState), so a cutscene's grey-out or a scene's
   * tape damage never leaks into the next scene. Not touched: strength and
   * brightness (player settings: only Game writes them) and the fade
   * (ctx.fade owns it).
   */
  resetPost(): void {
    const d = this.postDefaults;
    this.clearStatic();
    this.desaturate = d.desaturate;
    this.scanlines = d.scanlines;
    this.tapeDamage = d.tapeDamage;
    this.vignetteShares.clear();
    this.vignette = d.vignette;
    this.chromaBleed = d.chromaBleed;
    this.grade = d.grade;
    this.shadowTint.setHex(d.shadowTint);
    this.exposure = d.exposure;
    this.exertion = 0;
    this.setSuit(0, 0, 0, 0, 0, 0, 0);
    this.setStaticCut(1);
    this.setPopOut(null);
    this.barOwners.clear();
    this.barK = 0;
    this.applyBars();
  }

  /**
   * Close the picture with bars at its top and bottom while `owner` holds them (`seconds` to close, or
   * to open once nobody does; 0 = on the cut). Shared by owners, cleared by resetPost. No-op when unchanged.
   */
  setBars(owner: string, on: boolean, seconds = 1): void {
    if (this.barOwners.has(owner) === on) return;
    const was = this.barOwners.size > 0;
    if (on) this.barOwners.add(owner);
    else this.barOwners.delete(owner);
    const now = this.barOwners.size > 0;
    if (was === now) {
      // a hard cut into a shot while they are still closing: shut at once
      if (on && seconds <= 0) this.barK = 1;
    } else if (seconds <= 0) this.barK = now ? 1 : 0;
    else this.barRate = 1 / seconds;
    this.applyBars();
  }

  /** How far the bars are in, 0 (none) .. 1 (BAR_SHARE each). */
  get bars(): number {
    return this.barK;
  }

  /** The bars' travel, on game time (Game, every unpaused frame). */
  stepBars(dt: number): void {
    const to = this.barOwners.size > 0 ? 1 : 0;
    if (this.barK === to) return;
    this.barK = to > this.barK ? Math.min(1, this.barK + dt * this.barRate) : Math.max(0, this.barK - dt * this.barRate);
    this.applyBars();
  }

  private applyBars(): void {
    this.uniforms.uBars.value = BAR_SHARE * THREE.MathUtils.smootherstep(this.barK, 0, 1);
  }

  /**
   * Let `root` (a figure in the scene, in front of everything) out over the bars; null puts it back
   * behind them. Call it when that changes, not per frame. Cleared by resetPost. Costs one more
   * draw of the figure, only while one is set and the bars are in.
   */
  setPopOut(root: THREE.Object3D | null): void {
    if (root === this.popRoot) return;
    if (this.popRoot) this.popRoot.traverse(popLayerOff);
    this.popRoot = root;
    this.uniforms.uPop.value = 0;
    if (!root) return;
    root.traverse(popLayerOn);
    let top = root;
    while (top.parent) top = top.parent;
    top.traverse(popLightOn);
  }

  /** True while a figure is drawn out over the bars. */
  get poppedOut(): boolean {
    return this.uniforms.uPop.value > 0;
  }

  /** The figure alone, its coverage in alpha, through the picture's own camera. */
  private drawPopOut(scene: THREE.Scene, camera: THREE.Camera): void {
    const on = !!this.popRoot && this.popRoot.visible && this.uniforms.uBars.value > 0;
    this.uniforms.uPop.value = on ? 1 : 0;
    if (!on) return;
    const gl = this.webgl;
    const bg = scene.background;
    const alpha = gl.getClearAlpha();
    const mask = camera.layers.mask;
    scene.background = null;
    camera.layers.set(POP_LAYER);
    gl.setClearAlpha(0);
    gl.setRenderTarget(this.popTarget);
    gl.render(scene, camera);
    gl.setClearAlpha(alpha);
    camera.layers.mask = mask;
    scene.background = bg;
    this.framePasses++;
  }

  resize(): void {
    const ww = window.innerWidth;
    const wh = window.innerHeight;
    const { x, y, w, h } = fitView(ww, wh);
    Object.assign(this.viewRect, { x, y, w, h });
    this.uniforms.uAspect.value = w / h;
    // the tape's virtual grid keeps its cells' shape at any width
    this.uniforms.uRes.value.x = Math.round((this.uniforms.uRes.value.y * w) / h);
    this.applyBars();
    this.pixelRatio = Math.min(Math.max(window.devicePixelRatio || 1, 1), MAX_PIXEL_RATIO, QUALITY.pixelRatio);
    // a software rasteriser pays for every pixel of the post pass too: a small drawing buffer, scaled up by the page
    if (this.software && this.pinnedScale === null) this.pixelRatio = Math.min(this.pixelRatio, SOFTWARE_BUFFER_ROWS / Math.max(1, h));
    const bw = Math.max(1, Math.round(w * this.pixelRatio));
    const bh = Math.max(1, Math.round(h * this.pixelRatio));
    this.webgl.setSize(bw, bh, false);
    Object.assign(this.canvas.style, { position: 'absolute', left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    // film grain: one cell per display pixel up to ~1200 rows, coarser on denser screens
    this.uniforms.uGrainPx.value = Math.max(1, Math.round(bh / 1000));
    this.sizeTarget();
    // the figure's coverage, at half the picture's size: allocated now, never on the scare's frame
    this.popTarget.setSize(Math.max(16, bw >> 1), Math.max(12, bh >> 1));
    this.webgl.initRenderTarget(this.popTarget);
    this.onResize?.(this.viewRect);
  }

  /** The picture's width / height now. */
  get aspect(): number {
    return this.viewRect.w / this.viewRect.h;
  }

  /** Give a camera about to draw the frame the picture's shape and the bars' lens (a no-op when it has them; Game calls it every frame). */
  fitCamera(cam: THREE.Camera): void {
    const c = cam as THREE.PerspectiveCamera;
    if (!c.isPerspectiveCamera) return;
    const zoom = 1 - 2 * BAR_LENS * this.uniforms.uBars.value;
    if (Math.abs(c.aspect - this.aspect) < 1e-4 && Math.abs(c.zoom - zoom) < 1e-5) return;
    c.aspect = this.aspect;
    c.zoom = zoom;
    c.updateProjectionMatrix();
  }

  /** The render scale in effect: `?res=`, a software rasteriser's fixed rows, or the dynamic scale. */
  private scaleNow(): number {
    if (this.pinnedScale !== null) return this.pinnedScale;
    if (this.software) return Math.min(1, SOFTWARE_ROWS / Math.max(1, this.viewRect.h * this.pixelRatio));
    return this.dynRes.scale;
  }

  /** Size the scene target to the drawing buffer x the render scale (a no-op when unchanged). */
  private sizeTarget(): void {
    const k = this.scaleNow();
    const tw = Math.max(16, Math.round(this.viewRect.w * this.pixelRatio * k));
    const th = Math.max(12, Math.round(this.viewRect.h * this.pixelRatio * k));
    if (tw === this.internalSize.w && th === this.internalSize.h && this.target.width === tw) return;
    this.internalSize.w = tw;
    this.internalSize.h = th;
    this.target.setSize(tw, th);
    this.devTarget.setSize(tw, th);
    this.uniforms.uDevTexel.value.set(1 / tw, 1 / th);
  }

  /**
   * A scene has entered (SceneManager, under the load's black, before warm()): its sky lift from
   * its environment's ambient (ps1Material setSkyLift: the fill every lit surface gets) and the
   * shadow flags of everything in its graph (lighting.ts prepareShadows).
   */
  enterScene(root: THREE.Object3D, env: { ambient: { color: string; intensity: number } } | null): void {
    this.liftAmbient = env ? env.ambient : null;
    setSkyLift(this.liftAmbient);
    this.syncGraph(root);
    if (this.overlay) this.syncGraph(this.overlay.scene);
    prepareShadows(root);
  }

  /**
   * Keep only `k` (0..1) of the scene's sky lift, its floor included (ps1Material setSkyLift): a
   * scene that shuts the eye in the dark calls it as the dark begins (P.1's hold in the closet,
   * with its ambient). A scene's own state: the next scene's enterScene starts from the whole
   * lift again. Not per frame.
   */
  setLiftScale(k: number): void {
    setSkyLift(this.liftAmbient, Math.min(1, Math.max(0, k)));
  }

  /**
   * Start a frame's count (Game calls it before the scene's beforeRender): every pass drawn from
   * here to the end of render() (a planar mirror, a scene capture, the scene, the arms) sums into
   * `info`, the frame's total that the budget (< 150 calls, < 50k triangles) is held to.
   */
  beginFrame(): void {
    this.webgl.info.reset();
    this.framePasses = 0;
    this.frameShadow.drawCalls = 0;
    this.frameShadow.triangles = 0;
  }

  /** A scene's extra pass drawn this frame (beforeRender: a mirror, a capture), counted in `info.passes`. */
  countPass(): void {
    this.framePasses++;
  }

  render(scene: THREE.Scene, camera: THREE.Camera, timeSec: number): void {
    if (this.contextLost) return;
    this.uniforms.uTime.value = timeSec;
    // dynamic resolution: the real time between drawn frames (a pinned or software scale never steps)
    const now = performance.now();
    if (this.lastFrameAt > 0 && this.pinnedScale === null && !this.software) {
      if (this.dynRes.frame(now - this.lastFrameAt)) this.sizeTarget();
      this.govern();
    }
    this.lastFrameAt = now;
    const info = this.webgl.info;
    this.webgl.setRenderTarget(this.target);
    // the frame's shadow maps: drawn here, once (three clears the flag when it has drawn them)
    followSunShadows(scene, camera);
    const lit = gateShadowCasters(scene);
    const shadows = this.shadowFrame++ % this.shadowEvery === 0;
    this.webgl.shadowMap.needsUpdate = shadows;
    this.webgl.render(scene, camera);
    this.webgl.shadowMap.needsUpdate = false;
    if (shadows) {
      // shadowInfo: the last frame that drew the maps
      this.shadowStats.drawCalls = this.frameShadow.drawCalls;
      this.shadowStats.triangles = this.frameShadow.triangles;
      this.shadowStats.lights = lit;
    }
    const ov = this.overlay;
    if (ov) {
      this.webgl.autoClear = false;
      this.webgl.clearDepth();
      this.webgl.render(ov.scene, ov.camera);
      this.webgl.autoClear = true;
    }
    if (this.popRoot) this.drawPopOut(scene, camera);
    this.sceneInfo.drawCalls = info.render.calls - this.frameShadow.drawCalls;
    this.sceneInfo.triangles = info.render.triangles - this.frameShadow.triangles;
    this.sceneInfo.passes = 1 + this.framePasses;
    this.develop();
    this.webgl.setRenderTarget(null);
    this.webgl.render(this.postScene, this.postCamera);
  }

  /** The develop pass: the HDR scene target to the RGBA8 developed picture, at the same size. */
  private develop(): void {
    this.webgl.setRenderTarget(this.devTarget);
    this.webgl.render(this.devScene, this.postCamera);
  }

  /**
   * The developed picture of the last frame drawn (tone-mapped, graded, the suit band; no grain,
   * tape, static, vignette or fade), resampled to PROBE_W x PROBE_H RGBA8: read it with
   * `webgl.readRenderTargetPixels(renderer.probe(), ...)`. For warm-up syncs, tests and the
   * smoke's pixel checks (the scene target itself is half float and multisampled). Not per frame.
   */
  probe(): THREE.WebGLRenderTarget {
    if (this.contextLost) return this.probeTarget;
    const gl = this.webgl;
    const was = gl.getRenderTarget();
    // the scene target may be newer than the developed picture (warm() draws into it, then probes)
    this.develop();
    this.uniforms.uProbe.value = 1;
    gl.setRenderTarget(this.probeTarget);
    gl.render(this.postScene, this.postCamera);
    this.uniforms.uProbe.value = 0;
    gl.setRenderTarget(was);
    return this.probeTarget;
  }

  /**
   * Make a freshly entered scene's first visible frames cheap: SceneManager calls this while
   * the screen is fully black, before the fade-in starts (260-800 ms frames
   * landed at fade 0.97-0.3 after every load, all of it GL work: shader programs linked and
   * textures and buffers uploaded on first draw).
   *  1. compile(): every material in the graph gets its program for the scene's current lights
   *     and fog.
   *  2. initTexture(): every texture a material or shader uniform holds is uploaded now, so
   *     a texture first seen when the camera turns (or a hidden prop shown later) costs nothing.
   *  3. One scene pass into the scene target with frustum culling off (shadow maps drawn too): programs are used
   *     (link status checked), vertex buffers and skeleton textures uploaded. Objects hidden at
   *     load (an actor revealed on a cut) are shown for this pass and hidden again (three's
   *     compile() and render() walk only visible objects; revealHidden keeps lights that are off
   *     off, so the light set compiled is the real one; a light count that changes later still
   *     compiles then). The canvas is not touched: the frame on screen stays black.
   *  4. The probe pass and a one-pixel read-back: the GPU work is finished here, not queued
   *     behind the first fade-in frame (measured: without it the hitch only moved one frame on).
   *     The "GL Driver Message ... GPU stall due to ReadPixels" lines headless Chrome prints
   *     Are not this read-back: under SwiftShader the compositor reads every WebGL
   *     frame back, and a bare page that only clears a canvas prints the same four lines
   *     (Chrome's per-process cap); with this read-back replaced by gl.finish() or by no sync
   *     at all, the game still printed exactly four. A real GPU composites without it.
   * Synchronous and bounded by the scene's own size (budget: < 150 draws, < 50k triangles).
   * Returns the milliseconds spent (logged by SceneManager in dev).
   * Unreal: PSO precaching / shader warm-up during the level's loading screen.
   */
  warm(scene: THREE.Object3D, camera: THREE.Camera): number {
    if (this.contextLost) return 0;
    const t0 = performance.now();
    const gl = this.webgl;
    const textures = new Set<THREE.Texture>();
    const unculled: THREE.Object3D[] = [];
    // three's compile() and render() both walk only visible objects: anything hidden at load
    // (an actor revealed on a cut, a prop shown later) would link its program in full view
    const revealed = revealHidden(scene);
    scene.traverse((o) => {
      if (o.frustumCulled) {
        o.frustumCulled = false;
        unculled.push(o);
      }
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!m) return;
      if (Array.isArray(m)) for (let i = 0; i < m.length; i++) collectTextures(m[i], textures);
      else collectTextures(m, textures);
    });
    const bg = (scene as THREE.Scene).background as THREE.Texture | null | undefined;
    if (bg && bg.isTexture) textures.add(bg);
    try {
      scene.updateMatrixWorld(true);
      gl.compile(scene, camera);
      for (const t of textures) if (hasImage(t)) gl.initTexture(t);
      gl.setRenderTarget(this.target);
      gl.shadowMap.needsUpdate = true;
      gl.render(scene, camera);
      gl.shadowMap.needsUpdate = false;
      // through the probe pass, then read one pixel back: a sync point, so the GPU process has
      // really finished (SwiftShader and ANGLE compile and upload lazily, off the main thread)
      // before the fade-in's first frame is drawn
      gl.readRenderTargetPixels(this.probe(), 0, 0, 1, 1, this.warmPixel);
    } finally {
      for (let i = 0; i < unculled.length; i++) unculled[i].frustumCulled = true;
      restoreHidden(revealed);
      gl.setRenderTarget(null);
    }
    return performance.now() - t0;
  }

  /**
   * Allocate a scene's own render targets (an extra pass: 1.3's door mirror, 1.7's peephole lens)
   * under the load's black: their colour texture and depth buffer are made on the GPU now
   * (WebGLRenderer.initRenderTarget), not on the first frame that draws into them. Unreal: a
   * SceneCapture's render target created with the level, not on first capture.
   */
  warmTargets(targets: readonly THREE.WebGLRenderTarget[]): void {
    if (this.contextLost) return;
    const gl = this.webgl;
    for (let i = 0; i < targets.length; i++) gl.initRenderTarget(targets[i]);
  }

  /**
   * Upload textures a scene made after its load (a CanvasTexture built when a beat starts,
   * a texture swapped onto a material later) before they are first drawn. Scenes that build
   * such textures call it once they exist (BaseScene.warmTextures); it is a no-op for
   * textures already on the GPU (three keeps its own record). Returns the count uploaded.
   */
  warmTextures(textures: readonly THREE.Texture[]): number {
    if (this.contextLost) return 0;
    let n = 0;
    for (let i = 0; i < textures.length; i++) {
      const t = textures[i];
      if (t && hasImage(t)) {
        this.webgl.initTexture(t);
        n++;
      }
    }
    return n;
  }

  /**
   * warm() for the overlay pass (ViewArms): `models` (fresh clones of the first-person arms
   * the scene lists) are added to the overlay scene `into` for one pass, with the world's
   * fog, so their programs are linked for the overlay's own light set (its fixed ambient /
   * hemisphere / sun / 3 points / 1 spot) and their textures, vertex buffers and bone
   * textures uploaded under black; the first reach after the fade-in costs nothing. Drawn
   * into the scene target with the depth cleared, like render(); a one-pixel read-back
   * syncs it. The models are taken out again (the caller frees their skeletons).
   * Unreal: part of the same PSO precache (the arms' first-person material permutations).
   */
  warmOverlay(models: readonly THREE.Object3D[], into: THREE.Scene, fog: THREE.Scene['fog'], camera: THREE.Camera): number {
    if (this.contextLost || models.length === 0) return 0;
    const t0 = performance.now();
    const gl = this.webgl;
    const fogWas = into.fog;
    const textures = new Set<THREE.Texture>();
    into.fog = fog;
    for (let i = 0; i < models.length; i++) {
      this.syncGraph(models[i]);
      into.add(models[i]);
      models[i].traverse((o) => {
        o.frustumCulled = false;
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (!m) return;
        if (Array.isArray(m)) for (let j = 0; j < m.length; j++) collectTextures(m[j], textures);
        else collectTextures(m, textures);
      });
    }
    try {
      into.updateMatrixWorld(true);
      gl.compile(into, camera);
      for (const t of textures) if (hasImage(t)) gl.initTexture(t);
      gl.setRenderTarget(this.target);
      gl.autoClear = false;
      gl.clearDepth();
      gl.render(into, camera);
      // the sync point reads the RGBA8 probe, like warm(): the scene target may be
      // half-float, which a Uint8Array read-back refuses (INVALID_OPERATION, no sync at all)
      gl.readRenderTargetPixels(this.probe(), 0, 0, 1, 1, this.warmPixel);
    } finally {
      gl.autoClear = true;
      for (let i = 0; i < models.length; i++) into.remove(models[i]);
      into.fog = fogWas;
      gl.setRenderTarget(null);
    }
    return performance.now() - t0;
  }

  /**
   * The other half of the overlay warm-up: every mesh under `roots` (the scene's held props, or
   * the whole world scene: GameScene.heldProps) drawn once in the overlay pass `into` (its
   * fixed light set, the world's fog `fog`, the depth cleared, like
   * render()), so a prop a scene hands to Leah's arms (P.1's TV, 1.1's suit, 1.2's screen:
   * ViewArms.attach reparents it into the overlay with its own materials) neither links a
   * program nor builds a pipeline when it reaches her hands (156-466 ms on those
   * beats). Hidden objects are covered too (a prop may wait hidden until it is taken). Each mesh is stood in for by a throwaway proxy in `into` sharing its
   * geometry, material(s), skeleton or instance buffers and its world matrix (the world graph is
   * never touched), one per material + vertex layout + kind; drawn into the scene target, then
   * a one-pixel read-back syncs it, like warm(). Only programs that differ from the world's cost
   * anything (three caches them by key). Returns the milliseconds spent.
   * Unreal: the first-person primitive permutations in the PSO precache.
   */
  warmHeld(roots: readonly THREE.Object3D[], into: THREE.Scene, fog: THREE.Scene['fog'], camera: THREE.Camera): number {
    if (this.contextLost) return 0;
    const t0 = performance.now();
    const gl = this.webgl;
    const fogWas = into.fog;
    const proxies: THREE.Object3D[] = [];
    const seen = new Set<string>();
    const visit = (o: THREE.Object3D): void => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material || (o as THREE.BatchedMesh).isBatchedMesh) return;
      const geo = mesh.geometry;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const skinned = (o as THREE.SkinnedMesh).isSkinnedMesh;
      const inst = o as THREE.InstancedMesh;
      let key = (skinned ? 's' : inst.isInstancedMesh ? (inst.instanceColor ? 'ic' : 'i') : 'm') + (geo.index ? 'x' : '-');
      for (const k in geo.attributes) key += ',' + k + geo.attributes[k].itemSize;
      if (geo.morphAttributes.position || geo.morphAttributes.normal) key += ',morph' + o.uuid;
      for (let i = 0; i < mats.length; i++) key += '|' + mats[i].uuid;
      if (seen.has(key)) return;
      seen.add(key);
      let p: THREE.Mesh;
      if (skinned) {
        const sk = o as THREE.SkinnedMesh;
        const ps = new THREE.SkinnedMesh(geo, mesh.material);
        ps.bindMode = sk.bindMode;
        ps.bind(sk.skeleton, sk.bindMatrix);
        p = ps;
      } else if (inst.isInstancedMesh) {
        const pi = new THREE.InstancedMesh(geo, mesh.material, inst.count);
        pi.instanceMatrix = inst.instanceMatrix;
        pi.instanceColor = inst.instanceColor;
        p = pi;
      } else p = new THREE.Mesh(geo, mesh.material);
      if (mesh.morphTargetInfluences) p.morphTargetInfluences = mesh.morphTargetInfluences;
      p.frustumCulled = false;
      p.matrixAutoUpdate = false;
      p.matrix.copy(o.matrixWorld);
      proxies.push(p);
    };
    for (let i = 0; i < roots.length; i++) {
      roots[i].updateWorldMatrix(true, true);
      roots[i].traverse(visit);
    }
    if (!proxies.length) return 0;
    into.fog = fog;
    for (let i = 0; i < proxies.length; i++) into.add(proxies[i]);
    try {
      into.updateMatrixWorld(true);
      gl.compile(into, camera);
      gl.setRenderTarget(this.target);
      gl.autoClear = false;
      gl.clearDepth();
      gl.render(into, camera);
      gl.readRenderTargetPixels(this.probe(), 0, 0, 1, 1, this.warmPixel);
    } finally {
      gl.autoClear = true;
      for (let i = 0; i < proxies.length; i++) into.remove(proxies[i]);
      into.fog = fogWas;
      gl.setRenderTarget(null);
    }
    return performance.now() - t0;
  }

  /**
   * Draw calls and triangles of the last frame's scene passes, summed (the main pass, the arms
   * overlay and any extra pass a scene drew in beforeRender since beginFrame; post pass excluded),
   * and how many scene passes that was.
   */
  get info(): { readonly drawCalls: number; readonly triangles: number; readonly passes: number } {
    return this.sceneInfo;
  }

  /**
   * Draw calls and triangles the last frame spent on shadow maps (every casting light's passes: one
   * for a spot or directional light, six for a point light), and how many lights cast. Counted apart
   * from `info`: the view's budget is what the eye's passes draw, the shadow budget what the lights'
   * do (BUDGET_SHADOW_CALLS / BUDGET_SHADOW_TRIS, core/Debug.ts).
   */
  /** The ambient the current scene's sky lift was made from (enterScene), for setLiftScale. */
  private liftAmbient: { color: string; intensity: number } | null = null;

  get shadowInfo(): { readonly drawCalls: number; readonly triangles: number; readonly lights: number } {
    return this.shadowStats;
  }
}

/** True for a software rasteriser's renderer string (SwiftShader, llvmpipe, Microsoft Basic Render). Pure; unit-tested. */
export function isSoftwareRenderer(name: string): boolean {
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}

/** `?res=<scale>`: a pinned render scale 0.25..1 (null when absent or not a number). Pure; unit-tested. */
export function parsePinnedScale(search: string): number | null {
  const m = /[?&]res=([0-9.]+)/.exec(search);
  if (!m) return null;
  const v = Number(m[1]);
  if (!Number.isFinite(v) || v <= 0) return null;
  return Math.min(1, Math.max(0.25, v));
}

/** Every texture a material holds: its maps, and any texture in a shader material's uniforms. */
/**
 * Make every hidden object of `root` visible for a warm-up pass and return what was changed
 * (restoreHidden puts it back). Lights stay as they were in effect: a light that is off now
 * (hidden itself or under a hidden group) is kept off, so the programs compiled are the ones
 * the scene's real light set will use. Collision hulls (`UCX_`) are never drawn and stay hidden.
 */
export function revealHidden(root: THREE.Object3D): THREE.Object3D[] {
  const changed: THREE.Object3D[] = [];
  const offLights: THREE.Object3D[] = [];
  const walk = (o: THREE.Object3D, shown: boolean): void => {
    if (o.name.startsWith('UCX_')) return;
    const visible = shown && o.visible;
    if ((o as THREE.Light).isLight) {
      if (!visible) offLights.push(o);
      return;
    }
    if (!o.visible) {
      o.visible = true;
      changed.push(o);
    }
    const kids = o.children;
    for (let i = 0; i < kids.length; i++) walk(kids[i], visible);
  };
  walk(root, root.visible);
  // a light under a hidden group would come on with it: hold it off for the pass
  for (let i = 0; i < offLights.length; i++) {
    const l = offLights[i];
    if (l.visible) {
      l.visible = false;
      changed.push(l);
      l.userData.__warmWasVisible = true;
    }
  }
  return changed;
}

/** Undo revealHidden. */
export function restoreHidden(changed: readonly THREE.Object3D[]): void {
  for (let i = 0; i < changed.length; i++) {
    const o = changed[i];
    if (o.userData.__warmWasVisible) {
      delete o.userData.__warmWasVisible;
      o.visible = true;
    } else o.visible = false;
  }
}

function collectTextures(mat: THREE.Material, out: Set<THREE.Texture>): void {
  const rec = mat as unknown as Record<string, unknown>;
  for (const k in rec) {
    const v = rec[k];
    if (v && (v as THREE.Texture).isTexture) out.add(v as THREE.Texture);
  }
  const uniforms = (mat as THREE.ShaderMaterial).uniforms;
  if (uniforms)
    for (const k in uniforms) {
      const v = uniforms[k]?.value;
      if (v && (v as THREE.Texture).isTexture) out.add(v as THREE.Texture);
    }
}

/** A texture with something to upload (an image still loading, or a render target's texture, is skipped). */
function hasImage(t: THREE.Texture): boolean {
  if ((t as THREE.Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture) return false;
  const img = t.image as { width?: number; data?: unknown } | undefined;
  return !!img && ((img.width ?? 0) > 0 || !!img.data);
}

/** Scene-animated post parameters (see resetPost). */
interface PostState {
  desaturate: number;
  scanlines: number;
  tapeDamage: number;
  vignette: number;
  chromaBleed: number;
  grade: number;
  shadowTint: number;
  exposure: number;
}

/**
 * Named non-negative shares summed into one 0..1 value (screen static).
 * Pure; unit-tested. set() allocates only for a new owner.
 */
export class SummedShares {
  private shares = new Map<string, number>();
  private sum = 0;
  private add = (v: number): void => {
    this.sum += v;
  };

  /** Set an owner's share (negative and NaN read as 0); returns the clamped total. */
  set(owner: string, amount: number): number {
    const v = amount > 0 ? amount : 0;
    if (this.shares.get(owner) === v) return this.total;
    this.shares.set(owner, v);
    // summed afresh (no float drift from repeated subtract and add), with no iterator allocated
    this.sum = 0;
    this.shares.forEach(this.add);
    return this.total;
  }

  get(owner: string): number {
    return this.shares.get(owner) ?? 0;
  }

  /** Sum of every share, clamped to 0..1. */
  get total(): number {
    return Math.min(1, this.sum);
  }

  clear(): void {
    for (const k of this.shares.keys()) this.shares.set(k, 0);
    this.sum = 0;
  }
}

function popLayerOn(o: THREE.Object3D): void {
  o.layers.enable(POP_LAYER);
}
function popLayerOff(o: THREE.Object3D): void {
  o.layers.disable(POP_LAYER);
}
function popLightOn(o: THREE.Object3D): void {
  if ((o as THREE.Light).isLight) o.layers.enable(POP_LAYER);
}
