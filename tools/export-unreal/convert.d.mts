// Types for convert.mjs (the Unreal DataTable export; see that file for the frame conversion).
export type Vec3 = [number, number, number];
export interface UEVector { X: number; Y: number; Z: number }
export interface UERotator { Pitch: number; Yaw: number; Roll: number }
export type Row = { Name: string } & Record<string, unknown>;

export function r4(v: number): number;
export function toUELocation(p: Vec3): UEVector;
export function toUEDirection(d: Vec3): UEVector;
export function toUEExtent(size: Vec3): UEVector;
export function toCm(m: number): number;
/** A three.js axis-aligned box (min, max; metres) -> the same box in UE axes and cm (Min/Max stay ordered). */
export function toUEBox(min: Vec3, max: Vec3): { Min: UEVector; Max: UEVector };
export function wrapDeg(a: number): number;
export function toUEYaw(yawDeg: number): number;
/** The yaw an imported mesh rests at in Unreal (+Y = 90): Blender -Y front, FBX Z-up, Convert Scene. */
export const MESH_REST_YAW: number;
/** three.js model rotY -> the yaw of a StaticMeshActor / SkeletalMeshActor showing it (90 - rotY). */
export function toUEMeshYaw(rotYDeg: number): number;
/** three.js model rotY -> the direction it faces in Unreal (180 - rotY): a Character actor's yaw. */
export function toUEFacingYaw(rotYDeg: number): number;
/** three.js model scale (local x, y, z) -> UE actor scale (X, Y, Z) = (x, z, y). */
export function toUEMeshScale(sc: Vec3): UEVector;
export function vfovToHfov(vfovDeg: number, aspect?: number): number;
export function lookRotation(pos: Vec3, lookAt: Vec3): UERotator;
export function convertPayload(v: unknown): unknown;
export function dialogueTables(dialogue: unknown): Record<string, Row[]>;
export function subtitleTables(subtitles: unknown): Record<string, Row[]>;
export function objectiveTables(objectives: unknown): Record<string, Row[]>;
export function sceneTables(scenes: unknown): Record<string, Row[]>;
export function cutsceneTables(cutscenes: unknown): Record<string, Row[]>;
export function tuningTables(tuning: unknown): Record<string, Row[]>;
export function setTables(sets: unknown, assets?: unknown): Record<string, Row[]>;
/** Every sets.json key (set keys, then `placements.<key>`) -> the DT_SetPlacements column(s) that carry it. */
export const SET_COLUMNS: Record<string, string>;
/** Stable DT_CutsceneEvents row names for one cutscene's events (already in time order). */
export function cutsceneEventRowNames(cutsceneId: string, events: { t: number; do: string; name?: string }[]): string[];
/** Every cutscene event key -> the DT_CutsceneEvents column that carries it. */
export const CUTSCENE_EVENT_COLUMNS: Record<string, string>;
/** FovH / FovV of a camera key with no fov: keep the camera's current FOV. */
export const FOV_KEEP: number;
/** FadeOut / FadeIn of a scene event that gives none: the scene's own fade. */
export const FADE_SCENE_DEFAULT: number;
export function convertAll(data: { dialogue: unknown; subtitles: unknown; objectives: unknown; scenes: unknown; cutscenes: unknown; tuning?: unknown; sets?: unknown; assets?: unknown; audioLevels?: unknown; scares?: unknown; haunts?: unknown }): Record<string, Row[]>;
/** DT_Sounds: every audio asset (bus -> Sound Class, loop, vary, caption, placeholder and its levels). */
export function soundTables(assets: unknown, subtitles?: unknown, levels?: unknown): Record<string, Row[]>;
/** Every assets.json audio key -> the DT_Sounds column(s) that carry it. */
export const SOUND_COLUMNS: Record<string, string>;
/** Sound Class per bus. */
export const SOUND_CLASS: Record<string, string>;
/** An asset id as an Unreal asset name with `prefix` (SW_ / S_). */
export function soundAssetName(prefix: string, id: string): string;
export function toCSV(rows: Row[]): string;
/** Leah's capsule (DT_Spawns CapsuleLocation = feet + half height). */
export const CAPSULE_RADIUS_CM: number;
export const CAPSULE_HALF_HEIGHT_CM: number;
/** Every scene key as a dotted path (list items under the list's key) -> the `Table.Column`(s) that carry it. */
export const SCENE_COLUMNS: Record<string, string>;
/** Vertical fov of a titleView that gives none (Game.showTitleView). */
export const TITLE_VIEW_DEFAULT_FOV: number;
/** scenes.json `tuning` unit -> [Unreal unit, factor] (m -> cm, m/s -> cm/s, the rest as written). */
export const SCENE_TUNING_UNITS: Record<string, [string, number]>;
/** One DT_SceneTuning row: Name `<scene>__<key>`, Scene, Key, Value (Unreal units), Unit, Note. */
export function sceneTuningRow(scene: string, key: string, v: number | { value: number; unit?: string; note?: string }): Row;
export const ACTION_COLUMNS: Record<string, string>;
export const CONDITION_COLUMNS: Record<string, string>;
export const ACTION_FADE_DEFAULT: number;
export function actionRowName(owner: string, list: string, index: number): string;
export function conditionRowName(owner: string, field: string, index?: number): string;
export function actionTables(scenes: unknown, dialogue: unknown): Record<string, Row[]>;
export const LIGHT_REF_DISTANCE_M: number;
export const UE_EXPOSURE_EV100: number;
export function lightIntensityUE(l: { type: string; intensity: number; decay?: number; range?: number }): { value: number; units: 'Candelas' | 'Lux'; refCm: number };
export function toUEModelLocal(v: Vec3 | readonly number[], scale?: number): UEVector;
/** Every scares.json instance key -> its DT_Scares column. */
export const SCARE_COLUMNS: Record<string, string>;
/** The scare library's parameter defaults (mirror of src/scares/scareLogic.ts SCARE_DEFAULTS). */
export const SCARE_DEFAULTS: Record<string, Record<string, unknown>>;
/** Every haunts.json key -> its column. */
export const HAUNT_COLUMNS: Record<string, string>;
/** DT_Haunts and DT_HauntPools. */
export function hauntTables(haunts: unknown): Record<string, Row[]>;
/** DT_Scares (one row per scares.json instance). */
export function scareTables(scares: unknown): Record<string, Row[]>;
/** DT_DialogueChoices row name of a line's option (`<line id>__<choice id>`). */
export function choiceRowName(line: string, choice: string): string;
/** Every dialogue choice key (and the line's `choices` / `choiceTimeout`) -> the column(s) that carry it. */
export const CHOICE_COLUMNS: Record<string, string>;
