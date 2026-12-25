/**
 * P.1's physical staging (the owner's playtest: "the door goes through Leah's mom and the eater
 * when they close it. The game physics should be realistic"): every door that swings in the scene,
 * sampled over its swing, against the bodies near it (src/scenes/flat/doorClear.ts), and the
 * dragged and walking bodies through the door frames they pass. Body footprints are the takes'
 * bone positions (read out of the Blender sources, model frame: +X the model's left, +Z its
 * front, metres) with a radius each, placed at the scene's marks.
 */
import { describe, expect, it } from 'vitest';
import { frameClearance, leafFromMark, leafTip, placeBody, sweepClearance, type BodyCircle } from '../src/scenes/flat/doorClear';
import { readGameData } from '../vite.config';

const data = readGameData();
const p1 = data.scenes.scenes.p1;
const tv = (k: string): number => {
  const v = p1.tuning![k] as number | { value: number };
  return typeof v === 'number' ? v : v.value;
};
const mark = (n: string) => p1.marks![n];
const assets = data.assets.assets as unknown as Record<string, { placeholder?: { size?: number[]; height?: number } }>;
/** A leaf's width: its placeholder box (the kit's slab: SOCKET_Hinge at -width/2). */
const width = (asset: string): number => assets[asset].placeholder!.size![0];
/** FlatScene's FLAT_DOORS signs. */
const leaf = (m: string, asset: string, sign: number) => leafFromMark(mark(m).pos, mark(m).yaw ?? 0, sign, width(asset));
const closetL = leaf('door_closet_l', 'model.flat.closet_door', -1);
const closetR = leaf('door_closet_r', 'model.flat.closet_door_r', 1);
const leahDoor = leaf('door_leah', 'model.flat.door', -1);

/** A_Mother_Kneel (art/build_parents.py), the parts in a closing leaf's reach; her left arm rides the leaf (armReach). */
const MOTHER_KNEEL: BodyCircle[] = [
  { x: 0, z: 0.02, r: 0.16, name: 'pelvis' },
  { x: -0.088, z: 0.403, r: 0.08, name: 'right knee' },
  { x: -0.09, z: 0.4, r: 0.07, name: 'right foot' },
  { x: 0.088, z: -0.06, r: 0.08, name: 'left knee' },
  { x: 0.13, z: 0.146, r: 0.08, name: 'chest left' },
  { x: -0.13, z: 0.146, r: 0.08, name: 'chest right' },
  { x: 0, z: 0.22, r: 0.11, name: 'head' },
  { x: 0.158, z: 0.15, r: 0.06, name: 'left shoulder' },
  { x: -0.158, z: 0.15, r: 0.06, name: 'right shoulder' },
];
/** Standing (A_Mother_Idle / HoldTV, A_Father_Idle / Brace): a torso and the arms' swing. */
const STANDING = (r: number): BodyCircle[] => [
  { x: 0, z: 0, r, name: 'torso' },
  { x: 0.22, z: 0.05, r: 0.07, name: 'left arm' },
  { x: -0.22, z: 0.05, r: 0.07, name: 'right arm' },
];
/** The soul eater at the closet doors (A_SoulEater_DoorPeer, at the end of its reach): its body. */
const EATER_PEER: BodyCircle[] = [
  { x: 0, z: -0.18, r: 0.2, name: 'pelvis' },
  { x: 0, z: 0.09, r: 0.22, name: 'chest' },
  { x: -0.03, z: 0.42, r: 0.12, name: 'head' },
  { x: 0.181, z: 0.214, r: 0.08, name: 'left shoulder' },
  { x: -0.144, z: 0.214, r: 0.08, name: 'right shoulder' },
  { x: -0.36, z: 0.3, r: 0.07, name: 'right hand' },
];
/** Its left middle knuckle in DoorPeer's reach (the point held on the leaf's edge: posePeer, holdOn). */
const EATER_KNUCKLE = { x: 0.023, z: 0.78 };

const yaw = (n: string): number => mark(n).yaw ?? 0;
const body = (n: string, parts: BodyCircle[], scale = 1): BodyCircle[] =>
  placeBody(mark(n).pos[0], mark(n).pos[2], yaw(n), parts.map((p) => ({ ...p, x: p.x * scale, z: p.z * scale, r: p.r * scale })));

