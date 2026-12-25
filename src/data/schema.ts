// TypeScript types for every JSON file in /src/data.
// Edit the JSON freely; these types keep the code honest about its shape.

export type Vec3Tuple = [number, number, number];
export type Surface = 'concrete' | 'water' | 'wood' | 'tile';
export type Bus = 'music' | 'voice' | 'sfx';

// ---------- assets.json ----------
export type TexturePattern = 'noise' | 'checker' | 'bricks' | 'planks' | 'solid' | 'water' | 'grime' | 'tiles' | 'static' | 'rust' | 'asphalt' | 'wallpaper';
/** 'humanoid': the suited figure; 'person': an ordinary person, no suit (Leah's stand-in). */
export type ModelShape = 'box' | 'plane' | 'cylinder' | 'humanoid' | 'person' | 'tv' | 'door' | 'crate' | 'photo';

export interface TexturePlaceholder { pattern: TexturePattern; size?: number; colors: string[] }
export interface ModelPlaceholder { shape: ModelShape; size?: Vec3Tuple; height?: number; color?: string }
/** Named procedural placeholders (placeholderAudio.ts synthNamed): kind "synth" + "synth": <name>. */
export type AudioSynthName =
  | 'scare' | 'phoneRing' | 'phoneClick' | 'lineHiss' | 'cineBed' | 'cineTone' | 'cineDrone' | 'suitStatic' | 'murmur' | 'ringBack' | 'fabric'
  | 'uiMove' | 'uiTick' | 'uiSelect' | 'uiBack' | 'uiInteract' | 'uiObjective' | 'doorRattle'
  | 'wetStairs' | 'scream' | 'kidsPlay' | 'houseClatter' | 'lockBolt' | 'lockUnlock' | 'lockChain' | 'stepWood' | 'tvProgramme'
  | 'footstepConcrete' | 'footstepWood' | 'footstepWater' | 'footstepTile'
  // foley.ts (FOLEY_LEVELS)
  | 'dropBright' | 'dropSoft' | 'drip' | 'trickle' | 'crackle' | 'birdChirp' | 'birdsMorning'
  | 'doorStreet' | 'doorCloset' | 'doorBack' | 'doorFront' | 'doorShop' | 'closetOpen' | 'frontDoorOpen' | 'creakBoard' | 'creakFloor'
  | 'handover' | 'tvOff' | 'tvFlicker' | 'tvRelay' | 'potLid' | 'patter' | 'clap' | 'giggle' | 'plates' | 'fridgeOpen' | 'photoTouch'
  | 'clockTick' | 'shopBell' | 'counterBell' | 'slide' | 'setDown' | 'switchClick' | 'dialDetent' | 'tuningLock' | 'suitBurst' | 'phoneBuzz'
  | 'mainsHum' | 'tubeBuzz' | 'rainDistant' | 'sirenDistant' | 'tvHiss' | 'tvHissFlat' | 'screenHiss' | 'radioStatic' | 'radioHiss'
  | 'tuningCarrier' | 'tvWarp' | 'endDrone' | 'windStreet' | 'windHouse' | 'wires' | 'trafficStreet' | 'trafficHouse' | 'trafficShop'
  | 'cityApt' | 'roomApt' | 'fridgeHum' | 'fridgeApt' | 'shopHum' | 'tvHum' | 'sizzle' | 'simmer' | 'clockTock' | 'suitWarn' | 'bottleDown'
  | 'suitHum' | 'suitOn' | 'glassSlam' | 'stalkerStep' | 'arcBuzz' | 'knockSlow' | 'knockOne' | 'knockTap' | 'plugYank'
  // nightFoley.ts (NIGHT_LEVELS: 1.5 / 1.6)
  | 'kettleBoil' | 'teaPour' | 'lineSteps' | 'lineAttack' | 'callEnded'
  // recordingFoley.ts (REC_LEVELS: 2.3)
  | 'recBreath' | 'recHum' | 'recCut'
  // depotFoley.ts (DEPOT_LEVELS: 2.6)
  | 'peterRing' | 'phoneShutter' | 'badgeBeep' | 'eaterUnfold'
  // chaseFoley.ts (CHASE_FOLEY_LEVELS: 2.7)
  | 'yankHit' | 'wetTear' | 'riseWhine' | 'heartSlow' | 'eaterHum' | 'soulStatic' | 'endHit' | 'leahScream' | 'metalDrop'
  | 'eaterStep' | 'eaterBreath' | 'eaterShriek' | 'clawSwipe' | 'clawMetal' | 'clawBrick' | 'barrierCrash' | 'fenceBurst' | 'lampPop' | 'heartBeat' | 'eaterClick'
  | 'bodySlam' | 'clawSkid' | 'coatRip'
  // takingFoley.ts (TAKING_LEVELS: P.1's set piece)
  | 'motherScream' | 'fatherCry' | 'struggle' | 'nails' | 'dragBody' | 'doorSlam' | 'bodyFall' | 'hushBreath'
  | 'wetStep' | 'doorTry' | 'barricadeScrape' | 'doorBlow' | 'candleGutter' | 'chainRattle' | 'roomDoorBlow' | 'doorBurst' | 'staticBurst';
/**
 * Per-play variation of a one-shot (AudioSystem.play): each play picks a playback rate
 * within 1 +- `rate` (pitch and speed; skipped when the caller passes its own rate) and a
 * level within +- `gain` dB, so a sound heard twice never repeats exactly. Loops ignore it.
 * Unreal: the Sound Cue's Modulator node (pitch/volume min-max).
 */
export interface AudioVary { rate?: number; gain?: number }
export interface AudioPlaceholder {
  kind: 'tone' | 'noise' | 'silence' | 'synth';
  /** kind "synth": which named generator (duration and the rest are ignored). */
  synth?: AudioSynthName;
  wave?: OscillatorType;
  freq?: number;
  duration?: number;
  decay?: number;
  lowpass?: number;
  highpass?: number;
  /** tone: glide target Hz (one-shot: freq->freqEnd; loop: freq->freqEnd->freq per loop) */
  freqEnd?: number;
  /** amplitude wobble rate, Hz (rounded to whole cycles in loops) */
  lfoRate?: number;
  /** wobble depth 0..1 (default 0.3) */
  lfoDepth?: number;
}
export interface ImagePlaceholder { text: string }

export type AssetEntry =
  | { type: 'texture'; src: string | null; placeholder: TexturePlaceholder }
  | { type: 'model'; src: string | null; scale?: number; placeholder: ModelPlaceholder }
  | { type: 'audio'; src: string | null; bus?: Bus; loop?: boolean; vary?: AudioVary; placeholder?: AudioPlaceholder }
  | { type: 'image'; src: string | null; placeholder: ImagePlaceholder };

export interface AssetManifest {
  version: number;
  basePath: string;
  assets: Record<string, AssetEntry>;
}

// ---------- conditions (shared) ----------
export type Condition =
  | { flag: string; equals?: boolean | number }
  | { not: Condition }
  | { all: Condition[] }
  | { any: Condition[] };

// ---------- dialogue.json ----------
export type Delivery = 'live' | 'phone' | 'vo' | 'recording' | 'os' | 'pa' | 'broadcast';

export interface WaitFor { trigger?: string; event?: string; flag?: string; timeout?: number }

/**
 * One option of a choice point (a line's `choices`; src/dialogue/choiceLogic.ts has the rules).
 * `text` is a short UI label on the choice plate, never a spoken line: what Leah says after the
 * pick is the next line of the script. Unreal: a DT_DialogueChoices row.
 */
export interface DialogueChoice {
  /** Unique within its line; the DT_DialogueChoices row is `<line id>__<choice id>`. */
  id: string;
  /** The plate's label (short, <= 24 characters, e.g. "Stay quiet"). */
  text: string;
  /** Flags set when it is picked. */
  setFlags?: Record<string, boolean | number>;
  /** Jump to this later line of the same sequence (absent: the next line). */
  goto?: string;
  /** Carry on into this sequence of the same scene (not a phone call) instead; not with `goto`. */
  sequence?: string;
  /** Offered only while this holds (a choice point with no option left is passed by). */
  if?: Condition;
  /** The option a `choiceTimeout` picks (at most one; else the first). */
  default?: boolean;
}

export interface DialogueLine {
  id: string;
  type?: 'line' | 'sound' | 'text' | 'card';
  speaker?: string;
  text: string;
  direction?: string;
  voice?: string;
  sound?: string;
  delivery?: Delivery;
  phone?: boolean;
  waitFor?: WaitFor;
  delay?: number;
  duration?: number;
  /**
   * The line's level, a linear gain on its voice (or its placeholder murmur), 0..1,
   * default 1 (the dialogue anchor). For a line the script marks as said quietly, e.g.
   * June's "to no one in particular, quietly" (0.4). The speech duck is unchanged.
   * Unreal: DT_Dialogue.Volume, the dialogue wave's volume multiplier.
   */
  volume?: number;
  if?: Condition;
  /** A choice point: after the line, the plate offers these 2-3 options (DialogueSystem waits for a pick). */
  choices?: DialogueChoice[];
  /**
   * Seconds of game time the choice plate waits before it picks the `default` option (else the
   * first) by itself; absent = it waits for the player. Only on a line with `choices`.
   */
  choiceTimeout?: number;
}

