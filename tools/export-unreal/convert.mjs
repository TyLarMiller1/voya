// Conversion of the demo's content database (src/data/*.json) into Unreal Engine 5
// DataTable rows. Pure functions, no I/O: index.mjs reads and writes the files,
// tests/exportUnreal.test.ts checks the frame conversion.
//
// Coordinate frames
//   three.js (the demo): metres, right-handed, +Y up, -Z forward (Leah at yaw 0
//   looks down -Z), +X to her right at yaw 0, floor at y = 0. Yaw in degrees,
//   positive turns left (forward = (-sin yaw, 0, -cos yaw)).
//   Unreal: centimetres, left-handed, +Z up, +X forward, +Y right. Yaw in degrees,
//   positive turns right (clockwise seen from above).
//
//   UE.X = -z * 100, UE.Y = x * 100, UE.Z = y * 100   (determinant -1: the handedness flip)
//   UE yaw = -yaw                      (a facing: Leah, a camera, a Character actor's +X)
//   Box size (x, y, z) -> UE box extent (half size): (z, x, y) * 50
//
// Meshes (characters and props) and their yaw: see MESH_REST_YAW below. In short, every
// model is authored in Blender facing -Y, which three.js loads facing +Z (rotY 0) and
// Unreal imports resting facing +Y (yaw 90). A model turned rotY degrees in three.js
// faces UE yaw 180 - rotY, so:
//   StaticMeshActor / SkeletalMeshActor / mesh component in world space: Yaw = 90 - rotY
//   Character actor (+X forward capsule, mesh component at the usual -90):  Yaw = 180 - rotY
//   mesh scale (three.js local x, y, z) -> UE local (X, Y, Z) = (x, z, y)
//   Vertical fov -> UE horizontal fov at the picture's 16:9: 2 * atan(tan(v / 2) * 16 / 9)
//
// Ids are kept as row names (stable keys between tables). Times stay in seconds.

const CM = 100;

/** Round away float noise (1e-4 cm / 1e-4 degrees). */
export function r4(v) {
  const n = Math.round(v * 1e4) / 1e4;
  return Object.is(n, -0) ? 0 : n;
}

/** A three.js position (metres) -> an Unreal location (cm). */
export function toUELocation(p) {
  return { X: r4(-p[2] * CM), Y: r4(p[0] * CM), Z: r4(p[1] * CM) };
}

/** A three.js direction (unitless) -> Unreal axes, same length. */
export function toUEDirection(d) {
  return { X: r4(-d[2]), Y: r4(d[0]), Z: r4(d[1]) };
}

/**
 * A character's model frame (three.js: +Y up, +Z the way they face, +X their left) -> the
 * imported skeletal mesh's local frame in Unreal (faces +Y like the UE5 Mannequin, Z up, so
 * their left is +X): X = x, Y = z, Z = y. `scale` 100 for a position in metres (-> cm), 1 for
 * a direction. Matches the world conversion through the mesh's rest yaw (MESH_REST_YAW 90).
 */
export function toUEModelLocal(v, scale = 1) {
  return { X: r4(v[0] * scale), Y: r4(v[2] * scale), Z: r4(v[1] * scale) };
}

/** A three.js box size (metres, full size) -> an Unreal box extent (cm, half size). */
export function toUEExtent(size) {
  return { X: r4(Math.abs(size[2]) * CM * 0.5), Y: r4(Math.abs(size[0]) * CM * 0.5), Z: r4(Math.abs(size[1]) * CM * 0.5) };
}

/** Metres -> centimetres. */
export function toCm(m) {
  return r4(m * CM);
}

/** Normalise degrees to (-180, 180]. */
export function wrapDeg(a) {
  let x = a % 360;
  if (x <= -180) x += 360;
  if (x > 180) x -= 360;
  return r4(x);
}

/** A three.js yaw (degrees, positive = left) -> an Unreal yaw (degrees, positive = right). */
export function toUEYaw(yawDeg) {
  return wrapDeg(-yawDeg);
}

/**
 * The yaw at which an imported mesh rests in Unreal: +Y (90 degrees), for skeletal and
 * static meshes alike. Derivation (all frames as documented in CLAUDE.md):
 *  - Blender (Z up, right-handed): models face -Y.
 *  - glTF / three.js (Y up, right-handed): Blender (x, y, z) -> (x, z, -y), so the model faces
 *    +Z at rotY 0, and rotY turns it about +Y (counter-clockwise from above).
 *  - FBX (charkit.export_fbx_unreal / propkit.export_fbx): Blender's own frame, declared Z up,
 *    -Y forward. Unreal's importer (Convert Scene on, Force Front X Axis off) converts that to
 *    its Z-up frame without a turn and flips handedness by negating Y: Blender (x, y, z) ->
 *    UE local (x, -y, z). The -Y front becomes +Y: the mesh rests facing UE +Y, like the UE5
 *    Mannequin. In three.js-local terms: UE local = (x, z, y).
 *  - World: UE = (-z, x, y) (toUELocation). Mesh local M_l = (x, z, y); a three.js turn R(rotY)
 *    must equal Q * M_l with Q a UE rotation: Q = M_w R M_l^-1 is the yaw 90 - rotY (and the
 *    two maps both have determinant -1, so Q is a proper rotation: nothing is mirrored).
 */
export const MESH_REST_YAW = 90;

/**
 * A three.js model turn (rotY degrees about +Y; 0 = as authored, facing +Z) -> the Unreal yaw
 * of an actor that shows the mesh directly (StaticMeshActor, SkeletalMeshActor, or a mesh
 * component's world rotation): 90 - rotY.
 */
export function toUEMeshYaw(rotYDeg) {
  return wrapDeg(MESH_REST_YAW - rotYDeg);
}

/**
 * The same turn as the direction the model faces in Unreal (180 - rotY): the yaw of a
 * Character actor (its +X is forward; the mesh component sits at the usual -90 relative),
 * an AI's focal direction, a "face this way" target.
 */
export function toUEFacingYaw(rotYDeg) {
  return wrapDeg(180 - rotYDeg);
}

/** A three.js model scale (local x, y, z) -> the UE actor scale (local X, Y, Z) = (x, z, y). */
export function toUEMeshScale(sc) {
  return { X: r4(sc[0]), Y: r4(sc[2]), Z: r4(sc[1]) };
}

/** Vertical fov (degrees) at an aspect ratio -> horizontal fov (degrees), what a CineCamera/CameraComponent takes. */
export function vfovToHfov(vfovDeg, aspect = 16 / 9) {
  const v = (vfovDeg * Math.PI) / 180;
  return r4((2 * Math.atan(Math.tan(v / 2) * aspect) * 180) / Math.PI);
}

/** Unreal rotator (degrees) of a camera at `pos` looking at `lookAt` (both three.js metres). Roll is 0. */
export function lookRotation(pos, lookAt) {
  const a = toUELocation(pos);
  const b = toUELocation(lookAt);
  const dx = b.X - a.X;
  const dy = b.Y - a.Y;
  const dz = b.Z - a.Z;
  const yaw = (Math.atan2(dy, dx) * 180) / Math.PI;
  const pitch = (Math.atan2(dz, Math.hypot(dx, dy)) * 180) / Math.PI;
  return { Pitch: r4(pitch), Yaw: wrapDeg(yaw), Roll: 0 };
}

const isVec3 = (v) => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number');

/**
 * A free-form payload (trigger / cutscene "emit"): positions and yaws a scene
 * reads from it are converted by key. Convention for payload authors: a key
 * named `pos` or `offset` holding a 3-vector is in metres on the world frame's
 * axes (three.js: +Y up, -Z forward), so it converts like a location:
 *  - `pos` (a world position) -> `Location` (UE axes, cm);
 *  - `offset` (a vector relative to something, axis-aligned with the world;
 *    each component keeps its own meaning, e.g. cine_rim's absolute height in
 *    y) -> `Offset` (UE axes, cm: Offset.X = -z * 100, Y = x * 100, Z = y * 100);
 *  - `yaw` -> UE `Yaw`: a player / camera yaw (test_room.cine_mark teleports Leah to it), so
 *    -yaw like DT_Spawns. A payload that turns a model would name it `rotY` and convert with
 *    toUEMeshYaw (none does yet).
 * Everything else (reach, power, follow...) is passed through unchanged, so a
 * distance in metres must not be named `pos`/`offset` and stays in metres.
 */
export function convertPayload(v) {
  if (Array.isArray(v)) return v.map(convertPayload);
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      if (k === 'pos' && isVec3(x)) out.Location = toUELocation(x);
      else if (k === 'offset' && isVec3(x)) out.Offset = toUELocation(x);
      else if (k === 'yaw' && typeof x === 'number') out.Yaw = toUEYaw(x);
      else out[k] = convertPayload(x);
    }
    return out;
  }
  return v;
}

/** Trigger / interactable actions: kept as data, with any location inside converted. */
function convertActions(actions) {
  return (actions ?? []).map((a) => {
    const o = { ...a };
    if ('payload' in o) o.payload = convertPayload(o.payload);
    return o;
  });
}

/** DialogueSystem's default ring (DEFAULT_RING_PATTERN): a double ring, seconds on / off. */
const DEFAULT_RING_PATTERN = [0.4, 0.2, 0.4, 2.0];
const ringObj = (ring) => (ring === true ? {} : ring);

/**
 * Leah's collision capsule in Unreal units (PlayerController DEFAULT_TUNING:
 * radius 0.3 m, height eyeStand 1.6 + 0.15 m of head above the eyes;
 * tests/exportUnreal.test.ts keeps these equal). DT_Spawns' Location is her
 * FEET (the demo's spawn y is the floor); a Character's actor location is the
 * capsule's centre, so spawn it at CapsuleLocation (Location + half height).
 */
export const CAPSULE_RADIUS_CM = 30;
export const CAPSULE_HALF_HEIGHT_CM = 87.5;

const json = (v) => (v === undefined || v === null ? '' : JSON.stringify(v));

// ---------------------------------------------------------------------------
// tables
// ---------------------------------------------------------------------------

/** DT_DialogueChoices row name of a line's option (`<line id>__<choice id>`). */
export const choiceRowName = (line, choice) => `${line}__${choice}`;

/**
 * Every key of a dialogue choice (validate.ts KNOWN_KEYS.choice) and the line's choice keys ->
 * their columns (tests/exportUnreal.test.ts fails on one without). An option's `if` is a
 * DT_Conditions tree owned by its DT_DialogueChoices row (field Condition).
 */
export const CHOICE_COLUMNS = {
  id: 'DT_DialogueChoices.Choice',
  text: 'DT_DialogueChoices.Label',
  setFlags: 'DT_DialogueChoices.SetFlags',
  goto: 'DT_DialogueChoices.Goto',
  sequence: 'DT_DialogueChoices.BranchSequence',
  if: 'DT_Conditions (OwnerTable DT_DialogueChoices, Field Condition)',
  default: 'DT_DialogueChoices.IsDefault',
  'line.choices': 'DT_DialogueChoices (Line, Order)',
  'line.choiceTimeout': 'DT_Dialogue.ChoiceTimeout',
};

/** DT_Dialogue (one row per line, in play order), DT_DialogueSequences and DT_DialogueChoices (one row per option of a choice point). */
export function dialogueTables(dialogue) {
  const lines = [];
  const sequences = [];
  const choices = [];
  for (const [seqId, seq] of Object.entries(dialogue.sequences)) {
    sequences.push({
      Name: seqId,
      Scene: seq.scene,
      PhoneCaller: seq.phoneCall?.caller ?? '',
      PhoneRing: !!seq.phoneCall?.ring,
      // the ring with its defaults filled in (DialogueSystem ringSpec); 0 max rings = rings until answered
      RingPattern: seq.phoneCall?.ring ? (ringObj(seq.phoneCall.ring).pattern ?? DEFAULT_RING_PATTERN) : [],
      MaxRings: seq.phoneCall?.ring ? (ringObj(seq.phoneCall.ring).maxRings ?? 0) : 0,
      Pickup: seq.phoneCall?.ring ? (ringObj(seq.phoneCall.ring).pickup ?? 0.5) : 0,
      CallBack: seq.phoneCall?.ring ? (ringObj(seq.phoneCall.ring).callBack ?? 2.4) : 0,
      // speakerphone (1.5 / 1.6): the call heard from the phone lying in the room; HangUp false = the far end dropped
      Speaker: !!seq.phoneCall?.speaker,
      HangUp: seq.phoneCall ? seq.phoneCall.hangUp !== false : false,
      OnAnswer: json(seq.phoneCall?.onAnswer ? convertActions(seq.phoneCall.onAnswer) : undefined),
      OnMissed: json(seq.phoneCall?.onMissed ? convertActions(seq.phoneCall.onMissed) : undefined),
      OnEnd: json(seq.phoneCall?.onEnd ? convertActions(seq.phoneCall.onEnd) : undefined),
      // a non-call sequence's own onEnd (1.4's objective chain): run when it ends in play
      SequenceOnEnd: json(seq.onEnd ? convertActions(seq.onEnd) : undefined),
      LockInput: !!seq.lockInput,
      Progression: !!seq.progression,
      Lines: seq.lines.map((l) => l.id),
    });
    seq.lines.forEach((l, i) => {
      lines.push({
        Name: l.id,
        Sequence: seqId,
        Order: i,
        Type: l.type ?? 'line',
        Speaker: l.speaker ?? '',
        SpeakerName: l.speaker ? (dialogue.speakers[l.speaker]?.name ?? l.speaker) : '',
        Text: l.text,
        Direction: l.direction ?? '',
        Delivery: l.delivery ?? (l.phone ? 'phone' : 'live'),
        // the voice asset: S_<line id> (voice files are named after the line id)
        Voice: l.voice ?? `S_${l.id}`,
        Sound: l.sound ?? '',
        Delay: l.delay ?? 0,
        Duration: l.duration ?? 0,
        Volume: l.volume ?? 1,
        WaitTrigger: l.waitFor?.trigger ?? '',
        WaitEvent: l.waitFor?.event ?? '',
        WaitFlag: l.waitFor?.flag ?? '',
        WaitTimeout: l.waitFor?.timeout ?? 0,
        Condition: json(l.if),
        Choices: json(l.choices),
        // a choice point: seconds before the plate picks its default by itself (0 = it waits); the options are DT_DialogueChoices
        ChoiceTimeout: l.choiceTimeout ?? 0,
      });
      (l.choices ?? []).forEach((c, ci) => {
        choices.push({
          Name: choiceRowName(l.id, c.id),
          Line: l.id,
          Sequence: seqId,
          Order: ci,
          Choice: c.id,
          Label: c.text,
          SetFlags: Object.entries(c.setFlags ?? {}).map(([k, v]) => ({ Flag: k, ValueIsNumber: typeof v === 'number', BoolValue: v === true, NumberValue: typeof v === 'number' ? v : 0 })),
          Goto: c.goto ?? '',
          BranchSequence: c.sequence ?? '',
          IsDefault: c.default === true,
        });
      });
    });
  }
  // text messages on Leah's phone (Hud.showMessage): sender and text, quoted from script.md
  const texts = Object.entries(dialogue.texts ?? {}).map(([id, t]) => ({
    Name: id,
    Scene: t.scene,
    From: t.from,
    FromName: dialogue.speakers[t.from]?.name ?? t.from,
    Text: t.text,
  }));
  return { DT_Dialogue: lines, DT_DialogueSequences: sequences, DT_DialogueChoices: choices, DT_TextMessages: texts };
}

