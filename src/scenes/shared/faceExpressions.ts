import * as THREE from 'three';
import { clonePS1 } from '../../rendering/ps1Material';

/**
 * Face expressions, the PS1 way: a texture swap on the head. The people kit paints every
 * expression of a character as a whole variant of its atlas (art/lib/peoplekit.py
 * FACE_EXPRESSIONS / save_expressions: the brows, lids, mouth corners, forehead and cheeks
 * moved, everything else identical), shipped as public/assets/textures/faces/T_<Name>_<Expr>_D.png
 * and listed in assets.json as `tex.face.<key>.<expr>`; the neutral face is the character's own
 * atlas (T_<Name>_D, the GLB's). Characters: leah, peter, okoye, okoye_young, dana, mother,
 * father, leah_young. sad, smile and fear are painted for most of them; `FACE_PAINTED` lists
 * the sets that differ: `rolled` (the eyes rolled back, the whites under a heavy lid: 2.7's
 * soul pull) only for Leah; P.1's family has `terror`, `cry` (the mother, young Leah) and
 * `shout` (the father), and the father and young Leah no smile.
 *
 * Use (scene code):
 *   readonly assets = [..., ...faceAssetIds('leah', 'peter')];   // preload the variants
 *   enter():  this.leahFace = FaceExpressions.for(leahModel, ctx.assets);  // null: no variants
 *   on a beat: this.leahFace?.set('sad');  ...  this.leahFace?.set('neutral');
 *   or the one-liner setExpression(model, 'sad', ctx.assets) (one FaceExpressions per model).
 * A cut to a close-up sets the expression on the cut (the swap is instant: one map change on
 * a material of the model's own, no recompile). `FACE_LIDS[expr]` is the matching eyelid cue
 * for EyeLids.hold (sad lids a little lower, fear wider); the scene applies it if it drives lids.
 *
 * Materials: `for()` gives the model's head material (the one sampling T_<Name>_D) a copy of
 * its own (userData.instanceMaterial: BaseScene.dispose frees it), never touching the asset
 * cache's shared material, so other clones keep their face. The variant textures hang on that
 * copy as extra properties (`face_<expr>`), so Renderer.warm uploads them with the scene and
 * AssetManager.release keeps them while the model is live. They are set to glTF's flipY = false
 * (the atlas's UVs are the GLB's). A variant that is missing (no file, not preloaded yet)
 * leaves the face as it is: set() returns false, nothing breaks.
 *
 * Allocation-free after `for()`; set() is a beat-time call, not a per-frame one.
 *
 * Unreal: MI_<Name> exposes a texture parameter FaceTexture (T_<Name>_D default; T_<Name>_Sad_D,
 * _Smile_D, _Fear_D (and Leah's _Rolled_D) imported beside it), set from the Level Sequence by a material parameter
 * track per beat (or one 2x2 flipbook atlas and a FaceIndex scalar); the lid cue is the
 * LidsOverride float the EyeLids map describes (src/scenes/shared/eyelids.ts).
 */

export const FACE_EXPRESSIONS = ['neutral', 'sad', 'smile', 'fear', 'rolled', 'terror', 'cry', 'shout'] as const;
export type FaceExpression = (typeof FACE_EXPRESSIONS)[number];

/** The eyelid opening each expression asks for (EyeLids.hold: 1 = the character's rest opening). */
export const FACE_LIDS: Readonly<Record<FaceExpression, number>> = { neutral: 1, sad: 0.82, smile: 0.9, fear: 1.2, rolled: 0.9, terror: 1.2, cry: 0.7, shout: 1.1 };

/** The variants every character has painted (asset id keys), unless FACE_PAINTED lists its own. */
const FACE_DEFAULT: readonly FaceExpression[] = ['sad', 'smile', 'fear'];

