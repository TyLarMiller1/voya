import * as THREE from 'three';
import type { GameContext } from '../../core/Game';
import { Takes } from '../flat/cast';
import { EyeLids } from '../shared/eyelids';
import type { CastMemberDef, SceneDef } from '../../data/schema';

/**
 * 1.4's family acting (June, Milo, Dana, Peter, and Leah's body on the back step): who looks at
 * whom, the body turns, the talking beats and emphasis, the wordless hellos, the sit on the
 * step and the eyelids. The scene (peterHome.ts) places the people and tells this module what
 * happens (a line starts or ends, a hello, a look, a nudge); everything here runs on game time
 * from `beforeTakes` / `afterTakes` (updateAnimations), allocation-free.
 *
 * Blueprint spec (Unreal: an Anim Blueprint per person plus a small "attention" component):
 *  - Takes: a base take (what they do when nobody needs them: A_<Name>_Idle, Dana's A_Dana_Stir)
 *    and, on each of their lines, talking beats: A_<Name>_Talk then _Talk2 alternating (the
 *    other hand), a TALK_GAP breath between beats while the line lasts (a montage slot fired on
 *    the dialogue line event). A talking take is its base keyed from t 0 with a hand on top, so
 *    the hand-back plays the base from the time the beat has reached (seamless). Dana's beat
 *    waits for the top of her stir's one-second circle (StirTalk at 0 is the stir at a whole
 *    circle) so the spoon never jumps.
 *  - Emphasis (additive layer, "is speaking"): nods and a head tilt on a slow pseudo-random
 *    rhythm and the chest leaning toward the listener (TALK_EMPH, radians), eased with the line.
 *  - Attention (Control Rig look-at, additive): the head turns first (HEAD_REACH either side of
 *    the body, HEAD_RATE), 40 % in the neck; the body follows after BODY_LAG s on a damped spring
 *    (BODY_SPRING) by the person's `turn` (Dana, at the pan, only a third). They turn to Leah
 *    within their engage radius (tuning `engage<Name>`, plus `engageHyst` to let go), while she
 *    is their conversation partner (until she walks `partnerLeave` m off), on a wordless hello,
 *    or while either of them talks. Someone else talking draws everyone's eyes (the body stays
 *    with Leah). Somebody whose line is done turns only their head (DONE_TURN of the body). Milo
 *    watches the TV when nobody needs him (his mark's `gaze`); Dana glances over her shoulder at
 *    Leah now and then (tuning `glance*`). A scene `look` point overrides all of it.
 *  - Wordless hello (ACK): a nod (ACK.nod s), a look over to whoever Leah should greet next
 *    (from ACK.pointAt for ACK.pointFor s), back to her; Peter's open hand is a talking beat.
 *  - Sitting (the back step): the SitStep take sets the pose; Peter looks at Leah while he
 *    talks (and for 3 s after his nudge), out over the yards otherwise; Leah at Peter while he
 *    talks to her. The nudge: Peter's spine_01 rolls toward her and back over 1.4 s.
 *  - Eyelids (`lidHold`, on the step): the scene drives the lids through the shared EyeLids
 *    (src/scenes/shared/eyelids.ts: `hold(open)` over the takes' baked blinks), so a held
 *    close-up never lands on a blink. Held at the rest opening (`hold(1)`); a blink (0.1 s shut, 0.05 held, 0.17 open) every 3.2-5.4 s only
 *    while the other one is talking (a listener's blinks), never while they speak or hold a
 *    silence on camera (a blink in progress snaps open when their own line starts). Their
 *    close-ups are on their own lines and the silences after them, so a held close-up never
 *    lands on shut eyes. Unreal: a Control Rig curve on eyelid_upper_l/r driven by
 *    "someone else is speaking".
 */

/**
 * The family, by id (the cast the scene code knows). What each one is lives in scenes.json 1_4
 * `cast` (DT_Cast): their model, how far the body turns to Leah (`turn`), their takes (base: what
 * they do when nobody talks to them; talk/talk2: the beats played on each of their lines), their
 * look-at head height and body box, and the greeting flag. Staged so the family reads as a family
 * from the front door: Dana at the cooker glancing over her shoulder now and then (trait `glance`): the
 * pan needs her, so her body turns only a little; Milo half-turned from the TV (trait `gaze`: his
 * mark's gaze point, scenes.json 1_4).
 */
export const PERSON_IDS = ['june', 'milo', 'dana', 'peter'] as const;
export type PersonId = (typeof PERSON_IDS)[number];

/** Is a speaker / interactable id one of the family? */
export function isPerson(id: string): id is PersonId {
  return (PERSON_IDS as readonly string[]).includes(id);
}

/** One member of the family as the acting reads it (scenes.json 1_4 `cast`, defaults filled in). */
export interface PersonDef {
  model: string;
  turn: number;
  seed: number;
  base: string;
  talk: string;
  talk2: string;
  gaze: boolean;
  glance: boolean;
  /** The flag set once Leah has greeted them. */
  hi: string;
  /** Head height above their feet (m), for the look-at. */
  head: number;
  /** Body collider: half width, height (m). */
  body: readonly [number, number];
  /** Their fill rig id (scenes.json 1_4 `characterLights`). */
  light: string;
}

