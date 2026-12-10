import * as THREE from 'three';
import type { GameContext } from '../core/Game';
import type { GameScene } from '../core/BaseScene';
import type { System } from '../core/types';
import type { InteractableDef, MarkDef } from '../data/schema';
import { keyLabel, padLabel } from '../ui/keyLabel';

/** Farthest an interactable can be (metres, eye to its centre) and still offer a prompt. */
export const INTERACT_RANGE = 2;
/** Minimum cosine between the view direction and the direction to the item (about 14 degrees). */
export const INTERACT_LOOK_DOT = 0.97;
/**
 * Focus hysteresis: the item already focused keeps its prompt down to this cosine (about 17
 * degrees), and another item takes the focus only when its view dot beats the focused one's by
 * INTERACT_SWITCH_MARGIN. Two items close together (1.1's photo and deadbolt) and the head bob at
 * the cone's edge no longer flip the prompt between them and nothing.
 */
export const INTERACT_HOLD_DOT = 0.955;
/** Radians (about 1.5 degrees) a rival must be nearer the view's centre than the focused item. */
export const INTERACT_SWITCH_MARGIN = 0.026;
/**
 * Up close the cone is too tight to be fair: pressed against a door, its handle is 50 degrees
 * under a level look, and 14 degrees is a 9 cm circle at arm's length (the owner's Phase 8 note:
 * "get too close to a door and you can't open it"). So an item is also in view when the view ray
 * passes within its `radius` (its rough size, scenes.json) of its aim point: the cone widens to
 * the angle that radius subtends from the eye, asin(radius / distance), never past
 * INTERACT_NEAR_MAX_DEG off the view's centre (she still has to face it). From a step back the
 * subtended angle is under the cone's 14 degrees and nothing changes. An item in the cone proper
 * always beats one that is only in view by this rule, so a small thing aimed at (a lock on the
 * door) is never taken over by the big thing behind it (the door).
 */
export const INTERACT_NEAR_MAX_DEG = 60;
const LOOK_ANGLE = Math.acos(INTERACT_LOOK_DOT);
const NEAR_MAX = (INTERACT_NEAR_MAX_DEG * Math.PI) / 180;
/** Near-rule candidates rank just inside the cone's edge, in the order of their own angles. */
const NEAR_RANK = LOOK_ANGLE - 1e-3;
const HOLD_ANGLE = Math.acos(INTERACT_HOLD_DOT);

/** What can block the view of an item: CollisionWorld (scene colliders), or a fake in tests. */
export interface SightBlocker {
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): unknown;
}

const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _to = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _snd = new THREE.Vector3();
/** Played when an examine is used and the interactable has no `sound` of its own. */
export const INTERACT_SOUND = 'ui.interact';

/**
 * An interactable as the scene uses it: its own `pos`, or, with `at`, its mark's position plus
 * `offset` (scenes.json; a lock on the door, the TV's screen: the fixture's anchor and the point
 * Leah uses it by are one number). A new object only when `at` resolves (once, at scene entry).
 * Unknown mark: its own `pos` if any, else the origin (validation rejects both cases).
 */
export function resolveInteractable(def: InteractableDef, marks?: Record<string, MarkDef>): InteractableDef {
  if (def.at === undefined) return def;
  const p = marks?.[def.at]?.pos ?? def.pos ?? [0, 0, 0];
  const o = def.offset ?? [0, 0, 0];
  return { ...def, pos: [p[0] + o[0], p[1] + o[1], p[2] + o[2]] };
}

/** Reused event payloads: focus changes and uses are rare, but nothing here allocates per frame. */
const FOCUS = { id: null as string | null };
const USE = { id: '' };

