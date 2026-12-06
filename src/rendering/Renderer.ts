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
  private sceneInfo = { drawCalls: 0, triangles: 0 };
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
    // info is reset by hand once per frame and captured after the scene pass, so the
    // debug overlay reports the scene and not the single post-pass triangle.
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
    pass(withExertion(postFragment), this.postScene);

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
    this.uniforms.uStatic.value = this.staticShares.set(owner, amount);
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
  /** CRT edge darkening, 0..1. */
  get vignette(): number { return this.uniforms.uVignette.value; }
  set vignette(v: number) { this.uniforms.uVignette.value = v; }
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
    this.vignette = d.vignette;
    this.chromaBleed = d.chromaBleed;
    this.grade = d.grade;
    this.shadowTint.setHex(d.shadowTint);
    this.affineAmount = d.affineAmount;
    this.exertion = 0;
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

  render(scene: THREE.Scene, camera: THREE.Camera, timeSec: number): void {
    if (this.contextLost) return;
    this.uniforms.uTime.value = timeSec;
    const info = this.webgl.info;
    info.reset();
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
    this.webgl.setRenderTarget(this.ps1Target);
    this.webgl.render(this.ps1Scene, this.postCamera);
    this.webgl.setRenderTarget(null);
    this.webgl.render(this.postScene, this.postCamera);
  }

  /** Draw calls and triangles of the last scene pass (post pass excluded). */
  get info(): { readonly drawCalls: number; readonly triangles: number } {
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