export interface DialogueSequence {
  scene: string;
  /**
   * A phone call: plays on the 'phone' channel with the phone panel up. With
   * `ring`, the phone rings first (panel INCOMING, `sfx.phone.ring` in the
   * ring pattern) until the player answers with Phone (F / Y), or for
   * `ring.maxRings` rings before it is missed; then the lines play.
   */
  phoneCall?: PhoneCall;
  lockInput?: boolean;
  /**
   * A line the scene's progress waits on (the next objective, a game round, a
   * hand-over). While it plays on 'main' nothing interactable can be used (the
   * prompt is held: an examine or an interactable's cutscene cannot cut it), and
   * a non-progression play() on that channel waits until it ends instead of
   * preempting it. A cutscene still stops it (it owns the frame), so scene code
   * that awaits one advances on `false` too. Unreal: bProgression on the row;
   * the interaction subsystem refuses uses while one plays.
   */
  progression?: boolean;
  /**
   * Trigger actions run when the sequence ends (not a phone call: those have
   * phoneCall.onEnd): played through, or cut short while the game is playing or
   * in a cutscene (a cutscene stops a progression line: the chain must still
   * move on), never on the way out (QUIT TO TITLE stops it from the pause card).
   * A scene's objective chain lives here (1.4: each talk sets the next
   * objective). Unreal: the row's OnEnd actions, run by the dialogue subsystem.
   */
  onEnd?: TriggerAction[];
  lines: DialogueLine[];
}

/** How an incoming call rings (phoneCall.ring: `true` = all defaults). */
export interface PhoneRing {
  /**
   * One ring cycle as on/off seconds, alternating, starting with a burst of
   * `sfx.phone.ring`. Default [0.4, 0.2, 0.4, 2.0]: the double ring of a
   * UK / European handset.
   */
  pattern?: number[];
  /** Cycles before the call rings out (missed: panel MISSED, Phone calls back). Absent: rings until answered. */
  maxRings?: number;
  /** Seconds from the pickup (click, then the open line's hiss) to the first line. Default 0.5. */
  pickup?: number;
  /** Seconds of ring-back in the earpiece when Leah calls back a missed call. Default 2.4. */
  callBack?: number;
  /** Per-play volume of each ring burst (the asset sets the level in the mix). Default 1. */
  volume?: number;
}

export interface PhoneCall {
  /** Speaker id shown on the panel. */
  caller: string;
  ring?: boolean | PhoneRing;
  /** Trigger actions run the moment the call connects (answered, or called back), e.g. a new objective. */
  onAnswer?: TriggerAction[];
  /** Trigger actions run when it rings out unanswered (ring.maxRings). */
  onMissed?: TriggerAction[];
  /**
   * Trigger actions run when the call ends after its last line (Leah hangs
   * up), e.g. the call's objective is done. A call stopped or preempted
   * (a scene change, QUIT TO TITLE, another call) runs none.
   */
  onEnd?: TriggerAction[];
  /**
   * On speakerphone (1.5, 1.6): the phone lies in the room (DialogueSystem.speakerSource, set
   * by the scene) and the call is heard from it: it rings there, the caller's lines, the open
   * line and the pickup come out of its loudspeaker (AudioSystem handsetChain, 3D at the phone,
   * a little of the room's reverb), and Leah's own lines are spoken in the room (no phone
   * filter). Without a source the call falls back to the earpiece. Unreal: DT_DialogueSequences
   * Speaker; the dialogue subsystem routes the caller's voice to the phone actor's Audio Component.
   */
  speaker?: boolean;
  /**
   * false: Leah does not hang up when the last line has played (the far end dropped: 1.6's line
   * goes dead): no handset sound at the end; `onEnd` still runs. Default true. Unreal:
   * DT_DialogueSequences HangUp.
   */
  hangUp?: boolean;
}

export interface DialogueData {
  version: number;
  speakers: Record<string, { name: string }>;
  sequences: Record<string, DialogueSequence>;
  /**
   * Text messages that arrive on Leah's phone (a message plate in the subtitle band, Hud.showMessage; the in-hand phone shows it too),
   * by id (`<scene>_text_<speaker>`). The text is quoted in script.md's stage directions
   * of that scene and checked word for word there (checkTexts).
   */
  texts?: Record<string, TextMessage>;
}

export interface TextMessage {
  scene: string;
  /** Speaker id (the sender shown on the message plate). */
  from: string;
  text: string;
}

// ---------- tuning.json (the tuning minigame, src/minigames/tuning) ----------
/** One wave to match (a layer of a puzzle). Frequencies in cycles across the screen. */
export interface TuningLayerDef {
  frequency: number;
  /** Radians. */
  phase: number;
  /** 0..1 of the screen's half height. */
  amplitude: number;
  /** 0..1: how much noise rides the trace while untuned (scaled by 1 - match). */
  noise: number;
  /** Dial value 0..1 when the layer starts. */
  start: number;
  /** The GAIN knob's value 0..1 when the layer starts (required when the puzzle has `gain`; off its match). */
  gainStart?: number;
}

/**
 * The second control (Phase 8): a GAIN knob that sets the live wave's amplitude against the
 * layer's `amplitude` (tuningLogic.ts). Units: amplitude, 0..1 of the screen's half height;
 * rates in knob units (0..1 of its travel).
 */
export interface TuningGainDef {
  /** Amplitude at knob 0 and at knob 1 (every layer's `amplitude` must lie inside). */
  min: number;
  max: number;
  /** |live - target| amplitude within which the gain counts as matched, and where its match reaches 0 (> tolerance). */
  tolerance: number;
  window: number;
  /** Per pixel of mouse movement (vertical, up = more). */
  mouse: number;
  /** Per second with a key held (W / S, or the bound forward / back). */
  keys: number;
  /** Per second at full right-stick deflection (vertical). */
  stick: number;
  /** Travel between two clicks of the knob. */
  detent: number;
  /** As the dial's: one click per press, the slow start of a hold and its ramp, the drag within tolerance. */
  tap?: number;
  keysFine?: number;
  keysRamp?: number;
  catch?: number;
}

/** How the dial maps to frequency and how each device turns it (dial units: 0..1 of its travel). */
export interface TuningDialDef {
  /** Frequency at dial 0 and at dial 1. */
  min: number;
  max: number;
  /** Per pixel of mouse movement (horizontal). */
  mouse: number;
  /** Per wheel notch. */
  wheel: number;
  /** Per second with a key held (A / D, or the bound left / right). */
  keys: number;
  /** Per second at full right-stick deflection. */
  stick: number;
  /** Per second at a fully pulled trigger (right up, left down). */
  triggers: number;
  /** Travel between two clicks of the knob. */
  detent: number;
  /** Optional: dial units a key press turns at once (one click; TuningState.keyDelta). Default 0. */
  tap?: number;
  /** Optional: per second at the start of a key hold, easing up to `keys` over `keysRamp` s. Default `keys`. */
  keysFine?: number;
  /** Optional: seconds a held key takes to reach the full `keys` rate. Default 0 (at once). */
  keysRamp?: number;
  /** Optional, 0..1: every turn is scaled by this while the wave is within tolerance (the knob drags over the match). Default 1. */
  catch?: number;
}

export interface TuningPuzzleDef {
  scene: string;
  layers: TuningLayerDef[];
  /** |live - target| (frequency units) within which the wave counts as matched. */
  tolerance: number;
  /** Distance at which the match starts to rise from 0 (> tolerance). */
  window: number;
  /** Seconds a match must hold to lock a layer. */
  hold: number;
  /** How fast the hold drains outside tolerance (x real time). */
  decay: number;
  dial: TuningDialDef;
  /** The second control, optional: a GAIN knob (amplitude). With it a layer locks only with both knobs matched. */
  gain?: TuningGainDef;
  /**
   * The signal wanders while a scene sets TuningState.drifting (1.2: while Okoye talks and the
   * lock is held back): the target moves by up to about `amount` frequency units, main period
   * `period` seconds. Optional (none = a steady target).
   */
  drift?: TuningDriftDef;
  /** How the scene frames the bench while the puzzle plays (optional: a scene may frame it itself). */
  bench?: TuningBenchDef;
}

/** The target's wander (tuningLogic.ts driftWave). */
export interface TuningDriftDef {
  /** Peak offset of the target, frequency units (> 0). */
  amount: number;
  /** Main period, seconds (> 0). */
  period: number;
}

/** A bench camera key: eye, look-at point (world frame, metres) and vertical fov (degrees). */
export interface TuningShotDef {
  pos: Vec3Tuple;
  lookAt: Vec3Tuple;
  fov: number;
  /** The shot's own light (a face key or fill for a close-up): on with the shot, eased with its move, off when a shot without one takes over. */
  light?: TuningShotLightDef;
}

/** A bench shot's light: a point light (world frame, metres; decay 1.6 like the scenes' other point lights). */
export interface TuningShotLightDef {
  pos: Vec3Tuple;
  /** CSS colour, e.g. "#ffbf80". */
  color: string;
  intensity: number;
  /** Reach in metres (the light is gone past it). */
  distance: number;
}

/**
 * When a bench cue fires:
 *  - "start": the player sits down at the bench (the scene starts the bench);
 *  - "line" / "lineEnd": a dialogue line (`line`) starts / ends;
 *  - "warn": the scripted interruption announces itself (1.2: the dead suit starts to crackle, WARN_SEC before it bursts);
 *  - "burst" / "burstEnd": the scripted interruption hits / is over;
 *  - "lock": the last layer locks;
 *  - "text": the text message after the repair is on screen.
 */
export type TuningCueOn = 'start' | 'line' | 'lineEnd' | 'warn' | 'burst' | 'burstEnd' | 'lock' | 'text';

/** One cue of the bench direction: after `delay` s, ease the camera to `shot` over `move` s (0 = a cut), drive the dial, emit an event. */
export interface TuningCueDef {
  on: TuningCueOn;
  /** Dialogue line id, for "line" / "lineEnd". */
  line?: string;
  /** Seconds after the moment (default 0; game time). */
  delay?: number;
  /** Shot name in `shots`. */
  shot?: string;
  /** Seconds to ease from the current camera pose to the shot (default 0: a hard cut). */
  move?: number;
  /** Default "inOut". */
  ease?: 'linear' | 'in' | 'out' | 'inOut';
  /** "start" brings the minigame up (sound, hint, the dial live), "hold" stops the dial (she looks away), "free" gives it back. */
  dial?: 'start' | 'hold' | 'free';
  /** A custom event for the scene (e.g. a sound or an actor's beat on the cut). */
  emit?: string;
}

