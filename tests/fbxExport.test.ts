/**
 * Every committed FBX under art/export/unreal keeps the Unreal contract, checked without Blender
 * (tests/fbx.ts reads the binary FBX): charkit.assert_fbx_unreal / assert_fbx_unreal_prop run only
 * when Blender exports, so a hand-edited or stale FBX would otherwise reach CI unchecked.
 *  - every file: UnitScaleFactor 100, Z up / -Y forward (UpAxis 2,+1; FrontAxis 1,+1; CoordAxis 0,-1);
 *  - SM_ props: the root mesh named after the file, UCX_<mesh>_NN hulls at the root, SOCKET_ empties
 *    and emit_ meshes parented to the mesh, nothing else, no Blender ".001" suffix, metres (0-20);
 *  - SK_ characters: human-sized in metres (the first-person arms 0.3-1.2), armature at scale 1;
 *    their AnimationStacks are exactly the GLB's animations (by name), idle A_<Name>_Idle, every
 *    take A_<Name>_<Take>; a static mesh carries no take in either file;
 *  - one GLB for each FBX and one FBX for each GLB, at the same relative path
 *    (art/export/unreal/<dir>/X.fbx <-> public/assets/models/<dir>/X.glb), except that the city
 *    kit's art/export/unreal/props/city/ ships as public/assets/models/city/ (FOLDER_MAP).
 *    Paths, not bare names: SM_StreetLamp exists twice (the apartment's lamp column in props/,
 *    the city kit's in props/city/), two different meshes;
 *  - every texture path (Texture FileName/RelativeFilename, Video Path/RelativeFilename) is
 *    relative to the FBX and resolves to an existing atlas in art/textures
 *    (charkit.fbx_texture_paths): an absolute path into some checkout, or a bare name expecting a
 *    PNG beside the FBX, leaves Unreal with untextured materials and makes the bytes depend on
 *    where the file was exported;
 *  - each pair is the same mesh: visible triangles within GEO_TOLERANCE (2 %: n-gons
 *    triangulate alike, a degenerate face may drop) and UCX_ hull triangles exactly equal, so a GLB
 *    re-exported alone (or a hand-swapped file) fails CI next to a stale FBX.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { characterErrors, fbxFacts, fbxTexturePaths, fbxTriangles, glbAnimations, glbTriangles, propErrors, takeErrors, texturePathErrors } from './fbx';

const ROOT = join(__dirname, '..');
const FBX_DIR = join(ROOT, 'art/export/unreal');
const GLB_DIR = join(ROOT, 'public/assets/models');
const TEXTURES_DIR = join(ROOT, 'art/textures');

function walk(dir: string, ext: string): string[] {
  const out: string[] = [];
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) out.push(...walk(p, ext));
    else if (f.toLowerCase().endsWith(ext)) out.push(p);
  }
  return out.sort();
}

const fbxs = walk(FBX_DIR, '.fbx');
/** FBX folder -> GLB folder where they differ. */
const FOLDER_MAP: [string, string][] = [['props/city/', 'city/']];
const glbPathOf = (fbxKey: string) => {
  for (const [from, to] of FOLDER_MAP) if (fbxKey.startsWith(from)) return to + fbxKey.slice(from.length);
  return fbxKey;
};
const key = (base: string, p: string, ext: string) => relative(base, p).slice(0, -ext.length).split('\\').join('/');

/** Largest relative difference in visible triangles between an FBX and its GLB. */
const GEO_TOLERANCE = 0.02;

/** Part rigs whose mesh spans less than a whole figure (charkit height_range). */
const HEIGHT_RANGE: Record<string, [number, number]> = { SK_LeahArms: [0.3, 1.2], SK_LeahYoungArms: [0.3, 1.2], SK_LeahArms_Home: [0.3, 1.2] };

