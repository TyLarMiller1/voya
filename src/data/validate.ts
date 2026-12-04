import type { AssetManifest, CutscenesData, DialogueData, ObjectivesData, ScenesData, SubtitleConfig, TriggerAction } from './schema';

export interface GameData {
  assets: AssetManifest;
  dialogue: DialogueData;
  subtitles: SubtitleConfig;
  scenes: ScenesData;
  objectives: ObjectivesData;
  cutscenes: CutscenesData;
}

/**
 * Cross-reference checks across the JSON files. Returns a list of problems
 * (empty = all good). Runs in dev and in the smoke test.
 */
export function validateData(d: GameData, sceneFiles: string[]): string[] {
  const out: string[] = [];
  const assetIds = new Set(Object.keys(d.assets.assets));
  const seqIds = new Set(Object.keys(d.dialogue.sequences));
  const objIds = new Set(Object.keys(d.objectives.objectives));
  const cutIds = new Set(Object.keys(d.cutscenes.cutscenes));
  const sceneIds = new Set(Object.keys(d.scenes.scenes));
  const lineIds = new Set<string>();

  for (const [sid, seq] of Object.entries(d.dialogue.sequences)) {
    if (!sceneIds.has(seq.scene)) out.push(`dialogue ${sid}: unknown scene "${seq.scene}"`);
    for (const line of seq.lines) {
      if (lineIds.has(line.id)) out.push(`dialogue: duplicate line id "${line.id}"`);
      lineIds.add(line.id);
      const type = line.type ?? 'line';
      if (type === 'line' && (!line.speaker || !d.dialogue.speakers[line.speaker])) out.push(`dialogue ${line.id}: unknown speaker "${line.speaker}"`);
      if (line.voice && !assetIds.has(line.voice)) out.push(`dialogue ${line.id}: voice "${line.voice}" not in assets.json`);
      if (line.sound && !assetIds.has(line.sound)) out.push(`dialogue ${line.id}: sound "${line.sound}" not in assets.json`);
      if (!line.text) out.push(`dialogue ${line.id}: empty text`);
    }
  }

  const checkActions = (where: string, actions: TriggerAction[] | undefined) => {
    for (const a of actions ?? []) {
      if (a.do === 'objective' && !objIds.has(a.id)) out.push(`${where}: unknown objective "${a.id}"`);
      if (a.do === 'dialogue' && !seqIds.has(a.sequence)) out.push(`${where}: unknown dialogue sequence "${a.sequence}"`);
      if (a.do === 'cutscene' && !cutIds.has(a.id)) out.push(`${where}: unknown cutscene "${a.id}"`);
      if (a.do === 'sound' && !assetIds.has(a.asset)) out.push(`${where}: unknown sound "${a.asset}"`);
      if (a.do === 'scene' && !sceneIds.has(a.id)) out.push(`${where}: unknown scene "${a.id}"`);
    }
  };

  if (!sceneIds.has(d.scenes.startScene)) out.push(`scenes: startScene "${d.scenes.startScene}" unknown`);
  for (const id of d.scenes.order) if (!sceneIds.has(id)) out.push(`scenes: order lists unknown scene "${id}"`);
  for (const [id, s] of Object.entries(d.scenes.scenes)) {
    if (s.next && !sceneIds.has(s.next)) out.push(`scene ${id}: next "${s.next}" unknown`);
    if (s.module && !sceneFiles.includes(id)) out.push(`scene ${id}: has module "${s.module}" but no entry in scenes/index.ts`);
    if (s.objective && !objIds.has(s.objective)) out.push(`scene ${id}: unknown objective "${s.objective}"`);
    for (const t of s.triggers ?? []) checkActions(`scene ${id} trigger ${t.id}`, t.actions);
    for (const it of s.interactables ?? []) {
      if (it.examine && !seqIds.has(it.examine)) out.push(`scene ${id} interactable ${it.id}: unknown examine sequence "${it.examine}"`);
      checkActions(`scene ${id} interactable ${it.id}`, it.actions);
    }
  }

  for (const [cid, c] of Object.entries(d.cutscenes.cutscenes)) {
    for (const e of c.events) {
      if (e.do === 'line' && !lineIds.has(e.id)) out.push(`cutscene ${cid}: unknown line "${e.id}"`);
      if (e.do === 'sequence' && !seqIds.has(e.id)) out.push(`cutscene ${cid}: unknown sequence "${e.id}"`);
      if (e.do === 'sound' && !assetIds.has(e.asset)) out.push(`cutscene ${cid}: unknown sound "${e.asset}"`);
      if (e.do === 'music' && e.asset && !assetIds.has(e.asset)) out.push(`cutscene ${cid}: unknown music "${e.asset}"`);
      if (e.t > c.duration) out.push(`cutscene ${cid}: event at t=${e.t} after duration ${c.duration}`);
    }
  }

  for (const id of Object.keys(d.subtitles.captions)) if (!assetIds.has(id)) out.push(`subtitles: caption for unknown asset "${id}"`);

  return out;
}