/** The bench direction: named shots and the cues that move between them (Unreal: a Sequencer of camera cuts driven by the dialogue events). */
export interface TuningBenchDef {
  shots: Record<string, TuningShotDef>;
  cues: TuningCueDef[];
}

export interface TuningData {
  version: number;
  puzzles: Record<string, TuningPuzzleDef>;
}

// ---------- subtitles.json ----------
/**
 * How much a sound caption matters when the bottom band is full:
 *  - "threat": something dangerous is near (a suit's static). Never pushed
 *    off by a lesser caption; the one caption kept beside a dialogue line.
 *  - "info": an important sound (default).
 *  - "ambience": the room (hum, drips, rain). At most one at a time, dimmer
 *    and smaller, and the first to give way.
 */
export type CaptionPriority = 'threat' | 'info' | 'ambience';

export interface CaptionDef {
  text: string;
  seconds: number;
  oncePerScene?: boolean;
  /** Seconds of game time before the same caption shows again (a recurring sound: a child's giggle); the sound itself still plays. */
  cooldown?: number;
  /** Default "info". */
  priority?: CaptionPriority;
}

export interface SubtitleConfig {
  maxCharsPerLine: number;
  showSpeakerNames: boolean;
  sizes: Record<'s' | 'm' | 'l', number>;
  captions: Record<string, CaptionDef>;
}

// ---------- scenes.json ----------
export type TriggerAction =
  | { do: 'emit'; event: string; payload?: unknown }
  /** Set a flag (the same "flag" event as in cutscenes.json; "setFlag" was its old name here). */
  | { do: 'flag'; key: string; value: boolean | number }
  | { do: 'objective'; id: string }
  | { do: 'dialogue'; sequence: string }
  | { do: 'cutscene'; id: string }
  | { do: 'sound'; asset: string }
  /**
   * Leave for another scene (auto-saved there). Deferred to the end of the
   * frame; nothing after it in the list runs. `fadeOut` / `fadeIn`: seconds
   * (0 = hard cut), over the scenes' own defaults (SceneDef fadeOut / fadeIn).
   */
  | { do: 'scene'; id: string; spawn?: string; fadeOut?: number; fadeIn?: number }
  /**
   * Mid-scene restart point: saves this scene, `spawn` (a spawn of this
   * scene, default "default"), the current objective and every flag, under
   * checkpoint `id` (scenes read it back from ctx.scenes.entry.checkpoint).
   */
  | { do: 'checkpoint'; id?: string; spawn?: string }
  /**
   * Play one authored scare of the library (src/data/scares.json: `id` names the
   * instance, its `kind` says what it does). Each plays once per save
   * (ScareSystem): a trigger that fires again, or a checkpoint restore past it,
   * never replays it. Emits `scare:play`.
   */
  | { do: 'scare'; id: ScareId; payload?: unknown }
  /** Leah's suit screen on or off (ctx.suit.switchOn / switchOff). `auto`: it switched on by itself (1.3). */
  | { do: 'suit'; on: boolean; auto?: boolean };

/**
 * The reusable scare library's kinds (spec, Phase 4): static cut-out to silence,
 * a light's flicker, window slam, reflection appearance, footsteps that stop
 * when Leah stops. Adding one: extend this union, SCARE_KIND_LIST in validate.ts and
 * a runner in src/scares/kinds/.
 */
export type ScareKind = 'staticCutout' | 'flicker' | 'windowSlam' | 'reflection' | 'footstepsStop' | 'screenFlash' | 'unfold' | 'grab';
/** An authored scare instance: a key of scares.json `scares`. */
export type ScareId = string;

/**
 * Leah's suit screen in a scene (scenes.json `suit`; SuitOverlay). Strength 0..1 is how
 * much of it she sees and hears at rest (the band of static at the bottom of her view,
 * its hum); `on` starts it on at entry; `flicker` is how many random flickers a minute
 * it averages (seeded, never in the first seconds; 0 = none); `toggle` lets Q (pad X)
 * switch it (Act 2 only: Act 1 never sets it).
 */
export interface SuitProfile {
  on?: boolean;
  strength: number;
  flicker?: number;
  toggle?: boolean;
}

/**
 * scares.json: the scare library's authored instances, keyed by id (the trigger's
 * `{ "do": "scare", "id" }` and `ctx.scares.play(id)` name one). Positions are world
 * metres in the scene's frame; times seconds; levels linear gains unless named Db.
 * What each kind acts on is registered by the scene: `ctx.scares.target(name, ...)`.
 */
export interface ScaresData {
  version: number;
  scares: Record<ScareId, ScareDef>;
}

interface ScareBase {
  /** The scene it belongs to (it plays only there). */
  scene: string;
  /** A jump scare: the sting (`sfx.scare.sting`, `{ scare: true }` audio) on its hit. The demo has exactly four. */
  jump?: boolean;
  /** "save" (default): once per save, remembered in the flags as `scare.<id>`; "visit": once per scene visit (the test room's demos). */
  once?: 'save' | 'visit';
  note?: string;
}

/**
 * Every static source cuts to digital silence for `seconds`: Leah's suit (overlay and
 * hum), every threat's static, every screen's picture, the post static; the rest of the
 * effects bus drops `bedDb`. Then it all comes back over `back` s.
 */
export interface StaticCutoutScare extends ScareBase {
  kind: 'staticCutout';
  seconds?: number;
  back?: number;
  bedDb?: number;
}

/**
 * A registered light flickers in an authored pattern: `pattern` letters a (dark) .. m
 * (normal) .. z (double), one per step at `rate` Hz (the classic light-style string),
 * its fixture's emissive with it, a buzz (`sound`, at the target) following the level.
 * `end`: "on" back to normal after, "off" left dead.
 */
export interface FlickerScare extends ScareBase {
  kind: 'flicker';
  target: string;
  pattern?: string;
  rate?: number;
  sound?: string;
  volume?: number;
  end?: 'on' | 'off';
}

/**
 * Something hits a registered window pane from outside: the figure (the target's
 * `figure`, posed at its mark by the scene) is suddenly there, the glass shudders
 * (`shudder` m), a thump (`sound`) and, when `jump`, the sting; it stays `hold` s, then is gone.
 */
export interface WindowSlamScare extends ScareBase {
  kind: 'windowSlam';
  target: string;
  hold?: number;
  shudder?: number;
  sound?: string;
  volume?: number;
  /** How far (m) the figure leans into the glass over the hit (0: a figure whose own take presses it there). */
  lean?: number;
}

/**
 * A figure appears in a registered reflective surface, `behind` m behind Leah,
 * only while she looks at it (within `cone` degrees and `range` m, after `delay` s of
 * looking); turned away, it is gone (and the scare is over). At most `hold` s.
 * `jump`: the sting as it appears. `aim`: where its head lands in the glass as she sees it
 * when it appears, [x, y] in fractions of the glass's half-width (+ her right) and
 * half-height (+ up) from its centre (over her shoulder, not hidden behind her own head);
 * it then keeps that place behind her as she moves.
 */
export interface ReflectionScare extends ScareBase {
  kind: 'reflection';
  target: string;
  behind?: number;
  delay?: number;
  hold?: number;
  cone?: number;
  range?: number;
  aim?: [number, number];
}

/**
 * Footsteps behind Leah on a path (`path`: a scenes.json `paths` entry of the scene,
 * or a registered target's points), `distance` m behind her along it, keeping time
 * with her steps (`lag` s after each); when she stops they take `after` more steps
 * and stop. Over once she has stopped (after `minSteps` of theirs) or after `maxSeconds`.
 */
export interface FootstepsStopScare extends ScareBase {
  kind: 'footstepsStop';
  path: string;
  distance?: number;
  lag?: number;
  after?: number;
  minSteps?: number;
  maxSeconds?: number;
  sound?: string;
  volume?: number;
}

/**
 * A screen shows a picture for a beat instead of its own (a suit's static, the Rep's even
 * white): the target's `image` (a copy of the screen mesh the scene made, hidden, with the
 * picture on it) is shown and the screen itself hidden for `hold` s, then the screen is back.
 * A cut both ways, never a strobe. REDUCE FLASHING: held `calmHold` s instead, the picture at
 * `calmLevel` of its brightness. `sound` (optional, at the target) plays on the cut. Dread,
 * not a jump: the Act 2 beats (2.1 the Rep's screen, 2.2 Peter's frozen frame).
 */
export interface ScreenFlashScare extends ScareBase {
  kind: 'screenFlash';
  target: string;
  hold?: number;
  calmHold?: number;
  calmLevel?: number;
  sound?: string;
  volume?: number;
}

/**
 * Something unfolds out of the dark directly behind Leah (2.6's jump): on its start the target's
 * figure (a hidden model the scene added) is put `behind` m behind her, turned to her, and shown
 * (the scene starts its unfold take); her feet and look are held and her look is eased round to it
 * over `turn` s (over her right shoulder, rising to its head); the sting (when `jump`) and `sound`
 * hit as it comes within `cone` degrees of the centre of her view, close enough to fill it; `hold`
 * s later the run ends with the figure still there (the scene cuts to black over it).
 */
export interface UnfoldScare extends ScareBase {
  kind: 'unfold';
  target: string;
  behind?: number;
  turn?: number;
  cone?: number;
  hold?: number;
  sound?: string;
  volume?: number;
}

/**
 * Something takes hold of Leah from behind (2.7's jump: the eater's grab on the run). On its start
 * the sting (when `jump`) and `sound` (2D, at her) hit together, her picture jolts with static
 * (`jolt`, eased off over `hold`; a third of it under REDUCE FLASHING) and the target's `onHit`
 * runs (the scene's yank: the arms' take, the camera dropping); `hold` s later the run ends.
 */
export interface GrabScare extends ScareBase {
  kind: 'grab';
  target: string;
  hold?: number;
  jolt?: number;
  sound?: string;
  volume?: number;
}

