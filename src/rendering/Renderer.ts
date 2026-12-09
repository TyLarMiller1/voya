import * as THREE from 'three';
import { createPostUniforms, postFragment, postVertex, ps1Fragment } from './postShader';
import { ps1Uniforms } from './ps1Material';

export const INTERNAL_W = 320;
export const INTERNAL_H = 240;

/**
 * PS1 render pipeline, three passes, two of them fixed-size and tiny:
 *   scene -> 320x240 linear target (half float where available)
 *   -> PS1 pass (gamma, grade, dither, 15-bit) -> 320x240 RGBA8 "VRAM"
 *   -> display pass (VHS tape + CRT, 4 nearest taps per display pixel) -> canvas.
 * The canvas is letterboxed to 4:3 and the HUD is sized to the same rect.
 *
 * Context loss: rendering pauses while `contextLost` is true; Game hooks onContextLost /
 * onContextRestored to pause behind a NO SIGNAL card and resume. Nothing is rebuilt by
 * hand: on restore Three re-creates its GL state and re-uploads every geometry, texture,
 * program and render target the next time they are drawn, so the scene simply carries on.
 * If WebGL is unavailable the constructor throws (THREE.WebGLRenderer does); main.ts catches.
 */
export class PS1Renderer {
  readonly webgl: THREE.WebGLRenderer;
  readonly internalSize = { w: INTERNAL_W, h: INTERNAL_H };
  readonly target: THREE.WebGLRenderTarget;
  /** Rect of the 4:3 view inside the window, CSS pixels. */
  readonly viewRect = { x: 0, y: 0, w: 640, h: 480 };
  /** The 15-bit PS1 frame (320x240 RGBA8) the display pass reads. */
  readonly ps1Target: THREE.WebGLRenderTarget;
  onResize: ((rect: { x: number; y: number; w: number; h: number }) => void) | null = null;
  /** True between 'webglcontextlost' and 'webglcontextrestored'; render() is a no-op meanwhile. */
  contextLost = false;
  /** Called once when the GL context is lost (GPU reset, driver crash, too many contexts). */
  onContextLost: (() => void) | null = null;
  /** Called once the browser has restored the context and Three has rebuilt its state. */
  onContextRestored: (() => void) | null = null;

  private ps1Scene = new THREE.Scene();
  private postScene = new THREE.Scene();
  private postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  /** Post uniforms, plus uExertion (see `exertion`), which this class adds to the post shader itself. */
  private uniforms = { ...createPostUniforms(), uExertion: { value: 0 } };
  private sceneInfo = { drawCalls: 0, triangles: 0, passes: 1 };
  /** Extra scene passes counted since beginFrame. */
  private framePasses = 0;
  /** warm()'s one-pixel read-back (a GPU sync point). */
  private warmPixel = new Uint8Array(4);
  /**
   * Drawn after the world into the same low-res target with the depth cleared (ViewArms:
   * Leah's first-person arms and what they hold), so it never clips into the world and
   * still goes through the PS1 pass. Counted in `info`. Null: none.
   */
  overlay: { scene: THREE.Scene; camera: THREE.Camera } | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    this.webgl = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.webgl.setPixelRatio(1);
    this.webgl.autoClear = true;
    // info is reset by hand once per frame (beginFrame, before any of the frame's passes) and
    // captured after the scene pass, so the debug overlay, ?bench and the smoke budgets report
    // every scene pass of the frame (a scene's extra passes in beforeRender: a mirror, the
    // peephole's lens) and not the post pass's single triangles.
    this.webgl.info.autoReset = false;
    this.webgl.shadowMap.enabled = false;
    // Scene renders in linear space into the target; the post pass encodes for display.
    this.webgl.outputColorSpace = THREE.LinearSRGBColorSpace;