/** The family's defs from the scene's cast (a missing one fails the load: tests/sceneDataRefs keeps them in the data). */
export function readFamily(def: SceneDef, sceneId: string): Record<PersonId, PersonDef> {
  const out = {} as Record<PersonId, PersonDef>;
  for (const id of PERSON_IDS) {
    const c: CastMemberDef | undefined = def.cast?.[id];
    if (!c) throw new Error(`[scenes] scene "${sceneId}" has no cast member "${id}" (scenes.json cast)`);
    out[id] = {
      model: c.model, turn: c.turn ?? 1, seed: c.seed ?? 0,
      base: c.takes?.base ?? '', talk: c.takes?.talk ?? '', talk2: c.takes?.talk2 ?? '',
      gaze: !!c.traits?.includes('gaze'), glance: !!c.traits?.includes('glance'), hi: c.flag ?? '', head: c.headHeight ?? 1.6, body: c.body ?? [0.23, 1.7], light: c.light ?? id,
    };
  }
  return out;
}

/** Seconds of breath between two talking beats (a random length in this range). */
const TALK_GAP = [0.35, 0.8] as const;
/** The talking emphasis (radians; `rate`: how fast it eases in and out, 1/s). */
const TALK_EMPH = { nod: 0.07, tilt: 0.045, lean: 0.05, rate: 4 };
const EMPH_NOD = TALK_EMPH.nod;
const EMPH_TILT = TALK_EMPH.tilt;
const EMPH_LEAN = TALK_EMPH.lean;
const EMPH_RATE = TALK_EMPH.rate;
/** The stir's circle (s): A_Dana_Stir and A_Dana_StirTalk run one circle a second (actingtakes.stir_pose). */
const STIR_CIRCLE = 1;
/** A wordless hello: the nod's length, when the look goes over to the next person and for how long, the whole beat (s). */
export const ACK = { nod: 0.6, pointAt: 0.55, pointFor: 1.4, total: 2.4 };
// (the per-frame code reads plain constants: a property load it has never run deoptimises it)
const ACK_NOD = ACK.nod;
const ACK_POINT_AT = ACK.pointAt;
const ACK_POINT_FOR = ACK.pointFor;
const ACK_TOTAL = ACK.total;
/** Someone whose line is done turns this much of their usual turn toward Leah (their head does the rest). */
const DONE_TURN = 0.3;
/** Seconds the head leads before the body follows; the body's damped spring (1/s^2, damping ratio, rad/s cap). */
const BODY_LAG = 0.3;
const BODY_SPRING = { k: 15, damp: 0.82, maxVel: 3.0 };
const SPRING_K = BODY_SPRING.k;
const SPRING_DAMP = 2 * Math.sqrt(BODY_SPRING.k) * BODY_SPRING.damp;
const SPRING_MAX_VEL = BODY_SPRING.maxVel;
/** The head's reach either side of the body (radians) and its follow rate (1/s). */
const HEAD_REACH = 1.35;
const HEAD_RATE = 5;
/** Peter's nudge on the step: its length (s) and the lean (radians). */
const NUDGE = { secs: 1.4, lean: 0.22 };
/** The scene-driven blink (s): shut, held, open; the gap between a listener's blinks (min, range). */
const BLINK = { shut: 0.1, held: 0.05, open: 0.17, every: 3.2, jitter: 2.2 };
const TAU = Math.PI * 2;

/** The design numbers the family's attention reads (scenes.json 1_4 `tuning`, read once by the scene). */
export interface FamilyTuning {
  /** Metres from Leah's eyes within which each turns to her. */
  engage: Record<PersonId, number>;
  /** Metres further she must go before they let go. */
  engageHyst: number;
  /** Metres: the conversation partner lets go when she walks this far off mid-talk. */
  partnerLeave: number;
  /** Dana's glances: every `every` + up to `jitter` s, held `hold` s, while Leah is within `range` m. */
  glance: { every: number; jitter: number; hold: number; range: number };
}