export type ScareDef = StaticCutoutScare | FlickerScare | WindowSlamScare | ReflectionScare | FootstepsStopScare | ScreenFlashScare | UnfoldScare | GrabScare;


interface TriggerBase {
  id: string;
  /** Fire at most once per scene visit (timer triggers always fire once). */
  once?: boolean;
  if?: Condition | null;
  actions: TriggerAction[];
}

/** Fires when the player's chest point enters the box. */
export interface BoxTriggerDef extends TriggerBase {
  shape: 'box';
  pos: Vec3Tuple;
  size: Vec3Tuple;
  /** Run when the player leaves the box after its actions ran on entry (zones: reverb, room tone, light). */
  onExit?: TriggerAction[];
}

/**
 * Fires once, `after` seconds of game time (pauses freeze it) since the
 * scene started. If its condition is false at that moment it keeps waiting
 * and fires as soon as the condition becomes true.
 */
export interface TimerTriggerDef extends TriggerBase {
  shape: 'timer';
  after: number;
}

export type TriggerDef = BoxTriggerDef | TimerTriggerDef;

export interface InteractableDef {
  id: string;
  /**
   * Centre of the object. The prompt shows when Leah looks at it (view cone) within 2 m of her eye.
   * In scenes.json it may be left out for `at`: the system fills it in at scene entry
   * (InteractionSystem `resolveInteractable`), so code always reads a `pos`.
   */
  pos: Vec3Tuple;
  /**
   * A mark of the scene (scenes.json `marks`) this object is on: its `pos` is the mark's plus
   * `offset` (world frame, metres), so a moving fixture's anchor (a lock, the TV's screen) and
   * the point Leah uses it by are one number, never two hand-copied ones. Unreal:
   * DT_Interactables.Mark (Location is already mark + offset).
   */
  at?: string;
  /** With `at`: metres from the mark to the object's centre (world frame; default none). */
  offset?: Vec3Tuple;
  /**
   * Rough size of the object (metres). The line-of-sight ray stops this far
   * short of `pos`, so the object's own collider (or the crate it sits on)
   * never hides it, while a wall or a closed door in between does.
   */
  radius: number;
  /**
   * A tall object (a wall top to vault, a door): it spans `height` metres up from `pos`, and the
   * look cone aims at the point of that span level with the view ray (nearest the line of sight),
   * so the prompt shows looking level from close to it as well as looking down from further back.
   * Default 0: the point. Unreal: DT_Interactables.HeightCm.
   */
  height?: number;
  prompt: string;
  examine?: string;
  /**
   * Sound played at `pos` when it is used (an assets.json audio id, captioned
   * from subtitles.json), e.g. a locked door's rattle. Without one, an examine
   * plays the soft `ui.interact` touch.
   */
  sound?: string;
  /**
   * Leah's first-person arms take played when it is used (ViewArms, e.g. "A_LeahArms_TurnLock"):
   * her view turns to `pos`, she steps in if it is out of reach, and the sound and actions wait
   * for the hand to arrive (the take's Reach mark). Unreal: the use montage (DT_Interactables.Arms).
   */
  arms?: string;
  if?: Condition | null;
  actions?: TriggerAction[];
}

export interface SceneEnvironment {
  background: string;
  fog: { color: string; near: number; far: number };
  ambient: { color: string; intensity: number };
}

/**
 * P.1's small battery TV (src/scenes/flat/tvBattery.ts): its static is young
 * Leah's safety; walking drains it, standing still saves it.
 */
export interface TvBatteryDef {
  /** Seconds of walking that empty a full battery. */
  walkSeconds: number;
  /** Drain multiplier while running (and crouch-walking: 0.6 of it). */
  runFactor: number;
  /** Charge (0..1) at the start. */
  start: number;
  /** Below this charge the picture and the hiss falter (dropouts, a shrinking raster). */
  low: number;
  /**
   * Where the set sits in her arms, in CAMERA space (metres: +x right, +y up, -z ahead of the
   * eye): low in the frame, hugged to her. Unreal: the held item's offset from the first-person
   * camera (exported converted like a world position: X ahead, Y right, Z up, cm).
   */
  holdAt?: Vec3Tuple;
  /** The set's pitch in her arms (radians about the camera's x; negative turns the screen up to her face). */
  holdTilt?: number;
}

export interface SceneDef {
  /** The player-facing chapter name (the pause card shows it): never the build id ("1.1b"), which is the scene id. */
  title: string;
  module: string | null;
  environment?: SceneEnvironment;
  /**
   * Leah's own suit screen (SuitOverlay, `ctx.suit`) in this scene; absent = off. See SuitProfile.
   * Exported as DT_Scenes SuitOn / SuitStrength / SuitFlicker / SuitToggle.
   */
  suit?: SuitProfile;
  spawns?: Record<string, { pos: Vec3Tuple; yaw: number }>;
  /**
   * Objective set on entry. The previous scene's objective never carries
   * over: absent or null = no objective until a trigger sets one.
   */
  objective?: string | null;
  /** Seconds this scene fades in from black when entered (default 0.8; 0 = hard cut in). A scene file can also start black: see SceneManager. */
  fadeIn?: number;
  /** Seconds this scene fades to black when left (default 0.6; 0 = hard cut out). A "scene" action's own fadeOut wins. */
  fadeOut?: number;
  triggers?: TriggerDef[];
  interactables?: InteractableDef[];
  lightZones?: { pos: Vec3Tuple; radius: number }[];
  /**
   * The still camera behind the title card when this scene is the title
   * backdrop (Game.showTitleView): eye position, the point it looks at,
   * vertical field of view in degrees (default 50). Absent = the default spawn's view.
   */
  titleView?: { pos: Vec3Tuple; look: Vec3Tuple; fov?: number };
  /** A scene where Leah carries the battery TV (P.1). */
  tvBattery?: TvBatteryDef;
  /**
   * Character and prop marks: where someone stands (or something is put) and which way
   * they face, by a stable name the scene code reads (`BaseScene.mark(name)`). World frame
   * below (metres, +Y up, -Z forward); exported as DT_Marks.
   */
  marks?: Record<string, MarkDef>;
  /** Walker paths (a polyline someone walks, ping-pong): exported as DT_Paths. */
  paths?: Record<string, PathDef>;
  /**
   * Scripted beat timelines a scene runs on game time (P.1's hold-still): each beat is a
   * time in seconds from the timeline's start and an id the scene acts on. The timings and
   * order live here; what each beat does is the scene's (its module comment and the beat's
   * `note`). Exported as DT_Beats (Unreal: a Level Sequence's event track or a timeline).
   */
  beats?: Record<string, BeatDef[]>;
  /**
   * Dust turning in the light (P.2's dawn beams: flat/dustMotes.ts), by volume id: a box
   * (`centre`, `half` extents; world frame, metres) and its `share` of the scene's motes (0..1,
   * the shares adding up to 1). Exported as DT_DustVolumes (Unreal: one Niagara box emitter per row).
   */
  dust?: Record<string, DustVolumeDef>;
  /**
   * The cast's faces by line and cue (P.1: src/scenes/flat/acting.ts): `lines` by dialogue line
   * id (of this scene), `cues` by a beat the scene's code acts out (its module comment names
   * them); each maps a cast id (the speaker name the scene registers: `father`, `mother`,
   * `youngleah`) to the expression they wear from then on (faceExpressions.ts names: neutral,
   * sad, smile, fear, rolled, terror, cry, shout). Exported as DT_Acting (Unreal: a facial pose
   * and FaceTexture per row, keyed on the line's or the cue's Sequencer event).
   */
  acting?: ActingDef;
  /**
   * The shapes the scare library acts on in this scene, by target name (scares.json `target`): the
   * glass a reflection shows in (centre on a mark, its outward normal, its size), the pane a slam
   * hits (a mesh name in the scene's graph), the mark the posed figure stands on, the point its
   * sound plays from / she must look at (`at`, a mark, plus `offset`). World frame, metres. The
   * scene registers each with `ctx.scares.target` from this row (`BaseScene.scareTargetDef`),
   * adding only the live objects (the figure model, a light, a callback). Exported as
   * DT_ScareTargets (Unreal: the scare component's target actor and its glass / pane properties).
   */
  scareTargets?: Record<string, ScareTargetDef>;
  /**
   * Stealth (StealthSystem, `ctx.stealth`): the scene's watchers (guards on patrol, scanner
   * gates) and Okoye's dampener. Design numbers are `tuning` keys `stealth*` (stealthLogic.ts
   * STEALTH_DEFAULTS). Exported as DT_StealthWatchers, DT_Dampener and DT_Scenes
   * StealthFlag / StealthRestart. See StealthDef.
   */
  stealth?: StealthDef;
  /**
   * The chase (ChaseSystem, `ctx.chase`): the eater's spline (a `paths` entry), its rubber-band
   * speeds, the catch distance, the start gap, what losing sight of her buys, the dampener's burst,
   * the scripted catch point. Design numbers are `tuning` keys `chase*` (chaseLogic.ts
   * CHASE_DEFAULTS). The scene calls `ctx.chase.start()`. Exported as DT_Chase. See ChaseDef.
   */
  chase?: ChaseDef;
  /**
   * Vault points and squeezes by name (ChaseSystem's Traversal): a low obstacle she hops over (run
   * into it, or Interact on its `interact` interactable) and a narrow gap she sidesteps through.
   * Tuning keys `vault*` / `squeeze*`. Exported as DT_Traversal. See TraversalDef.
   */
  traversal?: Record<string, TraversalDef>;
  /**
   * Per-character fill rigs (shared/characterLight.ts bakeCharacterLight), by rig name: the
   * light a face carries with it so it reads against the room. Model frame (+Y up, +Z the way
   * the character faces, +X their left), metres. Read with `BaseScene.characterLight(name)`.
   * Exported as DT_CharacterLights (Unreal: a small point light on the character's lighting
   * channel 2, or the face material's fill parameters).
   */
  characterLights?: Record<string, CharacterLightDef>;
  /**
   * The scene's cast table (who is in it and how they are played), by character id: the model,
   * the mark they stand on, their fill rig, their takes by slot, and the numbers the scene's
   * acting code reads. Read with `BaseScene.castMember(id)`. Exported as DT_Cast.
   */
  cast?: Record<string, CastMemberDef>;
  /**
   * The scene's room tone level 0..1 (AudioSystem.setRoomTone), applied as it enters, before
   * its enter() (which may still override it for a scripted entry). Absent = 1. Every scene
   * exit resets it to 1 (SceneManager.resetSceneState). DT_Scenes RoomTone.
   */
  roomTone?: number;
  /**
   * Which adult first-person arms the scene wears (ViewArms.wear, set before enter()): `leah` (her
   * coat sleeves, the default) or `home` (SK_LeahArms_Home: her oatmeal jumper, at home in 1.5-1.8).
   * The scene lists the matching `model.arms.*` in its assets. DT_Scenes ArmsRig.
   */
  armsRig?: 'leah' | 'home';
  /** A connected phone call closes the picture with bars top and bottom (Renderer.setBars): she is held by the voice. */
  framedCalls?: boolean;
  /** The scene's reverb space (AudioSystem REVERB_PRESETS), applied likewise. Absent = the default room. DT_Scenes Reverb. */
  reverb?: ReverbName;
  /**
   * The scene's own real lights (beyond its set's): created by BaseScene.addLights. World frame
   * metres; exported as DT_Lights. At most ~4 lights per scene in total (CLAUDE.md).
   */
  lights?: LightDef[];
  /** Fake light baked into the scene's placed props (rendering/lighting.ts bakeEmitters), exported as DT_BakeEmitters. */
  bake?: BakeEmitterDef[];
  /** Positioned sound sources the scene plays (ambient loops and one-shot beats), by id: exported as DT_SoundEmitters. */
  sounds?: Record<string, SoundEmitterDef>;
  /** Glow decals of the scene's own (GlowDef; a set's are its `glows`). */
  glows?: GlowDef[];
  /**
   * The scene's design numbers (count lengths, radii, patience, mix levels) by a stable
   * camelCase key: a bare number, or `{ value, unit?, note? }` (SceneTuningDef). Scene code
   * reads them with `BaseScene.tuningValue(key, fallback)`, once (enter()/load() or a field), never
   * per frame. Exported as DT_SceneTuning (`<scene>__<key>`: Value in Unreal units, Unit, Note).
   * Pure animation-feel constants stay in code.
   */
  tuning?: Record<string, number | SceneTuningDef>;
}

