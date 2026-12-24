import * as THREE from 'three';
import type { GameContext } from './Game';
import type { GoToOptions } from './SceneManager';
import { CollisionWorld } from './Collision';
import type { Surface, Vec3Tuple } from './types';
import type { BakeEmitterDef, CastMemberDef, CharacterLightDef, LightDef, MarkDef, SceneDef, SetPlacement, SoundEmitterDef } from '../data/schema';
import { createLight, lightTarget } from '../rendering/lighting';
import { createPS1Material } from '../rendering/ps1Material';
import { IdleAnimator, SpeechFlap, findIdleClip, talk } from '../assets/modelAnimation';
import { createStaticMaterial, isStaticMaterial, remapUVs, setStaticGain, staticGainOf } from '../assets/placeholderModels';
import { DialogueSystem } from '../dialogue/DialogueSystem';
import type { DialogueData, DialogueLine } from '../data/schema';
import type { GameEvents } from './events';
import type { AudioHandle, PlayOptions } from '../audio/AudioSystem';
import type { HushMode } from '../ui/hushLogic';
import { PropBatches, bakePropMesh, mirrorGeometryY, propColliders, type PlacePropOptions, type PropParts } from './props';

export type { PlacePropOptions, PropParts } from './props';

/** REDUCE FLASHING: the most a live screen's gain moves per second under screenGain(…, dt). */
export const SCREEN_CALM_RATE = 0.8;

/** A character whose jaw follows its lines (BaseScene.registerSpeaker). */
interface VoiceRig {
  speaker: string;
  obj: THREE.Object3D;
  seed: number;
  flap: SpeechFlap;
  /** Seconds into the line being spoken. */
  t: number;
  /** Id of the line it is speaking, or null. */
  line: string | null;
}

/** Line id -> line, built once per dialogue data object. */
const lineIndex = new WeakMap<DialogueData, Map<string, DialogueLine>>();
function dialogueLine(data: DialogueData, id: string): DialogueLine | undefined {
  let map = lineIndex.get(data);
  if (!map) {
    map = new Map();
    for (const seq of Object.values(data.sequences)) for (const l of seq.lines) map.set(l.id, l);
    lineIndex.set(data, map);
  }
  return map.get(id);
}

export interface GameScene {
  readonly id: string;
  readonly scene: THREE.Scene;
  readonly collision: CollisionWorld;
  readonly def: SceneDef;
  /**
   * Asset ids (assets.json) this scene uses. SceneManager preloads them
   * before load(), so getTexture/getModel return the real files, not
   * placeholders. Declare them once here instead of calling preload().
   */
  readonly assets?: readonly string[];
  /** Build geometry and request assets. */
  load(ctx: GameContext): Promise<void>;
  enter(ctx: GameContext, spawnId?: string): void;
  update(dt: number, ctx: GameContext): void;
  /**
   * Slow life behind the title card: Game calls it every frame while the state is
   * 'menu' and this scene was entered as the title backdrop (rain, a flicker). Optional.
   */
  updateBackdrop?(dt: number, ctx: GameContext): void;
  exit(ctx: GameContext): void;
  /**
   * Caught by a watcher, the scene restarts in place at `spawn` (StealthSystem): the watch, the
   * dampener and Leah are already back; the scene puts back what its caught beat changed. Under
   * black. Absent: the checkpoint is restored with a reload.
   */
  respawn?(ctx: GameContext, spawn: string): void;
  /** Free geometries, materials, textures. */
  dispose(): void;
  /** Advance model animations (idle clips) on game time, after update(). */
  updateAnimations?(dt: number): void;
  /**
   * Last thing before the frame is drawn (every state, paused included), after the player,
   * the cutscene camera and every system have moved: `ctx.activeCamera` holds the pose
   * that will be rendered. For view-dependent work (culling, billboards); no game logic.
   */
  beforeRender?(ctx: GameContext): void;
  /** The scene's baked (fake) light at a point for a facing (BaseScene: its prelight). Optional. */
  bakedLightAt?(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3;
  /**
   * What the scene may hand to Leah's first-person arms (ViewArms.attach / holdOnGrab): their
   * programs are linked for the arms' overlay pass under the load's black (Renderer.warmHeld),
   * so the grab never compiles. Absent: the whole scene graph is warmed (always safe, a little
   * more load time); a scene that knows its held props lists their roots to save that.
   */
  heldProps?(): readonly THREE.Object3D[];
  /**
   * Materials the scene puts on parts of Leah's first-person rig later (1.2's phone screen on
   * `phone_screen`): SceneManager swaps each onto the prepared rig for the load's warm-up pass and
   * back, so the beat that shows it links no program and uploads no texture. Create them in
   * load()/enter() for this. Optional.
   */
  armsMaterials?(): readonly { readonly part: string; readonly material: THREE.Material }[];
  /**
   * Render targets the scene draws extra passes into (1.3's door mirror, 1.7's peephole lens):
   * SceneManager allocates them on the GPU in the load's warm-up (Renderer.warmTargets), so the
   * first frame that draws into one (the door beat, the eye at the peephole) uploads no texture.
   * Create them in load()/enter(). Optional.
   */
  renderTargets?(): readonly THREE.WebGLRenderTarget[];
  /**
   * End of the scene's lifetime: SceneManager calls it as the scene exits
   * (before any exit hook). BaseScene: `alive` turns false, `signal` aborts,
   * pending `wait()`s resolve false. Not for scene code to call.
   */
  retire?(): void;
}

export interface AddBoxOptions {
  size: Vec3Tuple;
  /** Centre of the bottom face. */
  pos: Vec3Tuple;
  rotY?: number;
  /** Texture asset id from assets.json. */
  texture?: string;
  color?: THREE.ColorRepresentation;
  /** Metres per texture repeat. */
  texScale?: number;
  surface?: Surface;
  collide?: boolean;
  name?: string;
  /** Subdivide so affine warping and vertex jitter stay sane (default ~1.5 m cells). */
  cell?: number;
  material?: THREE.Material;
}

export interface AddModelOptions {
  /** Add a collider fitted to the model's bounding box (rotated with it). */
  collide?: boolean;
  surface?: Surface;
  /** Collider name (defaults to the asset id). */
  name?: string;
  /** A soft prop (a holdall, a mattress): never stepped onto, a brush is cloth (BoxCollider.soft). */
  soft?: boolean;
}

/**
 * Shared scene plumbing: environment from scenes.json, spawns, and greybox
 * helpers. Every collider comes from a visible mesh: no invisible walls.
 */
export abstract class BaseScene implements GameScene {
  readonly scene = new THREE.Scene();
  readonly collision = new CollisionWorld();
  readonly def: SceneDef;
  /**
   * Asset ids this scene uses, preloaded by SceneManager before load():
   *   readonly assets = ['tex.concrete', 'model.tv'];
   */
  readonly assets: readonly string[] = [];
  protected ctx!: GameContext;
  private materialCache = new Map<string, THREE.Material>();
  private animators: IdleAnimator[] = [];
  private lifetime = new AbortController();
  /** Baked authored-prop geometry waiting for flushProps() (placeProp). */
  private propBatches = new PropBatches();

