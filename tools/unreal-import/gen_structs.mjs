#!/usr/bin/env node
/**
 * Generates the Unreal row structs for every exported DataTable
 * (art/export/unreal/data/DT_*.json) into the drop-in plugin
 * tools/unreal-import/DistortedLightData/Source/DistortedLightData/Public/DLDataRows.h.
 *
 * Unreal cannot import a DataTable without a row struct, and a Blueprint-only struct
 * cannot be written from Python, so the structs are C++ (USTRUCT : FTableRowBase), one per
 * table, named F DL<Table>Row (DT_SetPlacements -> FDLSetPlacementsRow,
 * /Script/DistortedLightData.DLSetPlacementsRow). The field list and types are read from the
 * exported rows themselves, so the header always matches the tables: `npm run export:unreal`
 * runs this after the export, and tests/unrealImport.test.ts fails on a stale header.
 *
 * Types: string -> FString, bool -> bool, number -> float (int32 for the integer keys in
 * INT_KEYS), {X,Y,Z} -> FVector, {X,Y} -> FVector2D, {R,G,B} -> FLinearColor (the importer
 * adds A = 1), {Pitch,Yaw,Roll} -> FRotator, a camera key -> FDLCameraKey, any other object ->
 * a nested struct of its own, arrays -> TArray of the element type (an array empty in every
 * row -> TArray<FString>). The JSON field `Name` is the row name, not a field.
 *
 * Usage: node tools/unreal-import/gen_structs.mjs [--check]   (--check: exit 1 if stale)
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATA = join(ROOT, 'art/export/unreal/data');
export const HEADER = join(
  ROOT,
  'tools/unreal-import/DistortedLightData/Source/DistortedLightData/Public/DLDataRows.h',
);

const INT_KEYS = new Set([
  'Index', 'Order', 'Quad', 'Parent', 'ActionCount', 'OnExitCount', 'MaxRings', 'MinSteps',
  'Seed', 'AtlasCell',
]);

const sig = (o) => Object.keys(o).join(',');
const SHAPES = {
  'X,Y,Z': 'FVector',
  'X,Y': 'FVector2D',
  'R,G,B': 'FLinearColor',
  'Pitch,Yaw,Roll': 'FRotator',
  'Location,Rotation,LookAt,FovH,FovV': 'FDLCameraKey',
};
const DEFAULTS = {
  FString: '',
  bool: ' = false',
  float: ' = 0.f',
  int32: ' = 0',
  FVector: ' = FVector::ZeroVector',
  FVector2D: ' = FVector2D::ZeroVector',
  FLinearColor: ' = FLinearColor(0.f, 0.f, 0.f, 1.f)',
  FRotator: ' = FRotator::ZeroRotator',
};

/** Struct name for a table file: DT_SetPlacements.json -> DLSetPlacementsRow (no F prefix). */
export const structName = (file) => 'DL' + file.replace(/^DT_/, '').replace(/\.json$/, '') + 'Row';

function kindOf(v) {
  if (Array.isArray(v)) return 'array';
  if (v === null) return 'null';
  return typeof v;
}

/**
 * Infers one field's C++ type from all its values. `nested` collects generated nested
 * structs (name -> fields) so they are declared before the rows.
 */
function inferType(owner, key, values, nested) {
  const kinds = new Set(values.map(kindOf));
  kinds.delete('null');
  if (kinds.size > 1) throw new Error(`${owner}.${key}: mixed value kinds ${[...kinds].join('/')}`);
  const kind = [...kinds][0] ?? 'string';
  if (kind === 'string') return 'FString';
  if (kind === 'boolean') return 'bool';
  if (kind === 'number') {
    return INT_KEYS.has(key) && values.every((v) => v === null || Number.isInteger(v)) ? 'int32' : 'float';
  }
  if (kind === 'object') {
    const shapes = new Set(values.filter((v) => v).map(sig));
    if (shapes.size !== 1) throw new Error(`${owner}.${key}: objects of several shapes`);
    const s = [...shapes][0];
    if (SHAPES[s]) return SHAPES[s];
    const name = `FDL${owner}${key}`;
    nested.set(name, inferFields(name.slice(3), values.filter((v) => v), nested));
    return name;
  }
  // array
  const items = values.flat().filter((v) => v !== null && v !== undefined);
  if (items.length === 0) return 'TArray<FString>';
  return `TArray<${inferType(owner, key + 'Item', items, nested)}>`;
}