/**
 * The unit of a scene tuning value. The runtime reads every value as written (metres,
 * seconds, ...); the Unreal export converts `m` to cm and `mps` to cm/s, and passes the rest
 * through: `s` seconds, `db` decibels, `deg` degrees, `hz` hertz, `ratio` a plain factor or
 * fraction, `count` a whole number.
 */
export type SceneTuningUnit = 'm' | 'mps' | 's' | 'db' | 'deg' | 'hz' | 'ratio' | 'count';

/** One scenes.json `tuning` value with its unit and a designer's note. */
export interface SceneTuningDef {
  value: number;
  unit?: SceneTuningUnit;
  note?: string;
}

/** AudioSystem reverb presets (REVERB_PRESETS keys). */
export type ReverbName = 'room' | 'corridor' | 'small' | 'street';

/**
 * A real light (scenes.json / sets.json `lights`), world (or set) frame, metres, +Y up.
 *  - point: `pos`, `range` (m, the falloff's cut-off; three.js `distance`), `decay` (default 1.6).
 *  - spot: the same plus `target` (a point it aims at), `angle` (the cone's half angle,
 *    degrees) and `penumbra` (0..1).
 *  - directional: `pos` and `target` give its direction; no range.
 *  - hemisphere: sky `color`, `ground` colour; no position.
 * `socket` "<set row name>:<Socket>" (or "<asset id>:<Socket>") puts it at that socket of a placed
 * prop plus `offset` (the scene resolves it; Unreal: a light component attached to the socket);
 * `pos` is then where the socket is authored (documentation and the fallback). `intensity` is the
 * light at rest: `flicker` names the curve the scene code drives it with (candle, tube, tv, ...),
 * `variant` limits it to one set variant (time of day). Exported as DT_Lights.
 */
export interface LightDef {
  id: string;
  type: 'point' | 'spot' | 'directional' | 'hemisphere';
  color: string;
  intensity: number;
  pos?: Vec3Tuple;
  range?: number;
  decay?: number;
  target?: Vec3Tuple;
  angle?: number;
  penumbra?: number;
  ground?: string;
  socket?: string;
  offset?: Vec3Tuple;
  flicker?: string;
  variant?: string;
  /**
   * The light casts real-time shadows (a shadow map: one pass for a spot or directional light, six
   * for a point light). One or two per scene: its key light(s). Unreal: Cast Shadows (DT_Lights.CastShadows).
   */
  shadow?: boolean;
  note?: string;
}

/**
 * One source of baked fill (the vertex light placeProp bakes; Unreal: a lightmap / static
 * light's contribution). Lambert from `pos` within `radius` m, (1 - d / radius)^`pow` (default
 * 2) falloff, `wrap` 0..1 lets faces turned away catch some, `dir` (a unit vector) limits it to
 * what is in front of the source; `color` is linear RGB and may exceed 1 (it is a fraction of
 * the albedo added on top of the real lights).
 */
export interface BakeEmitterDef {
  id?: string;
  pos: Vec3Tuple;
  radius: number;
  color: Vec3Tuple;
  wrap: number;
  dir?: Vec3Tuple;
  pow?: number;
  note?: string;
}

/**
 * A region of a set's baked light that replaces the room's own (sets.json `bakeModel.<variant>.volumes`,
 * first match wins; DT_BakeVolumes): the open box min < p < max (world frame, metres). `flat`: `color`
 * times `faces` [up, side, down] by the face's normal (ny > 0.5 up, < -0.5 down); `bulb`: `base` plus
 * `color` from a bare bulb at `pos` (falloff (1 - d / radius) ^ pow, wrapped Lambert `wrap`).
 */
export interface BakeVolumeDef {
  id: string;
  min: Vec3Tuple;
  max: Vec3Tuple;
  mode: 'flat' | 'bulb';
  color: Vec3Tuple;
  faces?: Vec3Tuple;
  base?: Vec3Tuple;
  pos?: Vec3Tuple;
  radius?: number;
  wrap?: number;
  pow?: number;
  note?: string;
}

/**
 * A set's baked-light model for one variant (sets.json `bakeModel.<variant>`; DT_BakeModels), the
 * stand-in for a Lightmass bake (src/sets/apartment.ts apartmentLight): a bounce inside `room`
 * (`bounceColor` x `bounce` x the height shape `height` [base, gain] over the room's height x the
 * window gradient `window` [base, gain] from its +z wall (0) to its -z wall (1) x a starve within
 * `corner` m of the walls x `faces` [up, side, down]), the `volumes` that replace it, then the
 * variant's `bake` emitters added on top. `glint`: where polished metal looks for its highlight.
 */
export interface BakeModelDef {
  room: { min: Vec3Tuple; max: Vec3Tuple };
  corner: number;
  bounce: number;
  bounceColor: Vec3Tuple;
  height: [number, number];
  window: [number, number];
  faces: Vec3Tuple;
  glint?: { pos: Vec3Tuple; color: Vec3Tuple; note?: string };
  volumes?: BakeVolumeDef[];
  note?: string;
}

/** A view-culling zone of a set (sets.json `cull.zones`; DT_CullZones): rectangles one can stand in or see along (x/z, metres). */
export interface CullZoneDef {
  id: string;
  rects: { minX: number; maxX: number; minZ: number; maxZ: number }[];
  /**
   * The part of the zone the eye can actually be in (where she can walk, past the barriers that
   * close a street; the rects are also everything seen along): a scene strips the faces turned
   * away from every stand rect (blocks/stripHidden.ts stripUnseen). Absent = `rects`.
   * DT_CullZones rows with Stand true.
   */
  stand?: { minX: number; maxX: number; minZ: number; maxZ: number }[];
  note?: string;
}

/** A gap between two cull zones on a line of constant z, x1 < x2 (sets.json `cull.portals`; DT_CullPortals). */
export interface CullPortalDef {
  a: string;
  b: string;
  z: number;
  x1: number;
  x2: number;
  note?: string;
}

/** Another scene's frame in this set's frame: p' = p + offset, turned rotY degrees (sets.json `frames`; DT_SetFrames). */
export interface SetFrameDef {
  offset: Vec3Tuple;
  rotY: number;
  note?: string;
}

/**
 * A positioned sound (scenes.json `sounds`): the audio asset, where it plays (world frame,
 * metres), its linear volume and the distance its rolloff starts at (m). The scene decides when
 * it plays (a loop from entry, a beat's one-shot). Unreal: an Ambient Sound actor / a SpawnSoundAtLocation.
 */
export interface SoundEmitterDef {
  sound: string;
  pos: Vec3Tuple;
  volume?: number;
  refDistance?: number;
  loop?: boolean;
  note?: string;
}

/**
 * A mark (scenes.json `marks`), world frame: metres, +Y up, -Z forward, the floor y 0.
 * Facing is either `yaw`, the model's turn about +Y in degrees as addModel / placeProp take it
 * (0 = as authored: characters face +Z; positive turns left), or `face`, a point [x, z] the
 * model turns to; neither = yaw 0. `model`: who or what stands there (documentation for the
 * rebuild: the scene code picks the model).
 */