  /**
   * True until the scene exits (or is disposed unentered). Async scene code
   * checks it after every await it did not get from wait():
   *   if (!(await ctx.dialogue.play('1_3_010_peter')) || !this.alive) return;
   */
  get alive(): boolean {
    return !this.lifetime.signal.aborted;
  }

  /** Aborts when the scene exits: hand it to anything that takes an AbortSignal, or listen for 'abort'. */
  get signal(): AbortSignal {
    return this.lifetime.signal;
  }

  /** GameScene.retire: SceneManager ends the scene's lifetime on exit (idempotent). */
  retire(): void {
    if (!this.lifetime.signal.aborted) this.lifetime.abort();
    this.stopSpeakers();
    // what on() / loop() / track() took: unsubscribed and stopped as the scene leaves
    const offs = this.scopedOffs;
    this.scopedOffs = [];
    for (let i = 0; i < offs.length; i++) offs[i]();
    const sounds = this.scopedSounds;
    this.scopedSounds = [];
    for (let i = 0; i < sounds.length; i++) sounds[i].h.stop(sounds[i].fade);
  }

  // ---------------- scene-scoped events and sounds ----------------

  private scopedOffs: (() => void)[] = [];
  private scopedSounds: { h: AudioHandle; fade: number }[] = [];

  /**
   * Subscribe to a game event for this scene's lifetime: unsubscribed as the scene exits
   * (retire), so a scene never forgets an `off`. Returns the unsubscribe for an earlier stop.
   *   this.on('interact:use', ({ id }) => { ... });
   */
  protected on<K extends keyof GameEvents>(event: K, fn: (payload: GameEvents[K]) => void): () => void {
    const off = this.ctx.events.on(event, fn);
    if (!this.alive) {
      off();
      return off;
    }
    this.scopedOffs.push(off);
    return off;
  }

  /**
   * The dread hush for one of this scene's beats (Hud.setHush, owner `scene:<id>:<beat>`): the
   * objective line and non-essential hints fade out and one sound caption shows at a time until
   * `hushHud(false, beat, after?)` (held `after` s more) or the scene exits (Game clears it).
   * Scares, lunges and the chase hush themselves (ui/hushDirector.ts); use this only for a
   * scene's own set piece (P.1's hold and peer, 2.6's silence, 2.7's reveal and ending).
   * `mode` 'total' fades the essential hints too (a moment she cannot act in: see hushLogic.ts).
   *   this.hushHud(true, 'reveal'); ... this.hushHud(false, 'reveal', 2.5);
   */
  protected hushHud(on: boolean, beat = 'beat', after = 0, mode: HushMode = 'full'): void {
    if (!this.alive) return;
    this.ctx.hud.setHush(`scene:${this.id}:${beat}`, on, { after, mode });
  }

  /**
   * Play a looping sound for this scene's lifetime (ctx.audio.play with loop: true): stopped
   * with `stopFade` seconds of fade as the scene exits. Returns the handle (volume, position).
   *   this.hum = this.loop('amb.shop.hum', { volume: 0.07, fadeIn: 2 });
   */
  protected loop(id: string, opts: PlayOptions = {}, stopFade = 0.3): AudioHandle {
    return this.track(this.ctx.audio.play(id, { loop: true, ...opts }), stopFade);
  }

  /** Stop a sound this scene started (a loop, a long one-shot) as the scene exits. Returns it. */
  protected track(h: AudioHandle, stopFade = 0.3): AudioHandle {
    if (!this.alive) h.stop(stopFade);
    else this.scopedSounds.push({ h, fade: stopFade });
    return h;
  }

  /**
   * Scene-scoped wait on game time (pauses freeze it). Resolves true after
   * `seconds`, false as soon as the scene has exited (at once if it already
   * has), so a scripted beat never runs in the next scene or on the title:
   *   if (!(await this.wait(2))) return;
   */
  wait(seconds: number): Promise<boolean> {
    if (!this.alive) return Promise.resolve(false);
    // fade.hold resolves false when any scene exits (SceneManager.exitCurrent)
    return this.ctx.fade.hold(seconds).then((ok) => ok && this.alive);
  }

  /** Seconds she has walked (not run) in this scene, for teachRun. */
  private runHintWalked = 0;

  /**
   * The one-time sprint hint (ui.json hints.run: the bound Run key / pad button): call every frame
   * from a street scene's update(). Shown once per save after she has walked `after` seconds here
   * without running (a player who already sprints is never told). Cheap: no allocation.
   * Unreal: the same DT_Hints row, asked for by the level's blueprint.
   */
  protected teachRun(ctx: GameContext, dt: number, after = 3): void {
    if (this.runHintWalked < 0) return;
    const st = ctx.player.state;
    if (st.running) {
      this.runHintWalked = -1;
      ctx.flags.set('hint_run', true);
      return;
    }
    if (!st.moving || st.crouched || ctx.state !== 'playing' || ctx.hud.hintShown) return;
    this.runHintWalked += dt;
    if (this.runHintWalked >= after) {
      ctx.hud.hint('run');
      this.runHintWalked = -1;
    }
  }