describe('P.1 physics: doors never pass through anyone', () => {
  it('the closet cutscene: the left leaf swung shut clears her mother kneeling at it, and her hand can ride its edge', () => {
    const m = body('mother_closet', MOTHER_KNEEL);
    const sweep = sweepClearance(closetL, tv('closetLeftOpen'), tv('closetShutDeg'), m);
    expect(sweep.clearance, `${sweep.body} at ${sweep.deg} deg`).toBeGreaterThan(0.005);
    // the shut right leaf (0 deg) clears her too
    expect(sweepClearance(closetR, 0, 0, m).clearance).toBeGreaterThan(0.005);
    // her left wrist on the edge (just past it) from the open leaf to the shut one: within her arm (upper + forearm ~0.48 m)
    const sh = placeBody(mark('mother_closet').pos[0], mark('mother_closet').pos[2], yaw('mother_closet'), [{ x: 0.158, z: 0.15, r: 0 }])[0];
    for (const deg of [tv('closetLeftOpen'), (tv('closetLeftOpen') + tv('closetShutDeg')) / 2, tv('closetShutDeg')]) {
      const [tx, tz] = leafTip({ ...closetL, width: closetL.width + 0.045 }, deg);
      const reach = Math.hypot(tx - sh.x, tz - sh.z, 0.83 - 0.8);
      expect(reach, `${deg} deg`).toBeLessThan(0.48);
    }
  });

  it('the leaves easing to their crack clear her mother and father at the hold', () => {
    const near = [...body('mother_watch', STANDING(0.2)), ...body('father_guard', STANDING(0.22))];
    expect(sweepClearance(closetL, tv('closetShutDeg'), tv('crackDeg'), near).clearance).toBeGreaterThan(0.05);
    expect(sweepClearance(closetR, 0, tv('crackDegRight'), near).clearance).toBeGreaterThan(0.05);
  });

  it('her bedroom door: the blows jolt it against his back, the burst throws it clear of everyone', () => {
    // his back to the shut door: the hardest blow's jolt reaches him only as he is shoved off it
    const guard = body('father_guard', [{ x: 0, z: -0.02, r: 0.17, name: 'back' }]);
    const shoved = placeBody(mark('father_guard').pos[0], mark('father_guard').pos[2] - tv('knockShove') * 1.5, yaw('father_guard'), [{ x: 0, z: -0.02, r: 0.17, name: 'back' }]);
    expect(sweepClearance(leahDoor, 0, 0, guard).clearance).toBeGreaterThan(0);
    expect(sweepClearance(leahDoor, 0, tv('knockJolt2'), shoved).clearance).toBeGreaterThan(0);
    // burst: the slab swung to burstDeg clears where he is thrown, the thing behind him, her mother and the one behind her
    const fs = mark('father_seized');
    const gap = tv('seizeGap');
    const f = (fs.yaw ?? 0) * (Math.PI / 180);
    const eaterA = placeBody(fs.pos[0] - Math.sin(f) * gap, fs.pos[2] - Math.cos(f) * gap, fs.yaw ?? 0, EATER_PEER);
    const mw = mark('mother_watch');
    const g = (mw.yaw ?? 0) * (Math.PI / 180);
    const eaterB = placeBody(mw.pos[0] - Math.sin(g) * tv('grabBehind'), mw.pos[2] - Math.cos(g) * tv('grabBehind'), mw.yaw ?? 0, EATER_PEER);
    const after = [...body('father_seized', STANDING(0.22)), ...eaterA, ...body('mother_watch', STANDING(0.2)), ...eaterB];
    const end = sweepClearance(leahDoor, tv('burstDeg'), tv('burstDeg'), after);
    expect(end.clearance, end.body).toBeGreaterThan(0.05);
    // and where it ends it leaves the doorway clear for the drag (the slab beyond the hinge jamb)
    const [tx] = leafTip(leahDoor, tv('burstDeg'));
    expect(tx).toBeGreaterThan(mark('door_leah').pos[0] + 0.4);
  });

  it('the climax: the thing gripping the left leaf is never swept by it (open, its withdraw, the fail)', () => {
    const k = tv('peerScale');
    // its root where the knuckle sits on the leaf's edge at peerOpenDeg (posePeer)
    const [ex, ez] = leafTip({ ...closetL, width: closetL.width + tv('peerGripOut') }, tv('peerOpenDeg'));
    const y = (yaw('peer_stand') * Math.PI) / 180;
    const kx = EATER_KNUCKLE.x * k;
    const kz = EATER_KNUCKLE.z * k;
    const rx = ex - (kx * Math.cos(y) + kz * Math.sin(y));
    const rz = ez - (-kx * Math.sin(y) + kz * Math.cos(y));
    const eater = placeBody(rx, rz, yaw('peer_stand'), EATER_PEER.map((p) => ({ ...p, x: p.x * k, z: p.z * k, r: p.r * k })));
    const drift = tv('crackDeg') + (tv('peerOpenDeg') - tv('crackDeg')) * 0.4;
    for (const [from, to] of [[tv('crackDeg'), tv('peerOpenDeg')], [tv('peerOpenDeg'), drift], [tv('peerOpenDeg'), tv('peerFailOpen')]]) {
      const s = sweepClearance(closetL, from, to, eater);
      expect(s.clearance, `${from}->${to}: ${s.body} at ${s.deg}`).toBeGreaterThan(0.02);
    }
    // where it stands at first (mark peer_stand) is clear of the leaf at its crack
    expect(sweepClearance(closetL, tv('crackDeg'), tv('crackDeg'), body('peer_stand', EATER_PEER, k)).clearance).toBeGreaterThan(0.02);
  });
});

