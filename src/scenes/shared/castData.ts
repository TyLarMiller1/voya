import type { CastMemberDef, CharacterLightDef, SceneDef } from '../../data/schema';
import type { CharacterLightRig } from './characterLight';

/**
 * A scene's cast and its characters' fill rigs, read from scenes.json (`cast`,
 * `characterLights`; schema.ts CastMemberDef / CharacterLightDef, validated by checkCast,
 * exported as DT_Cast / DT_CharacterLights). The scene code names who it needs; the data says
 * what they are (model, takes, turn share, head height, body box, fill). A scene that names
 * someone the data lacks fails loudly at load (tests/sceneDataRefs.test.ts keeps every name a
 * scene reads present, so a build never ships one): there is no second copy of the numbers in
 * code to fall back on.
 */

/** One member of `def.cast`, or an error naming the scene and the missing id. */
export function castMember(def: SceneDef, sceneId: string, id: string): CastMemberDef {
  const c = def.cast?.[id];
  if (!c) throw new Error(`[scenes] scene "${sceneId}" has no cast member "${id}" (scenes.json cast)`);
  return c;
}

/** One fill rig of `def.characterLights` as the baker's CharacterLightRig, or an error. */
export function characterRig(def: SceneDef, sceneId: string, id: string): CharacterLightRig {
  const r: CharacterLightDef | undefined = def.characterLights?.[id];
  if (!r) throw new Error(`[scenes] scene "${sceneId}" has no character light "${id}" (scenes.json characterLights)`);
  return { fill: r.fill, dir: r.dir, wrap: r.wrap, body: r.body, faceFrom: r.faceFrom, faceFull: r.faceFull, screen: r.screen };
}