  /**
   * Leave for the next scene of the demo: the next one in scenes.json "order" that has a
   * file (ctx.scenes.nextInOrder), else 'end'. Autosaves on arrival (the spec's save at the
   * start of every scene); opts override (e.g. { fadeOut: 0 } after the scene faded itself).
   */
  advance(opts?: GoToOptions): Promise<void> {
    return this.requestScene(this.ctx.scenes.nextInOrder(this.id) ?? 'end', { autosave: true, ...opts });
  }

  /**
   * Scene-scoped scene change (scenes.request at the end of the frame): dropped
   * with a warning once this scene has exited, so a late continuation can never
   * change (or auto-save) the scene that replaced it. Resolves once the change
   * is done or dropped.
   */
  requestScene(id: string, opts?: GoToOptions): Promise<void> {
    if (!this.alive) {
      console.warn(`[scenes] "${this.id}" has exited: its request for "${id}" is ignored`);
      return Promise.resolve();
    }
    return this.ctx.scenes.request(id, opts);
  }

  constructor(
    readonly id: string,
    ctx: GameContext,
  ) {
    this.ctx = ctx;
    const def = ctx.data.scenes.scenes[id];
    if (!def) throw new Error(`scene "${id}" missing from scenes.json`);
    this.def = def;
    this.applyEnvironment();
  }

  private applyEnvironment(): void {
    const env = this.def.environment;
    if (!env) return;
    const bg = new THREE.Color(env.background);
    this.scene.background = bg;
    this.scene.fog = new THREE.Fog(env.fog.color, env.fog.near, env.fog.far);
    this.scene.add(new THREE.AmbientLight(env.ambient.color, env.ambient.intensity));
  }

  abstract load(ctx: GameContext): Promise<void>;

  enter(ctx: GameContext, spawnId = 'default'): void {
    if (this.propBatches.pending) this.flushProps();
    const spawn = this.def.spawns?.[spawnId] ?? this.def.spawns?.default;
    ctx.player.setWorld(this.collision);
    if (spawn) ctx.player.teleport(spawn.pos, spawn.yaw);
  }

  update(_dt: number, _ctx: GameContext): void {}

  /**
   * Loop a model's idle clip (an authored GLB's `A_<Name>_Idle`) on game time.
   * Null for a model without one (a placeholder), so callers can fall back to
   * moving parts themselves. Updated after the scene's update(), only while the
   * model is visible; bones the clip does not key stay free for scene code.
   */
  playIdle(obj: THREE.Object3D, clipName?: string, startAt = 0): IdleAnimator | null {
    const clip = findIdleClip(obj, clipName);
    if (!clip) return null;
    const a = new IdleAnimator(obj, clip);
    if (startAt) a.setTime(startAt);
    this.animators.push(a);
    return a;
  }

  /** GameScene.updateAnimations: SceneManager calls it every frame after update(). */
  updateAnimations(dt: number): void {
    for (let i = 0; i < this.animators.length; i++) this.animators[i].update(dt);
    // lip flap after the idles (they never key the jaw; talk() sets it absolutely)
    const rigs = this.voiceRigs;
    for (let i = 0; i < rigs.length; i++) {
      const r = rigs[i];
      if (r.line === null) continue;
      r.t += dt;
      talk(r.obj, r.flap.sample(r.t));
    }
  }

  // ---------------- speakers (lip flap) ----------------

  /** Characters whose jaw follows their lines (registerSpeaker). */
  private voiceRigs: VoiceRig[] = [];
  private voiceOffs: (() => void)[] | null = null;

  /**
   * Wire a character's lip flap to its lines, the one way scenes do it: while a line whose
   * `speaker` is `speaker` (dialogue.json; else the line id's last part, `1_2_030_okoye`)
   * plays, the model's `jaw` follows the line's words (SpeechFlap: one opening per syllable,
   * shut through commas and full stops, over the line's time: its voice file's length, or
   * DialogueSystem.durationFor), and it shuts on `dialogue:lineEnd`. Driven from
   * updateAnimations(), allocation-free per frame; unhooked when the scene exits. A model
   * without a jaw bone is ignored. Registering the same speaker again moves it to `obj`.
   *   this.registerSpeaker('okoye', this.okoye, 1.3);
   */
  protected registerSpeaker(speaker: string, obj: THREE.Object3D, seed = 0): void {
    const old = this.voiceRigs.find((r) => r.speaker === speaker);
    if (old) {
      if (old.line !== null) talk(old.obj, 0);
      old.obj = obj;
      old.seed = seed;
      old.line = null;
    } else this.voiceRigs.push({ speaker, obj, seed, flap: new SpeechFlap(), t: 0, line: null });
    if (this.voiceOffs || !this.alive) return;
    const events = this.ctx.events;
    this.voiceOffs = [
      events.on('dialogue:line', ({ id }) => this.onSpeakerLine(id)),
      events.on('dialogue:lineEnd', ({ id }) => {
        for (const r of this.voiceRigs) {
          if (r.line !== id) continue;
          r.line = null;
          talk(r.obj, 0);
        }
      }),
    ];
  }

  private onSpeakerLine(id: string): void {
    const line = dialogueLine(this.ctx.data.dialogue, id);
    if (!line || line.type === 'sound') return;
    const who = line.speaker ?? id.slice(id.lastIndexOf('_') + 1);
    for (const r of this.voiceRigs) {
      if (r.speaker !== who) continue;
      // a real recording sets the line's time; else the reading time DialogueSystem uses
      r.flap.start(line.text, DialogueSystem.spokenSeconds(line, this.ctx.assets), r.seed);
      r.t = 0;
      r.line = id;
    }
  }

  /** Unhook the speakers and shut every jaw (scene exit). */
  private stopSpeakers(): void {
    if (this.voiceOffs) for (const off of this.voiceOffs) off();
    this.voiceOffs = null;
    for (const r of this.voiceRigs) {
      if (r.line !== null) talk(r.obj, 0);
      r.line = null;
    }
  }

  // ---------------- scene-owned materials and live screens ----------------

  /** Materials this scene made for itself (own()), freed by dispose(). */
  private sceneMaterials: THREE.Material[] = [];