/**
 * DT_Tuning: one row per tuning puzzle (src/data/tuning.json; the rules are in
 * src/minigames/tuning/tuningLogic.ts). Frequencies are cycles across the screen,
 * dial rates are dial units (0..1 of the knob's travel) per pixel / notch / second.
 * Layers: an array of { Frequency, Phase (radians), Amplitude, Noise, Start, GainStart }.
 * The second control (tuning.json `gain`, the GAIN knob: amplitude, 0..1 of the screen's half
 * height): HasGain, GainMin / GainMax, GainTolerance / GainWindow, GainMouse (per pixel up),
 * GainKeys / GainStick (per second), GainDetent, GainTap / GainKeysFine / GainKeysRamp / GainCatch
 * (as the dial's); all 0 (GainCatch 1) and HasGain false on a one-knob puzzle, a layer's GainStart 0.5.
 * DriftAmount / DriftPeriod: the target's wander while a scene holds the lock back
 * (frequency units, seconds; 0 = none).
 */
export function tuningTables(tuning) {
  const rows = Object.entries(tuning?.puzzles ?? {}).map(([id, p]) => ({
    Name: id,
    Scene: p.scene,
    Tolerance: p.tolerance,
    Window: p.window,
    Hold: p.hold,
    Decay: p.decay,
    DialMin: p.dial.min,
    DialMax: p.dial.max,
    DialMouse: p.dial.mouse,
    DialWheel: p.dial.wheel,
    DialKeys: p.dial.keys,
    DialStick: p.dial.stick,
    DialTriggers: p.dial.triggers,
    DialDetent: p.dial.detent,
    DialTap: p.dial.tap ?? 0,
    DialKeysFine: p.dial.keysFine ?? p.dial.keys,
    DialKeysRamp: p.dial.keysRamp ?? 0,
    DialCatch: p.dial.catch ?? 1,
    HasGain: !!p.gain,
    GainMin: p.gain?.min ?? 0,
    GainMax: p.gain?.max ?? 0,
    GainTolerance: p.gain?.tolerance ?? 0,
    GainWindow: p.gain?.window ?? 0,
    GainMouse: p.gain?.mouse ?? 0,
    GainKeys: p.gain?.keys ?? 0,
    GainStick: p.gain?.stick ?? 0,
    GainDetent: p.gain?.detent ?? 0,
    GainTap: p.gain?.tap ?? 0,
    GainKeysFine: p.gain?.keysFine ?? p.gain?.keys ?? 0,
    GainKeysRamp: p.gain?.keysRamp ?? 0,
    GainCatch: p.gain?.catch ?? 1,
    DriftAmount: p.drift?.amount ?? 0,
    DriftPeriod: p.drift?.period ?? 0,
    Layers: p.layers.map((l) => ({ Frequency: l.frequency, Phase: l.phase, Amplitude: l.amplitude, Noise: l.noise, Start: l.start, GainStart: l.gainStart ?? 0.5 })),
  }));
  // the bench direction (tuning.json `bench`): named camera keys, and the cues that cut / ease
  // between them on the dialogue's line events (a Sequencer of camera cuts in Unreal)
  const shots = [];
  const cues = [];
  for (const [id, p] of Object.entries(tuning?.puzzles ?? {})) {
    for (const [name, s] of Object.entries(p.bench?.shots ?? {})) {
      // a shot's own light (a face key for a close-up): UE location (cm), colour, intensity, attenuation radius (cm); none = intensity 0
      const L = s.light;
      shots.push({
        Name: `${id}_${name}`, Puzzle: id, Shot: name, Camera: cameraKey(s),
        LightLocation: L ? toUELocation(L.pos) : ZERO, LightColor: L ? L.color : '', LightIntensity: L ? L.intensity : 0, LightRadius: L ? toCm(L.distance) : 0,
      });
    }
    (p.bench?.cues ?? []).forEach((c, i) => {
      cues.push({
        Name: `${id}_cue${String(i).padStart(2, '0')}`,
        Puzzle: id,
        Index: i,
        On: c.on,
        Line: c.line ?? '',
        Delay: c.delay ?? 0,
        Shot: c.shot ? `${id}_${c.shot}` : '',
        Move: c.move ?? 0,
        Ease: c.ease ?? 'inOut',
        Dial: c.dial ?? '',
        Emit: c.emit ?? '',
      });
    });
  }
  return { DT_Tuning: rows, DT_TuningShots: shots, DT_TuningCues: cues };
}

/** DT_Captions (sound captions) and the subtitle display settings. */
export function subtitleTables(subtitles) {
  const rows = Object.entries(subtitles.captions).map(([id, c]) => ({
    Name: id,
    Text: c.text,
    Seconds: c.seconds,
    Priority: c.priority ?? 'info',
    OncePerScene: !!c.oncePerScene,
    CooldownSeconds: c.cooldown ?? 0,
  }));
  return { DT_Captions: rows };
}

/** Sound Class per assets.json audio bus (docs/UNREAL_HANDOFF.md "Audio"). */
export const SOUND_CLASS = { music: 'SC_Music', voice: 'SC_Voice', sfx: 'SC_SFX' };

/**
 * Every assets.json audio key (`<key>`, `vary.<key>`, `placeholder.<key>`) -> the DT_Sounds
 * column(s) that carry it: a new key needs its column or npm test fails (nothing is dropped).
 * `scale` is a model's key (never on audio).
 */
export const SOUND_COLUMNS = {
  type: 'DT_Sounds.Name',
  src: 'DT_Sounds.Src / DT_Sounds.Wave',
  bus: 'DT_Sounds.Bus / DT_Sounds.SoundClass',
  loop: 'DT_Sounds.Loop',
  vary: 'DT_Sounds.HasVary',
  'vary.rate': 'DT_Sounds.VaryPitch',
  'vary.gain': 'DT_Sounds.VaryGainDb',
  placeholder: 'DT_Sounds.PlaceholderKind',
  'placeholder.kind': 'DT_Sounds.PlaceholderKind',
  'placeholder.synth': 'DT_Sounds.PlaceholderSynth',
  'placeholder.wave': 'DT_Sounds.PlaceholderParams',
  'placeholder.freq': 'DT_Sounds.PlaceholderParams',
  'placeholder.duration': 'DT_Sounds.PlaceholderParams',
  'placeholder.decay': 'DT_Sounds.PlaceholderParams',
  'placeholder.lowpass': 'DT_Sounds.PlaceholderParams',
  'placeholder.highpass': 'DT_Sounds.PlaceholderParams',
  'placeholder.freqEnd': 'DT_Sounds.PlaceholderParams',
  'placeholder.lfoRate': 'DT_Sounds.PlaceholderParams',
  'placeholder.lfoDepth': 'DT_Sounds.PlaceholderParams',
};

/** An asset id as an Unreal asset name: `sfx.phone.ring` -> `SW_Sfx_Phone_Ring` (prefix SW_ wave, S_ cue). */
export function soundAssetName(prefix, id) {
  return prefix + id.split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join('_');
}

/**
 * DT_Sounds: every audio asset of assets.json, one row each (row name = the asset id the other
 * tables reference: DT_SoundEmitters.Sound, DT_Interactables, cutscene events). Wave / Cue: the
 * Unreal asset names (`SW_` the 48 kHz WAV, `S_` the Sound Cue or MetaSound that plays it; a
 * real file keeps its file name: voice lines are named after their line id). SoundClass from
 * the bus. Loop; per-play randomisation as AudioSystem.varyPlay applies it (VaryPitch: rate
 * +-fraction, VaryGainDb: +-dB; a Sound Cue Modulator). CaptionId: the DT_Captions row shown
 * while it plays ('' = no caption). The placeholder: its kind / synth and any tone parameters
 * (PlaceholderParams, JSON), and the rendered placeholder's levels when known
 * (art/audio/placeholders/list.json: LufsM / LufsS / PeakDb, 0 = not rendered): a recording
 * that replaces it is levelled to them (CLAUDE.md loudness table).
 */
export function soundTables(assets, subtitles, levels) {
  const captions = subtitles?.captions ?? {};
  const lv = new Map((levels?.sounds ?? []).map((x) => [x.id, x]));
  const rows = [];
  for (const [id, a] of Object.entries(assets?.assets ?? {})) {
    if (a.type !== 'audio') continue;
    const ph = a.placeholder ?? { kind: 'silence' };
    const { kind, synth, ...params } = ph;
    const file = a.src ? a.src.split('/').pop().replace(/\.[^.]+$/, '') : '';
    const l = lv.get(id);
    rows.push({
      Name: id,
      Src: a.src ?? '',
      Wave: file || soundAssetName('SW_', id),
      Cue: soundAssetName('S_', id),
      Bus: a.bus ?? 'sfx',
      SoundClass: SOUND_CLASS[a.bus ?? 'sfx'],
      Loop: !!a.loop,
      HasVary: !!a.vary,
      VaryPitch: a.vary?.rate ?? 0,
      VaryGainDb: a.vary?.gain ?? 0,
      CaptionId: captions[id] ? id : '',
      PlaceholderKind: kind ?? 'silence',
      PlaceholderSynth: synth ?? '',
      PlaceholderParams: Object.keys(params).length ? JSON.stringify(params) : '',
      LufsM: l?.lufsM ?? 0,
      LufsS: l?.lufsS ?? 0,
      PeakDb: l?.peakDb ?? 0,
    });
  }
  return { DT_Sounds: rows };
}

/** DT_Objectives. */
export function objectiveTables(objectives) {
  return {
    DT_Objectives: Object.entries(objectives.objectives).map(([id, o]) => ({ Name: id, Text: o.text, DisplaySeconds: objectives.displaySeconds })),
  };
}

/** Vertical fov of a titleView without one (Game.showTitleView: `view.fov ?? 50`). */
export const TITLE_VIEW_DEFAULT_FOV = 50;

/**
 * Every key a scene may carry (validate.ts KNOWN_KEYS.scene and the nested
 * scene objects: environment, fog, ambient, suit, spawn, titleView,
 * lightZone, trigger, interactable), as a dotted path (a list's items under
 * the list's key: `spawns.pos`) -> the `Table.Column` (several joined with
 * ' / ') that carries it. The export test fails when a schema key has no
 * entry here or its column is missing, so a new scene key is never dropped
 * silently (the cutscene guard, CUTSCENE_EVENT_COLUMNS, does the same).
 */
