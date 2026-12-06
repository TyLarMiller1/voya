import * as THREE from 'three';

/**
 * A model's idle clip on a loop (authored GLBs carry one, `A_<Name>_Idle`; see
 * art/README.md). Driven on game time by its scene (BaseScene.playIdle ->
 * SceneManager.update), so pause and hidden tabs freeze it. Bones the clip does
 * not key (the suited figure's head) stay free for scene code. update() does not
 * allocate: one mixer, one action, made once here.
 */
export class IdleAnimator {
  readonly mixer: THREE.AnimationMixer;
  readonly action: THREE.AnimationAction;

  constructor(
    readonly root: THREE.Object3D,
    clip: THREE.AnimationClip,
  ) {
    this.mixer = new THREE.AnimationMixer(root);
    this.action = this.mixer.clipAction(clip);
    this.action.setLoop(THREE.LoopRepeat, Infinity);
    this.action.play();
    // pose at once: a model must never show its bind (A-) pose for a frame
    this.mixer.update(0);
  }

  /** Advance (skipped while the model is hidden: an actor waiting for its shot). */
  update(dt: number): void {
    if (this.root.visible) this.mixer.update(dt);
  }

  /** Start the loop at `t` seconds (e.g. so two copies do not breathe in step). */
  setTime(t: number): void {
    this.mixer.setTime(t);
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
  }
}

/** The model's idle clip: the one named `*_Idle`, else its first clip; null for a model without animation (a placeholder). */
export function findIdleClip(root: THREE.Object3D, name?: string): THREE.AnimationClip | null {
  const clips = root.userData.animations as THREE.AnimationClip[] | undefined;
  if (!clips || clips.length === 0) return null;
  if (name) return clips.find((c) => c.name === name) ?? null;
  return clips.find((c) => /_Idle$/.test(c.name)) ?? clips[0];
}

/**
 * Leave a freshly loaded model standing in its idle's first frame instead of the bind
 * (A-) pose: clones copy the bones as posed, so a model placed without playIdle, and
 * the collider BaseScene.addModel measures from its bounds, match what is seen.
 */
export function poseAtIdle(root: THREE.Object3D): void {
  const clip = findIdleClip(root);
  if (!clip) return;
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).play();
  // no stop/uncache: deactivating would restore the bind pose; the mixer is
  // simply dropped (nothing else holds it)
  mixer.update(0);
}

// ---------------------------------------------------------------------------
// Lip flap: the `jaw` bone authored characters carry (art/lib/charkit.py jaw_bone;
// Leah and the cast). The idles never key it, so it is free for this. The face's
// expression is not driven here: the people kit's takes key the expression bones
// (`brow_l/r`, `lip_corner_l/r`: frightened, numb, grief; art/README.md "Expressions"),
// so whichever take a mixer plays (IdleAnimator, cast Takes, a cutscene) brings its face.
// ---------------------------------------------------------------------------

/** How far the jaw opens at talk(obj, 1) (charkit.JAW_OPEN_DEG). */
export const JAW_OPEN_RAD = (7 * Math.PI) / 180;

interface JawRig {
  bone: THREE.Bone;
  rest: THREE.Quaternion;
  /** The head's left-right axis in the jaw bone's own frame: turning about it opens the mouth. */
  axis: THREE.Vector3;
}

const jawRigs = new WeakMap<THREE.Object3D, JawRig | null>();
const _jawQ = new THREE.Quaternion();
const _jawM = new THREE.Matrix4();
const _jawP = new THREE.Vector3();
const _jawS = new THREE.Vector3();

function makeJawRig(root: THREE.Object3D): JawRig | null {
  let found: JawRig | null = null;
  root.traverse((o) => {
    const sk = (o as THREE.SkinnedMesh).isSkinnedMesh ? (o as THREE.SkinnedMesh).skeleton : null;
    if (found || !sk) return;
    const i = sk.bones.findIndex((b) => b.name === 'jaw');
    if (i < 0) return;
    const bone = sk.bones[i];
    // the jaw's bind orientation in the model's own space (+X = the character's left, the
    // frame the skinned mesh is bound in), from the skeleton's inverse bind matrix
    _jawM.copy(sk.boneInverses[i]).invert().decompose(_jawP, _jawQ, _jawS);
    const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(_jawQ.invert());
    found = { bone, rest: bone.quaternion.clone(), axis };
  });
  return found;
}

