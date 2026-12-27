import { SETTING_ENUMS, SETTING_RANGES, type BoolSettingKey, type NumSettingKey, type SettingsData } from '../core/Settings.js';

/**
 * The rows of the SETTINGS card, in order (pure data, no DOM: the data
 * validator reads it to insist ui.json names every row and every value).
 * Labels and value names are in ui.json "settings" ("rows", "values", "on",
 * "off"); ranges and steps come from SETTING_RANGES, the same limits
 * Settings clamps stored values to.
 */
export type SettingRow =
  | { kind: 'range'; key: NumSettingKey; min: number; max: number; step: number; fmt?: 'times' }
  | { kind: 'toggle'; key: BoolSettingKey }
  | { kind: 'choice'; key: ChoiceSettingKey; values: readonly (string | number)[] };

/** Settings shown as a list of named values (their names: ui.json settings.values[key][String(value)]). */
export type ChoiceSettingKey = 'padLayout' | 'padGlyphs' | 'runMode' | 'crouchMode' | 'cameraMotion' | 'subtitleSize' | 'graphics';

const range = (key: NumSettingKey, fmt?: 'times'): SettingRow => ({ kind: 'range', key, ...SETTING_RANGES[key], fmt });
const toggle = (key: BoolSettingKey): SettingRow => ({ kind: 'toggle', key });
const choice = (key: ChoiceSettingKey, values: readonly (string | number)[]): SettingRow => ({ kind: 'choice', key, values });

export const SETTING_ROWS: readonly SettingRow[] = [
  range('sensitivity', 'times'),
  range('padSensitivity', 'times'),
  toggle('invertY'),
  toggle('padInvertY'),
  choice('padLayout', SETTING_ENUMS.padLayout),
  choice('padGlyphs', SETTING_ENUMS.padGlyphs),
  choice('runMode', SETTING_ENUMS.runMode),
  choice('crouchMode', SETTING_ENUMS.crouchMode),
  choice('cameraMotion', [0, 0.5, 1]),
  toggle('reduceFlashing'),
  toggle('objectiveShown'),
  toggle('subtitles'),
  toggle('voices'),
  choice('subtitleSize', SETTING_ENUMS.subtitleSize),
  range('subtitleBackground'),
  range('ps1Strength'),
  range('brightness'),
  choice('graphics', SETTING_ENUMS.graphics),
  range('master'),
  range('music'),
  range('voice'),
  range('effects'),
  toggle('monoAudio'),
];

/** Every setting key that has a row (for the validator). */
export const SETTING_ROW_KEYS: readonly (keyof SettingsData)[] = SETTING_ROWS.map((r) => r.key);