export const SCENE_COLUMNS = {
  title: 'DT_Scenes.Title',
  module: 'DT_Scenes.Module',
  objective: 'DT_Scenes.Objective',
  fadeIn: 'DT_Scenes.FadeIn',
  fadeOut: 'DT_Scenes.FadeOut',
  environment: 'DT_Scenes.HasEnvironment',
  'environment.background': 'DT_Scenes.Background',
  'environment.fog': 'DT_Scenes.FogColor / DT_Scenes.FogStartCm / DT_Scenes.FogEndCm',
  'environment.fog.color': 'DT_Scenes.FogColor',
  'environment.fog.near': 'DT_Scenes.FogStartCm',
  'environment.fog.far': 'DT_Scenes.FogEndCm',
  'environment.ambient': 'DT_Scenes.AmbientColor / DT_Scenes.AmbientIntensity',
  'environment.ambient.color': 'DT_Scenes.AmbientColor',
  'environment.ambient.intensity': 'DT_Scenes.AmbientIntensity',
  suit: 'DT_Scenes.SuitOn / DT_Scenes.SuitStrength / DT_Scenes.SuitFlicker / DT_Scenes.SuitToggle',
  'suit.on': 'DT_Scenes.SuitOn',
  'suit.strength': 'DT_Scenes.SuitStrength',
  'suit.flicker': 'DT_Scenes.SuitFlicker',
  'suit.toggle': 'DT_Scenes.SuitToggle',
  titleView: 'DT_Scenes.HasTitleView / DT_Scenes.TitleView',
  'titleView.pos': 'DT_Scenes.TitleView',
  'titleView.look': 'DT_Scenes.TitleView',
  'titleView.fov': 'DT_Scenes.TitleView',
  tvBattery: 'DT_Scenes.HasTvBattery / DT_Scenes.TvBattery',
  'tvBattery.walkSeconds': 'DT_Scenes.TvBattery',
  'tvBattery.runFactor': 'DT_Scenes.TvBattery',
  'tvBattery.start': 'DT_Scenes.TvBattery',
  'tvBattery.low': 'DT_Scenes.TvBattery',
  'tvBattery.holdAt': 'DT_Scenes.TvBattery.HoldAt (camera space, converted like a location: X ahead, Y right, Z up, cm)',
  'tvBattery.holdTilt': 'DT_Scenes.TvBattery.HoldPitch (degrees; UE pitch up = three.js rotation about +x)',
  spawns: 'DT_Spawns.Spawn',
  'spawns.pos': 'DT_Spawns.Location / DT_Spawns.CapsuleLocation',
  'spawns.yaw': 'DT_Spawns.Yaw',
  lightZones: 'DT_LightZones.Index',
  'lightZones.pos': 'DT_LightZones.Location',
  'lightZones.radius': 'DT_LightZones.RadiusCm',
  triggers: 'DT_Triggers.Id',
  'triggers.id': 'DT_Triggers.Id',
  'triggers.shape': 'DT_Triggers.Shape',
  'triggers.once': 'DT_Triggers.Once',
  'triggers.if': 'DT_Triggers.Condition',
  'triggers.actions': 'DT_Triggers.Actions',
  'triggers.pos': 'DT_Triggers.Location',
  'triggers.size': 'DT_Triggers.BoxExtent',
  'triggers.onExit': 'DT_Triggers.OnExit',
  'triggers.after': 'DT_Triggers.After',
  interactables: 'DT_Interactables.Id',
  'interactables.id': 'DT_Interactables.Id',
  'interactables.pos': 'DT_Interactables.Location',
  'interactables.at': 'DT_Interactables.Mark / DT_Interactables.Location',
  'interactables.offset': 'DT_Interactables.Location',
  'interactables.radius': 'DT_Interactables.RadiusCm',
  'interactables.height': 'DT_Interactables.HeightCm',
  'interactables.prompt': 'DT_Interactables.Prompt',
  'interactables.examine': 'DT_Interactables.Examine',
  'interactables.if': 'DT_Interactables.Condition',
  'interactables.actions': 'DT_Interactables.Actions',
  'interactables.sound': 'DT_Interactables.Sound',
  'interactables.arms': 'DT_Interactables.Arms',
  marks: 'DT_Marks.Mark',
  'marks.pos': 'DT_Marks.Location',
  'marks.yaw': 'DT_Marks.Yaw / DT_Marks.MeshYaw',
  'marks.face': 'DT_Marks.HasFace / DT_Marks.FaceLocation / DT_Marks.Yaw / DT_Marks.MeshYaw',
  'marks.model': 'DT_Marks.Model',
  'marks.gaze': 'DT_Marks.HasGaze / DT_Marks.GazeLocation',
  'marks.note': 'DT_Marks.Note',
  paths: 'DT_Paths.Path',
  'paths.model': 'DT_Paths.Model',
  'paths.points': 'DT_Paths.Points',
  'paths.speed': 'DT_Paths.SpeedCms',
  'paths.start': 'DT_Paths.StartCm',
  beats: 'DT_Beats.Timeline',
  'beats.t': 'DT_Beats.Time',
  'beats.id': 'DT_Beats.Beat',
  'beats.duration': 'DT_Beats.Duration',
  'beats.note': 'DT_Beats.Note',
  characterLights: 'DT_CharacterLights.Rig',
  'characterLights.fill': 'DT_CharacterLights.Fill',
  'characterLights.dir': 'DT_CharacterLights.Direction',
  'characterLights.wrap': 'DT_CharacterLights.Wrap',
  'characterLights.body': 'DT_CharacterLights.Body',
  'characterLights.faceFrom': 'DT_CharacterLights.FaceFromCm',
  'characterLights.faceFull': 'DT_CharacterLights.FaceFullCm',
  'characterLights.screen': 'DT_CharacterLights.HasScreen / DT_CharacterLights.ScreenLocation / DT_CharacterLights.ScreenColor / DT_CharacterLights.ScreenReachCm',
  'characterLights.note': 'DT_CharacterLights.Note',
  cast: 'DT_Cast.Character',
  'cast.model': 'DT_Cast.Model',
  'cast.mark': 'DT_Cast.Mark',
  'cast.light': 'DT_Cast.Light',
  'cast.takes': 'DT_Cast.Takes',
  'cast.flag': 'DT_Cast.Flag',
  'cast.body': 'DT_Cast.BodyHalfWidthCm / DT_Cast.BodyHeightCm',
  'cast.headHeight': 'DT_Cast.HeadHeightCm',
  'cast.turn': 'DT_Cast.Turn',
  'cast.seed': 'DT_Cast.Seed',
  'cast.traits': 'DT_Cast.Traits',
  'cast.screen': 'DT_Cast.HasScreen / DT_Cast.ScreenGain / DT_Cast.ScreenTint',
  'cast.note': 'DT_Cast.Note',
  dust: 'DT_DustVolumes.Id',
  'dust.centre': 'DT_DustVolumes.Location',
  'dust.half': 'DT_DustVolumes.BoxExtent',
  'dust.share': 'DT_DustVolumes.Share',
  'dust.note': 'DT_DustVolumes.Note',
  acting: 'DT_Acting.Scene',
  'acting.lines': 'DT_Acting.Kind / DT_Acting.Key / DT_Acting.Cast / DT_Acting.Expression',
  'acting.cues': 'DT_Acting.Kind / DT_Acting.Key / DT_Acting.Cast / DT_Acting.Expression',
  'acting.note': 'DT_Acting.Note',
  stealth: 'DT_Scenes.HasStealth',
  'stealth.flag': 'DT_Scenes.StealthFlag',
  'stealth.restart': 'DT_Scenes.StealthRestart',
  'stealth.note': 'DT_Scenes.StealthNote',
  'stealth.watchers': 'DT_StealthWatchers.Watcher',
  'stealth.watchers.kind': 'DT_StealthWatchers.Kind',
  'stealth.watchers.path': 'DT_StealthWatchers.Path / DT_StealthWatchers.PathPoints / DT_StealthWatchers.SpeedCms / DT_StealthWatchers.Location / DT_StealthWatchers.Yaw',
  'stealth.watchers.at': 'DT_StealthWatchers.Mark / DT_StealthWatchers.Location / DT_StealthWatchers.Yaw',
  'stealth.watchers.height': 'DT_StealthWatchers.EyeHeightCm',
  'stealth.watchers.cone': 'DT_StealthWatchers.ConeDeg',
  'stealth.watchers.range': 'DT_StealthWatchers.RangeCm',
  'stealth.watchers.sweep': 'DT_StealthWatchers.SweepDeg / DT_StealthWatchers.SweepPeriod',
  'stealth.watchers.torch': 'DT_StealthWatchers.HasTorch / DT_StealthWatchers.TorchConeDeg / DT_StealthWatchers.TorchRangeCm',
  'stealth.watchers.pause': 'DT_StealthWatchers.Pause',
  'stealth.watchers.looks': 'DT_StealthWatchers.Looks',
  'stealth.watchers.looks.point': 'DT_StealthWatchers.Looks',
  'stealth.watchers.looks.yaw': 'DT_StealthWatchers.Looks',
  'stealth.watchers.looks.seconds': 'DT_StealthWatchers.Looks',
  'stealth.hides': 'DT_StealthHides.Hide',
  'stealth.hides.at': 'DT_StealthHides.Mark / DT_StealthHides.Location',
  'stealth.hides.half': 'DT_StealthHides.HalfExtentCm',
  'stealth.hides.note': 'DT_StealthHides.Note',
  'stealth.watchers.model': 'DT_StealthWatchers.Model',
  'stealth.watchers.note': 'DT_StealthWatchers.Note',
  'stealth.watchers.sweep.deg': 'DT_StealthWatchers.SweepDeg',
  'stealth.watchers.sweep.period': 'DT_StealthWatchers.SweepPeriod',
  'stealth.watchers.torch.cone': 'DT_StealthWatchers.TorchConeDeg',
  'stealth.watchers.torch.range': 'DT_StealthWatchers.TorchRangeCm',
  'stealth.dampener': 'DT_Dampener.Scene',
  'stealth.dampener.flag': 'DT_Dampener.Flag',
  'stealth.dampener.charge': 'DT_Dampener.ChargeSeconds',
  'stealth.dampener.recharge': 'DT_Dampener.RechargeRate',
  'stealth.dampener.low': 'DT_Dampener.Low',
  'stealth.dampener.minOn': 'DT_Dampener.MinOn',
  'stealth.dampener.start': 'DT_Dampener.Start',
  'stealth.dampener.note': 'DT_Dampener.Note',
  chase: 'DT_Chase.Scene',
  'chase.path': 'DT_Chase.Path',
  'chase.speed': 'DT_Chase.BaseSpeedCms / DT_Chase.MaxSpeedCms / DT_Chase.MinSpeedCms',
  'chase.speed.base': 'DT_Chase.BaseSpeedCms',
  'chase.speed.max': 'DT_Chase.MaxSpeedCms',
  'chase.speed.min': 'DT_Chase.MinSpeedCms',
  'chase.catchDistance': 'DT_Chase.CatchDistanceCm',
  'chase.startGap': 'DT_Chase.StartGapCm',
  'chase.losBuy': 'DT_Chase.LosBuy',
  'chase.burst': 'DT_Chase.HasBurst / DT_Chase.BurstSeconds / DT_Chase.BurstCost',
  'chase.burst.seconds': 'DT_Chase.BurstSeconds',
  'chase.burst.cost': 'DT_Chase.BurstCost',
  'chase.scriptedAt': 'DT_Chase.HasScriptedAt / DT_Chase.ScriptedAtCm',
  'chase.restart': 'DT_Chase.Restart',
  'chase.model': 'DT_Chase.Model',
  'chase.note': 'DT_Chase.Note',
  traversal: 'DT_Traversal.Point',
  'traversal.kind': 'DT_Traversal.Kind',
  'traversal.pos': 'DT_Traversal.Location',
  'traversal.yaw': 'DT_Traversal.Yaw',
  'traversal.width': 'DT_Traversal.WidthCm',
  'traversal.depth': 'DT_Traversal.DepthCm',
  'traversal.height': 'DT_Traversal.HeightCm',
  'traversal.interact': 'DT_Traversal.Interact',
  'traversal.note': 'DT_Traversal.Note',
  scareTargets: 'DT_ScareTargets.Target',
  'scareTargets.at': 'DT_ScareTargets.Mark / DT_ScareTargets.Location / DT_ScareTargets.HasLocation',
  'scareTargets.offset': 'DT_ScareTargets.Offset / DT_ScareTargets.Location',
  'scareTargets.pane': 'DT_ScareTargets.Pane',
  'scareTargets.figure': 'DT_ScareTargets.FigureMark / DT_ScareTargets.FigureLocation',
  'scareTargets.glass': 'DT_ScareTargets.HasGlass',
  'scareTargets.note': 'DT_ScareTargets.Note',
  'scareTargets.glass.at': 'DT_ScareTargets.GlassMark / DT_ScareTargets.GlassCenter',
  'scareTargets.glass.normal': 'DT_ScareTargets.GlassNormal / DT_ScareTargets.GlassCenter',
  'scareTargets.glass.width': 'DT_ScareTargets.GlassWidthCm',
  'scareTargets.glass.height': 'DT_ScareTargets.GlassHeightCm',
  'scareTargets.glass.inset': 'DT_ScareTargets.GlassInsetCm / DT_ScareTargets.GlassCenter',
  roomTone: 'DT_Scenes.RoomTone',
  armsRig: 'DT_Scenes.ArmsRig',
  framedCalls: 'DT_Scenes.FramedCalls',
  reverb: 'DT_Scenes.Reverb',
  lights: 'DT_Lights.Id',
  ...lightColumns('lights'),
  bake: 'DT_BakeEmitters.Index',
  ...bakeColumns('bake'),
  glows: 'DT_Glows.Id',
  ...glowColumns('glows'),
  sounds: 'DT_SoundEmitters.Id',
  'sounds.sound': 'DT_SoundEmitters.Sound',
  'sounds.pos': 'DT_SoundEmitters.Location',
  'sounds.volume': 'DT_SoundEmitters.Volume',
  'sounds.refDistance': 'DT_SoundEmitters.RefDistanceCm',
  'sounds.loop': 'DT_SoundEmitters.Loop',
  'sounds.note': 'DT_SoundEmitters.Note',
  tuning: 'DT_SceneTuning.Key / DT_SceneTuning.Value',
  'tuning.value': 'DT_SceneTuning.Value',
  'tuning.unit': 'DT_SceneTuning.Unit',
  'tuning.note': 'DT_SceneTuning.Note',
};

/** The DT_Lights column of every light key (scenes.json and sets.json `lights`), under `prefix`. */
function lightColumns(prefix) {
  const cols = {
    id: 'DT_Lights.Id',
    type: 'DT_Lights.Type',
    color: 'DT_Lights.Color',
    intensity: 'DT_Lights.Intensity / DT_Lights.IntensityUE / DT_Lights.IntensityUnits / DT_Lights.CalibrationDistanceCm',
    pos: 'DT_Lights.Location',
    range: 'DT_Lights.AttenuationRadiusCm',
    decay: 'DT_Lights.Decay',
    target: 'DT_Lights.HasTarget / DT_Lights.TargetLocation / DT_Lights.Rotation',
    angle: 'DT_Lights.OuterConeAngle / DT_Lights.InnerConeAngle',
    penumbra: 'DT_Lights.InnerConeAngle',
    ground: 'DT_Lights.GroundColor',
    socket: 'DT_Lights.Socket',
    offset: 'DT_Lights.Offset',
    flicker: 'DT_Lights.Flicker',
    variant: 'DT_Lights.Variant',
    shadow: 'DT_Lights.CastShadows',
    note: 'DT_Lights.Note',
  };
  return Object.fromEntries(Object.entries(cols).map(([k, v]) => [`${prefix}.${k}`, v]));
}