/**
 * Characters whose painted set differs from FACE_DEFAULT: Leah's `rolled` (2.7's soul pull);
 * P.1's family (art/build_parents.py, art/build_leah_young.py NIGHT_FACES: `terror`, `cry`,
 * `shout`, driven by src/scenes/flat/acting.ts).
 */
export const FACE_PAINTED: Readonly<Record<string, readonly FaceExpression[]>> = {
  leah: ['sad', 'smile', 'fear', 'rolled'],
  mother: ['sad', 'smile', 'fear', 'terror', 'cry'],
  father: ['sad', 'fear', 'terror', 'shout'],
  leah_young: ['sad', 'fear', 'terror', 'cry'],
};

/** Whether character `key` has a variant painted for `expr` (neutral: always). */
export function hasFaceVariant(key: string, expr: FaceExpression): boolean {
  return expr === 'neutral' || (FACE_PAINTED[key] ?? FACE_DEFAULT).includes(expr);
}

/** Atlas name (T_<Name>_D) -> the character's key in the asset ids. */
const FACE_KEYS: Readonly<Record<string, string>> = {
  Leah: 'leah',
  Peter: 'peter',
  Okoye: 'okoye',
  OkoyeYoung: 'okoye_young',
  Dana: 'dana',
  Mother: 'mother',
  Father: 'father',
  LeahYoung: 'leah_young',
};

/** Characters that have expression variants (asset id keys). */
export const FACE_CHARACTERS: readonly string[] = Object.values(FACE_KEYS);

const ATLAS = /\/T_([A-Za-z]+)_D\.png$/;
/** A face material copy's neutral atlas (the GLB's shared texture). */
const faceBases = new WeakMap<THREE.Material, THREE.Texture>();

export function isFaceExpression(x: unknown): x is FaceExpression {
  return typeof x === 'string' && (FACE_EXPRESSIONS as readonly string[]).includes(x);
}

/** The asset id of a character's expression variant (`tex.face.leah.sad`); neutral has none. */
export function faceAssetId(key: string, expr: Exclude<FaceExpression, 'neutral'>): string {
  return `tex.face.${key}.${expr}`;
}

/** Every variant asset of these characters, for a scene's `assets` list (preloaded with the scene). */
export function faceAssetIds(...keys: string[]): string[] {
  const out: string[] = [];
  for (const k of keys) for (const e of FACE_EXPRESSIONS) if (e !== 'neutral' && hasFaceVariant(k, e)) out.push(faceAssetId(k, e));
  return out;
}

/** What FaceExpressions needs of AssetManager (a fake in the unit tests). */
export interface FaceAssetSource {
  has(id: string): boolean;
  getTexture(id: string): THREE.Texture;
  isPlaceholder(id: string): boolean;
  readonly cachedIds: string[];
}

interface FaceSlot {
  mat: THREE.MeshLambertMaterial;
  base: THREE.Texture;
}

export class FaceExpressions {
  private expr: FaceExpression = 'neutral';

  private constructor(
    /** The character's key (`leah`, `okoye_young`, ...). */
    readonly key: string,
    private readonly slots: readonly FaceSlot[],
    private readonly assets: FaceAssetSource,
  ) {
    for (let i = 0; i < slots.length; i++) slots[i].mat.map = slots[i].base;
    this.attachLoaded();
  }

