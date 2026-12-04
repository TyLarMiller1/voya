import type {
  AssetManifest,
  Condition,
  CutscenesData,
  DialogueData,
  LinksData,
  ObjectivesData,
  ScenesData,
  SubtitleConfig,
  ScareId,
  TriggerAction,
  UiText,
  BindableActionId,
} from './schema';


/** Every scare in the library; the Record type makes the compiler insist the list matches ScareId. */
const SCARE_LIST: Record<ScareId, true> = { staticCutout: true, flicker: true, windowSlam: true, reflection: true, footstepsStop: true };
export const SCARE_IDS = Object.keys(SCARE_LIST) as ScareId[];
/** Every rebindable action (the same trick: the compiler keeps it equal to BindableActionId). */
const BINDABLE_LIST: Record<BindableActionId, true> = { forward: true, back: true, left: true, right: true, run: true, crouch: true, interact: true, phone: true, suit: true, objective: true };
const BINDABLE_ACTIONS = Object.keys(BINDABLE_LIST) as BindableActionId[];

export interface GameData {
  assets: AssetManifest;
  dialogue: DialogueData;
  subtitles: SubtitleConfig;
  scenes: ScenesData;
  objectives: ObjectivesData;
  cutscenes: CutscenesData;
  links?: LinksData;
  ui: UiText;
}

export interface ValidationReport {
  /** Mistakes that will break or silently skip content. */
  errors: string[];
  /** Style and convention problems (naming, likely typos). The game still runs. */
  warnings: string[];
}

const ACTIONS = new Set(['emit', 'setFlag', 'objective', 'dialogue', 'cutscene', 'sound', 'scene', 'checkpoint', 'scare']);
const SCARES = new Set<string>(SCARE_IDS);
const TRIGGER_SHAPES = new Set(['box', 'timer']);
const CUTSCENE_EVENTS = new Set(['camera', 'line', 'sequence', 'sound', 'music', 'post', 'fade', 'card', 'actor', 'flag', 'emit', 'scene']);
const LINE_TYPES = new Set(['line', 'sound', 'text', 'card']);
const ASSET_TYPES = new Set(['texture', 'model', 'audio', 'image']);
const EXTENSIONS: Record<string, RegExp> = {
  texture: /\.(png|jpe?g|webp|gif)$/i,
  image: /\.(png|jpe?g|webp|gif|svg)$/i,
  model: /\.(glb|gltf)$/i,
  audio: /\.(mp3|ogg|oga|wav|m4a|webm)$/i,
};
/** `<scene>_<nnn>_<speaker>`, e.g. 1_3_010_peter. */
const LINE_ID = /^(.+)_(\d{3})_([a-z0-9]+)$/;

/**
 * Cross-reference checks across the JSON files in /src/data. Catches the
 * authoring mistakes that otherwise fail quietly at runtime: duplicate ids,
 * references to things that do not exist, typos in "do" actions, cutscene
 * events after the cutscene ends, asset paths written the wrong way.
 *
 * `sceneModules` are the scene file names that exist in src/scenes (without
 * ".ts"; see sceneModuleNames() in src/scenes/index.ts). A scene whose
 * "module" is not one of them is an error.
 *
 * Runs in the game (dev, ?debug), in `npm test`, and at build time (the
 * validate-data plugin in vite.config.ts), so a broken edit fails the build.
 */