    const gl = this.webgl.getContext();
    const halfFloatOK =
      this.webgl.capabilities.isWebGL2 && !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));

    this.target = new THREE.WebGLRenderTarget(INTERNAL_W, INTERNAL_H, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
      // the scare library's reflections mask a figure to a pane of glass with the stencil (src/scares/reflectionSlot.ts)
      stencilBuffer: true,
      generateMipmaps: false,
      samples: 0,
      type: halfFloatOK ? THREE.HalfFloatType : THREE.UnsignedByteType,
    });
    this.uniforms.tScene.value = this.target.texture;

    // RGBA8 is exact for 15-bit values (k/31 survives the round trip to 8 bits per channel).
    this.ps1Target = new THREE.WebGLRenderTarget(INTERNAL_W, INTERNAL_H, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
      generateMipmaps: false,
      samples: 0,
      type: THREE.UnsignedByteType,
    });
    this.uniforms.tPS1.value = this.ps1Target.texture;

    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    const pass = (fragmentShader: string, scene: THREE.Scene): void => {
      const mat = new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: postVertex,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
      });
      const quad = new THREE.Mesh(tri, mat);
      quad.frustumCulled = false;
      scene.add(quad);
    };
    pass(ps1Fragment, this.ps1Scene);
    pass(withTapeBlack(withExertion(postFragment)), this.postScene);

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

    ps1Uniforms.uSnapRes.value.set(INTERNAL_W / 2, INTERNAL_H / 2);
    this.vignetteBase = this.uniforms.uVignette.value;
    this.postDefaults = this.capturePost();

    window.addEventListener('resize', () => this.resize());
    this.resize();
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
   * suitBand draws it into the 320x240 picture): `view` how far the box is in view (0 = off,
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
  /** Texture swim at full PS1 strength: 1 = pure affine like the hardware, 0 = none. */
  get affineAmount(): number { return ps1Uniforms.uAffineMax.value; }
  set affineAmount(v: number) { ps1Uniforms.uAffineMax.value = v; }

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
      affineAmount: this.affineAmount,
    };
  }

  /**
   * Every scene-animated post parameter back to its default: static (all
   * shares), desaturate, scanlines, tape damage, vignette, chroma bleed,
   * grade, shadow tint, affine amount and exertion. SceneManager calls it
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
    this.affineAmount = d.affineAmount;
    this.exertion = 0;
    this.setSuit(0, 0, 0, 0, 0, 0, 0);
    this.setStaticCut(1);
  }

  resize(): void {
    const ww = window.innerWidth;
    const wh = window.innerHeight;
    let w = ww;
    let h = Math.round((ww * 3) / 4);
    if (h > wh) {
      h = wh;
      w = Math.round((wh * 4) / 3);
    }
    const x = Math.floor((ww - w) / 2);
    const y = Math.floor((wh - h) / 2);
    Object.assign(this.viewRect, { x, y, w, h });
    this.webgl.setSize(w, h, false);
    Object.assign(this.canvas.style, { position: 'absolute', left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    this.onResize?.(this.viewRect);
  }

  /**
   * Start a frame's count (Game calls it before the scene's beforeRender): every pass drawn from
   * here to the end of render() (a planar mirror, a scene capture, the scene, the arms) sums into
   * `info`, the frame's total that the budget (< 150 calls, < 50k triangles) is held to.
   */
  beginFrame(): void {
    this.webgl.info.reset();
    this.framePasses = 0;
  }

  /** A scene's extra pass drawn this frame (beforeRender: a mirror, a capture), counted in `info.passes`. */
  countPass(): void {
    this.framePasses++;
  }

  render(scene: THREE.Scene, camera: THREE.Camera, timeSec: number): void {
    if (this.contextLost) return;
    this.uniforms.uTime.value = timeSec;
    const info = this.webgl.info;
    this.webgl.setRenderTarget(this.target);
    this.webgl.render(scene, camera);
    const ov = this.overlay;
    if (ov) {
      this.webgl.autoClear = false;
      this.webgl.clearDepth();
      this.webgl.render(ov.scene, ov.camera);
      this.webgl.autoClear = true;
    }
    this.sceneInfo.drawCalls = info.render.calls;
    this.sceneInfo.triangles = info.render.triangles;
    this.sceneInfo.passes = 1 + this.framePasses;
    this.webgl.setRenderTarget(this.ps1Target);
    this.webgl.render(this.ps1Scene, this.postCamera);
    this.webgl.setRenderTarget(null);
    this.webgl.render(this.postScene, this.postCamera);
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
   *  3. One scene pass into the 320x240 target with frustum culling off: programs are used
   *     (link status checked), vertex buffers and skeleton textures uploaded. Objects hidden at
   *     load (an actor revealed on a cut) are shown for this pass and hidden again (three's
   *     compile() and render() walk only visible objects; revealHidden keeps lights that are off
   *     off, so the light set compiled is the real one; a light count that changes later still
   *     compiles then). The canvas is not touched: the frame on screen stays black.
   *  4. The PS1 pass and a one-pixel read-back: the GPU work is finished here, not queued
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
      gl.render(scene, camera);
      // through the PS1 pass, then read one pixel back: a sync point, so the GPU process has
      // really finished (SwiftShader and ANGLE compile and upload lazily, off the main thread)
      // before the fade-in's first frame is drawn
      gl.setRenderTarget(this.ps1Target);
      gl.render(this.ps1Scene, this.postCamera);
      gl.readRenderTargetPixels(this.ps1Target, 0, 0, 1, 1, this.warmPixel);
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
   * into the 320x240 target with the depth cleared, like render(); a one-pixel read-back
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
      // the sync point reads the RGBA8 PS1 target, like warm(): the scene target may be
      // half-float, which a Uint8Array read-back refuses (INVALID_OPERATION, no sync at all)
      gl.setRenderTarget(this.ps1Target);
      gl.render(this.ps1Scene, this.postCamera);
      gl.readRenderTargetPixels(this.ps1Target, 0, 0, 1, 1, this.warmPixel);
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
   * never touched), one per material + vertex layout + kind; drawn into the 320x240 target, then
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
      gl.setRenderTarget(this.ps1Target);
      gl.render(this.ps1Scene, this.postCamera);
      gl.readRenderTargetPixels(this.ps1Target, 0, 0, 1, 1, this.warmPixel);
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
}