export interface MarkDef {
  pos: Vec3Tuple;
  yaw?: number;
  face?: [number, number];
  model?: string;
  /** Where someone at this mark looks when idle (a head look-at point, world frame): Milo at the TV. */
  gaze?: Vec3Tuple;  /** What the mark is for, for the rebuild (not read by the game; DT_Marks.Note). */
  note?: string;
}

/** A walker path (scenes.json `paths`): points in the world frame, walked at `speed` m/s, starting `start` m along it. */
export interface PathDef {
  model?: string;
  points: Vec3Tuple[];
  speed: number;
  start?: number;
}

/**
 * A character fill rig (scenes.json `characterLights`): model frame, metres (+Y up, +Z facing,
 * +X the character's left). `fill` is linear RGB as a fraction of albedo on the face, from
 * `dir` (toward the light), Lambert `wrap` 0..1, `body` the share below the face, which starts
 * at height `faceFrom` and is full by `faceFull`. `screen`: a chest screen's under-glow.
 */
export interface CharacterLightDef {
  fill: Vec3Tuple;
  dir: Vec3Tuple;
  wrap: number;
  body: number;
  faceFrom: number;
  faceFull: number;
  screen?: { at: Vec3Tuple; color: Vec3Tuple; reach: number };
  note?: string;
}

/**
 * One member of a scene's cast (scenes.json `cast`). `model`: an asset id; `mark`: a mark of
 * the scene they stand on; `light`: a `characterLights` rig; `takes`: animation take names by
 * the slot the scene plays them in (`base`, `talk`...; `A_<Name>_<Take>`); `flag`: the flag
 * their beat sets (1.4: greeted); `body`: [half width, height] of their body box (m);
 * `headHeight`: the look-at height (m); `turn`: how much of a turn toward Leah the body takes
 * (0..1); `seed`: their idle's phase; `traits`: acting switches the scene's code knows (e.g.
 * `gaze`, `glance`); `screen`: their suit screen's static gain (0..1) and tint.
 */
export interface CastMemberDef {
  model: string;
  mark?: string;
  light?: string;
  takes?: Record<string, string>;
  flag?: string;
  body?: [number, number];
  headHeight?: number;
  turn?: number;
  seed?: number;
  traits?: string[];
  screen?: { gain: number; tint?: string };
  note?: string;
}

/** One scare target's shape (scenes.json `scareTargets`). Marks are the scene's own `marks`. */
/** A watcher of the stealth system: a guard (walks, a torch, stops and looks when suspicious) or a scanner gate. */
export type WatcherKind = 'guard' | 'scanner';

/**
 * One watcher (scenes.json `stealth.watchers.<id>`). World frame (metres, +Y up, -Z forward);
 * yaw in degrees as a mark's (the model's turn: 0 faces +Z).
 *  - guard: walks `path` (a `paths` entry of the scene, as a closed loop at its `speed`, standing
 *    `pause` s at each corner), or stands at mark `at`; sees from `height` m over its feet.
 *  - scanner: fixed at mark `at` (the gate's base, its facing the mark's yaw), sees from `height`.
 * `cone` is the full view angle (deg), `range` its reach (m); `sweep` turns the cone +-deg/2
 * around the facing over `period` s; `torch` (guards): within its narrower cone and range she
 * counts as fully lit. `model` names the asset the scene stands on it (for the Unreal actor).
 */
export interface WatcherDef {
  kind: WatcherKind;
  path?: string;
  at?: string;
  height?: number;
  cone: number;
  range: number;
  sweep?: { deg: number; period: number };
  torch?: { cone: number; range: number };
  pause?: number;
  looks?: { point: number; yaw: number; seconds: number }[];
  model?: string;
  note?: string;
}

/**
 * A place to hide from guards (scenes.json `stealth.hides`): crouched and still within `half`
 * [x, z] metres of the mark `at` she is not seen, not even in a torch (scanners still read her).
 */
export interface HideDef {
  at: string;
  half: [number, number];
  note?: string;
}

/**
 * Okoye's signal dampener in a scene (scenes.json `stealth.dampener`): Leah has it while `flag`
 * is set (absent: always); the Suit key (Q / pad X) switches it here (her suit's toggle stands
 * aside while she has it). `charge` s of use on a full battery, `recharge` s regained per s
 * while off (0: never), `low` the share under which it reads low, `minOn` the share it needs to
 * switch on again after running flat, `start` its share on entering the scene (default 1).
 */
export interface DampenerDef {
  flag?: string;
  charge: number;
  recharge: number;
  low: number;
  minOn?: number;
  start?: number;
  note?: string;
}

/**
 * A scene's stealth (StealthSystem): its watchers by id, the dampener, and `flag` (watchers
 * watch only while it is set: the test room's demo; absent = always). Spotted, she restarts at
 * the last save when it is this scene's, else at spawn `restart` (default `default`).
 */
export interface StealthDef {
  flag?: string;
  restart?: string;
  watchers: Record<string, WatcherDef>;
  hides?: Record<string, HideDef>;
  dampener?: DampenerDef;
  note?: string;
}

/**
 * A scene's chase (scenes.json `chase`, ChaseSystem). World frame (metres, +Y up, -Z forward).
 *  - `path`: a `paths` entry of the scene: the eater runs a Catmull-Rom spline through its points,
 *    from the first toward the last (the direction she flees).
 *  - `speed`: m/s: `base` at the start gap, up to `max` when it falls behind, never under `min`
 *    (> 0: it always closes on her if she stops).
 *  - `catchDistance` (m between them), `startGap` (m along the path behind her at the start).
 *  - `losBuy`: seconds it hesitates when it loses sight of her.
 *  - `burst`: the dampener burned in the chase: `seconds` of invisibility for `cost` (a share
 *    0..1 of a full charge; the scene's `stealth.dampener` is the battery).
 *  - `scriptedAt`: metres along the path from which the catch is the scene's (`chase:scripted`).
 *  - `restart`: the spawn a catch restarts at when there is no save of this scene (default `default`).
 *  - `model`: the eater's asset (the scene binds its instance; named for the Unreal actor).
 */
export interface ChaseDef {
  path: string;
  speed: { base: number; max: number; min: number };
  catchDistance: number;
  startGap: number;
  losBuy: number;
  burst?: { seconds: number; cost: number };
  scriptedAt?: number;
  restart?: string;
  model?: string;
  note?: string;
}

/** A traversal point's kind: a low obstacle to vault, or a narrow gap to squeeze through. */
export type TraversalKind = 'vault' | 'squeeze';

/**
 * One traversal point (scenes.json `traversal.<name>`). World frame, metres; `yaw` (degrees, as a
 * mark's: 0 = the crossing runs along +Z) is the crossing axis, either way.
 *  - vault: `pos` the obstacle's base centre, `width` along it, `depth` its thickness across,
 *    `height` its top over `pos`; `interact` an interactable whose use vaults (its prompt).
 *  - squeeze: `pos` the gap's floor centre, `width` the gap (its walls are visible colliders the
 *    scene builds), `depth` its length along the crossing.
 */
export interface TraversalDef {
  kind: TraversalKind;
  pos: Vec3Tuple;
  yaw: number;
  width: number;
  depth: number;
  height?: number;
  interact?: string;
  note?: string;
}

export interface ScareTargetDef {
  /** A point: where the target's sound plays, or where she must look (a mark of the scene). */
  at?: string;
  /** Added to `at` (metres, world). */
  offset?: Vec3Tuple;
  /** windowSlam: the pane that shudders (a mesh name in the scene's graph). */
  pane?: string;
  /** windowSlam / reflection: the mark the figure is posed on (feet, yaw). */
  figure?: string;
  /** reflection: the glass (centre on mark `at`, nudged `inset` m along `normal` toward the viewer). */
  glass?: { at: string; normal: Vec3Tuple; width: number; height: number; inset?: number };
  note?: string;
}

/** The cast's faces in a scene (scenes.json `acting`). */
export interface ActingDef {
  lines?: Record<string, Record<string, string>>;
  cues?: Record<string, Record<string, string>>;
  note?: string;
}

/** One dust volume (scenes.json `dust`): a box of drifting motes. */
export interface DustVolumeDef {
  centre: Vec3Tuple;
  half: Vec3Tuple;
  share: number;
  note?: string;
}

/** One beat of a scene timeline (scenes.json `beats`). */
export interface BeatDef {
  /** Seconds from the timeline's start (beats run in this order). */
  t: number;
  /** What happens, by a name the scene's code handles. */
  id: string;
  /** Seconds the beat's own action takes (a walk, a turn, a flicker), when it has one. */
  duration?: number;
  /** What the beat does, for the rebuild (not read by the game). */
  note?: string;
}

export interface ScenesData {
  /** Where the game falls back to (an unknown scene, a failed load) and, with no story scene file yet, where a new game starts. */
  startScene: string;
  /**
   * Scene shown behind the title card (loaded with SceneEntry.backdrop, never
   * played or saved). Optional: absent = startScene. PRESS START / NEW GAME
   * always start the first scene of `order` that has a file.
   */
  titleBackdrop?: string;
  order: string[];
  scenes: Record<string, SceneDef>;
}

// ---------- sets.json ----------
/*
 * Level layouts: the static prop placements of every set (the flat, the apartment, Peter's
 * home, Okoye's shop, the Main Street block), engine-agnostic. BaseScene.placeSet(setId, opts)
 * lays a set down through placeProp. Frame: metres in the set's own frame, which is the
 * world frame of the scenes that use it as is (three.js: right-handed, +Y up, -Z forward,
 * the floor y 0); a scene may move a whole set (placeSet `offset` / `rotY`: 1.2's street).
 * Exported as DT_SetPlacements (tools/export-unreal: cm, Z up, X forward, yaw sign flipped).
 */
