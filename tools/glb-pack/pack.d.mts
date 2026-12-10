export const MESHOPT_VERSION: string;
export const EXT: string;
export const BITS: Record<'normal' | 'uv' | 'weight' | 'rotation' | 'vector', number>;
export const MAX_ERROR: Record<'normal' | 'uv' | 'weight' | 'rotation' | 'vector', number>;
export const LOD: { ratio: number; error: number; minTriangles: number; minSaving: number; uvWeight: number; normalWeight: number };

export interface GlbDoc {
  extensionsUsed?: string[];
  extensionsRequired?: string[];
  scene?: number;
  scenes?: { nodes: number[] }[];
  nodes?: { name?: string; mesh?: number; skin?: number; children?: number[]; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }[];
  meshes?: { name?: string; primitives: { attributes: Record<string, number>; indices?: number; material?: number; mode?: number; extras?: { lod1?: number } }[] }[];
  accessors?: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean; min?: number[]; max?: number[] }[];
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; target?: number; extensions?: Record<string, { buffer: number; byteOffset?: number; byteLength: number; byteStride: number; count: number; mode: string; filter?: string }> }[];
  buffers?: { byteLength: number; uri?: string; extensions?: Record<string, unknown> }[];
  animations?: { name?: string; channels: { sampler: number; target: { node?: number; path: string } }[]; samplers: { input: number; output: number; interpolation?: string }[] }[];
  skins?: { inverseBindMatrices?: number; joints: number[] }[];
  images?: { name?: string; uri?: string; bufferView?: number; mimeType?: string }[];
}

export function ready(): Promise<void>;
export function readGlb(data: Buffer): { doc: GlbDoc; bin: Buffer };
export function writeGlb(doc: GlbDoc, bin: Buffer): Buffer;
export function isPacked(doc: GlbDoc): boolean;
export function packGlb(
  data: Buffer,
  label?: string,
): { out: Buffer; already: boolean; before?: number; after?: number; raw?: number; accessors?: [number, number]; views?: [number, number]; lod?: [number, number] };
/** A packed or plain GLB's JSON and a reader of an accessor's decoded numbers (call `ready()` first). */
export function openGlb(data: Buffer): { doc: GlbDoc; read(accessor: number): number[] };