/**
 * Open the character's jaw by `amount` (0 shut .. 1 open, JAW_OPEN_RAD): call it each
 * frame while one of its lines plays (`talk(peter, lipFlap(t))`) and `talk(obj, 0)` when
 * the line ends. A model without a `jaw` bone (a placeholder) is ignored. Sets the bone's
 * rotation absolutely (rest x opening), before or after the idle's mixer update alike: the
 * idles never key the jaw. Allocation-free after the first call per model.
 */
export function talk(obj: THREE.Object3D, amount: number): void {
  let rig = jawRigs.get(obj);
  if (rig === undefined) {
    rig = makeJawRig(obj);
    jawRigs.set(obj, rig);
  }
  if (!rig) return;
  const a = (amount <= 0 ? 0 : amount >= 1 ? 1 : amount) * JAW_OPEN_RAD;
  rig.bone.quaternion.copy(rig.rest).multiply(_jawQ.setFromAxisAngle(rig.axis, a));
}

/**
 * Speech timing for the lip flap (seconds at a natural pace; SpeechFlap scales them to the
 * line's time by `minScale`..`maxScale`). A line read faster than this compresses, a line
 * given more time than it needs is spoken at this pace and the mouth rests after it.
 */
export const SPEECH = {
  /** One syllable (vowel group), open and shut: ~4.8 syllables a second. */
  syllable: 0.21,
  /** Between two words: the jaw nearly closes. */
  wordGap: 0.05,
  /** A comma, semicolon, colon or dash: shut. */
  comma: 0.3,
  /** A full stop, ? ! or an ellipsis: shut, longer. */
  stop: 0.5,
  /** Shut before the first syllable (the breath in), and at the end. */
  leadIn: 0.08,
  tail: 0.12,
  minScale: 0.3,
  maxScale: 1.3,
} as const;

/** Letters that open the mouth (a vowel group is one syllable). */
function isVowel(c: number): boolean {
  // a e i o u y, either case
  const l = c | 32;
  return l === 97 || l === 101 || l === 105 || l === 111 || l === 117 || l === 121;
}

function isWordChar(c: number): boolean {
  const l = c | 32;
  return (l >= 97 && l <= 122) || (c >= 48 && c <= 57) || c === 39 || c === 0x2019 || c > 0xbf;
}

/** Pause after char `c`: 2 = sentence stop, 1 = comma / dash, 0 = none. */
function pauseOf(c: number): number {
  if (c === 46 || c === 33 || c === 63 || c === 0x2026) return 2; // . ! ? …
  if (c === 44 || c === 59 || c === 58 || c === 0x2014 || c === 0x2013) return 1; // , ; : — –
  return 0;
}

/**
 * The jaw following a line's words (FEEL r1 #12: a free-running sine flapped through every
 * comma and full stop). start() lays the line out once, when it begins: one open-and-shut
 * per syllable (vowel group; a silent final e is not one), the mouth nearly closing between
 * words and staying shut through commas (SPEECH.comma) and sentence ends (SPEECH.stop),
 * scaled to the line's time. sample(t) is allocation-free (a cursor over a typed array that
 * grows only at start()). The same layout drives real VO until an envelope follower takes
 * over (Unreal: an Envelope Follower on the voice's audio component, or the VO's own curves).
 */
export class SpeechFlap {
  /** Per syllable: start, end, amplitude, joins (1 = joined to the one before, 2 = to the one after). */
  private seg = new Float32Array(64 * 4);
  private n = 0;
  private cursor = 0;
  private lastT = 0;
  /** Seconds into the line when the last syllable shuts. */
  end = 0;