export interface SetPlacement {
  /** An assets.json model (an art/props SM_ static mesh). */
  asset: string;
  /** Pivot (the prop's base centre), metres. */
  pos: Vec3Tuple;
  /** Yaw in degrees about +Y (positive turns left; default 0). */
  rotY?: number;
  /** Scale about the pivot (colliders scale with it). */
  scale?: Vec3Tuple;
  /** false: its UCX_ hulls make no colliders (a decal, a rug, a thing on a shelf). Default true. */
  collide?: boolean;
  /** Soft colliders: walked round and brushed, never stood on (a holdall, a mattress). */
  soft?: boolean;
  /** Footstep surface of its colliders. */
  surface?: Surface;
  /** Material slot for its `emit_*` parts: the scene hands a material by this name (absent there = not drawn). */
  emit?: string;
  /** Water underfoot: a film-thin water collider of this half size [x, z] (m) under it, turned with it (a puddle decal). Added whenever the set is placed with colliders. */
  water?: [number, number];
  /** Mirrored in the plane y = mirrorY (a PS1 reflection under water): geometry only. */
  mirrorY?: number;
  /** false: it throws no shadow (flat on a wall or floor, or out of every casting light's reach; Unreal: Cast Shadow off). Default true. */
  shadow?: boolean;
  /** Placed only when the scene asks for this variant (placeSet `variant`): the flat's night-only CRT. */
  variant?: string;
  /** A stable handle: placeSet hands this row's sockets / emits / colliders back under it; the scene can read its position. */
  name?: string;
  /** A section label (Unreal: the outliner folder): `far_*` rows are the streets past 1.1b's barriers. */
  tag?: string;
}

/**
 * A glow decal (scenes.json / sets.json `glows`): light drawn as additive quads, a pool on a
 * floor or the light itself in a window (createGlowMaterial: `color`, `opacity`, `falloff`).
 * One entry is one material; its `quads` share it. A quad is a plane of `size` [w, h] metres
 * centred at `pos` (world frame), facing +Z before it turns `rx` degrees about x (-90 = lying
 * on the floor, facing up) and then `ry` degrees about +Y; `c` scales its brightness (vertex
 * colour, default 1). `variant` picks a time of day like a light's. Unreal: a decal or an
 * unlit additive plane per quad (DT_Glows: Normal / Up give its orientation).
 */
export interface GlowDef {
  id: string;
  color: string;
  opacity: number;
  /** `atlas`: each quad shows its `cell` of the texture `atlas` (an asset id), laid out `grid` [cols, rows]. */
  falloff?: 'radial' | 'flat' | 'streak' | 'halo' | 'capsule' | 'panel' | 'atlas' | 'bleed';
  variant?: string;
  /** With falloff `atlas`: the texture asset id (a grid of cells, e.g. tex.window.states). */
  atlas?: string;
  /** With falloff `atlas`: the atlas's cells across and down. */
  grid?: [number, number];
  /**
   * The share of the glow left at full fog (0..1, default 0): every glow fades toward black in
   * fog (never toward the fog colour, which an additive blend would add); distant lit windows keep a little.
   */
  fogFloor?: number;
  quads: { size: [number, number]; pos: Vec3Tuple; rx?: number; ry?: number; c?: number; cell?: number }[];
  note?: string;
}

/**
 * A candle stub (sets.json `candles`): the wick base `pos` (world frame, metres) and the stub's
 * height `h` (SM_CandleStub is 0.1 m tall, squashed to it); `pool`: the warm pool a lit one
 * lays round it (a floor quad of `size` [w, d] at `pos`). Unreal: DT_Candles (a BP_Candle).
 */
export interface CandleDef {
  pos: Vec3Tuple;
  h: number;
  pool?: { size: [number, number]; pos: Vec3Tuple };
  note?: string;
}

export interface SetDef {
  /** The set's frame in words: origin, axes, extents. */
  frame: string;
  /** Culling cell size in metres (1.1b: each cell of pivots is its own batch set; DT_SetPlacements `Cell`). */
  cullCell?: number;
  /** The set's real lights (all its scenes share them), filtered by `variant` (time of day). */
  lights?: LightDef[];
  /** Baked fill per variant (time of day; 'default' for a set with one look). */
  bake?: Record<string, BakeEmitterDef[]>;
  /** The baked light's room model per variant (bounce, volumes, glint): BakeModelDef. */
  bakeModel?: Record<string, BakeModelDef>;
  /** View culling (1.1b's ViewCuller): zones and the portals between them. */
  cull?: { zones: CullZoneDef[]; portals: CullPortalDef[] };
  /** Other scenes' frames in this set's (e.g. 1.2's shop: `shop`). */
  frames?: Record<string, SetFrameDef>;
  /** Glow decals (pools, light in the glass), filtered by `variant` like the lights. */
  glows?: GlowDef[];
  /** Candle stubs by id (the flat: P.1 lights them, P.2 finds them burnt out). */
  candles?: Record<string, CandleDef>;
  placements: SetPlacement[];
}

export interface SetsData {
  version: number;
  sets: Record<string, SetDef>;
}

// ---------- objectives.json ----------
export interface ObjectivesData {
  displaySeconds: number;
  objectives: Record<string, { text: string }>;
}

// ---------- cutscenes.json ----------
/*
 * Engine-agnostic timeline data (the Unreal rebuild reads it into Level
 * Sequencer; see CutsceneSystem's module comment for the behaviour).
 *  - Ids are stable keys: a cutscene id, actor ids, line / sequence / asset /
 *    objective / scene ids from the other JSON files.
 *  - Times (`t`, `duration`) are seconds from the cutscene's start.
 *  - Positions are metres in the scene's world frame (Three.js): right-handed,
 *    +Y up, -Z is "forward" (Leah at yaw 0 looks down -Z), +X to her right at
 *    yaw 0; the floor is y = 0. Unreal (cm, Z-up, X-forward, left-handed):
 *    UE.X = -z * 100, UE.Y = x * 100, UE.Z = y * 100.
 *  - A camera shot is keys, not a rig: `pos` (eye), `lookAt` (target point)
 *    and `fov` (vertical degrees of the whole picture, framed for 4:3 and wider; the bars cover BAR_SHARE of it top and bottom; Unreal's CineCamera takes a
 *    horizontal FOV: 2 * atan(tan(fov / 2) * 4 / 3)).
 */
/** One camera key: eye position, the point it looks at (metres, world frame above), vertical fov in degrees. */
export interface CameraShot { pos: Vec3Tuple; lookAt: Vec3Tuple; fov?: number }

/**
 * Every cutscene event may also carry an optional `name` (letters, digits, _,
 * starting with a letter; unique in its cutscene): a stable id for the
 * event, the Unreal export's DT_CutsceneEvents row `<cutscene>_<name>`
 * (without one: `<cutscene>_<t in centiseconds>_<do>[_n]`). The runtime ignores it.
 */
export type CutsceneEvent = CutsceneEventBody & { name?: string };

type CutsceneEventBody =
  /**
   * "third": hard cut to `from` (pos, lookAt and fov, all required) through the
   * cutscene camera (no `from`: start where the camera is); with `to` (any of pos / lookAt / fov) it eases there
   * over `duration` s. "first": back to Leah's eyes.
   */
  | { t: number; do: 'camera'; mode: 'first' | 'third'; from?: CameraShot; to?: Partial<CameraShot>; duration?: number; ease?: 'linear' | 'in' | 'out' | 'inOut' }
  | { t: number; do: 'line'; id: string }
  | { t: number; do: 'sequence'; id: string }
  /** `volume`: a linear gain on the asset's level (0..2, default 1): the Sequencer audio track's volume. */
  | { t: number; do: 'sound'; asset: string; volume?: number }
  | { t: number; do: 'music'; action: 'play' | 'stop' | 'fade'; asset?: string; duration?: number }
  /**
   * Animate a scene-owned post parameter (renderer property of the same name).
   * All of them are put back to their defaults when the scene exits
   * (renderer.resetPost). The fade has its own event ("fade", through
   * ctx.fade); PS1 strength and brightness are player settings, never animated.
   */
  | { t: number; do: 'post'; param: PostParam; to: number; duration?: number }
  | { t: number; do: 'fade'; color: string; duration: number; to?: number }
  /**
   * A title card for `duration` s (Hud.showCard). `image`: an assets.json image (the
   * game's logo, ui.logo) shown in place of the words, `text` being its alt text and
   * the fallback while the image is a placeholder.
   */
  | { t: number; do: 'card'; text: string; duration: number; image?: string }
  | { t: number; do: 'actor'; id: string; action: 'show' | 'hide' | 'move' | 'pose'; pos?: Vec3Tuple; pose?: string }
  | { t: number; do: 'flag'; key: string; value: boolean | number }
  /** Set the scene's objective (shown, and on Tab) from here on. */
  | { t: number; do: 'objective'; id: string }
  /** Emits the `custom` event, as a trigger's "emit" action does. */
  | { t: number; do: 'emit'; event: string; payload?: unknown }
  /** Change scene (auto-save point). Must be the last event: nothing after it runs. */
  | { t: number; do: 'scene'; id: string; spawn?: string; fadeOut?: number; fadeIn?: number }
  /** Leah's suit screen on or off (ctx.suit), as the trigger action "suit". */
  | { t: number; do: 'suit'; on: boolean; auto?: boolean };

/** Post parameters a cutscene may animate (see the "post" event). */
export type PostParam = 'desaturate' | 'staticAmount' | 'tapeDamage' | 'grade' | 'vignette' | 'chromaBleed' | 'scanlines';

export interface CutsceneDef {
  /** Lock move and look for the whole cutscene (input lock owner `cutscene:<id>`). */
  lockInput: boolean;
  /** Holding Interact ~1 s skips to the end state. */
  skippable: boolean;
  duration: number;
  /** Actor ids its "actor" events use; the scene registers them (cutscenes.registerActor). */
  actors?: string[];
  /** Fired in time order (the file need not be sorted; equal times keep file order). */
  events: CutsceneEvent[];
}

export interface CutscenesData { cutscenes: Record<string, CutsceneDef> }