  /**
   * The expressions of `model` (a clone from AssetManager), or null when it has no head atlas
   * with variants. Gives the head material a copy of the model's own (see the module comment).
   * `inPlace`: swap the maps of the model's prelit materials directly (bakeCharacterLight's
   * baked copies are the scene's own and share a gain uniform a copy would lose); any other
   * material is still copied first.
   */
  static for(model: THREE.Object3D, assets: FaceAssetSource, opts?: { inPlace?: boolean }): FaceExpressions | null {
    let key: string | null = null;
    const copies = new Map<THREE.Material, THREE.MeshLambertMaterial>();
    const slots: FaceSlot[] = [];
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      const src = mesh.material as THREE.MeshLambertMaterial;
      // a second for() on the same clone finds the copy the first one made: its base is kept on it
      // in place only for a prelit (baked) copy, which is always the scene's own; anything else
      // may be the asset cache's shared material and is copied as usual
      if (opts?.inPlace && !src.userData.faceMaterial && src.defines?.PS1_BAKED !== undefined) {
        src.userData.faceMaterial = true;
        if (src.map) faceBases.set(src, src.map);
      }
      const own = src.userData.faceMaterial === true;
      const base = own ? (faceBases.get(src) ?? null) : src.map;
      const uri = base?.userData.sharedUri as string | undefined;
      const m = uri ? ATLAS.exec(uri) : null;
      const k = m ? FACE_KEYS[m[1]] : undefined;
      if (!k || !base) return;
      key = k;
      let copy = copies.get(src);
      if (!copy) {
        if (own) {
          copy = src;
        } else {
          copy = clonePS1(src);
          copy.userData.instanceMaterial = true;
          copy.userData.faceMaterial = true;
          faceBases.set(copy, base);
        }
        copies.set(src, copy);
        slots.push({ mat: copy, base });
      }
      mesh.material = copy;
    });
    if (!key || !slots.length) return null;
    return new FaceExpressions(key, slots, assets);
  }

  /** The expression on the face now. */
  get current(): FaceExpression {
    return this.expr;
  }

  /** Whether a variant is loaded and can be shown (neutral always can). */
  has(expr: FaceExpression): boolean {
    return expr === 'neutral' || this.texture(expr) !== null;
  }

  /**
   * Show `expr` (instant). False (and the face unchanged) when its variant is missing or not
   * loaded yet; true when shown (or already showing).
   */
  set(expr: FaceExpression): boolean {
    if (expr === this.expr) return true;
    const tex = expr === 'neutral' ? null : this.texture(expr);
    if (expr !== 'neutral' && !tex) return false;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      s.mat.map = tex ?? s.base;
    }
    this.expr = expr;
    return true;
  }

  /** The loaded variant texture for `expr` (prepared for the atlas's UVs), or null. */
  private texture(expr: Exclude<FaceExpression, 'neutral'>): THREE.Texture | null {
    const id = faceAssetId(this.key, expr);
    if (!this.assets.has(id) || this.assets.isPlaceholder(id) || !this.assets.cachedIds.includes(id)) return null;
    const t = this.assets.getTexture(id);
    if (!t.userData.faceAtlas) {
      // the GLB atlas's UVs: glTF images are not flipped
      t.flipY = false;
      t.userData.faceAtlas = true;
      t.needsUpdate = true;
    }
    const rec = this.slots[0].mat as unknown as Record<string, unknown>;
    if (rec[`face_${expr}`] !== t) for (let i = 0; i < this.slots.length; i++) (this.slots[i].mat as unknown as Record<string, unknown>)[`face_${expr}`] = t;
    return t;
  }

  /** Hang every loaded variant on the materials now (Renderer.warm uploads them with the scene). */
  private attachLoaded(): void {
    for (let i = 0; i < FACE_EXPRESSIONS.length; i++) {
      const e = FACE_EXPRESSIONS[i];
      if (e !== 'neutral' && hasFaceVariant(this.key, e)) this.texture(e);
    }
  }
}

const byModel = new WeakMap<THREE.Object3D, FaceExpressions | null>();

/**
 * One-liner: set `model`'s expression (its FaceExpressions made on first use and kept with the
 * model). False when the model has no variants or this one is not loaded.
 */
export function setExpression(model: THREE.Object3D, expr: FaceExpression, assets: FaceAssetSource): boolean {
  let f = byModel.get(model);
  if (f === undefined) {
    f = FaceExpressions.for(model, assets);
    byModel.set(model, f);
  }
  return f ? f.set(expr) : false;
}