/** The DT_Glows column of every glow key (and `quads.<key>`), under `prefix`. */
function glowColumns(prefix) {
  const cols = {
    id: 'DT_Glows.Id',
    color: 'DT_Glows.Color',
    opacity: 'DT_Glows.Opacity',
    falloff: 'DT_Glows.Falloff',
    variant: 'DT_Glows.Variant',
    atlas: 'DT_Glows.Atlas',
    grid: 'DT_Glows.AtlasGrid',
    fogFloor: 'DT_Glows.FogFloor',
    'quads.cell': 'DT_Glows.AtlasCell',
    quads: 'DT_Glows.Quad',
    'quads.size': 'DT_Glows.SizeCm',
    'quads.pos': 'DT_Glows.Location',
    'quads.rx': 'DT_Glows.Normal / DT_Glows.Up',
    'quads.ry': 'DT_Glows.Normal / DT_Glows.Up',
    'quads.c': 'DT_Glows.Brightness',
    note: 'DT_Glows.Note',
  };
  return Object.fromEntries(Object.entries(cols).map(([k, v]) => [`${prefix}.${k}`, v]));
}

/**
 * DT_Glows rows of one owner: one per quad, `<owner>__<id>[__<variant>]__<quad>`. A quad faces
 * +Z, turned rx degrees about x and then ry about +Y (three.js Euler YXZ): Normal and Up are its
 * face and top directions in UE axes (a decal's forward is -Normal), SizeCm its width / height.
 */
export function glowRows(ownerKind, owner, list) {
  const rows = [];
  for (const g of list ?? []) {
    g.quads.forEach((q, i) => {
      const rx = ((q.rx ?? 0) * Math.PI) / 180;
      const ry = ((q.ry ?? 0) * Math.PI) / 180;
      const normal = [Math.cos(rx) * Math.sin(ry), -Math.sin(rx), Math.cos(rx) * Math.cos(ry)];
      const up = [Math.sin(rx) * Math.sin(ry), Math.cos(rx), Math.sin(rx) * Math.cos(ry)];
      rows.push({
        Name: `${owner}__${g.id}${g.variant ? `__${g.variant}` : ''}__${i}`,
        OwnerKind: ownerKind,
        Owner: owner,
        Id: g.id,
        Variant: g.variant ?? '',
        Quad: i,
        Color: g.color,
        Opacity: g.opacity,
        Falloff: g.falloff ?? 'radial',
        Location: toUELocation(q.pos),
        SizeCm: { X: toCm(q.size[0]), Y: toCm(q.size[1]) },
        Normal: toUEDirection(normal),
        Up: toUEDirection(up),
        Brightness: q.c ?? 1,
        Atlas: g.atlas ?? '',
        AtlasGrid: { X: g.grid?.[0] ?? 0, Y: g.grid?.[1] ?? 0 },
        AtlasCell: q.cell ?? -1,
        FogFloor: g.fogFloor ?? 0,
        Note: g.note ?? '',
      });
    });
  }
  return rows;
}

/** The DT_BakeEmitters column of every bake emitter key, under `prefix`. */
function bakeColumns(prefix) {
  const cols = {
    id: 'DT_BakeEmitters.Id',
    pos: 'DT_BakeEmitters.Location',
    radius: 'DT_BakeEmitters.RadiusCm',
    color: 'DT_BakeEmitters.Color',
    wrap: 'DT_BakeEmitters.Wrap',
    dir: 'DT_BakeEmitters.HasDirection / DT_BakeEmitters.Direction',
    pow: 'DT_BakeEmitters.Falloff',
    note: 'DT_BakeEmitters.Note',
  };
  return Object.fromEntries(Object.entries(cols).map(([k, v]) => [`${prefix}.${k}`, v]));
}

/**
 * DT_Lights rows of one owner (a scene or a set): `<owner>__<id>`, `<owner>__<id>__<variant>` for a
 * light of one variant (a set's time of day: the same id in each). Location / TargetLocation in
 * UE cm; Rotation the light's rotator toward its target (spot, directional; Unreal lights shine
 * down their +X); AttenuationRadiusCm the falloff cut-off (0 = none); Decay the three.js decay
 * exponent (1.6 in this demo; Unreal: inverse-squared falloff off, FalloffExponent ~ Decay);
 * OuterConeAngle the spot's half angle, InnerConeAngle where the penumbra starts (angle * (1 -
 * penumbra)); Intensity is the three.js value (unitless: calibrate once in Unreal, the ratios
 * between lights hold). Socket "<row or asset>:<Socket>" + Offset (UE axes, cm): attach to that
 * mesh socket instead of Location.
 */
/**
 * Light calibration, three.js -> UE5 (DT_Lights IntensityUE / IntensityUnits / CalibrationDistanceCm).
 * The demo's lights are physical in three.js (r155+): a white Lambert surface facing a point or
 * spot light at d metres gets illuminance E = I * d^-decay (lux) and shows luminance E / pi
 * (cd/m2), drawn 1:1 (no exposure, no tone mapping). UE5's point and spot lights fall off with the
 * inverse square (E = I / d^2) windowed by AttenuationRadius with the same (1 - (d/r)^4)^2 window
 * as three's `distance` cut-off, so one number matches them exactly at one distance:
 *   I_UE (candela) = I * d_ref^(2 - decay),
 * d_ref = half the light's range (where it does its work), or LIGHT_REF_DISTANCE_M (2 m) for a
 * light without one. Nearer than d_ref the UE light is brighter than the demo's, farther dimmer
 * (decay 1.6: +18 % at d_ref / 1.5, -15 % at 1.5 d_ref); decay 2 maps exactly everywhere.
 * Directional: the value is illuminance (lux) as it is. Hemisphere: the sky's illuminance (lux),
 * a Sky Light whose uniform cubemap radiance is E / pi. A scene's ambient (DT_Scenes
 * AmbientIntensity) is the same kind of illuminance.
 * Assumed exposure (the other half of the match): the post-process volume's Manual exposure at
 * EV100 = UE_EXPOSURE_EV100 (log2(1 / 1.2): UE scales luminance by 1 / (1.2 * 2^EV100), so
 * 1 cd/m2 is 1.0 in the scene colour, as in the demo), physical camera exposure off; Lumen off
 * for the PSX look (the demo has no bounce: its fill is the baked emitters, DT_BakeEmitters).
 */
export const LIGHT_REF_DISTANCE_M = 2;
export const UE_EXPOSURE_EV100 = -0.263;

/** A light's Unreal intensity, its units and the distance (cm) it is matched at (see above). */
export function lightIntensityUE(l) {
  if (l.type === 'point' || l.type === 'spot') {
    const decay = l.decay ?? 1.6;
    const ref = l.range && l.range > 0 ? l.range / 2 : LIGHT_REF_DISTANCE_M;
    return { value: r4(l.intensity * Math.pow(ref, 2 - decay)), units: 'Candelas', refCm: toCm(ref) };
  }
  return { value: l.intensity, units: 'Lux', refCm: 0 };
}

function lightRows(ownerKind, owner, list) {
  return (list ?? []).map((l) => {
    const hasTarget = Array.isArray(l.target);
    const angle = l.angle ?? 0;
    const ue = lightIntensityUE(l);
    return {
      Name: l.variant ? `${owner}__${l.id}__${l.variant}` : `${owner}__${l.id}`,
      OwnerKind: ownerKind,
      Owner: owner,
      Id: l.id,
      Variant: l.variant ?? '',
      Type: l.type,
      Color: l.color,
      Intensity: l.intensity,
      // calibrated for UE5 (lightIntensityUE: candela matched at CalibrationDistanceCm, or lux)
      IntensityUE: ue.value,
      IntensityUnits: ue.units,
      CalibrationDistanceCm: ue.refCm,
      Location: l.pos ? toUELocation(l.pos) : { ...ZERO_V },
      AttenuationRadiusCm: toCm(l.range ?? 0),
      Decay: l.decay ?? (l.type === 'point' || l.type === 'spot' ? 1.6 : 0),
      HasTarget: hasTarget,
      TargetLocation: hasTarget ? toUELocation(l.target) : { ...ZERO_V },
      Rotation: hasTarget && l.pos ? lookRotation(l.pos, l.target) : { Pitch: 0, Yaw: 0, Roll: 0 },
      OuterConeAngle: r4(angle),
      InnerConeAngle: r4(angle * (1 - (l.penumbra ?? 0))),
      GroundColor: l.ground ?? '',
      Socket: l.socket ?? '',
      Offset: l.offset ? toUELocation(l.offset) : { ...ZERO_V },
      Flicker: l.flicker ?? '',
      CastShadows: l.shadow === true,
      Note: l.note ?? '',
    };
  });
}

/** DT_BakeEmitters rows of one owner and variant: `<owner>__<variant>__<id or nn>`. Color is linear RGB (may exceed 1). */
function bakeRows(ownerKind, owner, variant, list) {
  return (list ?? []).map((e, i) => ({
    Name: `${owner}__${variant}__${e.id ?? String(i).padStart(2, '0')}`,
    OwnerKind: ownerKind,
    Owner: owner,
    Variant: variant,
    Index: i,
    Id: e.id ?? '',
    Location: toUELocation(e.pos),
    RadiusCm: toCm(e.radius),
    Color: { R: r4(e.color[0]), G: r4(e.color[1]), B: r4(e.color[2]) },
    Wrap: e.wrap,
    HasDirection: Array.isArray(e.dir),
    Direction: Array.isArray(e.dir) ? toUEDirection(e.dir) : { ...ZERO_V },
    Falloff: e.pow ?? 2,
    Note: e.note ?? '',
  }));
}

const ZERO_V = { X: 0, Y: 0, Z: 0 };

/** A mark's yaw in degrees (three.js, the model's turn about +Y): `yaw`, or turned to its `face` point (BaseScene.markYaw). */
function markYawDeg(m) {
  if (m.face) return (Math.atan2(m.face[0] - m.pos[0], m.face[1] - m.pos[2]) * 180) / Math.PI;
  return m.yaw ?? 0;
}

/**
 * Every sets.json key (set keys, then `placements.<key>` for a row's) -> the DT_SetPlacements
 * column(s) that carry it: a new key needs its column or npm test fails (nothing is dropped).
 */
export const SET_COLUMNS = {
  frame: 'DT_SetPlacements.SetFrame',
  cullCell: 'DT_SetPlacements.CullCellCm / DT_SetPlacements.Cell',
  placements: 'DT_SetPlacements.Index',
  'placements.asset': 'DT_SetPlacements.Asset / DT_SetPlacements.Mesh',
  'placements.pos': 'DT_SetPlacements.Location',
  'placements.rotY': 'DT_SetPlacements.Rotation',
  'placements.scale': 'DT_SetPlacements.Scale',
  'placements.collide': 'DT_SetPlacements.Collide',
  'placements.soft': 'DT_SetPlacements.Soft',
  'placements.surface': 'DT_SetPlacements.Surface',
  'placements.emit': 'DT_SetPlacements.EmitSlot',
  'placements.water': 'DT_SetPlacements.HasWater / DT_SetPlacements.WaterExtent',
  'placements.mirrorY': 'DT_SetPlacements.HasMirror / DT_SetPlacements.MirrorZCm',
  'placements.shadow': 'DT_SetPlacements.CastShadow',
  'placements.variant': 'DT_SetPlacements.Variant',
  'placements.name': 'DT_SetPlacements.RowName',
  'placements.tag': 'DT_SetPlacements.Tag',
  lights: 'DT_Lights.Id',
  ...lightColumns('lights'),
  bake: 'DT_BakeEmitters.Variant',
  ...bakeColumns('bake'),
  glows: 'DT_Glows.Id',
  ...glowColumns('glows'),
  bakeModel: 'DT_BakeModels.Variant',
  'bakeModel.room': 'DT_BakeModels.RoomMin / DT_BakeModels.RoomMax',
  'bakeModel.room.min': 'DT_BakeModels.RoomMin',
  'bakeModel.room.max': 'DT_BakeModels.RoomMax',
  'bakeModel.corner': 'DT_BakeModels.CornerCm',
  'bakeModel.bounce': 'DT_BakeModels.Bounce',
  'bakeModel.bounceColor': 'DT_BakeModels.BounceColor',
  'bakeModel.height': 'DT_BakeModels.HeightBase / DT_BakeModels.HeightGain',
  'bakeModel.window': 'DT_BakeModels.WindowBase / DT_BakeModels.WindowGain',
  'bakeModel.faces': 'DT_BakeModels.FaceUp / DT_BakeModels.FaceSide / DT_BakeModels.FaceDown',
  'bakeModel.glint': 'DT_BakeModels.HasGlint',
  'bakeModel.glint.pos': 'DT_BakeModels.GlintLocation',
  'bakeModel.glint.color': 'DT_BakeModels.GlintColor',
  'bakeModel.glint.note': 'DT_BakeModels.GlintNote',
  'bakeModel.note': 'DT_BakeModels.Note',
  'bakeModel.volumes': 'DT_BakeVolumes.Index',
  'bakeModel.volumes.id': 'DT_BakeVolumes.Id',
  'bakeModel.volumes.min': 'DT_BakeVolumes.Min / DT_BakeVolumes.Max',
  'bakeModel.volumes.max': 'DT_BakeVolumes.Min / DT_BakeVolumes.Max',
  'bakeModel.volumes.mode': 'DT_BakeVolumes.Mode',
  'bakeModel.volumes.color': 'DT_BakeVolumes.Color',
  'bakeModel.volumes.faces': 'DT_BakeVolumes.FaceUp / DT_BakeVolumes.FaceSide / DT_BakeVolumes.FaceDown',
  'bakeModel.volumes.base': 'DT_BakeVolumes.Base',
  'bakeModel.volumes.pos': 'DT_BakeVolumes.BulbLocation',
  'bakeModel.volumes.radius': 'DT_BakeVolumes.RadiusCm',
  'bakeModel.volumes.wrap': 'DT_BakeVolumes.Wrap',
  'bakeModel.volumes.pow': 'DT_BakeVolumes.Falloff',
  'bakeModel.volumes.note': 'DT_BakeVolumes.Note',
  cull: 'DT_CullZones.Set / DT_CullPortals.Set',
  'cull.zones': 'DT_CullZones.Zone',
  'cull.zones.id': 'DT_CullZones.Zone',
  'cull.zones.rects': 'DT_CullZones.Index',
  'cull.zones.rects.minX': 'DT_CullZones.Min / DT_CullZones.Max',
  'cull.zones.rects.maxX': 'DT_CullZones.Min / DT_CullZones.Max',
  'cull.zones.rects.minZ': 'DT_CullZones.Min / DT_CullZones.Max',
  'cull.zones.rects.maxZ': 'DT_CullZones.Min / DT_CullZones.Max',
  'cull.zones.stand': 'DT_CullZones.Stand',
  'cull.zones.stand.minX': 'DT_CullZones.Min / DT_CullZones.Max',
  'cull.zones.stand.maxX': 'DT_CullZones.Min / DT_CullZones.Max',
  'cull.zones.stand.minZ': 'DT_CullZones.Min / DT_CullZones.Max',
  'cull.zones.stand.maxZ': 'DT_CullZones.Min / DT_CullZones.Max',
  'cull.zones.note': 'DT_CullZones.Note',
  'cull.portals': 'DT_CullPortals.Index',
  'cull.portals.a': 'DT_CullPortals.A',
  'cull.portals.b': 'DT_CullPortals.B',
  'cull.portals.z': 'DT_CullPortals.XCm',
  'cull.portals.x1': 'DT_CullPortals.YMinCm',
  'cull.portals.x2': 'DT_CullPortals.YMaxCm',
  'cull.portals.note': 'DT_CullPortals.Note',
  frames: 'DT_SetFrames.Frame',
  'frames.offset': 'DT_SetFrames.Offset',
  'frames.rotY': 'DT_SetFrames.Yaw',
  'frames.note': 'DT_SetFrames.Note',
  candles: 'DT_Candles.Id',
  'candles.pos': 'DT_Candles.Location',
  'candles.h': 'DT_Candles.HeightCm',
  'candles.pool': 'DT_Candles.HasPool',
  'candles.pool.size': 'DT_Candles.PoolSizeCm',
  'candles.pool.pos': 'DT_Candles.PoolLocation',
  'candles.note': 'DT_Candles.Note',
};