export interface Person {
  key: PersonId;
  /** Head height above the feet (m, cast `head`) and the greeting flag (cast `hello`; '' for Leah's body). */
  headH: number;
  hi: string;
  /** Leah's own body (the back step), not one of the family. */
  leah: boolean;
  obj: THREE.Object3D;
  head: THREE.Object3D | null;
  neck: THREE.Object3D | null;
  spine: THREE.Object3D | null;
  /** The spine for Peter's nudge on the step. */
  spine01: THREE.Object3D | null;
  baseYaw: number;
  yaw: number;
  /** 0..1 how far the body turns to Leah when she is talking with them. */
  turn: number;
  seed: number;
  headYaw: number;
  headPitch: number;
  talking: boolean;
  /** Where they look: Leah (null) or a fixed point. */
  look: THREE.Vector3 | null;
  attention: number;
  sit: boolean;
  /** Feet height: the floor, or what they stand on (June on the window chair). */
  baseY: number;
  /** The person's authored takes (one mixer, cross-faded), the base take and the talking beat. */
  takes: Takes;
  base: string;
  talkTake: string;
  talkSecs: number;
  /** The second talking take (the other hand, two beats), '' if none; its length. */
  talkTake2: string;
  talkSecs2: number;
  /** Scene time the talking beat hands back to the base take (-1: not playing). */
  talkUntil: number;
  /** Scene time the current talking take started (the base take resumes where it left off). */
  talkStart: number;
  /** Beats played this line (alternates Talk / Talk2), and when the next may start (-1: none). */
  beatN: number;
  nextBeat: number;
  /** Dana: a beat is waiting for the top of the stir's circle. */
  beatPending: boolean;
  /** Seconds into the base take (kept so a beat starts and hands back in phase). */
  baseClock: number;
  /** 0..1 the procedural talking emphasis, eased with the line. */
  talkEnv: number;
  /** A wordless hello: scene time it started (-10: none), and whom they point Leah to. */
  ackAt: number;
  ackPoint: THREE.Vector3;
  ackHasPoint: boolean;
  /** Leah has had their line (their `hi` flag): they no longer turn their body to her. */
  done: boolean;
  /** Body yaw velocity (rad/s) of the turn spring. */
  yawVel: number;
  /** Seconds they have been turned to Leah (the body follows the head after BODY_LAG). */
  engageT: number;
  engaged: boolean;
  /** Which way round they turn to someone straight behind them (kept, so they never flip). */
  turnSign: number;
  /** What they look at when nobody needs them (Milo: the TV), or null (straight ahead). */
  gaze: THREE.Vector3 | null;
  /** Dana's glances: scene time of the next, and until when the current one lasts. */
  glanceNext: number;
  glanceUntil: number;
  /** Bones the look turns (neck, head, spine_01, spine_02): their rest pose, put back before the takes each frame. */
  rest: { bone: THREE.Object3D; q: THREE.Quaternion }[];
  /** The upper eyelids (scaled along their bone: 1 shut), their open scale (the base take's), scene-driven or not. */
  lids: THREE.Object3D[];
  lidOpen: number;
  lidHold: boolean;
  /** The shared lid control (null: the model has no lid bones). */
  eyes: EyeLids | null;
  /** Scene time of the current scene-driven blink (-10: none) and of the next one. */
  blinkAt: number;
  blinkNext: number;
  /** Dana: glances over her shoulder (cast traits `glance`). */
  glance: boolean;
  // ---- this frame's working values (fields, so no number crosses a call)
  /** The look target, its horizontal distance and bearing. */
  tx: number;
  ty: number;
  tz: number;
  dist: number;
  toYaw: number;
  /** How far the head goes to the target (0..1), the body's goal yaw. */
  want: number;
  bodyWant: number;
  /** In a hello / listening to someone else / glancing / engaged last frame (the hysteresis). */
  acking: boolean;
  other: boolean;
  glancing: boolean;
  engagedLast: boolean;
  /** The talking emphasis's nod and tilt (radians). */
  nod: number;
  tilt: number;
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qw = new THREE.Quaternion();
const _qw2 = new THREE.Quaternion();
const _eye = new THREE.Vector3();

/**
 * The world rotation of `node`: its local rotation and every ancestor's, composed up the chain
 * (the models are unscaled or uniformly scaled, so this is matrixWorld's rotation). Pure
 * quaternion maths on the values the mixer and the turns above have just written: no matrix is
 * updated here (the renderer updates every world matrix once, before drawing), so a person's
 * head turn no longer recomputes their whole skeleton's matrices several times a frame.
 */
export function worldQuat(node: THREE.Object3D, out: THREE.Quaternion): THREE.Quaternion {
  out.copy(node.quaternion);
  let n = node.parent;
  while (n !== null) {
    out.premultiply(n.quaternion);
    n = n.parent;
  }
  return out;
}

/**
 * Rotate a bone about a WORLD axis, on top of what the mixer set, by the length of `rot` in
 * radians (a rotation vector: axis times angle). Allocation-free in every V8 tier: no number
 * crosses a call (a double passed to or returned from a call that is not inlined is boxed into a
 * fresh HeapNumber: animatePerson's ~4.6 kB a frame was these and its helpers'). No
 * matrix update either: the next turn reads the chain's quaternions (worldQuat).
 */
export function rotateBoneWorld(bone: THREE.Object3D, rot: THREE.Vector3): void {
  const lenSq = rot.x * rot.x + rot.y * rot.y + rot.z * rot.z;
  if (lenSq < 1e-12) return;
  worldQuat(bone, _qw);
  // the world axis in the bone's own frame (a rotation keeps the length: the angle)
  _axis.copy(rot).applyQuaternion(_qw.invert());
  const len = Math.sqrt(lenSq);
  const s = Math.sin(len * 0.5) / len;
  _axis.multiplyScalar(s);
  _q.set(_axis.x, _axis.y, _axis.z, Math.cos(len * 0.5));
  bone.quaternion.multiply(_q);
}

/** The open scale of a model's upper lids: the smallest scale its `take` keys on eyelid_upper_l (1 if none). */
function takeLidOpen(obj: THREE.Object3D, take: string): number {
  const clips = (obj.userData.animations as THREE.AnimationClip[] | undefined) ?? [];
  const clip = clips.find((c) => c.name === take);
  const track = clip?.tracks.find((t) => t.name === 'eyelid_upper_l.scale');
  if (!track) return 1;
  let min = 1;
  for (let i = 1; i < track.values.length; i += 3) if (track.values[i] < min) min = track.values[i];
  return min;
}

export class Family {
  readonly people = new Map<PersonId, Person>();
  /** The family in a fixed order (per-frame loops; Leah's body is not in it). */
  readonly list: Person[] = [];
  /** Leah's body on the back step (third-person shots), or null. */
  leahBody: Person | null = null;
  /** Who spoke last (and may still be talking). */
  speaker: Person | null = null;
  /** Who Leah is talking with (from their Talk prompt to the sequence's end): they hold her gaze. */
  partner: Person | null = null;
  /** Scene time (s), kept by the scene. */
  t = 0;
  /** Scene time of Peter's nudge on the step and of June's last hop (-10: none). */
  nudgeAt = -10.5;
  hopAt = -10.5;
  /** This frame's step (s) and whether Leah is in first-person play (afterTakes). */
  private dt = 0.016;
  private firstPerson = false;