  /** Mark a material as this scene's (freed by dispose()). Returns it. */
  protected own<T extends THREE.Material>(m: T): T {
    this.sceneMaterials.push(m);
    return m;
  }

  /**
   * Give a screen mesh (a suit's `screen_front`/`screen_back`, a set's `emit_screen`) the live
   * TV static on a material and geometry of this scene's own, so the scene can dim, brighten,
   * bend or kill it without touching the asset cache's shared material (which every clone of
   * the model shares). Its UVs are moved onto `rect` of the static texture (default: the rect
   * the mesh already shows, else all of it); `gain` (default: the brightness it already has,
   * its `screenGain` extra included) and `tint` likewise. Change its brightness only with
   * screenGain(), never `emissiveIntensity` (the shared 15 Hz static refresh owns that).
   * Unreal: a dynamic material instance of M_Static with a Gain scalar parameter.
   */
  protected liveScreen(mesh: THREE.Mesh, rect?: readonly [number, number, number, number], gain?: number, tint?: THREE.ColorRepresentation): THREE.MeshLambertMaterial {
    const src = Array.isArray(mesh.material) ? undefined : mesh.material;
    const was = src && isStaticMaterial(src) ? src : null;
    const r = rect ?? (was ? (was.userData.staticRect as [number, number, number, number]) : ([0, 0, 1, 1] as const));
    const geo = this.ownGeometry(mesh, mesh.geometry.clone());
    remapUVs(geo, r);
    const m = this.own(createStaticMaterial(tint ?? (was ? (was.userData.staticTint as string) : '#ffffff'), gain ?? (was ? staticGainOf(was) : 1), [r[0], r[1], r[2], r[3]]));
    mesh.material = m;
    return m;
  }

  /**
   * A picture for a screen (the scare library's screenFlash, ScreenTarget): a hidden copy of
   * `mesh` beside it (the same skin, if it has one), with geometry of its own whose UVs run 0..1
   * across the glass (`flipU` mirrors it), and a PS1 material of the scene's own showing
   * `texture` as its emissive map at `gain`, tinted `tint`. Made at load, so the warm-up compiles
   * it while hidden; a scare shows it in place of the screen for a beat.
   * Unreal: the screen's dynamic material instance with its picture slot set.
   */
  protected screenPicture(mesh: THREE.Mesh, texture: THREE.Texture, gain = 1, tint: THREE.ColorRepresentation = '#ffffff', flipU = false): { image: THREE.Mesh; material: THREE.MeshLambertMaterial } {
    const image = mesh.clone(false);
    image.name = `picture_${mesh.name}`;
    const geo = this.ownGeometry(image, mesh.geometry.clone());
    remapUVs(geo, flipU ? [1, 0, 0, 1] : [0, 0, 1, 1]);
    const material = this.own(createPS1Material({ color: '#000000', emissive: tint }));
    material.emissiveMap = texture;
    material.emissiveIntensity = gain;
    image.material = material;
    image.visible = false;
    (mesh.parent ?? this.scene).add(image);
    return { image, material };
  }

  /**
   * Set a live screen's brightness (a material from liveScreen() or createStaticMaterial):
   * `userData.staticGain`, which the shared static refresh multiplies by the tube's flicker,
   * applied at once. Called every frame with `dt` it follows `gain`; with REDUCE FLASHING on,
   * at most SCREEN_CALM_RATE gain a second (a fast swing becomes a slow swell). `dt` 0 (the
   * default) is a cut: the level the scene asks for, at once (pass a calm level yourself).
   */
  protected screenGain(m: THREE.MeshLambertMaterial, gain: number, dt = 0): void {
    let g = gain;
    if (dt > 0 && this.ctx.settings.get('reduceFlashing')) {
      const cur = staticGainOf(m);
      const step = SCREEN_CALM_RATE * dt;
      g = g > cur + step ? cur + step : g < cur - step ? cur - step : g;
    }
    setStaticGain(m, g);
  }

  exit(_ctx: GameContext): void {}

  /**
   * Give a mesh geometry of its own (e.g. a baked copy of a cloned model's
   * shared geometry) and mark it as the scene's, so dispose() frees it.
   * Without this a clone keeps `userData.shared` from AssetManager and its
   * private copy would leak one GPU buffer set per scene load.
   */
  protected ownGeometry<T extends THREE.BufferGeometry>(mesh: THREE.Mesh, geometry?: T): T {
    if (geometry) mesh.geometry = geometry;
    mesh.userData.shared = false;
    return mesh.geometry as T;
  }