/** The static mesh an asset id loads (assets.json src "models/SM_X.glb" -> "SM_X"), '' without a file. */
function meshName(assets, id) {
  const src = assets?.assets?.[id]?.src;
  if (!src) return '';
  const base = src.split('/').pop();
  return base.replace(/\.[^.]+$/, '');
}

/**
 * DT_SetPlacements: every static prop of every set (src/data/sets.json), one row each, in the
 * set's order. Location is the pivot (base centre) in UE axes and cm; Rotation and Scale are the
 * StaticMeshActor's (Yaw = 90 - rotY, toUEMeshYaw: the mesh rests facing UE +Y; Scale in the
 * mesh's local axes, toUEMeshScale: X = three.js local x, Y = z, Z = y); WaterExtent the
 * puddle's film collider half size (cm) in the actor's local frame (a box component under it:
 * X = the authored [x], Y = [z]); Cell the 6 m culling cell "<ix>_<iz>" of the
 * pivot (three.js frame: floor(x / cell), floor(z / cell)) for a set with `cullCell`. Row names
 * are `<set>_<name>` for a named row, else `<set>_<index, 3 digits>`.
 */
export function setTables(sets, assets) {
  const rows = [];
  for (const [setId, set] of Object.entries(sets?.sets ?? {})) {
    const cell = set.cullCell ?? 0;
    set.placements.forEach((p, i) => {
      const sc = p.scale ?? [1, 1, 1];
      rows.push({
        Name: p.name ? `${setId}_${p.name}` : `${setId}_${String(i).padStart(3, '0')}`,
        Set: setId,
        SetFrame: set.frame,
        Index: i,
        Asset: p.asset,
        Mesh: meshName(assets, p.asset),
        Location: toUELocation(p.pos),
        // the StaticMeshActor's rotator and scale (the mesh rests facing UE +Y: MESH_REST_YAW)
        Rotation: { Pitch: 0, Yaw: toUEMeshYaw(p.rotY ?? 0), Roll: 0 },
        Scale: toUEMeshScale(sc),
        Collide: p.collide !== false,
        Soft: !!p.soft,
        Surface: p.surface ?? '',
        EmitSlot: p.emit ?? '',
        HasWater: !!p.water,
        WaterExtent: p.water ? { X: toCm(p.water[0]), Y: toCm(p.water[1]) } : { X: 0, Y: 0 },
        HasMirror: p.mirrorY !== undefined,
        MirrorZCm: p.mirrorY !== undefined ? toCm(p.mirrorY) : 0,
        CastShadow: p.shadow !== false,
        Variant: p.variant ?? '',
        RowName: p.name ?? '',
        Tag: p.tag ?? '',
        CullCellCm: toCm(cell),
        Cell: cell ? `${Math.floor(p.pos[0] / cell)}_${Math.floor(p.pos[2] / cell)}` : '',
      });
    });
  }
  const lights = [];
  const bake = [];
  const glows = [];
  const candles = [];
  for (const [setId, set] of Object.entries(sets?.sets ?? {})) {
    lights.push(...lightRows('set', setId, set.lights));
    for (const [variant, list] of Object.entries(set.bake ?? {})) bake.push(...bakeRows('set', setId, variant, list));
    glows.push(...glowRows('set', setId, set.glows));
    for (const [cid, c] of Object.entries(set.candles ?? {})) {
      candles.push({
        Name: `${setId}__${cid}`,
        Set: setId,
        Id: cid,
        Location: toUELocation(c.pos),
        HeightCm: toCm(c.h),
        HasPool: !!c.pool,
        PoolSizeCm: c.pool ? { X: toCm(c.pool.size[0]), Y: toCm(c.pool.size[1]) } : { X: 0, Y: 0 },
        PoolLocation: c.pool ? toUELocation(c.pool.pos) : { X: 0, Y: 0, Z: 0 },
        Note: c.note ?? '',
      });
    }
  }
  const models = [];
  const volumes = [];
  const zones = [];
  const portals = [];
  const frames = [];
  for (const [setId, set] of Object.entries(sets?.sets ?? {})) {
    for (const [variant, bm] of Object.entries(set.bakeModel ?? {})) {
      const room = toUEBox(bm.room.min, bm.room.max);
      models.push({
        Name: `${setId}__${variant}`,
        Set: setId,
        Variant: variant,
        RoomMin: room.Min,
        RoomMax: room.Max,
        CornerCm: toCm(bm.corner),
        Bounce: bm.bounce,
        BounceColor: rgb(bm.bounceColor),
        HeightBase: bm.height[0],
        HeightGain: bm.height[1],
        WindowBase: bm.window[0],
        WindowGain: bm.window[1],
        FaceUp: bm.faces[0],
        FaceSide: bm.faces[1],
        FaceDown: bm.faces[2],
        HasGlint: !!bm.glint,
        GlintLocation: bm.glint ? toUELocation(bm.glint.pos) : { ...ZERO_V },
        GlintColor: rgb(bm.glint?.color ?? [0, 0, 0]),
        GlintNote: bm.glint?.note ?? '',
        Note: bm.note ?? '',
      });
      (bm.volumes ?? []).forEach((v, i) => {
        const box = toUEBox(v.min, v.max);
        const faces = v.faces ?? [1, 1, 1];
        volumes.push({
          Name: `${setId}__${variant}__${v.id}`,
          Set: setId,
          Variant: variant,
          Index: i,
          Id: v.id,
          Min: box.Min,
          Max: box.Max,
          Mode: v.mode,
          Color: rgb(v.color),
          FaceUp: faces[0],
          FaceSide: faces[1],
          FaceDown: faces[2],
          Base: rgb(v.base ?? [0, 0, 0]),
          BulbLocation: v.pos ? toUELocation(v.pos) : { ...ZERO_V },
          RadiusCm: toCm(v.radius ?? 0),
          Wrap: v.wrap ?? 0,
          Falloff: v.pow ?? 0,
          Note: v.note ?? '',
        });
      });
    }
    if (set.cull) {
      for (const z of set.cull.zones) {
        z.rects.forEach((r, i) => {
          // three.js x/z rect -> UE X (= -z) / Y (= x), cm
          zones.push({
            Name: `${setId}__${z.id}__${i}`,
            Set: setId,
            Zone: z.id,
            Index: i,
            Min: { X: toCm(-r.maxZ), Y: toCm(r.minX) },
            Max: { X: toCm(-r.minZ), Y: toCm(r.maxX) },
            Stand: false,
            Note: i === 0 ? (z.note ?? '') : '',
          });
        });
        // where the eye can actually be (a subset of the rects; nav bounds / precomputed visibility cells)
        (z.stand ?? []).forEach((r, i) => {
          zones.push({
            Name: `${setId}__${z.id}__stand__${i}`,
            Set: setId,
            Zone: z.id,
            Index: i,
            Min: { X: toCm(-r.maxZ), Y: toCm(r.minX) },
            Max: { X: toCm(-r.minZ), Y: toCm(r.maxX) },
            Stand: true,
            Note: '',
          });
        });
      }
      (set.cull.portals ?? []).forEach((p, i) => {
        portals.push({ Name: `${setId}__${p.a}__${p.b}`, Set: setId, Index: i, A: p.a, B: p.b, XCm: toCm(-p.z), YMinCm: toCm(p.x1), YMaxCm: toCm(p.x2), Note: p.note ?? '' });
      });
    }
    for (const [fid, f] of Object.entries(set.frames ?? {})) {
      frames.push({ Name: `${setId}__${fid}`, Set: setId, Frame: fid, Offset: toUELocation(f.offset), Yaw: toUEYaw(f.rotY) || 0, Note: f.note ?? '' });
    }
  }
  return {
    DT_SetPlacements: rows,
    DT_Lights: lights,
    DT_BakeEmitters: bake,
    DT_Glows: glows,
    DT_Candles: candles,
    DT_BakeModels: models,
    DT_BakeVolumes: volumes,
    DT_CullZones: zones,
    DT_CullPortals: portals,
    DT_SetFrames: frames,
  };
}

/** Linear RGB -> a UE colour struct (4 decimals). */
function rgb(c) {
  return { R: r4(c[0]), G: r4(c[1]), B: r4(c[2]) };
}

/**
 * A three.js axis-aligned box (min, max; metres) -> the same box in UE axes and cm: X = -z, Y = x,
 * Z = y, so the UE min takes three's max z (Min/Max stay ordered).
 */
export function toUEBox(min, max) {
  return { Min: { X: toCm(-max[2]), Y: toCm(min[0]), Z: toCm(min[1]) }, Max: { X: toCm(-min[2]), Y: toCm(max[0]), Z: toCm(max[1]) } };
}

/**
 * scenes.json `tuning` unit -> [Unreal unit, factor]: lengths and speeds to cm, the rest as
 * written (schema.ts SceneTuningUnit; a bare number has no unit).
 */
export const SCENE_TUNING_UNITS = { m: ['cm', 100], mps: ['cm/s', 100], s: ['s', 1], db: ['dB', 1], deg: ['deg', 1], hz: ['Hz', 1], ratio: ['ratio', 1], count: ['count', 1] };

/**
 * One DT_SceneTuning row (`<scene>__<key>`): a scene's design number (BaseScene.tuningValue) with
 * Value in Unreal units (metres -> cm), Unit, Note.
 */
export function sceneTuningRow(scene, key, v) {
  const e = typeof v === 'number' ? { value: v } : v;
  const [unit, k] = e.unit ? SCENE_TUNING_UNITS[e.unit] : ['', 1];
  return { Name: `${scene}__${key}`, Scene: scene, Key: key, Value: r4(e.value * k), Unit: unit, Note: e.note ?? '' };
}

/**
 * DT_Scenes, DT_Spawns, DT_Triggers, DT_Interactables, DT_LightZones (positions converted).
 *  - Module: the scene file (src/scenes/<Module>.ts); in Unreal, the level that
 *    holds the scene ('' = not built yet).
 *  - AmbientColor / AmbientIntensity: the scene's ambient light (environment.ambient).
 *  - TitleView: the title key-art camera (scenes.json titleView) as a camera key
 *    { Location, Rotation (towards `look`), LookAt, FovH, FovV } (fov default 50);
 *    HasTitleView false = the title uses the default spawn's view.
 *  - DT_LightZones (`<scene>__<index>`): StealthSystem's lit areas, a circle
 *    around Location (UE cm; the authored y, usually the floor) of RadiusCm.
 */
/**
 * DT_ScareTargets (`<scene>__<target>`): the shape a scare acts on (scenes.json scareTargets).
 * Location = mark `at` + Offset (UE cm; HasLocation false without `at`), Pane the mesh/actor name
 * that shudders, FigureMark/FigureLocation where the posed figure stands, and the glass rectangle
 * (HasGlass; GlassCenter = its mark nudged GlassInsetCm along GlassNormal toward the viewer;
 * GlassNormal a UE direction; GlassWidthCm / GlassHeightCm). Unreal: the scare component's target
 * actor (a glass plane for a reflection's SceneCapture mask, the pane actor for a slam).
 */
export function scareTargetRow(scene, id, t, marks) {
  const at = (name) => marks[name]?.pos ?? [0, 0, 0];
  const off = t.offset ?? [0, 0, 0];
  const p = t.at ? at(t.at) : [0, 0, 0];
  const g = t.glass;
  const n = g ? g.normal : [0, 0, 1];
  const len = Math.hypot(n[0], n[1], n[2]) || 1;
  const gc = g ? at(g.at).map((v, i) => v + (n[i] / len) * (g.inset ?? 0)) : [0, 0, 0];
  return {
    Name: `${scene}__${id}`,
    Scene: scene,
    Target: id,
    Mark: t.at ?? '',
    HasLocation: !!t.at,
    Location: toUELocation(t.at ? [p[0] + off[0], p[1] + off[1], p[2] + off[2]] : [0, 0, 0]),
    Offset: toUELocation(off),
    Pane: t.pane ?? '',
    FigureMark: t.figure ?? '',
    FigureLocation: toUELocation(t.figure ? at(t.figure) : [0, 0, 0]),
    HasGlass: !!g,
    GlassMark: g?.at ?? '',
    GlassCenter: toUELocation(gc),
    GlassNormal: toUEDirection(g ? n.map((v) => v / len) : [0, 0, 0]),
    GlassWidthCm: g ? toCm(g.width) : 0,
    GlassHeightCm: g ? toCm(g.height) : 0,
    GlassInsetCm: g ? toCm(g.inset ?? 0) : 0,
    Note: t.note ?? '',
  };
}