  constructor(
    private readonly ctx: GameContext,
    private readonly tune: FamilyTuning,
    /** Who they are (scenes.json 1_4 `cast`, readFamily). */
    private readonly cast: Readonly<Record<PersonId, PersonDef>>,
  ) {}

  /** A member of the family on their model; `gaze` the point they watch when idle (or null). */
  add(key: PersonId, obj: THREE.Object3D, yaw: number, gaze: readonly number[] | undefined): Person {
    const d = this.cast[key];
    const p = this.make(key, false, obj, yaw, d.turn, d.seed, d.base, d.talk, d.talk2);
    p.gaze = d.gaze && gaze ? new THREE.Vector3(gaze[0], gaze[1], gaze[2]) : null;
    this.people.set(key, p);
    this.list.push(p);
    return p;
  }

  /** Leah's body for the third-person shots: her idle, no talking takes (she sits on the step). */
  addLeah(obj: THREE.Object3D, base: string, seed: number): Person {
    // (key: the attention tables need one; Leah's body uses none of Peter's numbers)
    this.leahBody = this.make('peter', true, obj, 0, 0, seed, base, '', '');
    return this.leahBody;
  }

  private make(key: PersonId, leah: boolean, obj: THREE.Object3D, yaw: number, turn: number, seed: number, base: string, talkTake: string, talk2: string): Person {
    // the bones the look turns, as loaded (the model's idle pose): put back before the takes each
    // frame. A take that keys them overwrites it; one that does not (the SitStep takes key no
    // neck or spine_01) would otherwise let the per-frame turns pile up.
    const rest: Person['rest'] = [];
    for (const n of ['neck_01', 'head', 'spine_01', 'spine_02']) {
      const b = obj.getObjectByName(n);
      if (b) rest.push({ bone: b, q: b.quaternion.clone() });
    }
    const takes = new Takes(obj);
    takes.play(base, 0, seed * 1.3);
    const clips = (obj.userData.animations as THREE.AnimationClip[] | undefined) ?? [];
    const talkClip = talkTake ? clips.find((c) => c.name === talkTake) : undefined;
    const talkClip2 = talk2 && talkTake ? clips.find((c) => c.name === talk2) : undefined;
    const lids: THREE.Object3D[] = [];
    for (const n of ['eyelid_upper_l', 'eyelid_upper_r']) {
      const b = obj.getObjectByName(n);
      if (b) lids.push(b);
    }
    // numeric fields start as doubles (-0, not the small integer 0) so V8 keeps them unboxed
    // in place from the first frame (the per-frame writes boxed fresh numbers)
    const D = -0;
    return {
      key, headH: this.cast[key].head + D, hi: leah ? '' : this.cast[key].hi, leah, obj, yaw: yaw + D, baseYaw: yaw + D, turn: turn + D, seed: seed + D,
      head: obj.getObjectByName('head') ?? null,
      neck: obj.getObjectByName('neck_01') ?? null,
      spine: obj.getObjectByName('spine_02') ?? null,
      spine01: obj.getObjectByName('spine_01') ?? null,
      headYaw: D, headPitch: D, talking: false, look: null, attention: D, sit: false, baseY: obj.position.y + D,
      takes, base, talkTake: talkClip ? talkTake : '', talkSecs: (talkClip?.duration ?? 0) + D, talkUntil: -1.5,
      talkTake2: talkClip2 ? talk2 : '', talkSecs2: (talkClip2?.duration ?? 0) + D,
      talkStart: D, beatN: 0, nextBeat: -1.5, beatPending: false, baseClock: seed * 1.3 + D, talkEnv: D,
      ackAt: -10.5, ackPoint: new THREE.Vector3(), ackHasPoint: false, done: false,
      yawVel: D, engageT: D, engaged: false, turnSign: 1,
      gaze: null,
      glanceNext: 3.5 + seed, glanceUntil: -1.5,
      rest,
      lids, lidOpen: takeLidOpen(obj, base) + D, lidHold: false, eyes: EyeLids.for(obj), blinkAt: -10.5, blinkNext: 2.5 + seed * 0.3,
      glance: !leah && this.cast[key].glance,
      tx: D, ty: D, tz: D, dist: D, toYaw: D, want: D, bodyWant: yaw + D,
      acking: false, other: false, glancing: false, engagedLast: false, nod: D, tilt: D,
    };
  }