  /**
   * Frees what the scene built itself. Meshes cloned from AssetManager
   * (userData.shared) share geometry with the asset cache and are skipped,
   * so the next scene reuses their GPU buffers instead of re-uploading them
   * (ownGeometry() hands a mesh back to the scene). Skeletons are per clone
   * (SkeletonUtils.clone), never shared: their bone textures are always freed.
   */
  dispose(): void {
    this.retire();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !m.userData.shared) m.geometry.dispose();
      // a batched mesh (blocks/cellDraw.ts) owns data textures too
      if ((o as THREE.BatchedMesh).isBatchedMesh) (o as THREE.BatchedMesh).dispose();
      // a material made for this one model (setFigureGlow's own copies): never the cache's
      if (m.isMesh && !Array.isArray(m.material) && m.material.userData.instanceMaterial) m.material.dispose();
      // idempotent: several SkinnedMeshes of one clone may share a skeleton
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).skeleton?.dispose();
      // a casting light's shadow map is a render target of its own (Phase 8): three frees it only
      // here, never with the light (it leaked one map per casting light on every scene change)
      const l = o as THREE.PointLight;
      if (l.isLight && l.shadow) l.shadow.dispose();
    });
    for (const mat of this.materialCache.values()) mat.dispose();
    this.materialCache.clear();
    for (const mat of this.sceneMaterials) mat.dispose();
    this.sceneMaterials = [];
    this.voiceRigs = [];
    for (const a of this.animators) a.dispose();
    this.animators = [];
    this.propBatches.dispose();
  }

  // ---------------- greybox helpers ----------------

  protected material(texture?: string, color: THREE.ColorRepresentation = 0xffffff): THREE.Material {
    const key = `${texture ?? ''}|${new THREE.Color(color).getHexString()}`;
    let m = this.materialCache.get(key);
    if (!m) {
      m = createPS1Material({ map: texture ? this.ctx.assets.getTexture(texture) : null, color });
      this.materialCache.set(key, m);
    }
    return m;
  }

  /** Tessellated box with world-scaled UVs. Adds a matching collider unless collide=false. */
  addBox(o: AddBoxOptions): THREE.Mesh {
    const [w, h, d] = o.size;
    const cell = o.cell ?? 1.5;
    const geo = new THREE.BoxGeometry(w, h, d, Math.max(1, Math.ceil(w / cell)), Math.max(1, Math.ceil(h / cell)), Math.max(1, Math.ceil(d / cell)));
    worldScaleUVs(geo, o.texScale ?? 2);
    const mesh = new THREE.Mesh(geo, o.material ?? this.material(o.texture, o.color));
    mesh.position.set(o.pos[0], o.pos[1] + h / 2, o.pos[2]);
    if (o.rotY) mesh.rotation.y = o.rotY;
    if (o.name) mesh.name = o.name;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.scene.add(mesh);
    if (o.collide !== false) {
      this.collision.addBox({
        min: new THREE.Vector3(o.pos[0] - w / 2, o.pos[1], o.pos[2] - d / 2),
        max: new THREE.Vector3(o.pos[0] + w / 2, o.pos[1] + h, o.pos[2] + d / 2),
        rotY: o.rotY,
        surface: o.surface,
        name: o.name,
      });
    }
    return mesh;
  }

  addPointLight(pos: Vec3Tuple, color: THREE.ColorRepresentation, intensity: number, distance: number): THREE.PointLight {
    const l = new THREE.PointLight(color, intensity, distance, 1.6);
    l.position.set(...pos);
    this.scene.add(l);
    return l;
  }

  /**
   * Create real lights from data (scenes.json / sets.json `lights`, rendering/lighting.ts) and
   * add them (and a spot's or directional light's target) to the scene, in list order. A light
   * with a `variant` is made only when `opts.variant` equals it; one with a `socket` stands at
   * `opts.socket(ref)` plus its offset (its authored `pos` when that returns nothing). Returns
   * them by id; the scene code drives their flicker:
   *   const lights = this.addLights(this.def.lights);
   *   this.tube = lights.get('tube') as THREE.PointLight;
   */
  addLights(list: readonly LightDef[] | undefined, opts: { variant?: string; socket?: (ref: string) => THREE.Vector3 | undefined; only?: readonly string[] } = {}): Map<string, THREE.Light> {
    const out = new Map<string, THREE.Light>();
    if (!list) return out;
    for (let i = 0; i < list.length; i++) {
      const def = list[i];
      if (def.variant !== undefined && def.variant !== opts.variant) continue;
      if (opts.only && !opts.only.includes(def.id)) continue;
      const at = def.socket ? opts.socket?.(def.socket) : undefined;
      const light = createLight(def, at);
      this.scene.add(light);
      const t = lightTarget(light);
      if (t) this.scene.add(t);
      out.set(def.id, light);
    }
    return out;
  }

  /**
   * One of this scene's light defs (scenes.json `lights`) by id, for a light the scene makes or
   * moves itself (one riding on a prop, a rig's second setting). Unknown: one warning, a dark point.
   */
  protected lightDef(id: string, variant?: string): LightDef {
    const d = this.def.lights?.find((l) => l.id === id && (variant === undefined || l.variant === variant));
    if (!d) {
      warnOnce(`light:${this.id}:${id}`, `[scenes] scene "${this.id}" has no light "${id}"`);
      return { id, type: 'point', color: '#000000', intensity: 0, pos: [0, 0, 0] };
    }
    return d;
  }

  /** A set's baked fill for a variant (sets.json `bake.<variant>`), or none. */
  protected setBake(setId: string, variant = 'default'): readonly BakeEmitterDef[] {
    return this.ctx.data.sets?.sets[setId]?.bake?.[variant] ?? NO_EMITTERS;
  }

  /** A set's real lights (sets.json `lights`), for addLights. */
  setLights(setId: string): readonly LightDef[] | undefined {
    return this.ctx.data.sets?.sets[setId]?.lights;
  }

  /**
   * A positioned sound of this scene (scenes.json `sounds`): its asset, position, volume and
   * rolloff distance. Unknown: one warning and a silent stand-in at the origin.
   */
  protected soundAt(name: string): SoundEmitterDef {
    const s = this.def.sounds?.[name];
    if (!s) {
      warnOnce(`sound:${this.id}:${name}`, `[scenes] scene "${this.id}" has no sound "${name}"`);
      return { sound: '', pos: [0, 0, 0], volume: 0 };
    }
    return s;
  }

  /**
   * Play the scene's positioned sound `name` (scenes.json `sounds`): its asset at its `pos`
   * with its `volume` and `refDistance`; `opts` adds or overrides (fadeIn, occlusion, offset,
   * noCaption...). A `loop: true` emitter loops and is stopped as the scene exits (track).
   * Not for per-frame use (it builds an options object); the handle carries volume/position.
   */
  protected playSound(name: string, opts: PlayOptions = {}, stopFade = 0.3): AudioHandle {
    const s = this.soundAt(name);
    const h = this.ctx.audio.play(s.sound, {
      position: _soundAt.set(s.pos[0], s.pos[1], s.pos[2]),
      volume: s.volume ?? 1,
      refDistance: s.refDistance,
      loop: s.loop,
      ...opts,
    });
    return s.loop ? this.track(h, stopFade) : h;
  }

  /**
   * Light baked into placed props' vertices (placeProp: the `ps1Baked` attribute,
   * linear, a fraction of the albedo added on top of the real lights). Default
   * none: the prop is lit by the scene's real lights only. A scene with fake
   * light (candle pools, a TV's spill, bounce) overrides it; keep it pure.
   */
  protected prelight(_x: number, _y: number, _z: number, _nx: number, _ny: number, _nz: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(0, 0, 0);
  }

  /**
   * Place an authored static prop (an assets.json model from art/props: SM_<Name>):
   *   const lamp = this.placeProp('model.fixture.emergency', [0, 2.28, -18], { emitMaterial: redMat });
   *   this.placeProp('model.prop.mattress', [-1.95, 0, -1.25], { rotY: 97, soft: true });
   * Its visible meshes are baked into world space with prelight() and the authored
   * AO and batched, one draw call per texture, drawn once the scene calls
   * flushProps() (at the end of load(); enter() flushes anything left). Its
   * `UCX_` boxes become colliders that hug the visible mesh at the prop's
   * position, yaw and scale (`collide: false` = none; `soft` for cloth);
   * `emit_*` parts are drawn with `emitMaterial` (unlit, unsnapped) or left out;
   * `SOCKET_<Name>` empties come back as world positions. A prop placed here is
   * static (it never moves): a moving fixture (a swinging bulb) uses addModel.
   * Helpers and conventions: src/core/props.ts.
   */
  placeProp(assetId: string, pos: Vec3Tuple, opts: PlacePropOptions = {}): PropParts {
    const root = this.ctx.assets.getModel(assetId);
    const rotY = THREE.MathUtils.degToRad(opts.rotY ?? 0);
    const mirror = opts.mirrorY !== undefined;
    root.position.set(...pos);
    root.rotation.set(0, rotY, 0);
    if (opts.scale) root.scale.set(...opts.scale);
    root.updateMatrixWorld(true);
    const parts: PropParts = { emits: [], sockets: new Map(), colliders: [] };
    if (opts.collide !== false && !mirror) {
      for (const c of propColliders(root, pos, rotY, opts)) parts.colliders.push(this.collision.addBox(c));
    }
    root.traverse((o) => {
      // SOCKET_<Name> empties (Unreal static mesh sockets): where a fixture's light, halo or flame goes
      if (o.name.startsWith('SOCKET_')) {
        parts.sockets.set(o.name.slice(7), o.getWorldPosition(new THREE.Vector3()));
        return;
      }
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material) || mesh.name.startsWith('UCX_')) return;
      const src = mesh.material as THREE.MeshLambertMaterial;
      if (mesh.name.startsWith('emit_')) {
        const em = opts.emitMaterial;
        if (!em || mirror) return;
        if (src.map && !em.emissiveMap) em.emissiveMap = src.map;
        const e = new THREE.Mesh(undefined, em);
        const g = this.ownGeometry(e, mesh.geometry.clone());
        g.applyMatrix4(mesh.matrixWorld);
        g.deleteAttribute('color');
        e.name = mesh.name;
        e.matrixAutoUpdate = false;
        e.updateMatrix();
        this.scene.add(e);
        parts.emits.push(e);
        return;
      }
      const geo = bakePropMesh(mesh, this.prelightFn);
      if (mirror) mirrorGeometryY(geo, opts.mirrorY!);
      this.propBatches.add(geo, src.map ?? null, mirror, src.alphaTest || 0, opts.shadow === false);
    });
    return parts;
  }

  private prelightFn = (x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 => this.prelight(x, y, z, nx, ny, nz, out);

  /**
   * The scene's baked light at a world point for a surface facing (nx, ny, nz): prelight(),
   * read from outside (ViewArms' light probe lights the first-person hands with the same fake
   * light the props around them were baked with). Pure; allocation-free.
   * Unreal: the volumetric lightmap sample at the point.
   */
  bakedLightAt(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
    return this.prelight(x, y, z, nx, ny, nz, out);
  }

  /**
   * Merge the props placed so far into their batches (one static mesh per
   * texture, named `batch:prop:<texture>` / `batch:mirror:prop:<texture>`), add
   * them to the scene and return them. Call at the end of load().
   */
  protected flushProps(): THREE.Mesh[] {
    return this.propBatches.flush(this.scene);
  }

  // ---------------- level layouts (src/data/sets.json) and marks ----------------

  /** A set's rows (sets.json), or none (one warning) for an unknown set. */
  protected setPlacements(setId: string): readonly SetPlacement[] {
    const set = this.ctx.data.sets?.sets[setId];
    if (!set) {
      warnOnce(`set:${setId}`, `[sets] no set "${setId}" in sets.json`);
      return [];
    }
    return set.placements;
  }

  /** A set's named row (its `name`), e.g. where 1.2's radio stands; undefined (one warning) if none. */
  protected setEntry(setId: string, name: string): SetPlacement | undefined {
    const p = this.setPlacements(setId).find((r) => r.name === name);
    if (!p) warnOnce(`set:${setId}:${name}`, `[sets] set "${setId}" has no row named "${name}"`);
    return p;
  }

  /** Every model the given sets place and every atlas their glows draw (unique), for a scene's `assets`. */
  protected setAssets(...setIds: string[]): string[] {
    const out = new Set<string>();
    for (const id of setIds) {
      const set = this.ctx.data.sets?.sets[id];
      for (const p of set?.placements ?? []) out.add(p.asset);
      // an atlas glow's texture (the lit windows' states) is the set's too
      for (const g of set?.glows ?? []) if (g.atlas) out.add(g.atlas);
    }
    return [...out];
  }

  /**
   * Lay a level layout from sets.json down with placeProp, in order (the set's frame is
   * the scene's world frame, unless moved by `offset` / `rotY`):
   *   const placed = this.placeSet('okoye_shop', { emit: { glass: this.glassMat, scope: this.scopeMat } });
   *   placed.get('scope')?.sockets.get('Dial');
   * A row's `emit` slot takes the material of that name from `opts.emit` (absent = its
   * emit_ parts are not drawn); `variant` rows only with the same `opts.variant`; `water`
   * adds a film-thin water collider under it (named 'puddle') unless `opts.collide` is
   * false. Returns the parts of the named rows by name. Call flushProps() afterwards (the
   * end of load(), or per group of placements: each flush makes its own batches).
   */
  placeSet(setId: string, opts: PlaceSetOptions = {}): Map<string, PropParts> {
    const named = new Map<string, PropParts>();
    const rows = this.setPlacements(setId);
    const [ox, oy, oz] = opts.offset ?? [0, 0, 0];
    const turn = opts.rotY ?? 0;
    const r = THREE.MathUtils.degToRad(turn);
    const c = Math.cos(r);
    const s = Math.sin(r);
    const moved = !!opts.offset || turn !== 0;
    for (let i = 0; i < rows.length; i++) {
      const p = rows[i];
      if (p.variant !== undefined && p.variant !== opts.variant) continue;
      if (opts.filter && !opts.filter(p, i)) continue;
      const [x, y, z] = p.pos;
      const wx = moved ? x * c + z * s + ox : x;
      const wy = moved ? y + oy : y;
      const wz = moved ? -x * s + z * c + oz : z;
      const w = opts.within;
      if (w && (wx < w.minX || wx > w.maxX || wz < w.minZ || wz > w.maxZ)) continue;
      const emit = p.emit === undefined ? undefined : typeof opts.emit === 'function' ? opts.emit(p) : opts.emit?.[p.emit];
      const collide = opts.collide === false ? false : p.collide;
      const parts = this.placeProp(p.asset, moved ? [wx, wy, wz] : p.pos, {
        rotY: moved ? (p.rotY ?? 0) + turn : p.rotY,
        scale: p.scale,
        collide,
        soft: p.soft,
        surface: p.surface,
        emitMaterial: emit,
        mirrorY: p.mirrorY === undefined ? undefined : p.mirrorY + (moved ? oy : 0),
        shadow: p.shadow,
      });
      if (p.water && opts.collide !== false) {
        const [hx, hz] = p.water;
        this.collision.addBox({
          min: new THREE.Vector3(wx - hx, wy, wz - hz),
          max: new THREE.Vector3(wx + hx, wy + 0.012, wz + hz),
          rotY: THREE.MathUtils.degToRad((p.rotY ?? 0) + turn) || undefined,
          surface: 'water',
          name: 'puddle',
        });
      }
      if (p.name) named.set(p.name, parts);
      opts.each?.(p, parts, i);
    }
    return named;
  }

  /**
   * A mark of this scene (scenes.json `marks`): where someone stands and their yaw in
   * degrees (as addModel's rotYDeg: `yaw`, or turned to the mark's `face` point). Unknown:
   * one warning, the origin.
   */
  protected mark(name: string): { pos: Vec3Tuple; yaw: number; def: MarkDef | null } {
    const m = this.def.marks?.[name];
    if (!m) {
      warnOnce(`mark:${this.id}:${name}`, `[scenes] scene "${this.id}" has no mark "${name}"`);
      return { pos: [0, 0, 0], yaw: 0, def: null };
    }
    return { pos: m.pos, yaw: markYaw(m), def: m };
  }

  /**
   * Where a set's named row stands (sets.json, the set's frame): `setEntry(setId, name).pos`
   * without a literal fallback in scene code. Unknown: one warning and the origin, like mark();
   * tests/sceneDataRefs.test.ts fails the build on a name no set has, so a renamed or moved row
   * can never fall back silently to a stale copy of its old place.
   */
  protected setPos(setId: string, name: string): Vec3Tuple {
    return this.setEntry(setId, name)?.pos ?? ORIGIN;
  }

  /**
   * A scare target's shape (scenes.json `scareTargets`), resolved to world points once (enter()):
   * `at` (its mark + offset), the `pane` mesh name, the `figure` mark, the `glass` rectangle (centre
   * nudged `inset` along its normal toward the viewer). The scene adds only the live objects (the
   * figure model, a callback) and registers it with `ctx.scares.target`. Unknown: one warning, an
   * empty shape. Unreal: DT_ScareTargets.
   */
  protected scareTargetDef(name: string): {
    at: THREE.Vector3 | null;
    pane: string | null;
    figure: { pos: Vec3Tuple; yaw: number } | null;
    glass: { center: THREE.Vector3; normal: THREE.Vector3; width: number; height: number } | null;
  } {
    const t = this.def.scareTargets?.[name];
    if (!t) {
      warnOnce(`scareTarget:${this.id}:${name}`, `[scenes] scene "${this.id}" has no scareTargets "${name}"`);
      return { at: null, pane: null, figure: null, glass: null };
    }
    let at: THREE.Vector3 | null = null;
    if (t.at) {
      at = new THREE.Vector3(...this.mark(t.at).pos);
      if (t.offset) at.add(new THREE.Vector3(...t.offset));
    }
    const g = t.glass;
    const glass = g
      ? (() => {
          const normal = new THREE.Vector3(...g.normal).normalize();
          return { center: new THREE.Vector3(...this.mark(g.at).pos).addScaledVector(normal, g.inset ?? 0), normal, width: g.width, height: g.height };
        })()
      : null;
    const f = t.figure ? this.mark(t.figure) : null;
    return { at, pane: t.pane ?? null, figure: f ? { pos: f.pos, yaw: f.yaw } : null, glass };
  }

  /** A spawn of this scene (scenes.json `spawns`): Leah's feet. Unknown: one warning, the origin. */
  protected spawnPos(name = 'default'): Vec3Tuple {
    const s = this.def.spawns?.[name];
    if (!s) {
      warnOnce(`spawn:${this.id}:${name}`, `[scenes] scene "${this.id}" has no spawn "${name}"`);
      return ORIGIN;
    }
    return s.pos;
  }

  /**
   * A character fill rig of this scene (scenes.json `characterLights`, model frame: the shape
   * shared/characterLight.ts bakeCharacterLight takes). Unknown: one warning and a rig that adds
   * nothing (fill 0). Unreal: DT_CharacterLights.
   */
  protected characterLight(name: string): CharacterLightDef {
    const r = this.def.characterLights?.[name];
    if (!r) {
      warnOnce(`characterLight:${this.id}:${name}`, `[scenes] scene "${this.id}" has no characterLights "${name}"`);
      return NO_CHARACTER_LIGHT;
    }
    return r;
  }

  /**
   * A member of this scene's cast (scenes.json `cast`): model, mark, fill rig, takes by slot and
   * the acting numbers. Unknown: one warning and undefined. Unreal: DT_Cast.
   */
  protected castMember(id: string): CastMemberDef | undefined {
    const c = this.def.cast?.[id];
    if (!c) warnOnce(`cast:${this.id}:${id}`, `[scenes] scene "${this.id}" has no cast member "${id}"`);
    return c;
  }

  /** This scene's cast ids, in the order scenes.json lists them. */
  protected castIds(): string[] {
    return Object.keys(this.def.cast ?? {});
  }

  /**
   * A design number of this scene (scenes.json `tuning[key]`: a bare number or `{ value }`),
   * in the units it is written in (metres, seconds, dB...; the Unreal export converts). Absent:
   * one warning and `fallback`, so a scene keeps working while a key moves into data, and the
   * missing row shows in the console. Read it once (a field set in load()/enter()), never per
   * frame. Unreal: a DT_SceneTuning row (`<scene>__<key>`), read by the level's Blueprint.
   */
  protected tuningValue(key: string, fallback: number): number {
    const v = sceneTuningValue(this.def, key);
    if (v === undefined) {
      warnOnce(`tuning:${this.id}:${key}`, `[scenes] scene "${this.id}" has no tuning "${key}" in scenes.json: using ${fallback}`);
      return fallback;
    }
    return v;
  }

  /**
   * Place a model from assets.json. With `collide`, the collider is computed from
   * the model's own bounding box (measured in its unrotated local frame, then
   * registered with the same Y rotation), so swapping in a real GLB of a
   * different size needs only a path change in assets.json.
   */
  addModel(assetId: string, pos: Vec3Tuple, rotYDeg = 0, opts: AddModelOptions = {}): THREE.Object3D {
    const m = this.ctx.assets.getModel(assetId);
    const rotY = THREE.MathUtils.degToRad(rotYDeg);
    if (opts.collide) {
      // measure at the origin, unrotated (the asset's scale is kept)
      m.position.set(0, 0, 0);
      m.rotation.set(0, 0, 0);
      m.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(m);
      if (!box.isEmpty()) {
        // Collision rotates a box about its own centre, the model rotates about
        // its origin: move the box centre by the same rotation so they agree.
        const cx = (box.min.x + box.max.x) / 2;
        const cz = (box.min.z + box.max.z) / 2;
        const hx = (box.max.x - box.min.x) / 2;
        const hz = (box.max.z - box.min.z) / 2;
        const c = Math.cos(rotY);
        const s = Math.sin(rotY);
        const wx = pos[0] + cx * c + cz * s;
        const wz = pos[2] - cx * s + cz * c;
        this.collision.addBox({
          min: new THREE.Vector3(wx - hx, pos[1] + Math.max(0, box.min.y), wz - hz),
          max: new THREE.Vector3(wx + hx, pos[1] + box.max.y, wz + hz),
          rotY: rotY || undefined,
          surface: opts.surface,
          name: opts.name ?? assetId,
          soft: opts.soft || undefined,
        });
      }
    }
    m.position.set(...pos);
    m.rotation.set(0, rotY, 0);
    this.scene.add(m);
    return m;
  }
}