/** Watcher eye heights over its feet when the row gives none (StealthSystem WATCHER_EYE). */
export const WATCHER_EYE_DEFAULT = { guard: 1.62, scanner: 2.1 };

/**
 * DT_StealthWatchers (`<scene>__<watcher>`): a stealth watcher (scenes.json stealth.watchers):
 * Kind guard|scanner; a guard's patrol (Path, PathPoints in UE cm, SpeedCms, Pause s at each corner)
 * or the Mark it stands at; Looks: at PathPoints[Point] it stands Seconds turned to Yaw instead of Pause; Location/Yaw where it starts (the path's first point facing the second,
 * or the mark; Yaw a facing yaw like DT_Marks.Yaw); EyeHeightCm over its feet; ConeDeg (full angle),
 * RangeCm; SweepDeg/SweepPeriod (0 = none); HasTorch/TorchConeDeg/TorchRangeCm. Unreal: an AI
 * watcher actor (a patrol spline or a fixed gate) with a sight cone; the meter rules are
 * src/stealth/stealthLogic.ts (DT_SceneTuning `stealth*` rows override its defaults).
 */
export function stealthWatcherRow(scene, id, w, s) {
  const pa = w.path ? s.paths?.[w.path] : null;
  const mk = w.at ? s.marks?.[w.at] : null;
  const p0 = pa ? pa.points[0] : mk ? mk.pos : [0, 0, 0];
  let yaw = 0;
  if (pa && pa.points.length > 1) yaw = (Math.atan2(pa.points[1][0] - p0[0], pa.points[1][2] - p0[2]) * 180) / Math.PI;
  else if (mk) yaw = markYawDeg(mk);
  return {
    Name: `${scene}__${id}`,
    Scene: scene,
    Watcher: id,
    Kind: w.kind,
    Path: w.path ?? '',
    PathPoints: pa ? pa.points.map((pt) => toUELocation(pt)) : [],
    SpeedCms: pa ? toCm(pa.speed) : 0,
    Pause: w.pause ?? 0,
    Looks: (w.looks ?? []).map((l) => ({ Point: l.point, Yaw: toUEFacingYaw(l.yaw), Seconds: l.seconds })),
    Mark: w.at ?? '',
    Location: toUELocation(p0),
    Yaw: toUEFacingYaw(yaw),
    EyeHeightCm: toCm(w.height ?? WATCHER_EYE_DEFAULT[w.kind] ?? 1.6),
    ConeDeg: w.cone,
    RangeCm: toCm(w.range),
    SweepDeg: w.sweep?.deg ?? 0,
    SweepPeriod: w.sweep?.period ?? 0,
    HasTorch: !!w.torch,
    TorchConeDeg: w.torch?.cone ?? 0,
    TorchRangeCm: w.torch ? toCm(w.torch.range) : 0,
    Model: w.model ?? '',
    Note: w.note ?? '',
  };
}

/**
 * DT_StealthHides (`<scene>__<hide>`): a place to hide (scenes.json stealth.hides): crouched and
 * still within HalfExtentCm (UE X, Y) of Location guards do not see her (stealthLogic.ts HideState).
 */
export function stealthHideRow(scene, id, h, s) {
  const mk = s.marks?.[h.at];
  // the web frame's x is UE Y, its z UE X
  return { Name: `${scene}__${id}`, Scene: scene, Hide: id, Mark: h.at, Location: toUELocation(mk?.pos ?? [0, 0, 0]), HalfExtentCm: { X: toCm(h.half[1]), Y: toCm(h.half[0]) }, Note: h.note ?? '' };
}

/**
 * DT_Dampener (`<scene>`): Okoye's dampener in a scene (scenes.json stealth.dampener): Flag she
 * has it by ('' = always), ChargeSeconds of use, RechargeRate s per s while off, Low / MinOn / Start
 * shares 0..1 (MinOn default 0.1, Start default 1). Unreal: the dampener component's battery.
 */
export function dampenerRow(scene, dp) {
  return {
    Name: scene,
    Scene: scene,
    Flag: dp.flag ?? '',
    ChargeSeconds: dp.charge,
    RechargeRate: dp.recharge,
    Low: dp.low,
    MinOn: dp.minOn ?? 0.1,
    Start: dp.start ?? 1,
    Note: dp.note ?? '',
  };
}

/**
 * DT_Chase (`<scene>`): a scene's chase (scenes.json chase, ChaseSystem): the Path the eater's
 * spline runs (DT_Paths), its speeds in cm/s (Base at the start gap, Max when far behind, Min the
 * pressure that always closes), CatchDistanceCm, StartGapCm along the path, LosBuy (s of
 * hesitation when it loses sight of her), the dampener's burst (BurstSeconds, BurstCost a share of
 * a full charge), ScriptedAtCm along the path (the scene's own catch), the Restart spawn and the
 * eater's Model. Unreal: the chase subsystem's row; the rules are src/chase/chaseLogic.ts
 * (DT_SceneTuning `chase*` rows override its defaults).
 */
export function chaseRow(scene, c) {
  return {
    Name: scene,
    Scene: scene,
    Path: c.path,
    BaseSpeedCms: toCm(c.speed.base),
    MaxSpeedCms: toCm(c.speed.max),
    MinSpeedCms: toCm(c.speed.min),
    CatchDistanceCm: toCm(c.catchDistance),
    StartGapCm: toCm(c.startGap),
    LosBuy: c.losBuy,
    HasBurst: !!c.burst,
    BurstSeconds: c.burst?.seconds ?? 0,
    BurstCost: c.burst?.cost ?? 0,
    HasScriptedAt: c.scriptedAt !== undefined,
    ScriptedAtCm: c.scriptedAt !== undefined ? toCm(c.scriptedAt) : 0,
    Restart: c.restart ?? 'default',
    Model: c.model ?? '',
    Note: c.note ?? '',
  };
}

/**
 * DT_Traversal (`<scene>__<point>`): a vault point or a squeeze (scenes.json traversal): Kind
 * vault|squeeze, Location (the obstacle's base centre / the gap's floor centre), Yaw the crossing
 * axis as a facing yaw (like DT_Marks.Yaw; either way across), WidthCm along the obstacle / the
 * gap's width, DepthCm across it / the gap's length, HeightCm a vault's top, Interact the
 * interactable whose use vaults. Unreal: a traversal volume actor (a vault plays the hop montage
 * over it; a squeeze slows the pawn and rolls the camera inside it).
 */
export function traversalRow(scene, name, t) {
  return {
    Name: `${scene}__${name}`,
    Scene: scene,
    Point: name,
    Kind: t.kind,
    Location: toUELocation(t.pos),
    Yaw: toUEFacingYaw(t.yaw),
    WidthCm: toCm(t.width),
    DepthCm: toCm(t.depth),
    HeightCm: toCm(t.height ?? 0),
    Interact: t.interact ?? '',
    Note: t.note ?? '',
  };
}