  /** Everyone back to a still start (scene entry). */
  reset(): void {
    for (let i = 0; i < this.list.length; i++) {
      const p = this.list[i];
      p.yawVel = p.engageT = 0;
      p.engaged = false;
      p.glanceUntil = -1;
      p.ackAt = -10;
      p.nextBeat = -1;
      p.beatPending = false;
      p.talking = false;
    }
    this.partner = null;
    this.speaker = null;
  }

  // ---------------------------------------------------------------- lines and beats

  /** A line by `p` starts or ends (`on`): who talks, the beats, the lids (a blink after it). */
  setTalking(p: Person, on: boolean): void {
    p.talking = on;
    if (on) {
      this.speaker = p;
      p.beatN = 0;
      // a scene-driven blink in progress opens at once: the eyes are open on the line
      p.blinkAt = -10;
      this.talkBeat(p);
    } else {
      p.nextBeat = -1;
      p.beatPending = false;
    }
  }

  /**
   * A talking beat: the person's talking take (A_<Name>_Talk, then _Talk2, alternating),
   * cross-faded in, back to their base take at its end, continuing it where it left off. Dana
   * waits for the top of her stir's circle (beforeTakes) so the spoon never jumps.
   */
  talkBeat(p: Person): void {
    if (!p.talkTake || p.sit || p.takes.currentName !== p.base) return;
    if (p.key === 'dana' && !p.leah) {
      p.beatPending = true;
      return;
    }
    const second = p.talkTake2 !== '' && p.beatN % 2 === 1;
    p.takes.play(second ? p.talkTake2 : p.talkTake, 0.3);
    p.talkStart = this.t;
    const secs = (second ? p.talkSecs2 : p.talkSecs) - 0.4;
    p.talkUntil = this.t + (secs > 0.5 ? secs : 0.5);
    p.beatN++;
  }

  /** Dana's beat, on the top of the stir's circle: StirTalk from its start, in phase with the stir. */
  private startStirTalk(p: Person): void {
    p.beatPending = false;
    p.takes.play(p.talkTake, 0.15, 0);
    p.talkStart = this.t;
    const secs = p.talkSecs - 0.3;
    p.talkUntil = this.t + (secs > 0.5 ? secs : 0.5);
    p.beatN++;
  }

  /** A gesture without a line (handing something over, a pointer): one talking beat. */
  gesture(p: Person): void {
    p.beatN = 0;
    this.talkBeat(p);
  }

  /** A wordless hello: a nod, a look over at `next` (if any), back to Leah. Returns false while the last one runs. */
  acknowledge(p: Person, next: Person | null): boolean {
    if (this.t - p.ackAt < ACK.total) return false;
    p.ackAt = this.t;
    p.ackHasPoint = !!next;
    if (next) p.ackPoint.set(next.obj.position.x, next.baseY + next.headH, next.obj.position.z);
    return true;
  }

  /** On the step: hips on the tread at the mark, facing the yard, in the SitStep take; the lids scene-driven. */
  sit(p: Person, x: number, z: number, take: string): void {
    const obj = p.obj;
    obj.visible = true;
    obj.position.set(x, 0, z);
    p.baseY = 0;
    p.baseYaw = p.yaw = Math.PI;
    obj.rotation.y = Math.PI;
    p.sit = true;
    p.look = null;
    p.talkUntil = -1;
    p.takes.play(p.takes.has(take) ? take : p.base, 0);
    // the lids held at their rest opening (the takes' blinks replaced by the scene's)
    p.lidHold = p.eyes !== null;
    if (p.eyes) {
      p.lidOpen = p.eyes.restScale;
      p.eyes.hold(1);
    }
    p.blinkAt = -10;
    p.blinkNext = this.t + 1.2 + p.seed * 0.2;
    obj.updateMatrixWorld(true);
  }

  // ---------------------------------------------------------------- per frame

  /** Before BaseScene's idles and lip flap: the beats, the look bones back to rest, the takes. */
  beforeTakes(dt: number): void {
    const flags = this.ctx.flags;
    const t = this.t;
    for (let i = 0; i < this.list.length; i++) {
      const p = this.list[i];
      p.done = p.hi !== '' && !!flags.get(p.hi);
      const cur = p.takes.currentName;
      if (cur === p.base) p.baseClock += dt;
      if (p.talkUntil >= 0 && t >= p.talkUntil) {
        p.talkUntil = -1;
        if (!p.sit && (cur === p.talkTake || cur === p.talkTake2)) {
          // back to what they were doing, at the time the talking take has got to: a talking take
          // is its base keyed from t 0 with the hand on top (actingtakes.gesture), so the base
          // take at that time is the same pose with the hand down: a seamless hand-back
          p.baseClock = t - p.talkStart;
          p.takes.play(p.base, 0.4, p.baseClock);
        }
        // still talking: another beat after a breath (the other hand next)
        if (p.talking) p.nextBeat = t + TALK_GAP[0] + Math.random() * (TALK_GAP[1] - TALK_GAP[0]);
      }
      if (p.talking && p.nextBeat >= 0 && t >= p.nextBeat) {
        p.nextBeat = -1;
        this.talkBeat(p);
      }
      // Dana's beat starts on the top of a stir circle (StirTalk at 0 is the stir at a whole circle)
      if (p.beatPending && cur === p.base && p.baseClock % STIR_CIRCLE < dt * 1.5) this.startStirTalk(p);
      this.restBones(p);
      p.takes.update(dt);
    }
    const l = this.leahBody;
    if (l) {
      this.restBones(l);
      l.takes.update(dt);
    }
  }