/**
 * Look-at interaction: while playing, the interactable Leah is looking
 * straight at (view cone dot > 0.97) within 2 m, with nothing solid in
 * between, shows its prompt ("[E] Examine"); Interact plays its examine
 * sequence and runs its actions.
 *
 * - Focus is held with hysteresis: the focused item keeps its prompt out to
 *   INTERACT_HOLD_DOT and a rival must sit INTERACT_SWITCH_MARGIN nearer the
 *   view's centre to take it (no flicker between two items side by side). No
 *   prompt shows over a black screen (fade above 0.95: a scene's first frame).
 * - Line of sight: a ray from the eye to the item (CollisionWorld.raycast
 *   over the scene's colliders) that hits anything before `radius` short of
 *   the item's centre hides it: no examining through walls or closed doors.
 *   `radius` (the object's rough size) keeps its own collider, or the crate
 *   it sits on, from hiding it.
 * - A tall item (`height`, scenes.json: 2.7's lot wall, every door) is a vertical span from `pos` up: the cone
 *   aims at the point of the span level with the view ray, so it prompts looking level pressed
 *   against it and looking down from a step back alike.
 * - Up close an item is in view when the view ray passes within its `radius` of that aim point
 *   (INTERACT_NEAR_MAX_DEG): a door opens from right up against it, looking at the door and not
 *   only at its handle. Unreal: a sphere overlap of that radius on the interaction trace.
 * - The prompt's key is the key bound to Interact right now
 *   (settings.binding('interact')), or the pad button (ui.json
 *   controls.pad.interact) when the gamepad was used last. It is rewritten
 *   only when the target, the binding or the device changes.
 * - Events: interact:focus { id | null } when the target changes,
 *   interact:use { id } when the player uses it (payloads are reused).
 * - Using it makes a sound: its `sound` (scenes.json, an assets.json id, played
 *   at `pos`, captioned from subtitles.json: a locked door's rattle and
 *   "[The door rattles. Locked.]"), else, for an examine, `ui.interact` (a soft
 *   touch, voice bus). Unreal: the interactable's Use Sound.
 * - Examine lines play on the 'main' dialogue channel, so a phone call
 *   ('phone' channel) carries on underneath. While a lockInput sequence
 *   plays (dialogue.inputLocked), or a progression sequence plays on 'main'
 *   (dialogue.progressionPlaying: a line the scene's progress waits on), or a
 *   choice plate waits for a pick (dialogue.choosing: Interact confirms it), the
 *   prompt is held and nothing can be used: no examine or interactable
 *   cutscene can cut a line a scene waits on. Unreal: the interaction
 *   subsystem refuses uses while the dialogue subsystem reports either.
 */
export class InteractionSystem implements System {
  readonly items = new Map<string, InteractableDef>();
  /** Same defs as an array: iterated every frame without an iterator allocation. */
  private list: InteractableDef[] = [];
  /** The interactable under the player's gaze, or null. */
  target: InteractableDef | null = null;
  private shown: InteractableDef | null = null;
  private shownKey = '';
  /** Key label cache: rebuilt when the binding or the device changes. */
  private keyDirty = true;
  private keyText = '';
  private keyDevice: 'kbm' | 'gamepad' | '' = '';

  init(ctx: GameContext): void {
    ctx.events.on('settings:changed', ({ key }) => {
      if (key === 'keyBindings' || key === 'padBindings' || key === 'padLayout' || key === 'padGlyphs') this.keyDirty = true;
    });
  }

  onSceneEnter(scene: GameScene): void {
    this.clear();
    const marks = scene.def.marks;
    for (const def of scene.def.interactables ?? []) this.register(resolveInteractable(def, marks));
  }

  onSceneExit(_scene: GameScene, ctx: GameContext): void {
    this.clear();
    this.show(ctx, null);
  }

  register(def: InteractableDef): void {
    this.items.set(def.id, def);
    this.list = [...this.items.values()];
  }

  clear(): void {
    this.items.clear();
    this.list = [];
    this.target = null;
  }

  /**
   * The best interactable for an eye position and a unit view direction
   * (pure: used by tests too). `world` blocks the view (line of sight);
   * `flags` tests each item's condition. `current` (the item focused last frame) is held with
   * hysteresis: it stays in the cone down to INTERACT_HOLD_DOT, and counts INTERACT_SWITCH_MARGIN
   * radians nearer the view's centre than it is, so a rival must clearly beat it to take the prompt.
   */
  static pick(
    items: readonly InteractableDef[],
    eye: THREE.Vector3,
    fwd: THREE.Vector3,
    flags?: { test(c: InteractableDef['if']): boolean },
    world?: SightBlocker | null,
    current?: InteractableDef | null,
  ): InteractableDef | null {
    let best: InteractableDef | null = null;
    // compared as angles off the view's centre (radians): a margin means the same at the centre and the edge
    let bestAng = LOOK_ANGLE;
    for (let i = 0; i < items.length; i++) {
      const def = items[i];
      // a tall object (`height`): aim at the point of its span level with the view ray
      let ty = def.pos[1];
      const h = def.height ?? 0;
      if (h > 0) {
        const hx = def.pos[0] - eye.x;
        const hz = def.pos[2] - eye.z;
        const flat = Math.hypot(fwd.x, fwd.z);
        const ray = flat > 1e-4 ? eye.y + (fwd.y / flat) * Math.hypot(hx, hz) : fwd.y > 0 ? Infinity : -Infinity;
        ty = ray < ty ? ty : ray > ty + h ? ty + h : ray;
      }
      _to.set(def.pos[0] - eye.x, ty - eye.y, def.pos[2] - eye.z);
      const d = _to.length();
      if (d > INTERACT_RANGE || d < 1e-4) continue;
      const raw = Math.acos(Math.min(1, _to.dot(fwd) / d));
      // the focused item counts a margin nearer, and its cone is a little wider (HOLD_ANGLE)
      let ang = def === current ? (raw <= HOLD_ANGLE ? Math.min(raw - INTERACT_SWITCH_MARGIN, LOOK_ANGLE - 1e-6) : raw) : raw;
      // up close: in view when the ray passes within `radius` of the aim point (see INTERACT_NEAR_MAX_DEG)
      if (ang >= LOOK_ANGLE) {
        const r = def.radius || 0;
        if (r > 0) {
          const near = Math.min(NEAR_MAX, r >= d ? NEAR_MAX : Math.asin(r / d));
          // the focused item holds a little past its edge, like the cone's own hysteresis
          if (raw <= (def === current ? near + (HOLD_ANGLE - LOOK_ANGLE) : near)) ang = NEAR_RANK + raw * 1e-4 - (def === current ? 2e-4 : 0);
        }
      }
      if (ang >= bestAng || (flags && !flags.test(def.if))) continue;
      // line of sight, only for a candidate that would win
      const clear = d - Math.max(0, def.radius || 0);
      if (world && clear > 0.02 && world.raycast(eye, _dir.copy(_to).divideScalar(d), clear)) continue;
      bestAng = ang;
      best = def;
    }
    return best;
  }