function inferFields(owner, rows, nested) {
  const order = [];
  const seen = new Set();
  for (const r of rows) for (const k of Object.keys(r)) if (!seen.has(k)) { seen.add(k); order.push(k); }
  return order
    .filter((k) => k !== 'Name')
    .map((k) => ({ key: k, type: inferType(owner, k, rows.map((r) => (k in r ? r[k] : null)), nested) }));
}

export function tableFiles() {
  return readdirSync(DATA).filter((f) => /^DT_.*\.json$/.test(f)).sort();
}

/** The generated header text, and the per-table field lists (for the tests and the plan). */
export function generate() {
  const nested = new Map();
  const tables = tableFiles().map((f) => {
    const rows = JSON.parse(readFileSync(join(DATA, f), 'utf8'));
    const owner = f.replace(/^DT_/, '').replace(/\.json$/, '');
    return { file: f, struct: structName(f), fields: inferFields(owner, rows, nested) };
  });

  const prop = (indent, f) => {
    const def = DEFAULTS[f.type] ?? '';
    return `${indent}UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DistortedLight")\n${indent}${f.type} ${f.key}${def};\n`;
  };
  let out = '';
  out += '// GENERATED by tools/unreal-import/gen_structs.mjs from art/export/unreal/data/DT_*.json.\n';
  out += '// Do not edit: run `npm run export:unreal` in the web repo (it regenerates this file).\n';
  out += '// One row struct per DataTable; the JSON field "Name" is the row name.\n';
  out += '// Units and axes: Unreal (cm, Z up, X forward), converted by tools/export-unreal.\n\n';
  out += '#pragma once\n\n#include "CoreMinimal.h"\n#include "Engine/DataTable.h"\n#include "DLDataRows.generated.h"\n\n';
  out += '/** A camera key of a cutscene shot / title view / bench shot (DT_CutsceneEvents From/To). */\n';
  out += 'USTRUCT(BlueprintType)\nstruct DISTORTEDLIGHTDATA_API FDLCameraKey\n{\n\tGENERATED_BODY()\n\n';
  for (const f of [
    { key: 'Location', type: 'FVector' },
    { key: 'Rotation', type: 'FRotator' },
    { key: 'LookAt', type: 'FVector' },
    { key: 'FovH', type: 'float' },
    { key: 'FovV', type: 'float' },
  ]) out += prop('\t', f);
  out += '};\n\n';
  for (const [name, fields] of nested) {
    out += `USTRUCT(BlueprintType)\nstruct DISTORTEDLIGHTDATA_API ${name}\n{\n\tGENERATED_BODY()\n\n`;
    for (const f of fields) out += prop('\t', f);
    out += '};\n\n';
  }
  for (const t of tables) {
    out += `/** ${t.file.replace(/\.json$/, '')}: see docs/UNREAL_HANDOFF.md ("Content data -> DataTables"). */\n`;
    out += `USTRUCT(BlueprintType)\nstruct DISTORTEDLIGHTDATA_API F${t.struct} : public FTableRowBase\n{\n\tGENERATED_BODY()\n\n`;
    for (const f of t.fields) out += prop('\t', f);
    out += '};\n\n';
  }
  return { text: out, tables };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const { text, tables } = generate();
  const check = process.argv.includes('--check');
  const current = existsSync(HEADER) ? readFileSync(HEADER, 'utf8') : '';
  if (check) {
    if (current !== text) {
      console.error('DLDataRows.h is stale: run npm run export:unreal');
      process.exit(1);
    }
    console.log(`DLDataRows.h up to date (${tables.length} row structs)`);
  } else {
    if (current !== text) writeFileSync(HEADER, text);
    console.log(`DLDataRows.h: ${tables.length} row structs${current === text ? ' (unchanged)' : ' written'}`);
  }
}