/** Options of BaseScene.placeSet. */
export interface PlaceSetOptions {
  /** Rows with a `variant` are placed only when it equals this (the flat's night-only CRT). */
  variant?: string;
  /** Materials for the rows' `emit` slots, by slot name (or a function of the row). */
  emit?: Record<string, THREE.MeshLambertMaterial | undefined> | ((p: SetPlacement) => THREE.MeshLambertMaterial | undefined);
  /** Turn of the whole set about the origin, degrees (as placeProp rotY), then `offset` (metres). */
  rotY?: number;
  offset?: Vec3Tuple;
  /** Only rows whose pivot (after the move) falls in this XZ box: what a window can see. */
  within?: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Only rows this accepts (index = the row's index in the set). */
  filter?: (p: SetPlacement, index: number) => boolean;
  /** false: no colliders at all (a view through a window, the title's key art). */
  collide?: boolean;
  /** Called after each row is placed (sockets, emits, colliders in `parts`). */
  each?: (p: SetPlacement, parts: PropParts, index: number) => void;
}

/** A mark's yaw in degrees (addModel rotYDeg: 0 = as authored, characters facing +Z): its `yaw`, or turned to `face`. */
const ORIGIN: Vec3Tuple = [0, 0, 0];
const NO_CHARACTER_LIGHT: CharacterLightDef = { fill: [0, 0, 0], dir: [0, 0, 1], wrap: 0, body: 0, faceFrom: 0, faceFull: 1 };

export function markYaw(m: MarkDef): number {
  if (m.face) return THREE.MathUtils.radToDeg(Math.atan2(m.face[0] - m.pos[0], m.face[1] - m.pos[2]));
  return m.yaw ?? 0;
}

/** A scene's tuning value (scenes.json `tuning[key]`, bare or `{ value }`), undefined when absent or not a finite number. */
export function sceneTuningValue(def: Pick<SceneDef, 'tuning'>, key: string): number | undefined {
  const t = def.tuning;
  if (!t || !Object.prototype.hasOwnProperty.call(t, key)) return undefined;
  const e = t[key];
  const v = typeof e === 'number' ? e : e?.value;
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

/** The culling cell of a pivot (sets.json `cullCell` m squares): "<ix>,<iz>". */
export function cellOf(x: number, z: number, size: number): string {
  return `${Math.floor(x / size)},${Math.floor(z / size)}`;
}

const NO_EMITTERS: readonly BakeEmitterDef[] = [];
/** playSound's scratch position (the audio system copies it). */
const _soundAt = new THREE.Vector3();

const warned = new Set<string>();
function warnOnce(key: string, msg: string): void {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(msg);
}

/** Planar UVs in metres per face, so textures tile at a constant world size. */
function worldScaleUVs(geo: THREE.BufferGeometry, metresPerRepeat: number): void {
  geo.computeBoundingBox();
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(nrm.getX(i));
    const ay = Math.abs(nrm.getY(i));
    let u: number;
    let v: number;
    if (ay > 0.5) {
      u = x;
      v = z;
    } else if (ax > 0.5) {
      u = z;
      v = y;
    } else {
      u = x;
      v = y;
    }
    uv.setXY(i, u / metresPerRepeat, v / metresPerRepeat);
  }
  uv.needsUpdate = true;
}