export function sceneTables(scenes) {
  const sceneRows = [];
  const spawns = [];
  const triggers = [];
  const interactables = [];
  const lightZones = [];
  const marks = [];
  const paths = [];
  const beats = [];
  const dust = [];
  const acting = [];
  const scareTargets = [];
  const stealthWatchers = [];
  const stealthHides = [];
  const dampeners = [];
  const chases = [];
  const traversal = [];
  const characterLights = [];
  const cast = [];
  const lights = [];
  const bake = [];
  const sounds = [];
  const glows = [];
  const tuning = [];
  for (const [id, s] of Object.entries(scenes.scenes)) {
    lights.push(...lightRows('scene', id, s.lights));
    glows.push(...glowRows('scene', id, s.glows));
    bake.push(...bakeRows('scene', id, 'default', s.bake));
    for (const [sid, so] of Object.entries(s.sounds ?? {})) {
      sounds.push({ Name: `${id}__${sid}`, Scene: id, Id: sid, Sound: so.sound, Location: toUELocation(so.pos), Volume: so.volume ?? 1, RefDistanceCm: toCm(so.refDistance ?? 1), Loop: !!so.loop, Note: so.note ?? '' });
    }
    const env = s.environment;
    const tv = s.titleView;
    sceneRows.push({
      Name: id,
      Title: s.title,
      Module: s.module ?? '',
      Order: scenes.order.indexOf(id),
      // the demo flow is scenes.json "order" alone (one source): Next is the scene after this one in it
      Next: scenes.order.includes(id) ? (scenes.order[scenes.order.indexOf(id) + 1] ?? '') : '',
      Objective: s.objective ?? '',
      FadeIn: s.fadeIn ?? 0.8,
      FadeOut: s.fadeOut ?? 0.6,
      HasEnvironment: !!env,
      FogColor: env?.fog.color ?? '',
      FogStartCm: env ? toCm(env.fog.near) : 0,
      FogEndCm: env ? toCm(env.fog.far) : 0,
      Background: env?.background ?? '',
      AmbientColor: env?.ambient?.color ?? '',
      AmbientIntensity: env?.ambient?.intensity ?? 0,
      SuitOn: !!s.suit?.on,
      SuitStrength: s.suit?.strength ?? 0,
      // random suit-screen flickers a minute (SuitOverlay; seeded per scene) and whether Q toggles it (Act 2)
      SuitFlicker: s.suit?.flicker ?? 0,
      SuitToggle: !!s.suit?.toggle,
      // stealth (StealthSystem): watchers in DT_StealthWatchers, the dampener in DT_Dampener; the flag
      // they watch by ('' = always) and the spawn a spotted Leah restarts at without a save of this scene
      HasStealth: !!s.stealth,
      StealthFlag: s.stealth?.flag ?? '',
      StealthRestart: s.stealth ? (s.stealth.restart ?? 'default') : '',
      StealthNote: s.stealth?.note ?? '',
      IsStartScene: id === scenes.startScene,
      IsTitleBackdrop: id === scenes.titleBackdrop,
      HasTitleView: !!tv,
      TitleView: tv ? cameraKey({ pos: tv.pos, lookAt: tv.look, fov: tv.fov ?? TITLE_VIEW_DEFAULT_FOV }) : cameraKey(null),
      // P.1's battery TV (seconds and fractions: no unit conversion)
      HasTvBattery: !!s.tvBattery,
      TvBattery: {
        WalkSeconds: s.tvBattery?.walkSeconds ?? 0,
        RunFactor: s.tvBattery?.runFactor ?? 0,
        Start: s.tvBattery?.start ?? 0,
        Low: s.tvBattery?.low ?? 0,
        HoldAt: toUELocation(s.tvBattery?.holdAt ?? [0, 0, 0]),
        HoldPitch: r4(((s.tvBattery?.holdTilt ?? 0) * 180) / Math.PI),
      },
      // the room's audio: room tone level 0..1 (1 = the default bed) and the reverb space (Unreal: an Audio Volume's reverb effect)
      RoomTone: s.roomTone ?? 1,
      Reverb: s.reverb ?? '',
      // the adult first-person arms mesh (SK_LeahArms, or SK_LeahArms_Home at home)
      FramedCalls: s.framedCalls === true,
      ArmsRig: s.armsRig === 'home' ? 'SK_LeahArms_Home' : 'SK_LeahArms',
    });
    for (const [sp, v] of Object.entries(s.spawns ?? {})) {
      const feet = toUELocation(v.pos);
      spawns.push({
        Name: `${id}__${sp}`,
        Scene: id,
        Spawn: sp,
        Location: feet,
        Yaw: toUEYaw(v.yaw),
        // where a Character (actor location = capsule centre) goes: SetActorLocation(CapsuleLocation)
        CapsuleLocation: { X: feet.X, Y: feet.Y, Z: r4(feet.Z + CAPSULE_HALF_HEIGHT_CM) },
        CapsuleHalfHeightCm: CAPSULE_HALF_HEIGHT_CM,
        CapsuleRadiusCm: CAPSULE_RADIUS_CM,
      });
    }
    for (const t of s.triggers ?? []) {
      const box = t.shape === 'box';
      triggers.push({
        Name: `${id}__${t.id}`,
        Scene: id,
        Id: t.id,
        Shape: t.shape,
        Location: box ? toUELocation(t.pos) : { X: 0, Y: 0, Z: 0 },
        BoxExtent: box ? toUEExtent(t.size) : { X: 0, Y: 0, Z: 0 },
        After: box ? 0 : t.after,
        Once: t.once ?? false,
        Condition: json(t.if),
        Actions: json(convertActions(t.actions)),
        OnExit: box && t.onExit ? json(convertActions(t.onExit)) : '',
        // the typed rows: DT_Conditions root, DT_Actions <Name>__Actions__<i> / <Name>__OnExit__<i>
        ConditionRow: t.if ? conditionRowName(`${id}__${t.id}`, 'Condition') : '',
        ActionCount: t.actions.length,
        OnExitCount: box && t.onExit ? t.onExit.length : 0,
      });
    }
    for (const it of s.interactables ?? []) {
      // on a mark (`at`): the mark's position plus `offset` (InteractionSystem resolveInteractable)
      const mp = it.at !== undefined ? s.marks?.[it.at]?.pos : undefined;
      const off = it.offset ?? [0, 0, 0];
      const pos = mp ? [mp[0] + off[0], mp[1] + off[1], mp[2] + off[2]] : it.pos;
      interactables.push({
        Name: `${id}__${it.id}`,
        Scene: id,
        Id: it.id,
        // the scene mark it sits on ('' = placed by Location alone); Location is already mark + offset
        Mark: it.at ?? '',
        Location: toUELocation(pos),
        RadiusCm: toCm(it.radius),
        // a tall object's look target: a vertical span from Location up (0 = the point alone)
        HeightCm: toCm(it.height ?? 0),
        Prompt: it.prompt,
        Examine: it.examine ?? '',
        Sound: it.sound ?? '',
        Arms: it.arms ?? '',
        Condition: json(it.if),
        Actions: json(convertActions(it.actions)),
        ConditionRow: it.if ? conditionRowName(`${id}__${it.id}`, 'Condition') : '',
        ActionCount: (it.actions ?? []).length,
      });
    }
    (s.lightZones ?? []).forEach((z, i) => {
      lightZones.push({ Name: `${id}__${i}`, Scene: id, Index: i, Location: toUELocation(z.pos), RadiusCm: toCm(z.radius) });
    });
    // character and prop marks: an actor's location (feet / pivot) and yaw
    for (const [name, m] of Object.entries(s.marks ?? {})) {
      marks.push({
        Name: `${id}__${name}`,
        Scene: id,
        Mark: name,
        Location: toUELocation(m.pos),
        // the direction the model faces (a Character actor's yaw) and the yaw of the mesh
        // itself placed as a SkeletalMeshActor / StaticMeshActor (90 degrees less)
        Yaw: toUEFacingYaw(markYawDeg(m)),
        MeshYaw: toUEMeshYaw(markYawDeg(m)),
        HasFace: !!m.face,
        FaceLocation: m.face ? toUELocation([m.face[0], m.pos[1], m.face[1]]) : { X: 0, Y: 0, Z: 0 },
        Model: m.model ?? '',
        // where they look when idle (the head's look-at target)
        HasGaze: !!m.gaze,
        GazeLocation: m.gaze ? toUELocation(m.gaze) : { X: 0, Y: 0, Z: 0 },
        Note: m.note ?? '',
      });
    }
    // walker paths: a spline's points (ping-pong), speed and the start offset along it
    for (const [name, pa] of Object.entries(s.paths ?? {})) {
      paths.push({
        Name: `${id}__${name}`,
        Scene: id,
        Path: name,
        Model: pa.model ?? '',
        Points: pa.points.map((pt) => toUELocation(pt)),
        SpeedCms: toCm(pa.speed),
        StartCm: toCm(pa.start ?? 0),
      });
    }
    // the scene's design numbers, in Unreal units
    for (const [key, v] of Object.entries(s.tuning ?? {})) tuning.push(sceneTuningRow(id, key, v));
    // the cast's faces by line and cue (P.1, src/scenes/flat/acting.ts): one row per cast member
    for (const kind of ['lines', 'cues']) {
      for (const [key, faces] of Object.entries(s.acting?.[kind] ?? {})) {
        for (const [castId, expr] of Object.entries(faces)) {
          acting.push({ Name: `${id}__${key}__${castId}`, Scene: id, Kind: kind === 'lines' ? 'line' : 'cue', Key: key, Cast: castId, Expression: expr, Note: s.acting?.note ?? '' });
        }
      }
    }
    // dust in the light (P.2): a Niagara box emitter per volume, its share of the motes
    for (const [did, d] of Object.entries(s.dust ?? {})) {
      dust.push({ Name: `${id}__${did}`, Scene: id, Id: did, Location: toUELocation(d.centre), BoxExtent: toUEExtent(d.half.map((h) => h * 2)), Share: d.share, Note: d.note ?? '' });
    }
    // the stealth system's watchers and the dampener (scenes.json stealth)
    for (const [wid, w] of Object.entries(s.stealth?.watchers ?? {})) stealthWatchers.push(stealthWatcherRow(id, wid, w, s));
    for (const [hid, h] of Object.entries(s.stealth?.hides ?? {})) stealthHides.push(stealthHideRow(id, hid, h, s));
    if (s.stealth?.dampener) dampeners.push(dampenerRow(id, s.stealth.dampener));
    // the chase (ChaseSystem) and its vault points / squeezes
    if (s.chase) chases.push(chaseRow(id, s.chase));
    for (const [name, t] of Object.entries(s.traversal ?? {})) traversal.push(traversalRow(id, name, t));
    // what the scare library acts on (scenes.json scareTargets): marks resolved to world points, in the UE frame
    for (const [tid, t] of Object.entries(s.scareTargets ?? {})) {
      scareTargets.push(scareTargetRow(id, tid, t, s.marks ?? {}));
    }
    // per-character fill rigs (shared/characterLight.ts), in the skeletal mesh's local frame
    for (const [rig, r] of Object.entries(s.characterLights ?? {})) {
      characterLights.push({
        Name: `${id}__${rig}`,
        Scene: id,
        Rig: rig,
        Fill: { R: r4(r.fill[0]), G: r4(r.fill[1]), B: r4(r.fill[2]) },
        Direction: toUEModelLocal(r.dir),
        Wrap: r.wrap,
        Body: r.body,
        FaceFromCm: toCm(r.faceFrom),
        FaceFullCm: toCm(r.faceFull),
        HasScreen: !!r.screen,
        ScreenLocation: r.screen ? toUEModelLocal(r.screen.at, CM) : ZERO,
        ScreenColor: r.screen ? { R: r4(r.screen.color[0]), G: r4(r.screen.color[1]), B: r4(r.screen.color[2]) } : { R: 0, G: 0, B: 0 },
        ScreenReachCm: r.screen ? toCm(r.screen.reach) : 0,
        Note: r.note ?? '',
      });
    }
    // the cast table: who plays in the scene and how (the scene's acting code reads the numbers)
    for (const [who, c] of Object.entries(s.cast ?? {})) {
      cast.push({
        Name: `${id}__${who}`,
        Scene: id,
        Character: who,
        Model: c.model,
        Mark: c.mark ?? '',
        Light: c.light ?? '',
        // slot=take pairs (Unreal: a TMap<FName, UAnimSequence*> filled by name)
        Takes: Object.entries(c.takes ?? {}).map(([slot, take]) => `${slot}=${take}`),
        Flag: c.flag ?? '',
        BodyHalfWidthCm: c.body ? toCm(c.body[0]) : 0,
        BodyHeightCm: c.body ? toCm(c.body[1]) : 0,
        HeadHeightCm: c.headHeight !== undefined ? toCm(c.headHeight) : 0,
        Turn: c.turn ?? 1,
        Seed: c.seed ?? 0,
        Traits: c.traits ?? [],
        HasScreen: !!c.screen,
        ScreenGain: c.screen?.gain ?? 1,
        ScreenTint: c.screen?.tint ?? '#ffffff',
        Note: c.note ?? '',
      });
    }
    // scripted beat timelines (P.1's hold-still): an event track, one key per beat
    for (const [timeline, list] of Object.entries(s.beats ?? {})) {
      list.forEach((b, i) => {
        beats.push({ Name: `${id}__${timeline}__${b.id}`, Scene: id, Timeline: timeline, Order: i, Beat: b.id, Time: b.t, Duration: b.duration ?? 0, Note: b.note ?? '' });
      });
    }
  }
  return { DT_Scenes: sceneRows, DT_Spawns: spawns, DT_Triggers: triggers, DT_Interactables: interactables, DT_LightZones: lightZones, DT_Marks: marks, DT_Paths: paths, DT_Beats: beats, DT_Lights: lights, DT_BakeEmitters: bake, DT_SoundEmitters: sounds, DT_Glows: glows, DT_SceneTuning: tuning, DT_DustVolumes: dust, DT_Acting: acting, DT_ScareTargets: scareTargets, DT_StealthWatchers: stealthWatchers, DT_StealthHides: stealthHides, DT_Dampener: dampeners, DT_Chase: chases, DT_Traversal: traversal, DT_CharacterLights: characterLights, DT_Cast: cast };
}

const ZERO = { X: 0, Y: 0, Z: 0 };
const ROT0 = { Pitch: 0, Yaw: 0, Roll: 0 };

/**
 * FovH / FovV of a camera key whose fov is not given (a `to` with no fov after
 * a "third" with no `from`): keep the camera's current FOV (the runtime does
 * `fov ?? camera.fov`). A "third" `from` always carries fov (validated).
 */
export const FOV_KEEP = -1;

/** A camera key (from / to) as Sequencer keys: location, rotation, horizontal fov. `base` fills a partial `to`. */
function cameraKey(shot, base) {
  if (!shot) return { Location: ZERO, Rotation: ROT0, LookAt: ZERO, FovH: 0, FovV: 0 };
  const pos = shot.pos ?? base?.pos;
  const look = shot.lookAt ?? base?.lookAt;
  const fov = shot.fov ?? base?.fov;
  return {
    Location: pos ? toUELocation(pos) : ZERO,
    Rotation: pos && look ? lookRotation(pos, look) : ROT0,
    LookAt: look ? toUELocation(look) : ZERO,
    FovH: typeof fov === 'number' ? vfovToHfov(fov) : FOV_KEEP,
    FovV: typeof fov === 'number' ? fov : FOV_KEEP,
  };
}

/** Value of a scene event's fadeOut / fadeIn when absent: use the scene's own fade (scenes.json, else 0.6 / 0.8 s). */
export const FADE_SCENE_DEFAULT = -1;

/**
 * Stable DT_CutsceneEvents row names (ENG r3 #5): an event's optional `name`
 * gives `<cutscene>_<name>`; otherwise `<cutscene>_<t in centiseconds, 4+
 * digits>_<do>`, with `_2`, `_3`... for a second event of the same type at the
 * same time (file order). Inserting an event elsewhere renames nothing.
 * Authored names start with a letter, so they never collide with the
 * generated ones (validated).
 */
export function cutsceneEventRowNames(cutsceneId, events) {
  const seen = new Map();
  return events.map((e) => {
    if (typeof e.name === 'string' && e.name) return `${cutsceneId}_${e.name}`;
    const base = `${cutsceneId}_${String(Math.round(e.t * 100)).padStart(4, '0')}_${e.do}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}_${n}`;
  });
}

/**
 * Every key a cutscene event may carry (validate.ts KNOWN_KEYS.cutsceneEvent,
 * plus t / do / name) -> the DT_CutsceneEvents column that carries it. The
 * export test fails when a schema key has no entry here, so a new key is
 * never dropped silently.
 */
export const CUTSCENE_EVENT_COLUMNS = {
  t: 'Time',
  do: 'Do',
  name: 'Name',
  mode: 'Mode',
  from: 'From',
  to: 'To / Value',
  duration: 'Duration',
  ease: 'Ease',
  id: 'Id',
  asset: 'Asset',
  action: 'Action',
  param: 'Param',
  color: 'Color',
  text: 'Text',
  image: 'Image',
  pos: 'Location',
  pose: 'Pose',
  key: 'Key',
  value: 'Value',
  volume: 'Value',
  event: 'Event',
  payload: 'Payload',
  spawn: 'Spawn',
  fadeOut: 'FadeOut',
  fadeIn: 'FadeIn',
  on: 'On',
  auto: 'Auto',
};

/** DT_Cutscenes and DT_CutsceneEvents (one row per event, in time order; camera keys converted). */
export function cutsceneTables(cutscenes) {
  const defs = [];
  const events = [];
  for (const [id, c] of Object.entries(cutscenes.cutscenes)) {
    defs.push({
      Name: id,
      Duration: c.duration,
      LockInput: !!c.lockInput,
      Skippable: !!c.skippable,
      Actors: c.actors ?? [],
    });
    const sorted = c.events.map((e, i) => ({ e, i })).sort((a, b) => a.e.t - b.e.t || a.i - b.i);
    const names = cutsceneEventRowNames(id, sorted.map((x) => x.e));
    sorted.forEach(({ e }, k) => {
      const from = e.do === 'camera' ? cameraKey(e.from) : cameraKey(null);
      const to = e.do === 'camera' && e.to ? cameraKey(e.to, e.from) : cameraKey(null);
      events.push({
        Name: names[k],
        Cutscene: id,
        Time: e.t,
        Do: e.do,
        Mode: e.mode ?? '',
        Id: e.id ?? '',
        Asset: e.asset ?? '',
        Action: e.action ?? '',
        Param: e.param ?? '',
        Key: e.key ?? '',
        Event: e.event ?? '',
        Text: e.text ?? '',
        Image: e.image ?? '',
        Color: e.color ?? '',
        // a fade without "to" fades to black (CutsceneSystem: e.to ?? 1)
        Value: e.do === 'sound' ? (typeof e.volume === 'number' ? e.volume : 1) : e.do === 'fade' ? (typeof e.to === 'number' ? e.to : 1) : typeof e.to === 'number' ? e.to : typeof e.value === 'number' ? e.value : typeof e.value === 'boolean' ? (e.value ? 1 : 0) : 0,
        Duration: e.duration ?? 0,
        Ease: e.ease ?? '',
        HasFrom: e.do === 'camera' && !!e.from,
        From: from,
        HasTo: e.do === 'camera' && !!e.to,
        To: to,
        Location: e.pos ? toUELocation(e.pos) : ZERO,
        Pose: e.pose ?? '',
        Spawn: e.spawn ?? '',
        FadeOut: typeof e.fadeOut === 'number' ? e.fadeOut : FADE_SCENE_DEFAULT,
        FadeIn: typeof e.fadeIn === 'number' ? e.fadeIn : FADE_SCENE_DEFAULT,
        Payload: e.payload !== undefined ? json(convertPayload(e.payload)) : '',
        // "suit": Leah's suit screen on/off (SuitOverlay), `auto` a stuttering start
        On: e.on === true,
        Auto: e.auto === true,
      });
    });
  }
  return { DT_Cutscenes: defs, DT_CutsceneEvents: events };
}

/** Every table, keyed by DataTable name. */
/**
 * Every trigger-action key (schema.ts TriggerAction) -> its DT_Actions column; every condition
 * key (schema.ts Condition) -> its DT_Conditions column. tests/exportUnreal.test.ts fails on a key
 * in src/data with no column here, so nothing reaches Unreal only as JSON text by accident.
 */