/**
 * Add exertion darkening to the post shader, just before the final fade: the
 * mean darkening over the frame is ~uExertion, ~0.7x at the centre and ~1.5x
 * in the corners (the edges close in first, like tunnel vision). If the
 * shader's final line ever changes, the effect is skipped with a warning
 * rather than breaking the build.
 */
function withExertion(frag: string): string {
  const anchor = 'c = mix(c, uFadeColor, uFade);';
  if (!frag.includes(anchor) || !frag.includes('void main')) {
    console.warn('[renderer] post shader has no fade line: exertion darkening disabled');
    return frag;
  }
  return frag
    .replace('void main', 'uniform float uExertion;\nvoid main')
    .replace(
      anchor,
      `{ vec2 eq = uv * 2.0 - 1.0; c *= 1.0 - uExertion * mix(0.7, 1.5, clamp(dot(eq, eq) * 0.5, 0.0, 1.0)); }\n  ${anchor}`,
    );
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

/**
 * Tape black: a VHS deck on a CRT never shows digital black. Where the fade
 * covers the picture (scene changes, the black under a title or chapter card, the end
 * screen), the post pass now draws the tape's own noise floor instead of RGB 0: about
 * RGB 9-10 (0.037) with a crawling luma grain (+-0.016 at 24 Hz, like the picture's), the
 * scanlines still printing, a breath of the tracking band and the head-switching rows at
 * the bottom. Scaled by the fade level and by how dark the fade colour is (a fade to white
 * stays white), and by PS1 strength (0 = clean digital, as everywhere else). The HUD's
 * cards (MenuSystem, Hud.showCard) sit over it with the same DOM grain and scanlines, and
 * their own opaque blacks use the same level (hud.css --tape-black), so every card in the
 * game reads as one tape. Applied after the exertion darkening and the fade line; if the
 * shader's final line ever changes the floor is skipped with a warning.
 */
export const TAPE_BLACK = 0.037;

function withTapeBlack(frag: string): string {
  const anchor = 'c = mix(c, uFadeColor, uFade);';
  if (!frag.includes(anchor)) {
    console.warn('[renderer] post shader has no fade line: tape black disabled');
    return frag;
  }
  return frag.replace(
    anchor,
    `${anchor}
  {
    float tb = uFade * (1.0 - clamp(dot(uFadeColor, LUMA), 0.0, 1.0)) * S;
    float tn = hash(vec2(floor(uv.x * uRes.x * 0.5) + tf * 5.0, row + tf * 11.0)) - 0.5;
    float tl = ${TAPE_BLACK.toFixed(3)} + tn * 0.032 + band * 0.035 * (lineRnd + 0.4) + head * 0.05 * lineRnd;
    tl *= 1.0 - 0.3 * prof;
    c += vec3(tl * 0.94, tl, tl * 1.08) * tb;
  }`,
  );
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
  affineAmount: number;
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