export function checkData(d: GameData, sceneModules: string[]): ValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const err = (m: string) => errors.push(m);
  const warn = (m: string) => warnings.push(m);

  const assetIds = new Set(Object.keys(d.assets.assets));
  const seqIds = new Set(Object.keys(d.dialogue.sequences));
  const objIds = new Set(Object.keys(d.objectives.objectives));
  const cutIds = new Set(Object.keys(d.cutscenes.cutscenes));
  const sceneIds = new Set(Object.keys(d.scenes.scenes));
  const speakerIds = new Set(Object.keys(d.dialogue.speakers));
  const lineIds = new Set<string>();
  const assetOfType = (id: string, type: string) => d.assets.assets[id]?.type === type;

  // ---------------------------------------------------------------- assets
  for (const [id, a] of Object.entries(d.assets.assets)) {
    if (!ASSET_TYPES.has(a.type)) {
      err(`assets ${id}: unknown type "${a.type}" (use texture, model, audio or image)`);
      continue;
    }
    if (a.type !== 'audio' && !a.placeholder) err(`assets ${id}: needs a "placeholder" so the game runs without the file`);
    if (a.src) {
      if (/^(\/|public\/|assets\/)/.test(a.src)) {
        err(`assets ${id}: src "${a.src}" should be relative to public/assets/ (e.g. "audio/voice/x.ogg"), without a leading / or "public/" or "assets/"`);
      } else if (!/^(https?:|data:|blob:)/.test(a.src) && !EXTENSIONS[a.type].test(a.src)) {
        warn(`assets ${id}: src "${a.src}" has an unusual file type for a ${a.type}`);
      }
      if (/\s/.test(a.src)) warn(`assets ${id}: src "${a.src}" contains spaces; rename the file to avoid broken links`);
    }
  }

  // -------------------------------------------------------------- dialogue
  for (const [sid, seq] of Object.entries(d.dialogue.sequences)) {
    if (!sceneIds.has(seq.scene)) err(`dialogue ${sid}: unknown scene "${seq.scene}"`);
    if (!seq.lines?.length) err(`dialogue ${sid}: has no lines`);
    if (seq.phoneCall) {
      const c = seq.phoneCall.caller;
      const known = speakerIds.has(c) || Object.values(d.dialogue.speakers).some((s) => s.name === c);
      if (!known) err(`dialogue ${sid}: phone caller "${c}" is not a speaker`);
    }
    const seqLineIds = new Set((seq.lines ?? []).map((l) => l.id));
    const sceneTriggers = new Set((d.scenes.scenes[seq.scene]?.triggers ?? []).map((t) => t.id));
    for (const line of seq.lines ?? []) {
      const where = `dialogue ${sid} line ${line.id}`;
      if (!line.id) {
        err(`dialogue ${sid}: a line has no id`);
        continue;
      }
      if (lineIds.has(line.id)) err(`dialogue: duplicate line id "${line.id}"`);
      lineIds.add(line.id);
      const type = line.type ?? 'line';
      if (!LINE_TYPES.has(type)) err(`${where}: unknown type "${type}"`);
      if (type === 'line' && (!line.speaker || !speakerIds.has(line.speaker))) err(`${where}: unknown speaker "${line.speaker}"`);
      if (line.voice && !assetIds.has(line.voice)) err(`${where}: voice "${line.voice}" not in assets.json`);
      else if (line.voice && !assetOfType(line.voice, 'audio')) err(`${where}: voice "${line.voice}" is not an audio asset`);
      if (line.sound && !assetIds.has(line.sound)) err(`${where}: sound "${line.sound}" not in assets.json`);
      if (!line.text?.trim()) err(`${where}: empty text`);
      if (line.text && (line.text.split('*').length - 1) % 2) warn(`${where}: unmatched * (emphasis) in text`);
      if (line.waitFor?.trigger && !sceneTriggers.has(line.waitFor.trigger)) err(`${where}: waits for trigger "${line.waitFor.trigger}" that scene ${seq.scene} does not have`);
      for (const ch of line.choices ?? []) if (ch.goto && !seqLineIds.has(ch.goto)) err(`${where}: choice ${ch.id} goes to unknown line "${ch.goto}"`);
      checkCondition(line.if, where, err);

      // naming convention: <scene>_<nnn>_<speaker>
      const m = LINE_ID.exec(line.id);
      if (!m) warn(`${where}: id should look like <scene>_<nnn>_<speaker>, e.g. ${seq.scene}_010_${line.speaker ?? 'leah'}`);
      else {
        const [, scenePart, , who] = m;
        // "test" is accepted as short for "test_room"
        if (scenePart !== seq.scene && !seq.scene.startsWith(scenePart + '_')) warn(`${where}: id starts with "${scenePart}" but the sequence is in scene "${seq.scene}"`);
        if (type === 'line' && line.speaker && who !== line.speaker) warn(`${where}: id ends with "${who}" but the speaker is "${line.speaker}"`);
      }
    }
  }

  // ---------------------------------------------------------------- scenes
  const checkActions = (where: string, actions: TriggerAction[] | undefined) => {
    for (const a of actions ?? []) {
      if (!ACTIONS.has(a.do)) {
        err(`${where}: unknown action "do": "${a.do}" (use ${[...ACTIONS].join(', ')})`);
        continue;
      }
      if (a.do === 'objective' && !objIds.has(a.id)) err(`${where}: unknown objective "${a.id}"`);
      if (a.do === 'dialogue' && !seqIds.has(a.sequence)) err(`${where}: unknown dialogue sequence "${a.sequence}"`);
      if (a.do === 'cutscene' && !cutIds.has(a.id)) err(`${where}: unknown cutscene "${a.id}"`);
      if (a.do === 'sound' && !assetIds.has(a.asset)) err(`${where}: unknown sound "${a.asset}"`);
      if (a.do === 'scene') {
        if (!sceneIds.has(a.id)) err(`${where}: unknown scene "${a.id}"`);
        else if (a.spawn && !d.scenes.scenes[a.id].spawns?.[a.spawn]) err(`${where}: scene "${a.id}" has no spawn "${a.spawn}"`);
      }
      if (a.do === 'setFlag' && !a.key) err(`${where}: setFlag without a "key"`);
      if (a.do === 'scare' && !SCARES.has(a.id)) err(`${where}: unknown scare "${a.id}" (use ${SCARE_IDS.join(', ')})`);
    }
  };

  if (!sceneIds.has(d.scenes.startScene)) err(`scenes: startScene "${d.scenes.startScene}" unknown`);
  const seenOrder = new Set<string>();
  for (const id of d.scenes.order) {
    if (!sceneIds.has(id)) err(`scenes: order lists unknown scene "${id}"`);
    if (seenOrder.has(id)) err(`scenes: order lists "${id}" twice`);
    seenOrder.add(id);
  }
  for (const [id, s] of Object.entries(d.scenes.scenes)) {
    if (s.next && !sceneIds.has(s.next)) err(`scene ${id}: next "${s.next}" unknown`);
    if (s.next && seenOrder.has(id) && seenOrder.has(s.next)) {
      const i = d.scenes.order.indexOf(id);
      if (d.scenes.order[i + 1] !== s.next) warn(`scene ${id}: next is "${s.next}" but scenes.order says "${d.scenes.order[i + 1] ?? '(end)'}"`);
    }
    if (s.module && !sceneModules.includes(s.module)) err(`scene ${id}: uses "module": "${s.module}" but there is no file src/scenes/${s.module}.ts`);
    if (s.module && !s.spawns?.default) warn(`scene ${id}: has no "default" spawn`);
    if (s.objective && !objIds.has(s.objective)) err(`scene ${id}: unknown objective "${s.objective}"`);
    const ids = new Set<string>();
    const dupe = (kind: string, tid: string) => {
      if (ids.has(tid)) err(`scene ${id}: duplicate ${kind} id "${tid}"`);
      ids.add(tid);
    };
    for (const t of s.triggers ?? []) {
      dupe('trigger', t.id);
      const shape = (t as { shape?: string }).shape;
      if (!shape || !TRIGGER_SHAPES.has(shape)) err(`scene ${id} trigger ${t.id}: unknown shape "${shape}" (use box or timer)`);
      else if (t.shape === 'box') {
        if (!Array.isArray(t.pos) || t.pos.length !== 3) err(`scene ${id} trigger ${t.id}: box needs "pos": [x, y, z]`);
        if (!Array.isArray(t.size) || t.size.length !== 3 || t.size.some((v) => !(v > 0))) err(`scene ${id} trigger ${t.id}: size must be positive on every axis`);
      } else if (t.shape === 'timer' && !(typeof t.after === 'number' && t.after >= 0)) err(`scene ${id} trigger ${t.id}: timer needs "after": seconds (0 or more)`);
      if (!t.actions?.length) warn(`scene ${id} trigger ${t.id}: has no actions`);
      checkCondition(t.if, `scene ${id} trigger ${t.id}`, err);
      checkActions(`scene ${id} trigger ${t.id}`, t.actions);
    }
    for (const it of s.interactables ?? []) {
      dupe('interactable', it.id);
      if (!(it.radius > 0)) err(`scene ${id} interactable ${it.id}: radius must be positive`);
      if (!it.prompt?.trim()) err(`scene ${id} interactable ${it.id}: empty prompt`);
      if (it.examine && !seqIds.has(it.examine)) err(`scene ${id} interactable ${it.id}: unknown examine sequence "${it.examine}"`);
      checkCondition(it.if, `scene ${id} interactable ${it.id}`, err);
      checkActions(`scene ${id} interactable ${it.id}`, it.actions);
    }
  }

  const usedModules = new Set(Object.values(d.scenes.scenes).map((s) => s.module));
  for (const m of sceneModules) if (!usedModules.has(m)) warn(`scenes: src/scenes/${m}.ts is not used by any scene ("module": "${m}")`);

  // ------------------------------------------------------------ objectives
  for (const [id, o] of Object.entries(d.objectives.objectives)) {
    if (!o.text?.trim()) err(`objective ${id}: empty text`);
    else if (o.text.length > 48) warn(`objective ${id}: "${o.text}" is long for a one-line objective (${o.text.length} > 48 characters)`);
  }

  // ------------------------------------------------------------- cutscenes
  for (const [cid, c] of Object.entries(d.cutscenes.cutscenes)) {
    if (!(c.duration > 0)) err(`cutscene ${cid}: duration must be positive`);
    for (const e of c.events) {
      const where = `cutscene ${cid} event at t=${e.t}`;
      if (!CUTSCENE_EVENTS.has(e.do)) {
        err(`${where}: unknown "do": "${e.do}"`);
        continue;
      }
      if (!(e.t >= 0)) err(`${where}: time must be 0 or more`);
      if (e.t > c.duration) err(`cutscene ${cid}: event "${e.do}" at t=${e.t} is after the cutscene ends (duration ${c.duration})`);
      else if ('duration' in e && typeof e.duration === 'number' && e.t + e.duration > c.duration + 1e-6)
        warn(`cutscene ${cid}: "${e.do}" at t=${e.t} runs ${e.duration}s, past the end (duration ${c.duration})`);
      if (e.do === 'line' && !lineIds.has(e.id)) err(`cutscene ${cid}: unknown line "${e.id}"`);
      if (e.do === 'sequence' && !seqIds.has(e.id)) err(`cutscene ${cid}: unknown sequence "${e.id}"`);
      if (e.do === 'sound' && !assetIds.has(e.asset)) err(`cutscene ${cid}: unknown sound "${e.asset}"`);
      if (e.do === 'music' && e.asset && !assetIds.has(e.asset)) err(`cutscene ${cid}: unknown music "${e.asset}"`);
      if (e.do === 'scene' && !sceneIds.has(e.id)) err(`cutscene ${cid}: unknown scene "${e.id}"`);
    }
  }

  // ------------------------------------------------------------- subtitles
  for (const id of Object.keys(d.subtitles.captions)) if (!assetIds.has(id)) err(`subtitles: caption for unknown asset "${id}"`);
  for (const k of ['s', 'm', 'l'] as const) if (!(d.subtitles.sizes?.[k] > 0)) err(`subtitles: size "${k}" missing or not positive`);

  // -------------------------------------------------------------------- ui
  const ui = d.ui;
  if (!ui?.title) err('ui: missing "title"');
  else {
    for (const k of ['slogan', 'press', 'hint', 'build', 'note', 'tone'] as const) {
      if (typeof ui.title[k] !== 'string' || !ui.title[k].trim()) err(`ui title.${k}: missing or empty`);
    }
    for (const k of Object.keys(ui.title)) if (!['slogan', 'press', 'hint', 'build', 'note', 'tone'].includes(k)) err(`ui title.${k}: unknown key (the title card does not use it)`);
    const braces = (ui.title.build ?? '').match(/\{[^}]*\}/g) ?? [];
    for (const b of braces) if (b !== '{scene}') err(`ui title.build: unknown placeholder ${b} (only {scene})`);
  }
  const bindable = new Set<string>(BINDABLE_ACTIONS);
  if (!Array.isArray(ui?.controls) || !ui.controls.length) err('ui: "controls" must be a non-empty list');
  else
    ui.controls.forEach((c, i) => {
      const where = `ui controls[${i}]`;
      if (!c.label?.trim()) err(`${where}: empty label`);
      const hasKey = typeof c.key === 'string' && c.key.trim() !== '';
      const hasActions = Array.isArray(c.actions) && c.actions.length > 0;
      if (hasKey === hasActions) err(`${where}: give either "actions" (bindable actions) or "key" (fixed text), not both`);
      for (const a of c.actions ?? []) if (!bindable.has(a)) err(`${where}: unknown action "${a}" (use ${BINDABLE_ACTIONS.join(', ')})`);
    });
  for (const a of BINDABLE_ACTIONS) if (!ui?.actions?.[a]?.trim()) err(`ui actions.${a}: missing name for the CONTROLS screen`);
  for (const a of Object.keys(ui?.actions ?? {})) if (!bindable.has(a)) err(`ui actions.${a}: not a bindable action`);

  // ----------------------------------------------------------------- links
  for (const [id, l] of Object.entries(d.links ?? {})) {
    if (!l.label?.trim()) err(`links ${id}: empty label`);
    if (l.url && !/^(https?:\/\/|mailto:)/.test(l.url)) err(`links ${id}: url "${l.url}" should start with https:// (or be "" to hide the button)`);
  }

  return { errors, warnings };
}

function checkCondition(c: Condition | null | undefined, where: string, err: (m: string) => void): void {
  if (!c) return;
  if ('flag' in c) {
    if (typeof c.flag !== 'string' || !c.flag) err(`${where}: condition with an empty flag name`);
  } else if ('not' in c) checkCondition(c.not, where, err);
  else if ('all' in c) c.all.forEach((x) => checkCondition(x, where, err));
  else if ('any' in c) c.any.forEach((x) => checkCondition(x, where, err));
  else err(`${where}: condition must use "flag", "not", "all" or "any"`);
}

/**
 * Errors only (empty = all good), as the game and the smoke test expect.
 * Warnings are printed to the console as "[data] warning: ...".
 */
export function validateData(d: GameData, sceneModules: string[]): string[] {
  const { errors, warnings } = checkData(d, sceneModules);
  for (const w of warnings) console.warn(`[data] warning: ${w}`);
  return errors;
}