  /** Lay out `text` over `secs` seconds of line time; `seed` varies the syllables' openings. */
  start(text: string, secs: number, seed = 0): void {
    // pass 1: the natural length
    let syl = 0;
    let gaps = 0;
    let commas = 0;
    let stops = 0;
    let inWord = false;
    let groups = 0;
    let inVowel = false;
    let lastVowelE = false;
    let wordLen = 0;
    const len = text.length;
    for (let i = 0; i <= len; i++) {
      const c = i < len ? text.charCodeAt(i) : 32;
      if (isWordChar(c)) {
        if (!inWord) {
          inWord = true;
          groups = 0;
          wordLen = 0;
          inVowel = false;
        }
        wordLen++;
        const v = isVowel(c);
        if (v && !inVowel) groups++;
        inVowel = v;
        lastVowelE = v && (c | 32) === 101;
        continue;
      }
      if (inWord) {
        inWord = false;
        syl += wordSyllables(groups, lastVowelE, wordLen);
        gaps++;
      }
      const p = pauseOf(c);
      if (p === 2) stops++;
      else if (p === 1) commas++;
    }
    const natural = syl * SPEECH.syllable + gaps * SPEECH.wordGap + commas * SPEECH.comma + stops * SPEECH.stop;
    const avail = Math.max(0.2, secs - SPEECH.leadIn - SPEECH.tail);
    const k = natural > 0 ? Math.min(SPEECH.maxScale, Math.max(SPEECH.minScale, avail / natural)) : 1;
    if (this.seg.length < syl * 4) this.seg = new Float32Array(Math.ceil(syl * 1.5) * 4);

    // pass 2: the syllables
    let t = SPEECH.leadIn;
    let n = 0;
    inWord = false;
    let wStart = 0;
    for (let i = 0; i <= len; i++) {
      const c = i < len ? text.charCodeAt(i) : 32;
      if (isWordChar(c)) {
        if (!inWord) {
          inWord = true;
          wStart = i;
          groups = 0;
          wordLen = 0;
          inVowel = false;
        }
        wordLen++;
        const v = isVowel(c);
        if (v && !inVowel) groups++;
        inVowel = v;
        lastVowelE = v && (c | 32) === 101;
        continue;
      }
      if (inWord) {
        inWord = false;
        const ns = wordSyllables(groups, lastVowelE, wordLen);
        for (let s = 0; s < ns && n < this.seg.length / 4; s++) {
          const o = n * 4;
          const d = SPEECH.syllable * k;
          // opening varies by syllable: stressed ones open wide, short ones barely part
          const h = Math.sin((wStart + s) * 12.9898 + seed * 78.233) * 43758.5453;
          this.seg[o] = t;
          this.seg[o + 1] = t + d;
          this.seg[o + 2] = 0.5 + 0.5 * (h - Math.floor(h));
          this.seg[o + 3] = (s > 0 ? 1 : 0) | (s < ns - 1 ? 2 : 0);
          t += d;
          n++;
        }
        t += SPEECH.wordGap * k;
      }
      const p = pauseOf(c);
      if (p === 2) t += SPEECH.stop * k;
      else if (p === 1) t += SPEECH.comma * k;
    }
    this.n = n;
    this.end = n ? this.seg[(n - 1) * 4 + 1] : 0;
    this.cursor = 0;
    this.lastT = 0;
  }

  /** Jaw amount (0 shut .. 1 open) `t` seconds into the line. Allocation-free. */
  sample(t: number): number {
    const seg = this.seg;
    if (t < this.lastT) this.cursor = 0;
    this.lastT = t;
    while (this.cursor < this.n && t >= seg[this.cursor * 4 + 1]) this.cursor++;
    if (this.cursor >= this.n) return 0;
    const o = this.cursor * 4;
    const s0 = seg[o];
    if (t < s0) return 0;
    const u = (t - s0) / (seg[o + 1] - s0);
    let v = Math.sin(u * Math.PI);
    // inside a word the jaw only half-closes between syllables
    const joins = seg[o + 3];
    if ((joins & 1 && u < 0.5) || (joins & 2 && u >= 0.5)) v = 0.22 + 0.78 * v;
    return v * seg[o + 2];
  }
}

/** Syllables in a word from its vowel groups: a silent final e is not one; at least one. */
function wordSyllables(groups: number, endsInE: boolean, len: number): number {
  let s = groups;
  if (endsInE && groups > 1 && len > 3) s--;
  return s < 1 ? 1 : s;
}

/**
 * A speech-like jaw amount for `t` seconds into a line: syllables at ~3-5 Hz that close
 * fully between them, swelling and dropping over phrases; `seed` keeps two speakers out of
 * step. Pure; feed it to talk(). It knows nothing of the words: prefer SpeechFlap (through
 * BaseScene.registerSpeaker), which shuts the mouth on commas and full stops.
 */
export function lipFlap(t: number, seed = 0): number {
  const syl = Math.sin(t * 25.1 + seed) * 0.62 + Math.sin(t * 15.7 + seed * 1.7) * 0.38;
  const phrase = 0.6 + 0.4 * Math.sin(t * 1.9 + seed * 0.53);
  return syl > 0 ? syl * phrase : 0;
}