  /** After BaseScene's idles and lip flap: the look turns, the body springs, the emphasis, the lids. */
  afterTakes(dt: number): void {
    const ctx = this.ctx;
    this.dt = dt;
    this.firstPerson = ctx.activeCamera === ctx.player.camera && ctx.state === 'playing';
    ctx.player.camera.getWorldPosition(_eye);
    const partner = this.partner;
    if (partner) {
      const dx = partner.obj.position.x - _eye.x;
      const dz = partner.obj.position.z - _eye.z;
      const r = this.tune.partnerLeave;
      if (dx * dx + dz * dz > r * r) this.partner = null;
    }
    for (let i = 0; i < this.list.length; i++) this.animate(this.list[i]);
    const l = this.leahBody;
    if (l && l.sit && l.obj.visible) {
      this.firstPerson = false;
      this.animate(l);
    }
  }

  private restBones(p: Person): void {
    for (let i = 0; i < p.rest.length; i++) p.rest[i].bone.quaternion.copy(p.rest[i].q);
  }

  /**
   * One person's attention, body turn, emphasis and lids, in small steps. The core
   * (aim, turn, pose) runs every frame in cutscenes and in play alike, so V8 has its type
   * feedback before it optimises it; what only happens in first-person play (turning to Leah,
   * Dana's glances, a hello's pointer, a listener's look, the talking emphasis) lives in its own
   * methods, so the first time one runs it cannot deoptimise the core (the ~4.6 kB a frame the
   * profiler saw was that: the core optimised during the opening, then thrown back to the
   * baseline tier, where every float is a fresh heap number, by the in-play branches' first run).
   * No number crosses a call: per-frame values travel in the Person's fields and `this.dt`.
   */
  private animate(p: Person): void {
    if (!p.obj.visible) return;
    this.aim(p);
    this.turn(p);
    this.pose(p);
    if (p.lidHold) this.lids(p);
  }

  /** Where they look this frame (p.tx/ty/tz) and how much (p.want). */
  private aim(p: Person): void {
    const pos = p.obj.position;
    p.tx = _eye.x;
    p.ty = _eye.y;
    p.tz = _eye.z;
    p.acking = !p.leah && this.t - p.ackAt < ACK_TOTAL;
    p.other = false;
    p.glancing = false;
    p.engaged = false;
    if (p.sit) this.aimOnStep(p);
    else if (this.firstPerson && !p.look) this.aimInPlay(p);
    const sp = this.speaker;
    // someone else talking draws the eyes, even of the one Leah is talking with, not of someone mid-hello
    if (sp !== null && sp !== p && sp.talking && !p.talking && !p.acking && !p.sit && !p.look && !p.leah && sp.obj.visible) this.aimAtSpeaker(p, sp);
    else if (!p.engaged && !p.glancing && !p.sit && !p.look && p.gaze) this.aimAtGaze(p);
    if (p.look) this.aimAtLook(p);
    else if (p.acking && p.ackHasPoint) this.aimAckPointer(p);
    p.engageT = p.engaged ? p.engageT + this.dt : 0;
    p.want = p.sit || p.look || p.engaged ? 1 : p.other ? 0.75 : p.glancing ? 0.85 : p.gaze && !p.leah ? 0.8 : 0;
    p.dist = Math.sqrt((p.tx - pos.x) * (p.tx - pos.x) + (p.tz - pos.z) * (p.tz - pos.z));
    p.toYaw = Math.atan2(p.tx - pos.x, p.tz - pos.z);
  }

  /** On the step: Peter looks out over the yards, or at Leah when he speaks to her (and after his nudge); Leah at Peter while he talks to her. */
  private aimOnStep(p: Person): void {
    const pos = p.obj.position;
    const peter = this.people.get('peter');
    if (!p.leah) {
      const lb = this.leahBody ? this.leahBody.obj.position : pos;
      const at = p.talking || this.t - this.nudgeAt < 3;
      p.tx = at ? lb.x : pos.x - 0.2;
      p.ty = at ? 0.78 : 1.0;
      p.tz = at ? lb.z : pos.z - 5;
    } else if (peter) {
      const pe = peter.obj.position;
      const at = this.speaker === peter && peter.talking;
      p.tx = at ? pe.x : pos.x + 0.3;
      p.ty = at ? 0.8 : 0.9;
      p.tz = at ? pe.z : pos.z - 5;
    }
  }