// ---------- haunts.json ----------
/** One small wrong thing the player can notice (src/haunt/HauntDirector.ts). Never a jump scare. */
export interface HauntDef {
  scene: string;
  /** Drawn from this pool (only `draw` of a pool's haunts show in one playthrough); absent = always there. */
  pool?: string;
  /** Noticed by itself when this story flag is set. */
  flag?: string;
  /** Noticed by itself when this scares.json instance has run to its end. */
  scare?: string;
  note?: string;
}
export interface HauntPoolDef { scene: string; draw: number; note?: string }
export interface HauntsData { version: number; pools: Record<string, HauntPoolDef>; haunts: Record<string, HauntDef> }

// ---------- links.json ----------
export type LinksData = Record<string, { label: string; url: string }>;

// ---------- ui.json ----------
/** Keyboard actions the player can rebind (Settings.keyBindings). */
export type BindableActionId = 'forward' | 'back' | 'left' | 'right' | 'run' | 'crouch' | 'interact' | 'phone' | 'suit' | 'objective';

/**
 * One entry of the controls strip on the pause card: either the keys
 * currently bound to `actions` (so a rebind shows up there), or a fixed
 * `key` text such as "MOUSE".
 */
export type ControlsHint = ({ label: string; actions: BindableActionId[]; key?: never } | { label: string; key: string; actions?: never }) & {
  /** What the strip shows when the gamepad was used last (may use {move} / {look}). */
  pad: string;
};

/**
 * A one-time hint (ui.json hints, Hud.hint(id)): a row of key boxes, each with its label
 * (the strip's format: the bound keys, or the pad glyphs once the pad was used last), and/or
 * one line of text, under the objective line for `seconds` of game time.
 */
export interface UiHint {
  /** Key boxes with their labels, e.g. WASD MOVE, MOUSE LOOK, SHIFT RUN. */
  keys?: ControlsHint[];
  /** A line under the keys (or alone), e.g. the battery rule. */
  text?: string;
  /** Seconds on screen (game time: frozen while paused). */
  seconds: number;
  /**
   * She needs it to live through the moment (the crawl, the vault, HOLD STILL): it stays up
   * through a dread hush (Hud.setHush), which fades every other hint and the objective line.
   */
  essential?: boolean;
}

/**
 * Every word the menus and the HUD show (src/data/ui.json). Placeholders in
 * braces are filled in by the code; the validator lists the ones each string may use.
 */
export interface UiText {
  title: {
    osd: string;
    slogan: string;
    press: string;
    continue: string;
    newGame: string;
    tone: string;
    /** The title card's SETTINGS entry (REDUCE FLASHING before any gameplay frame). */
    settings: string;
    /**
     * Photosensitive seizure warning before the first title card: heading, two
     * paragraphs, where to turn flashing down, and the prompt that appears once
     * it has been up long enough to read (keyboard / gamepad wording).
     */
    noticeHead: string;
    noticeBody: string;
    noticeBody2: string;
    noticeHint: string;
    noticePrompt: string;
    noticePadPrompt: string;
  };
  pause: {
    osd: string;
    title: string;
    objective: string;
    resume: string;
    settings: string;
    quit: string;
    hint: string;
    padHint: string;
    /** QUIT TO TITLE's confirm step (MenuSystem.showQuitConfirm): the question, the line under it, its two buttons and its hints. */
    confirmTitle: string;
    confirmBody: string;
    confirmReturn: string;
    confirmQuit: string;
    confirmHint: string;
    confirmPadHint: string;
  };
  settings: {
    osd: string;
    title: string;
    hint: string;
    /** The hint when the gamepad was used last. */
    padHint: string;
    back: string;
    defaults: string;
    controls: string;
    controlsValue: string;
    on: string;
    off: string;
    /** Row label per setting key (every row of SETTING_ROWS). */
    rows: Record<string, string>;
    /** Value names of the choice rows: values[settingKey][String(value)]. */
    values: Record<string, Record<string, string>>;
  };
  controls: {
    osd: string;
    title: string;
    hint: string;
    back: string;
    defaults: string;
    keyHeader: string;
    padHeader: string;
    /** {layout} */
    layout: string;
    pressKey: string;
    /** {action} */
    waiting: string;
    cancelled: string;
    /** {key} */
    reserved: string;
    /** {key} {other} {old} */
    swapped: string;
    /** {key} {actions} */
    conflict: string;
    and: string;
    tabToo: string;
    /** Shown in the PAD cell while it waits for a button. */
    pressButton: string;
    /** {action} */
    padWaiting: string;
    /** {button} */
    padReserved: string;
    /** {button} {other} {old} */
    padSwapped: string;
    /** {action}: a movement row has no button (it is on the stick). */
    padStick: string;
    /** Stick names per pad layout, filled into pad glyphs as {move} / {look}. */
    sticks: Record<'standard' | 'southpaw', { move: string; look: string }>;
    /** Pad glyph of the movement rows (on the stick, not remappable); may use {move} / {look}. */
    pad: Record<'forward' | 'back' | 'left' | 'right', string>;
    /** Name per remappable pad button (standard mapping index as a string: "0" = A / Cross ... "11" = R3). */
    buttons: Record<string, string>;
    /** Per pad family (keyLabel.ts padFamily: xbox, playstation, nintendo), the button names that differ from `buttons`. */
    glyphs?: Partial<Record<'xbox' | 'playstation' | 'nintendo', Record<string, string>>>;
    /** Under the list: how to remap a pad button. */
    padNote: string;
  };
  hud: {
    objective: string;
    lockHint: string;
    noSignalOsd: string;
    noSignal: string;
    noSignalBody: string;
    noSignalHint: string;
    /** The fault card (Loop: about 2 s of frames in a row threw): same look as NO SIGNAL. */
    faultOsd: string;
    fault: string;
    faultBody: string;
    faultHint: string;
    /**
     * The load-failure card (SceneManager could not fetch a scene's chunk twice, e.g. a new
     * deploy replaced the hashed files, or a scene failed to build in a production build):
     * the NO SIGNAL look, with one RELOAD button. The hint line reuses faultHint.
     */
    loadFailOsd: string;
    loadFail: string;
    loadFailBody: string;
    loadFailReload: string;
    /** Phone panel status words (Hud.showPhone state 'incoming' | 'dialing' | 'connected' | 'missed'). */
    phoneIncoming: string;
    phoneDialing: string;
    phoneConnected: string;
    phoneMissed: string;
    /** A call Leah made that rang out (Hud.showPhone 'noAnswer'; 1.7's redials). */
    phoneNoAnswer?: string;
    /** The far end dropped mid-call (Hud.showPhone 'ended'; 1.6): beside the frozen clock, at most 3 letters wide of room. */
    phoneEnded?: string;
    /** The Phone key pressed when no call can go out (Hud.showPhone 'noSignal'; 1.7 after the hush): held a moment with a dead click. */
    phoneNoSignal?: string;
    /** The end scene's card (src/scenes/endCard.ts). */
    endThanks: string;
    /** The dampener's HUD bar (StealthSystem): its label, and the word shown when it has run flat. */
    dampener?: string;
    dampenerFlat?: string;
    /** The new-message word: the in-hand phone's notify page (okoyeShop) and the message plate's spoken label (Hud.showMessage). */
    phoneMessage: string;
    /** The prompt to put the phone away once a text has been read (1.2's tail: okoyeShop readText). */
    phoneLower: string;
    /** Under the tuning minigame: how to turn the dial ({keys}: the bound left / right keys, or the pad's). */
    tuneHint: string;
    /** The tuning dial's controls on the keyboard and mouse: {left} {right} are the bound keys. */
    tuneKeys: string;
    /** On a pad: {stick} the look stick (by layout), {lt} {rt} the triggers. */
    tunePad: string;
    /** The two-knob hint (a puzzle with `gain`): keyboard and mouse ({left} {right} FREQ, {up} {down} GAIN), and the pad ({stick}, {lt} {rt}). */
    tuneKeys2: string;
    tunePad2: string;
    /** Cutscene skip hint; {key} is the Interact key or pad button, drawn in a key box. */
    skipHold: string;
    /** Beside the key box under a ringing phone (the Phone key / pad button). */
    phoneAnswer: string;
    /** Beside the key box under a missed call. */
    phoneCallBack: string;
    /** Beside the confirm key box on a dialogue choice plate (Hud.showChoices). */
    choicePick: string;
  };
  /** The boot screen: LOADING, and the card shown when the game can't start (main.ts). */
  /**
   * The end screen (MenuSystem.showEnd): its OSD word, the tease line under the logo and
   * the two fixed buttons. "Thanks for playing the demo" is hud.endThanks; the link buttons'
   * labels are links.json.
   */
  end: { osd: string; noticed: string; noticedAll: string; tease: string; playAgain: string; mainMenu: string };
  boot: {
    loading: string;
    brand: string;
    webglOsd: string;
    webglTitle: string;
    /** Two short lines (a \n between them). */
    webglBody: string;
    /** Where the setting is, per browser (smaller type). */
    webglHint: string;
    startOsd: string;
    startTitle: string;
    /** Two short lines (a \n between them). */
    startBody: string;
    startHint: string;
  };
  strip: ControlsHint[];
  /** One-time HUD hints by id (Hud.hint): shown once per save (a story flag `hint_<id>`). */
  hints: Record<string, UiHint>;
  /** Row names on the CONTROLS (rebinding) screen, one per bindable action. */
  actions: Record<BindableActionId, string>;
}

/**
 * Cutscene events that may follow the first-person hand-over (CutsceneSystem gives Leah her
 * input, the HUD and the state back there): state only. Shared by the runtime (CutsceneSystem
 * fires them at the hand-over) and the validator (which rejects anything else after it); it
 * lives here, not in validate.ts, so the production bundle never pulls the validator in.
 */
export const AFTER_HANDOVER_EVENTS: ReadonlySet<string> = new Set(['flag', 'objective', 'emit', 'post', 'music', 'suit']);