describe('committed Unreal FBX exports', () => {
  it('there are exports to check', () => {
    expect(fbxs.length).toBeGreaterThan(100);
  });

  it('every FBX declares metres x 100 and Z up / -Y forward, with the node tree its kind requires', () => {
    const bad: string[] = [];
    let props = 0;
    let chars = 0;
    for (const f of fbxs) {
      const name = f.split(/[\\/]/).pop()!.slice(0, -4);
      let errors: string[];
      try {
        const facts = fbxFacts(readFileSync(f));
        if (name.startsWith('SM_')) {
          props++;
          errors = propErrors(facts, name);
        } else if (name.startsWith('SK_')) {
          chars++;
          errors = characterErrors(facts, HEIGHT_RANGE[name]);
        } else errors = [`${name}: an Unreal mesh is named SM_ (static) or SK_ (skeletal)`];
      } catch (e) {
        errors = [String(e)];
      }
      if (errors.length) bad.push(`${key(FBX_DIR, f, '.fbx')}: ${errors.join('; ')}`);
    }
    expect(bad).toEqual([]);
    expect(props).toBeGreaterThan(0);
    expect(chars).toBeGreaterThan(0);
  });

  it('every texture path is relative and resolves to an atlas in art/textures', () => {
    const bad: string[] = [];
    let refs = 0;
    for (const f of fbxs) {
      const r = fbxTexturePaths(readFileSync(f));
      refs += r.length;
      const errors = texturePathErrors(r, dirname(f), TEXTURES_DIR, existsSync);
      if (errors.length) bad.push(`${key(FBX_DIR, f, '.fbx')}: ${[...new Set(errors)].slice(0, 3).join('; ')}`);
    }
    expect(bad).toEqual([]);
    expect(refs, 'texture references checked').toBeGreaterThan(100);
  });

  it('the texture path check catches an absolute path, a bare name and a missing atlas', () => {
    const dir = join(FBX_DIR, 'props');
    const has = (p: string) => p.endsWith('/T_CastProps_D.png');
    const ok = [{ where: 'Texture t FileName', path: '../../../textures/T_CastProps_D.png' }];
    expect(texturePathErrors(ok, dir, TEXTURES_DIR, has)).toEqual([]);
    expect(texturePathErrors([{ where: 'w', path: '/home/x/art/textures/T_CastProps_D.png' }], dir, TEXTURES_DIR, has).join()).toMatch(/absolute/);
    expect(texturePathErrors([{ where: 'w', path: 'C:\\art\\T_CastProps_D.png' }], dir, TEXTURES_DIR, has).join()).toMatch(/absolute/);
    expect(texturePathErrors([{ where: 'w', path: 'T_CastProps_D.png' }], dir, TEXTURES_DIR, has).join()).toMatch(/does not point into art\/textures/);
    expect(texturePathErrors([{ where: 'w', path: '../../../textures/T_Gone_D.png' }], dir, TEXTURES_DIR, has).join()).toMatch(/does not resolve/);
  });

  it('pairs every FBX with the GLB at the same path, and every GLB with an FBX', () => {
    const f = new Set(fbxs.map((p) => glbPathOf(key(FBX_DIR, p, '.fbx'))));
    const g = new Set(walk(GLB_DIR, '.glb').map((p) => key(GLB_DIR, p, '.glb')));
    expect([...f].filter((k) => !g.has(k)), 'FBX without a GLB').toEqual([]);
    expect([...g].filter((k) => !f.has(k)), 'GLB without an FBX').toEqual([]);
  });

  it('every character FBX carries exactly its GLB takes (names), with the idle A_<Name>_Idle; props carry none', () => {
    const bad: string[] = [];
    let chars = 0;
    for (const f of fbxs) {
      const k = key(FBX_DIR, f, '.fbx');
      const name = f.split(/[\\/]/).pop()!.slice(0, -4);
      const facts = fbxFacts(readFileSync(f));
      const glb = glbAnimations(readFileSync(join(GLB_DIR, glbPathOf(k) + '.glb')));
      let errors: string[];
      if (name.startsWith('SK_')) {
        chars++;
        errors = takeErrors(facts, glb, name);
      } else errors = [...facts.animStacks, ...glb].map((t) => `static mesh with a take ${t}`);
      if (errors.length) bad.push(`${k}: ${errors.join('; ')}`);
    }
    expect(bad).toEqual([]);
    expect(chars).toBeGreaterThan(10);
  });

  it('every FBX carries the same mesh as its GLB: triangles within 2 %, UCX_ hulls exact', () => {
    const bad: string[] = [];
    let compared = 0;
    let hulls = 0;
    for (const f of fbxs) {
      const k = glbPathOf(key(FBX_DIR, f, '.fbx'));
      const glbPath = join(GLB_DIR, k + '.glb');
      try {
        statSync(glbPath);
      } catch {
        continue; // the pairing test reports it
      }
      const a = fbxTriangles(readFileSync(f));
      const b = glbTriangles(readFileSync(glbPath));
      compared++;
      if (b.ucx > 0) hulls++;
      if (b.mesh === 0 || Math.abs(a.mesh - b.mesh) / b.mesh > GEO_TOLERANCE) bad.push(`${k}: ${a.mesh} triangles in the FBX, ${b.mesh} in the GLB`);
      if (a.ucx !== b.ucx) bad.push(`${k}: UCX_ hulls of ${a.ucx} triangles in the FBX, ${b.ucx} in the GLB`);
    }
    expect(bad).toEqual([]);
    expect(compared).toBeGreaterThan(100);
    expect(hulls, 'props with collision hulls compared').toBeGreaterThan(10);
  });

  it('the take check catches a take missing on either side, a stray name and a missing idle', () => {
    const sample = fbxs.find((p) => /SK_Peter\.fbx$/.test(p))!;
    const facts = fbxFacts(readFileSync(sample));
    const glb = glbAnimations(readFileSync(join(GLB_DIR, 'SK_Peter.glb')));
    expect(takeErrors(facts, glb, 'SK_Peter')).toEqual([]);
    expect(takeErrors(facts, [...glb, 'A_Peter_Run'], 'SK_Peter').join()).toMatch(/A_Peter_Run is in the GLB but not the FBX/);
    expect(takeErrors({ ...facts, animStacks: [...facts.animStacks, 'Armature|Action'] }, glb, 'SK_Peter').join()).toMatch(/Armature\|Action is in the FBX but not the GLB.*not named A_Peter_<Take>/);
    const noIdle = facts.animStacks.filter((t) => t !== 'A_Peter_Idle');
    expect(takeErrors({ ...facts, animStacks: noIdle }, noIdle, 'SK_Peter').join()).toMatch(/no idle take A_Peter_Idle/);
  });

  it('the reader catches a broken file (unit scale, axes, a stray node, a .001 suffix)', () => {
    // a real prop with collision, sockets or emit parts, mutated in memory
    const sample = fbxs.find((p) => /SM_.*\.fbx$/.test(p))!;
    const name = sample.split(/[\\/]/).pop()!.slice(0, -4);
    const facts = fbxFacts(readFileSync(sample));
    expect(propErrors(facts, name)).toEqual([]);
    expect(propErrors({ ...facts, unitScaleFactor: 1 }, name).join()).toMatch(/UnitScaleFactor/);
    expect(propErrors({ ...facts, upAxis: [1, 1] }, name).join()).toMatch(/axes/);
    const models = new Map(facts.models);
    models.set('Cube.001', { type: 'Mesh', parent: null });
    models.set(`UCX_${name}_1`, { type: 'Mesh', parent: null });
    models.set('SOCKET_Hinge', { type: 'Null', parent: null });
    const errs = propErrors({ ...facts, models }, name).join('\n');
    expect(errs).toMatch(/Cube\.001 carries a Blender name-collision suffix/);
    expect(errs).toMatch(/not named UCX_/);
    expect(errs).toMatch(/socket SOCKET_Hinge: Null under null/);
    expect(errs).toMatch(/unexpected node Cube\.001/);
  });
});