  /** In play: turned to Leah when talking, her partner, on a hello, or she has come up to them; Dana's glances. */
  private aimInPlay(p: Person): void {
    if (p.leah) return;
    const pos = p.obj.position;
    const sx = _eye.x - pos.x;
    const sz = _eye.z - pos.z;
    const leahDist = Math.sqrt(sx * sx + sz * sz);
    const reach = this.tune.engage[p.key] + (p.engagedLast ? this.tune.engageHyst : 0);
    p.engaged = p.talking || p === this.partner || p.acking || leahDist < reach;
    if (p.glance && !p.engaged) {
      // Dana's glances over her shoulder while Leah is about, now and then
      const g = this.tune.glance;
      if (leahDist < g.range && this.t >= p.glanceNext) {
        p.glanceUntil = this.t + g.hold;
        p.glanceNext = this.t + g.hold + g.every + Math.random() * g.jitter;
      }
      p.glancing = p.glanceUntil > this.t;
    }
  }

  /** A listener: look round at whoever is speaking (if they are in the room with you). */
  private aimAtSpeaker(p: Person, sp: Person): void {
    p.other = true;
    const pos = p.obj.position;
    const s = sp.obj.position;
    if ((s.x - pos.x) * (s.x - pos.x) + (s.z - pos.z) * (s.z - pos.z) < 30) {
      p.tx = s.x;
      p.ty = sp.baseY + sp.headH;
      p.tz = s.z;
    }
  }

  /** Nobody needs them: what they were watching (Milo: the TV). */
  private aimAtGaze(p: Person): void {
    const g = p.gaze!;
    p.tx = g.x;
    p.ty = g.y;
    p.tz = g.z;
  }

  private aimAtLook(p: Person): void {
    const l = p.look!;
    p.tx = l.x;
    p.ty = l.y;
    p.tz = l.z;
  }

  /** The hello's pointer: a look over at whoever Leah should see first, then back to her. */
  private aimAckPointer(p: Person): void {
    const a = this.t - p.ackAt;
    if (a <= ACK_POINT_AT || a >= ACK_POINT_AT + ACK_POINT_FOR) return;
    p.tx = p.ackPoint.x;
    p.ty = p.ackPoint.y;
    p.tz = p.ackPoint.z;
  }

  /** Attention eased toward `want`; the body on its damped spring toward its mark's facing or round to Leah. */
  private turn(p: Person): void {
    const dt = this.dt;
    const k3 = Math.min(dt * 3, 1);
    p.attention += (p.want - p.attention) * k3;
    p.engagedLast = p.engaged;
    if (p.sit) return;
    // the body: its mark's facing, or (once the head has led for BODY_LAG s) round to Leah on a
    // damped spring, so the turn has weight and settles instead of snapping
    p.bodyWant = p.baseYaw;
    if ((p.engaged && p.engageT > BODY_LAG) || p.look) this.bodyToward(p);
    let err = p.bodyWant - p.yaw;
    err -= TAU * Math.round(err / TAU);
    let vel = p.yawVel + (SPRING_K * err - SPRING_DAMP * p.yawVel) * dt;
    vel = Math.max(-SPRING_MAX_VEL, Math.min(SPRING_MAX_VEL, vel));
    p.yawVel = vel;
    p.yaw += vel * dt;
    p.obj.rotation.y = p.yaw;
  }

  /** The body's goal when turned to someone (a hello's pointer or a listener's head goes elsewhere: the body stays with Leah). */
  private bodyToward(p: Person): void {
    const pos = p.obj.position;
    const bodyTo = (p.acking || p.other) && !p.look ? Math.atan2(_eye.x - pos.x, _eye.z - pos.z) : p.toYaw;
    let rel = bodyTo - p.baseYaw;
    rel -= TAU * Math.round(rel / TAU);
    // someone right behind: keep turning the way they started (no flip across the back)
    const absRel = rel < 0 ? -rel : rel;
    if (absRel > 2.75) rel = absRel * p.turnSign;
    else p.turnSign = rel >= 0 ? 1 : -1;
    // someone whose line is done only half-turns: their head finds her, their body stays at their task
    const keep = p.done && !p.talking && p !== this.partner && !p.acking ? DONE_TURN : 1;
    const turn = p.look ? (p.turn > 0.6 ? p.turn : 0.6) : p.turn * keep;
    p.bodyWant = p.baseYaw + rel * turn;
  }