export const ACTION_COLUMNS = {
  do: 'DT_Actions.Do',
  event: 'DT_Actions.Event',
  payload: 'DT_Actions.PayloadJson',
  key: 'DT_Actions.Flag',
  value: 'DT_Actions.ValueIsNumber / DT_Actions.BoolValue / DT_Actions.NumberValue',
  id: 'DT_Actions.Id',
  sequence: 'DT_Actions.Sequence',
  asset: 'DT_Actions.Asset',
  spawn: 'DT_Actions.Spawn',
  fadeOut: 'DT_Actions.FadeOut',
  fadeIn: 'DT_Actions.FadeIn',
  on: 'DT_Actions.On',
  auto: 'DT_Actions.Auto',
};
export const CONDITION_COLUMNS = {
  flag: 'DT_Conditions.Op / DT_Conditions.Flag',
  equals: 'DT_Conditions.HasEquals / DT_Conditions.EqualsIsNumber / DT_Conditions.EqualsBool / DT_Conditions.EqualsNumber',
  not: 'DT_Conditions.Op / DT_Conditions.Parent',
  all: 'DT_Conditions.Op / DT_Conditions.Parent',
  any: 'DT_Conditions.Op / DT_Conditions.Parent',
};

/** A fade time a trigger "scene" action leaves to the scenes' defaults: -1 in DT_Actions. */
export const ACTION_FADE_DEFAULT = -1;

/** DT_Actions row name of action `index` in an owner's list (`<owner row>__<list>__<index>`). */
export const actionRowName = (owner, list, index) => `${owner}__${list}__${index}`;
/** DT_Conditions row name of node `index` of an owner's condition (the root is node 0). */
export const conditionRowName = (owner, field, index = 0) => `${owner}__${field}__${index}`;

/** One typed DT_Actions row (the action list's JSON column stays on its owner for reference). */
function actionRow(ownerTable, owner, list, index, a) {
  const v = a.value;
  return {
    Name: actionRowName(owner, list, index),
    OwnerTable: ownerTable,
    Owner: owner,
    List: list,
    Index: index,
    Do: a.do,
    Id: a.id ?? '',
    Flag: a.key ?? '',
    ValueIsNumber: typeof v === 'number',
    BoolValue: v === true,
    NumberValue: typeof v === 'number' ? v : 0,
    Event: a.event ?? '',
    Sequence: a.sequence ?? '',
    Asset: a.asset ?? '',
    Spawn: a.spawn ?? '',
    FadeOut: a.fadeOut ?? ACTION_FADE_DEFAULT,
    FadeIn: a.fadeIn ?? ACTION_FADE_DEFAULT,
    // a free-form emit / scare payload: the one JSON cell (positions in it converted)
    PayloadJson: a.payload === undefined ? '' : JSON.stringify(convertPayload(a.payload)),
    // "suit": on/off and a switched-for-her stuttering start (SuitOverlay)
    On: a.on === true,
    Auto: a.auto === true,
  };
}

/** A condition tree flattened depth-first into DT_Conditions rows (node 0 the root; Parent -1). */
function conditionRows(ownerTable, owner, field, cond) {
  const rows = [];
  const visit = (c, parent) => {
    const index = rows.length;
    const op = 'flag' in c ? 'flag' : 'not' in c ? 'not' : 'all' in c ? 'all' : 'any';
    const eq = c.equals;
    rows.push({
      Name: conditionRowName(owner, field, index),
      OwnerTable: ownerTable,
      Owner: owner,
      Field: field,
      Index: index,
      Parent: parent,
      Op: op,
      Flag: c.flag ?? '',
      HasEquals: eq !== undefined,
      EqualsIsNumber: typeof eq === 'number',
      EqualsBool: eq === undefined ? true : eq === true,
      EqualsNumber: typeof eq === 'number' ? eq : 0,
    });
    if (op === 'not') visit(c.not, index);
    else if (op === 'all' || op === 'any') for (const k of c[op]) visit(k, index);
  };
  if (cond) visit(cond, -1);
  return rows;
}

/**
 * DT_Actions and DT_Conditions: the trigger, interactable and dialogue action lists and
 * conditions as typed rows (one per action, one per condition node), so Unreal reads them
 * without parsing JSON. Owners: DT_Triggers (Actions, OnExit, Condition), DT_Interactables
 * (Actions, Condition), DT_DialogueSequences (OnAnswer, OnMissed, OnEnd, SequenceOnEnd),
 * DT_Dialogue (a line's Condition). An owner's actions are rows `<owner>__<list>__<i>` in
 * order; its condition's root is `<owner>__<field>__0` (children name their Parent index).
 * A flag node without `equals` tests the flag is truthy (EqualsBool true, HasEquals false).
 * The owner tables keep their JSON columns too (readable at a glance, and older tools use them).
 * Unreal: an action runner switching on Do; a condition evaluator walking Parent links.
 */
export function actionTables(scenes, dialogue) {
  const actions = [];
  const conditions = [];
  const list = (table, owner, name, items) => (items ?? []).forEach((a, i) => actions.push(actionRow(table, owner, name, i, a)));
  const cond = (table, owner, field, c) => conditions.push(...conditionRows(table, owner, field, c));
  for (const [id, s] of Object.entries(scenes?.scenes ?? {})) {
    for (const t of s.triggers ?? []) {
      const owner = `${id}__${t.id}`;
      cond('DT_Triggers', owner, 'Condition', t.if);
      list('DT_Triggers', owner, 'Actions', t.actions);
      if (t.shape === 'box') list('DT_Triggers', owner, 'OnExit', t.onExit);
    }
    for (const it of s.interactables ?? []) {
      const owner = `${id}__${it.id}`;
      cond('DT_Interactables', owner, 'Condition', it.if);
      list('DT_Interactables', owner, 'Actions', it.actions);
    }
  }
  for (const [seqId, seq] of Object.entries(dialogue?.sequences ?? {})) {
    list('DT_DialogueSequences', seqId, 'OnAnswer', seq.phoneCall?.onAnswer);
    list('DT_DialogueSequences', seqId, 'OnMissed', seq.phoneCall?.onMissed);
    list('DT_DialogueSequences', seqId, 'OnEnd', seq.phoneCall?.onEnd);
    list('DT_DialogueSequences', seqId, 'SequenceOnEnd', seq.onEnd);
    for (const l of seq.lines ?? []) {
      cond('DT_Dialogue', l.id, 'Condition', l.if);
      for (const c of l.choices ?? []) cond('DT_DialogueChoices', choiceRowName(l.id, c.id), 'Condition', c.if);
    }
  }
  return { DT_Actions: actions, DT_Conditions: conditions };
}

/**
 * Every scares.json instance key (validate.ts KNOWN_KEYS.scare, all kinds) -> its DT_Scares
 * column. tests/exportUnreal.test.ts fails on a key with no column. Distances in cm; times in
 * seconds; dB and levels as written. A parameter an instance leaves out is written as the
 * library's default (src/scares/scareLogic.ts SCARE_DEFAULTS, mirrored in SCARE_DEFAULTS here
 * and checked equal by the test), so the table is complete on its own.
 */
export const SCARE_COLUMNS = {
  kind: 'DT_Scares.Kind',
  scene: 'DT_Scares.Scene',
  jump: 'DT_Scares.Jump',
  once: 'DT_Scares.Once',
  note: 'DT_Scares.Note',
  target: 'DT_Scares.Target',
  path: 'DT_Scares.Path',
  seconds: 'DT_Scares.Seconds',
  back: 'DT_Scares.Back',
  bedDb: 'DT_Scares.BedDb',
  pattern: 'DT_Scares.Pattern',
  rate: 'DT_Scares.Rate',
  sound: 'DT_Scares.Sound',
  volume: 'DT_Scares.Volume',
  end: 'DT_Scares.EndOff',
  hold: 'DT_Scares.Hold',
  shudder: 'DT_Scares.ShudderCm',
  behind: 'DT_Scares.BehindCm',
  delay: 'DT_Scares.Delay',
  cone: 'DT_Scares.ConeDeg',
  range: 'DT_Scares.RangeCm',
  distance: 'DT_Scares.DistanceCm',
  lag: 'DT_Scares.Lag',
  after: 'DT_Scares.After',
  minSteps: 'DT_Scares.MinSteps',
  maxSeconds: 'DT_Scares.MaxSeconds',
  lean: 'DT_Scares.LeanCm',
  aim: 'DT_Scares.Aim',
  calmHold: 'DT_Scares.CalmHold',
  calmLevel: 'DT_Scares.CalmLevel',
  turn: 'DT_Scares.Turn',
  jolt: 'DT_Scares.Jolt',
};

/** src/scares/scareLogic.ts SCARE_DEFAULTS (tests/exportUnreal.test.ts checks they match). */
export const SCARE_DEFAULTS = {
  staticCutout: { seconds: 2.6, back: 1.4, bedDb: -18 },
  flicker: { pattern: 'mmamammmaamamaaaaamzmaaaaaaaammm', rate: 12, sound: 'sfx.scare.arc', volume: 0.9, end: 'on' },
  windowSlam: { hold: 1.4, shudder: 0.014, sound: 'sfx.scare.slam', volume: 0.6, lean: 0.03 },
  reflection: { behind: 1.1, delay: 0, hold: 6, cone: 24, range: 4.5, aim: [0.3, 0.35] },
  footstepsStop: { distance: 4.5, lag: 0.14, after: 1, minSteps: 6, maxSeconds: 40, sound: 'sfx.scare.step', volume: 0.9 },
  screenFlash: { hold: 0.1, calmHold: 0.35, calmLevel: 0.45, sound: '', volume: 1 },
  unfold: { behind: 0.85, turn: 0.6, cone: 28, hold: 0.8, sound: '', volume: 1 },
  grab: { hold: 0.9, jolt: 0.55, sound: '', volume: 1 },
};

/** DT_Scares: one row per scares.json instance (every kind's columns; the ones a kind does not use are 0 / ""). */
export function scareTables(scares) {
  const rows = [];
  for (const [id, s] of Object.entries(scares?.scares ?? {})) {
    const p = { ...(SCARE_DEFAULTS[s.kind] ?? {}), ...s };
    rows.push({
      Name: id,
      Kind: s.kind,
      Scene: s.scene,
      Jump: !!s.jump,
      Once: s.once ?? 'save',
      Target: s.target ?? '',
      Path: s.path ?? '',
      Seconds: p.seconds ?? 0,
      Back: p.back ?? 0,
      BedDb: p.bedDb ?? 0,
      Pattern: p.pattern ?? '',
      Rate: p.rate ?? 0,
      Sound: p.sound ?? '',
      Volume: p.volume ?? 0,
      EndOff: p.end === 'off',
      Hold: p.hold ?? 0,
      ShudderCm: toCm(p.shudder ?? 0),
      BehindCm: toCm(p.behind ?? 0),
      Delay: p.delay ?? 0,
      ConeDeg: p.cone ?? 0,
      RangeCm: toCm(p.range ?? 0),
      DistanceCm: toCm(p.distance ?? 0),
      Lag: p.lag ?? 0,
      After: p.after ?? 0,
      MinSteps: p.minSteps ?? 0,
      MaxSeconds: p.maxSeconds ?? 0,
      LeanCm: toCm(p.lean ?? 0),
      Aim: { X: p.aim?.[0] ?? 0, Y: p.aim?.[1] ?? 0 },
      CalmHold: p.calmHold ?? 0,
      CalmLevel: p.calmLevel ?? 0,
      Turn: p.turn ?? 0,
      Jolt: p.jolt ?? 0,
      Note: s.note ?? '',
    });
  }
  return { DT_Scares: rows };
}

/** Every haunts.json key -> its column (tests/haunts.test.ts guards it). */
export const HAUNT_COLUMNS = {
  scene: 'DT_Haunts.Scene',
  pool: 'DT_Haunts.Pool',
  flag: 'DT_Haunts.Flag',
  scare: 'DT_Haunts.Scare',
  note: 'DT_Haunts.Note',
  draw: 'DT_HauntPools.Draw',
};

/** DT_Haunts (one row per haunt) and DT_HauntPools (how many of a pool one playthrough shows). */
export function hauntTables(haunts) {
  return {
    DT_Haunts: Object.entries(haunts.haunts).map(([id, h]) => ({ Name: id, Scene: h.scene, Pool: h.pool ?? '', Flag: h.flag ?? '', Scare: h.scare ?? '', Note: h.note ?? '' })),
    DT_HauntPools: Object.entries(haunts.pools).map(([id, p]) => ({ Name: id, Scene: p.scene, Draw: p.draw, Note: p.note ?? '' })),
  };
}

export function convertAll(data) {
  const out = {};
  // a table two sources feed (DT_Lights, DT_BakeEmitters: scenes' then sets') concatenates
  for (const part of [
    dialogueTables(data.dialogue),
    subtitleTables(data.subtitles),
    objectiveTables(data.objectives),
    sceneTables(data.scenes),
    cutsceneTables(data.cutscenes),
    tuningTables(data.tuning),
    setTables(data.sets, data.assets),
    data.assets ? soundTables(data.assets, data.subtitles, data.audioLevels) : {},
    actionTables(data.scenes, data.dialogue),
    data.scares ? scareTables(data.scares) : {},
    data.haunts ? hauntTables(data.haunts) : {},
  ]) {
    for (const [name, rows] of Object.entries(part)) out[name] = out[name] ? [...out[name], ...rows] : rows;
  }
  return out;
}

// ---------------------------------------------------------------------------
// CSV (Unreal's DataTable CSV import: first column is the row name, structs and
// arrays in Unreal's text format)
// ---------------------------------------------------------------------------

function cell(v) {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return `(${v.map((x) => (typeof x === 'string' ? `"${x.replace(/"/g, '\\"')}"` : cell(x))).join(',')})`;
  if (typeof v === 'object') return `(${Object.entries(v).map(([k, x]) => `${k}=${cell(x)}`).join(',')})`;
  if (typeof v === 'boolean') return v ? 'True' : 'False';
  return String(v);
}

function quote(s) {
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Rows -> CSV text (header from the first row's keys; `Name` first). */
export function toCSV(rows) {
  if (!rows.length) return 'Name\n';
  const keys = Object.keys(rows[0]);
  const head = ['Name', ...keys.filter((k) => k !== 'Name')];
  const lines = [head.map(quote).join(',')];
  for (const r of rows) lines.push(head.map((k) => quote(cell(r[k]))).join(','));
  return lines.join('\n') + '\n';
}