  update(_dt: number, ctx: GameContext): void {
    // a progression line (dialogue.json "progression") is held like a locked one: nothing can be used
    // while the scene's progress waits on it, so no examine or cutscene can cut it
    // a first-person arms take in progress (ViewArms: the hand on its way to a lock) holds the prompt too
    // and never over a black screen (a scene's first frame before its opening cutscene takes the HUD)
    if (ctx.state !== 'playing' || !ctx.player.controlsCamera || ctx.dialogue.inputLocked || ctx.dialogue.progressionPlaying || ctx.dialogue.choosing || ctx.player.arms?.playing || (ctx.fade?.level ?? 0) > 0.95) {
      this.target = null;
      this.show(ctx, null);
      return;
    }
    const cam = ctx.player.camera;
    cam.getWorldPosition(_eye);
    cam.getWorldDirection(_fwd);
    this.target = InteractionSystem.pick(this.list, _eye, _fwd, ctx.flags, ctx.scenes.current?.collision, this.target);
    this.show(ctx, this.target);
    if (this.target && ctx.input.wasPressed('interact')) {
      const def = this.target;
      USE.id = def.id;
      ctx.events.emit('interact:use', USE);
      // an `arms` take (scenes.json): her hand goes to it first; the sound and actions land on the touch
      if (def.arms && ctx.player.arms?.use(def, () => this.apply(ctx, def))) return;
      this.apply(ctx, def);
    }
  }

  /** Using `def`: its sound, its examine, its actions (at once, or when Leah's hand reaches it). */
  private apply(ctx: GameContext, def: InteractableDef): void {
    // the sound of using it: its own (a locked door's rattle, captioned from subtitles.json, at the
    // object), else the soft touch of taking hold of something to examine (voice bus: never ducked)
    const assets = ctx.assets as GameContext['assets'] | undefined; // absent in headless tests
    if (def.sound) {
      if (assets?.has(def.sound)) ctx.audio.play(def.sound, { position: _snd.set(def.pos[0], def.pos[1], def.pos[2]), refDistance: 2 });
    } else if (def.examine && assets?.has(INTERACT_SOUND)) ctx.audio.play(INTERACT_SOUND, { bus: 'voice', noCaption: true });
    if (def.examine) void ctx.dialogue.play(def.examine, { channel: 'main' });
    ctx.triggers.run(def.actions);
  }

  /** The label of what to press: the bound key, or the pad button when the gamepad was used last. */
  promptKey(ctx: GameContext): string {
    const device = ctx.input.lastDevice;
    if (this.keyDirty || device !== this.keyDevice) {
      this.keyDirty = false;
      this.keyDevice = device;
      this.keyText = device === 'gamepad' ? padLabel(ctx.data.ui.controls, ctx.settings.padButton('interact')) : keyLabel(ctx.settings.binding('interact'));
    }
    return this.keyText;
  }

  private show(ctx: GameContext, def: InteractableDef | null): void {
    const key = def ? this.promptKey(ctx) : '';
    if (def === this.shown && key === this.shownKey) return;
    if (def !== this.shown) {
      FOCUS.id = def ? def.id : null;
      this.shown = def;
      ctx.events.emit('interact:focus', FOCUS);
    }
    this.shownKey = key;
    ctx.hud.setPrompt(def ? def.prompt : null, key);
  }
}
