import * as THREE from 'three';
import { createPostUniforms, postFragment, postVertex } from './postShader';
import { ps1Uniforms } from './ps1Material';

export const INTERNAL_W = 320;
export const INTERNAL_H = 240;

/**
 * PS1 render pipeline: scene -> 320x240 target (nearest) -> one post pass -> canvas.
 * The canvas is letterboxed to 4:3 and the HUD is sized to the same rect.
 */
export class PS1Renderer {
  readonly webgl: THREE.WebGLRenderer;
  readonly internalSize = { w: INTERNAL_W, h: INTERNAL_H };
  readonly target: THREE.WebGLRenderTarget;
  /** Rect of the 4:3 view inside the window, CSS pixels. */
  readonly viewRect = { x: 0, y: 0, w: 640, h: 480 };
  onResize: ((rect: { x: number; y: number; w: number; h: number }) => void) | null = null;

  private postScene = new THREE.Scene();
  private postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private uniforms = createPostUniforms();

  constructor(private canvas: HTMLCanvasElement) {
    this.webgl = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.webgl.setPixelRatio(1);
    this.webgl.autoClear = true;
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

    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: postVertex,
      fragmentShader: postFragment,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(tri, mat);
    quad.frustumCulled = false;
    this.postScene.add(quad);

    ps1Uniforms.uSnapRes.value.set(INTERNAL_W / 2, INTERNAL_H / 2);

    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  // ----- post parameters (later phases animate these) -----
  get strength(): number { return this.uniforms.uStrength.value; }
  set strength(v: number) { this.uniforms.uStrength.value = v; }
  get brightness(): number { return this.uniforms.uBrightness.value; }
  set brightness(v: number) { this.uniforms.uBrightness.value = v; }
  get staticAmount(): number { return this.uniforms.uStatic.value; }
  set staticAmount(v: number) { this.uniforms.uStatic.value = v; }
  get desaturate(): number { return this.uniforms.uDesaturate.value; }
  set desaturate(v: number) { this.uniforms.uDesaturate.value = v; }
  get fade(): number { return this.uniforms.uFade.value; }
  set fade(v: number) { this.uniforms.uFade.value = v; }
  get fadeColor(): THREE.Color { return this.uniforms.uFadeColor.value; }
  get scanlines(): number { return this.uniforms.uScanlines.value; }
  set scanlines(v: number) { this.uniforms.uScanlines.value = v; }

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
    this.uniforms.uTime.value = timeSec;
    this.webgl.setRenderTarget(this.target);
    this.webgl.render(scene, camera);
    this.webgl.setRenderTarget(null);
    this.webgl.render(this.postScene, this.postCamera);
  }

  get info(): { drawCalls: number; triangles: number } {
    return { drawCalls: this.webgl.info.render.calls, triangles: this.webgl.info.render.triangles };
  }
}
