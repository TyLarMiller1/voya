// Types for sources.mjs (the model export manifest check; see that file).
export interface SourceEntry { by: string; sha: string; deps: Record<string, string>; fbx?: Record<string, string>; textures?: Record<string, string> }
export interface SourceProblem { kind: 'stale' | 'deps' | 'outputs' | 'missing'; output: string; by: string | null; detail: string }
export const ROOT: string;
export const MANIFEST: string;
export function rel(p: string): string;
export function textHash(path: string): string;
export function fileHash(path: string): string;
export function importedModules(src: string): string[];
export function depsOf(script: string): string[];
export function readManifest(): Record<string, SourceEntry>;
export function checkSources(outputs?: Record<string, SourceEntry>): SourceProblem[];
export function fbxTwin(glb: string): string | null;
export function glbTextures(glb: string): string[];
export function entryFor(glb: string, script: string): SourceEntry;
export function formatManifest(outputs: Record<string, SourceEntry>): string;