  /** The head (40 % of the turn in the neck), the dip of a turn, June's hop, the sit, the emphasis and a hello's nod. */
  private pose(p: Person): void {
    const dt = this.dt;
    const obj = p.obj;
    let headRel = p.toYaw - p.yaw;
    headRel -= TAU * Math.round(headRel / TAU);
    const yawT = (headRel < -HEAD_REACH ? -HEAD_REACH : headRel > HEAD_REACH ? HEAD_REACH : headRel) * p.attention;
    const headH = p.sit ? 0.85 : p.baseY + p.headH - 0.07;
    const pitchRaw = Math.atan2(p.ty - headH, p.dist > 0.3 ? p.dist : 0.3);
    const pitchT = (pitchRaw < -0.5 ? -0.5 : pitchRaw > 0.6 ? 0.6 : pitchRaw) * p.attention;
    const kh = Math.min(dt * HEAD_RATE, 1);
    p.headYaw += (yawT - p.headYaw) * kh;
    p.headPitch += (pitchT - p.headPitch) * kh;
    // the weight of a turn: they dip a little onto the turning foot; a little hop when June wins a round
    const vAbs = p.yawVel < 0 ? -p.yawVel : p.yawVel;
    // (Math.min and 0/1 factors, not a ternary that yields the constant 0 or 1 beside a computed
    // double: Maglev would box that double into a HeapNumber every frame)
    const dip = (p.sit ? 0 : 1) * 0.012 * Math.min(vAbs * 0.5, 1);
    const h = this.t - this.hopAt;
    const hopOn = p.key === 'june' && !p.leah && h >= 0 && h < 0.9 ? 1 : 0;
    const hop = hopOn * Math.abs(Math.sin(h * Math.PI * 3.3)) * 0.05 * Math.max(0, 1 - h / 0.9);
    obj.position.y = p.baseY - dip + hop;
    if (p.sit) this.applySit(p);
    // talking: the emphasis eases in with the line and out after it (TALK_EMPH)
    const envStep = EMPH_RATE * dt;
    p.talkEnv = p.talking ? Math.min(p.talkEnv + envStep, 1) : Math.max(p.talkEnv - envStep, 0);
    p.nod = 0;
    p.tilt = 0;
    if (p.talkEnv > 0) this.emphasis(p);
    // a wordless hello's nod: down and back up over ACK.nod s
    const ackT = this.t - p.ackAt;
    if (p.acking && ackT >= 0 && ackT < ACK_NOD) p.nod -= 0.2 * Math.sin((ackT / ACK_NOD) * Math.PI);
    // the turn: 40 % in the neck, the rest in the head; the pitch (and any nod) in the head
    if (p.neck) {
      _v.x = 0;
      _v.y = p.headYaw * 0.4;
      _v.z = 0;
      rotateBoneWorld(p.neck, _v);
    }
    if (p.head) {
      _v.x = 0;
      _v.y = p.headYaw * 0.6;
      _v.z = 0;
      rotateBoneWorld(p.head, _v);
      const a = p.yaw + p.headYaw;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const pitch = -p.headPitch - p.nod;
      _v.x = ca * pitch;
      _v.y = 0;
      _v.z = -sa * pitch;
      rotateBoneWorld(p.head, _v);
      _v.x = sa * p.tilt;
      _v.z = ca * p.tilt;
      rotateBoneWorld(p.head, _v);
    }
  }

  /** The talking emphasis (an additive layer): nods and a tilt on a slow rhythm, the chest leaning to the listener. */
  private emphasis(p: Person): void {
    const t = this.t;
    const s = p.seed;
    const e = p.talkEnv * p.talkEnv * (3 - 2 * p.talkEnv);
    p.nod = EMPH_NOD * e * (0.6 * Math.sin(t * 5.6 + s) + 0.4 * Math.sin(t * 10.7 + 2 * s));
    p.tilt = EMPH_TILT * e * Math.sin(t * 2.1 + 3 * s);
    if (p.spine) {
      const l = EMPH_LEAN * e;
      _v.x = Math.cos(p.yaw) * l;
      _v.y = 0;
      _v.z = -Math.sin(p.yaw) * l;
      rotateBoneWorld(p.spine, _v);
    }
  }

  /** On the step (the SitStep take sets the pose): the hips at the tread, and Peter's nudge. */
  private applySit(p: Person): void {
    const obj = p.obj;
    obj.position.y = p.baseY;
    const n = this.t - this.nudgeAt;
    if (!p.leah && n >= 0 && n < NUDGE.secs && p.spine01) {
      // he leans into her shoulder and back: a roll toward Leah's side (his right, facing the yard)
      _v2.set(0, 0, 1).applyQuaternion(worldQuat(obj, _qw2));
      rotateBoneWorld(p.spine01, _v2.multiplyScalar(-NUDGE.lean * Math.sin((n / NUDGE.secs) * Math.PI)));
    }
  }

  /** The scene-driven lids (`lidHold`): open; a blink now and then while the other one talks, never on their own line or silence. */
  private lids(p: Person): void {
    const t = this.t;
    const sp = this.speaker;
    const listening = sp !== null && sp !== p && sp.talking;
    if (listening && !p.talking && t >= p.blinkNext) {
      p.blinkAt = t;
      p.blinkNext = t + BLINK.every + Math.random() * BLINK.jitter;
    }
    const d = t - p.blinkAt;
    let k = d * 0; // a double from the start (a Smi 0 here boxes every blend below)
    if (d >= 0 && !p.talking) {
      if (d < BLINK.shut) {
        const u = d / BLINK.shut;
        k = u * u * (3 - 2 * u);
      } else if (d < BLINK.shut + BLINK.held) k = 1 + d * 0;
      else if (d < BLINK.shut + BLINK.held + BLINK.open) {
        const u = (d - BLINK.shut - BLINK.held) / BLINK.open;
        k = 1 - u * u * (3 - 2 * u);
      }
    }
    // EyeLids writes the lids: held open (1) less the blink's closure (0 = shut)
    const eyes = p.eyes!;
    eyes.hold(1 - k);
    eyes.apply(this.dt);
  }

  dispose(): void {
    for (let i = 0; i < this.list.length; i++) this.list[i].takes.dispose();
    this.leahBody?.takes.dispose();
  }
}