describe('P.1 physics: bodies through frames and under the ceiling', () => {
  // Leah's doorway (door_leah: 0.8 m between the jambs at z -4.6) and her parents' (door_parents: along z at x -0.5)
  const dl = mark('door_leah').pos;
  const dp = mark('door_parents').pos;
  const leahJambs: [number, number, number, number] = [dl[0] - 0.4, dl[2], dl[0] + 0.4, dl[2]];
  const parentsJambs: [number, number, number, number] = [dp[0], dp[2] - 0.4, dp[0], dp[2] + 0.4];

  it('the dragged parents and the thing on the hall steps pass through the doorways, never their jambs', () => {
    const fp = p1.paths!.father_dragged.points;
    const mp = p1.paths!.mother_dragged.points;
    const steps = p1.paths!.peer_steps.points;
    expect(frameClearance(fp, 0.24, ...leahJambs)).toBeGreaterThan(0.02);
    expect(frameClearance(fp, 0.24, ...parentsJambs)).toBeGreaterThan(0.0);
    expect(frameClearance(mp, 0.24, ...leahJambs)).toBeGreaterThan(0.02);
    expect(frameClearance(steps, 0.28, ...leahJambs)).toBeGreaterThan(0.02);
  });

  it('the things stand under her room\'s ceiling (2.45 m) at their scales', () => {
    const h = 2.214; // SK_SoulEater's height (art/build_soul_eater.py)
    expect(h * tv('eaterScale')).toBeLessThan(2.45);
    expect(h * tv('peerScale')).toBeLessThan(2.45);
  });

  it('the bust-in: black, then the bang, the static and the scream, then the screens show it done', () => {
    const at = (id: string): number => p1.beats!.hold_still.find((b) => b.id === id)!.t;
    expect(at('knock')).toBeLessThan(at('blackout'));
    expect(at('blackout')).toBeLessThan(at('burst'));
    expect(at('burst')).toBeLessThan(at('static'));
    expect(at('static')).toBeLessThan(at('scream'));
    expect(at('scream')).toBeLessThan(at('screens_back'));
    // tight: the bang within a second of the black, the screens back within ~1.5 s of the bang
    expect(at('burst') - at('blackout')).toBeLessThanOrEqual(1.0);
    expect(at('screens_back') - at('burst')).toBeLessThanOrEqual(1.5);
    // the black holds over the bang, the static and the scream (her own set dark the while)
    const bo = p1.beats!.hold_still.find((b) => b.id === 'blackout')!;
    expect(bo.t + (bo.duration ?? 0)).toBeGreaterThanOrEqual(at('screens_back') - 0.05);
    // no thing rises out of the dark any more: they come through the door
    expect(p1.beats!.hold_still.some((b) => b.id === 'eater_rises' || b.id === 'eater_returns')).toBe(false);
    // the bang, the static: sounds of their own, captioned
    const caps = data.subtitles.captions as unknown as Record<string, unknown>;
    for (const id of ['burst', 'room_blow', 'static_burst']) {
      const snd = p1.sounds![id].sound;
      expect(caps[snd], snd).toBeTruthy();
    }
  });
});
