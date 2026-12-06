import * as THREE from 'three';
import type { BaseScene, PlacePropOptions } from '../../core/BaseScene';
import type { ViewPortal, ViewZone } from './viewCull';

/**
 * Main Street and Leah's street, by day or night: the city kit's reference block
 * (art/props/build_city_kit.py, assets `model.city.*`), as a placement table any scene
 * can lay down with placeCityBlock(). 1.1b (walkToWork) plays in it as is; 1.2 sees
 * it through Okoye's window (MAIN_STREET_TO_SHOP); 1.3, 2.2 and the 2.7 chase can
 * re-dress it (add or drop rows, swap barriers).
 *
 * Frame (three.js, metres, +Y up, -Z north): Leah's street runs north-south, road
 * x -3.5..3.5, footways x 3.5..6.5 (east, her door at z 0) and -6.5..-3.5; Main
 * Street runs east-west, road z -50.5..-43.5, footways z -43.5..-40.5 (south) and
 * -53.5..-50.5 (north); the T-junction is at (0, -47). Footway top PY = 0.15, road 0.
 * Okoye's Repair stands on the north footway, pivot (31, PY, -53.5), front facing +Z
 * (south, onto Main Street): its street door is local x 1.35..2.35, world x 32.35..33.35.
 *
 * Clearance: every footway keeps a lane of at least 1.8 m that Leah (radius 0.3) can walk
 * past anything standing in it: street furniture stands on the kerb line (z -43.2 /
 * -50.8, x 3.8 / -3.72), and nothing is parked or planted in front of a deep stoop
 * (SM_Tenement_A's reaches 1.45 m into a 3 m footway, leaving 1.55 m of footway, plus the
 * open kerbside road). The bus shelter stands with its back to the wall (1.55 m in front of
 * it), its waiting citizen inside it. The smoke test (walkToWorkFixes) measures the lanes
 * on the live colliders, the footways' clear width past every stoop and the shelter, and
 * walks every lane against the citizens.
 *
 * Seams: pieces only meet edge to edge (a facade's foot on a footway's back edge, an alley
 * slab against the footway), and the PS1 vertex snap opens pixel cracks there. The kit
 * closes them in the art, not here: each facade has a dark floor 5 cm under the footway top
 * reaching 10 cm in front of its face, and each slab a dark underlay 5 cm past its edges,
 * so a crack shows dark, never the sky (walkToWorkEdges paints the sky magenta and counts).
 *
 * Unreal: the table is a level layout (an SM_ actor per row: m -> cm, (x, y, z) ->
 * UE (-z, x, y), yaw sign flipped; docs/UNREAL_HANDOFF.md "City kit").
 */

/** One row: [kit piece (model.city.<id>), x, y, z, yaw degrees about +Y, placeProp options]. */
export type Place = [id: string, x: number, y: number, z: number, rot: number, opts?: PlacePropOptions];

/** Footway top. */
export const PY = 0.15;

/** Every kit piece the block uses (a scene lists them in its `assets`). */
export const CITY_ASSETS = [
  'model.city.tenement_a', 'model.city.tenement_b', 'model.city.shopfront_pawn', 'model.city.shopfront_laundry', 'model.city.shopfront_shuttered',
  'model.city.corner_store', 'model.city.okoye_repair', 'model.city.pavement_4', 'model.city.pavement_4_drain', 'model.city.kerb_corner',
  'model.city.road_4', 'model.city.road_4_manhole', 'model.city.road_junction', 'model.city.street_lamp', 'model.city.billboard_halcyon',
  'model.city.bus_stop', 'model.city.car_sedan', 'model.city.car_sedan_b', 'model.city.car_covered', 'model.city.fence_chain_link',
  'model.city.barrier_jersey', 'model.city.barrier_crowd', 'model.city.road_works', 'model.city.cone', 'model.city.scaffold_bay',
  'model.city.hoarding', 'model.city.hydrant', 'model.city.trash_can', 'model.city.bin_bags', 'model.city.newsbox',
  'model.city.tree_bare', 'model.city.street_sign_main', 'model.city.decal_hopscotch', 'model.city.decal_puddle_a', 'model.city.decal_puddle_b',
] as const;

/** Puddles: [x, y, z, yaw, half x, half z] (water underfoot) and their decal. */
export const PUDDLES: [number, number, number, number, number, number][] = [
  [1.6, 0, -19.5, 0, 1.2, 0.55],
  [5.3, PY, -17.4, 0, 1.0, 0.45],
  [-1.4, 0, -33.0, 90, 1.2, 0.55],
  [8.6, 0, -45.6, 0, 1.2, 0.55],
  [30.4, 0, -46.0, 10, 1.0, 0.45],
  [5.0, PY, 3.2, 90, 1.0, 0.45],
];
export const PUDDLE_ID = ['decal_puddle_a', 'decal_puddle_b', 'decal_puddle_a', 'decal_puddle_a', 'decal_puddle_b', 'decal_puddle_b'];

/** The block, as a placement table (rows in the frame above). */
export function mainStreetLayout(): Place[] {
  const P: Place[] = [];
  const add = (id: string, x: number, y: number, z: number, rot: number, opts?: PlacePropOptions) => P.push([id, x, y, z, rot, opts]);

  // ---- her street, east side (fronts face west: yaw -90)
  add('tenement_a', 6.5, PY, 14, -90);
  add('tenement_b', 6.5, PY, 7, -90);
  add('tenement_a', 6.5, PY, 0, -90); // Leah's building: she comes down its stoop
  add('corner_store', 6.5, PY, -11, -90); // the stoop she and Peter shared, z -8.2
  add('shopfront_pawn', 6.5, PY, -19, -90);
  add('tenement_b', 6.5, PY, -26, -90);
  add('shopfront_shuttered', 6.5, PY, -36.5, -90);
  // ---- her street, west side (fronts face east: yaw 90)
  add('tenement_b', -6.5, PY, 10, 90);
  add('tenement_a', -6.5, PY, 3, 90);
  add('tenement_b', -6.5, PY, -4, 90);
  add('shopfront_laundry', -6.5, PY, -11, 90);
  add('tenement_a', -6.5, PY, -19, 90);
  add('tenement_b', -6.5, PY, -26, 90);
  add('tenement_a', -6.5, PY, -33, 90);
  // ---- Main Street, south side (fronts face north: yaw 180)
  add('tenement_b', -9.5, PY, -40.5, 180);
  add('tenement_a', -16.5, PY, -40.5, 180);
  add('shopfront_shuttered', -24.5, PY, -40.5, 180);
  add('shopfront_laundry', 10.5, PY, -40.5, 180);
  add('tenement_a', 18.5, PY, -40.5, 180);
  add('tenement_b', 25.5, PY, -40.5, 180);
  add('shopfront_shuttered', 32.5, PY, -40.5, 180);
  add('tenement_a', 40.5, PY, -40.5, 180);
  // ---- Main Street, north side (fronts face south: yaw 0)
  add('tenement_a', -16, PY, -53.5, 0);
  add('tenement_b', -9, PY, -53.5, 0);
  add('tenement_a', 10, PY, -53.5, 0);
  add('tenement_b', 17, PY, -53.5, 0);
  add('shopfront_pawn', 24, PY, -53.5, 0);
  add('okoye_repair', 31, PY, -53.5, 0);
  add('shopfront_laundry', 38, PY, -53.5, 0);
  add('tenement_b', 45, PY, -53.5, 0);
  // the vacant lot under the billboard, and the backs that close it
  add('billboard_halcyon', 0, PY, -58, 0);
  add('tenement_a', -2, PY, -62.5, 0);
  add('tenement_b', 5, PY, -62.5, 0);
  for (const x of [-4, 0, 4]) for (const z of [-55, -58, -61]) add(x === 0 && z === -58 ? 'pavement_4_drain' : 'pavement_4', x, 0, z, 180);
  for (const x of [-4.5, -1.5, 1.5, 4.5]) add('fence_chain_link', x, PY, -53.35, 0);
  add('bin_bags', -3.6, PY, -55.2, 30);
  add('bin_bags', 3.2, PY, -59.6, -70);
  add('decal_puddle_b', 1.2, PY, -56.2, 15);
  add('cone', -0.8, PY, -60.4, 0);
  add('trash_can', 4.6, PY, -56, 0);

  // ---- footways and kerbs
  for (let k = 0; k <= 13; k++) {
    const z = -38.5 + 4 * k;
    add(k % 4 === 2 ? 'pavement_4_drain' : 'pavement_4', 5, 0, z, -90);
    add(k % 5 === 1 ? 'pavement_4_drain' : 'pavement_4', -5, 0, z, 90);
  }
  add('kerb_corner', 5, 0, -42, -90);
  add('kerb_corner', -5, 0, -42, 180);
  for (let k = 0; k <= 9; k++) add(k % 3 === 1 ? 'pavement_4_drain' : 'pavement_4', 8.5 + 4 * k, 0, -42, 180);
  for (let k = 0; k <= 3; k++) add('pavement_4', -8.5 - 4 * k, 0, -42, 180);
  for (let k = 0; k <= 16; k++) add(k % 4 === 3 ? 'pavement_4_drain' : 'pavement_4', -18 + 4 * k, 0, -52, 0);
  // the alleys: slabs behind their fences
  add('pavement_4', 8.5, 0, -5.5, 180);
  add('pavement_4', 8.5, 0, -30.75, 180, { scale: [1, 1, 3.5 / 3] }); // this alley is 3.5 m wide: wall to wall

  // ---- roads
  for (let k = 0; k <= 14; k++) add(k === 4 || k === 11 ? 'road_4_manhole' : 'road_4', 0, 0, -41.5 + 4 * k, 90);
  add('road_junction', 0, 0, -47, 0);
  for (let k = 0; k <= 10; k++) add(k === 6 ? 'road_4_manhole' : 'road_4', 5.5 + 4 * k, 0, -47, 0);
  for (let k = 0; k <= 4; k++) add('road_4', -5.5 - 4 * k, 0, -47, 0);

  // ---- barriers (the route's walls, all of them the street's own)
  // south of her door: the road closed with jersey barriers, a hoarding and a scaffold over the east footway
  for (const x of [-2.75, -0.9, 0.95, 2.8]) add('barrier_jersey', x, 0, 11.6, x < 0 ? 4 : -3);
  add('hoarding', 5.05, PY, 11.6, 0);
  add('scaffold_bay', 5.0, PY, 13.4, 0);
  add('fence_chain_link', -5.0, PY, 11.6, 0);
  add('cone', 3.3, 0, 10.8, 0);
  add('cone', -3.2, 0, 10.9, 0);
  // the alleys
  add('fence_chain_link', 6.75, PY, -5.5, 90);
  add('hoarding', 10.4, PY, -5.5, 90);
  add('trash_can', 8.0, PY, -4.6, 0);
  add('bin_bags', 9.0, PY, -6.4, 110);
  add('fence_chain_link', 6.75, PY, -30.75, 90, { scale: [3.5 / 3, 1, 1] }); // one panel, stretched wall to wall
  add('hoarding', 10.4, PY, -30.75, 90);
  // Main, west: crowd barriers across the road, road works behind, the footways closed
  for (const z of [-49.35, -47.05, -44.75]) add('barrier_crowd', -14, 0, z, 90);
  add('road_works', -17.6, 0, -47, 90);
  add('cone', -15.2, 0, -49.6, 0);
  add('cone', -15.4, 0, -44.3, 0);
  add('hoarding', -14, PY, -42.1, 90);
  add('fence_chain_link', -14, PY, -51.95, 90);
  // Main, east past Okoye's: jersey barriers, a scaffold and hoarding, a fence
  for (const z of [-49.6, -47.75, -45.9, -44.2]) add('barrier_jersey', 42.6, 0, z, 90);
  add('hoarding', 42.6, PY, -42.05, 90);
  add('scaffold_bay', 44.2, PY, -42.0, 90);
  add('fence_chain_link', 42.6, PY, -51.95, 90);

  // ---- street furniture
  for (const z of [8, -6, -20, -34]) add('street_lamp', 3.8, PY, z, -90);
  for (const z of [1, -13, -27]) add('street_lamp', -3.72, PY, z, 90);
  for (const x of [-10, 9, 23, 37]) add('street_lamp', x, PY, -43.2, 180);
  for (const x of [-12, 16, 27.6]) add('street_lamp', x, PY, -50.8, 0);
  add('street_sign_main', 3.85, PY, -43.2, -90);
  add('bus_stop', 12, PY, -52.7, 0); // back to the wall (roof 0.05 off it): 1.55 m of footway in front
  add('newsbox', 9.2, PY, -52.9, 0);
  add('trash_can', 3.95, PY, -14.6, 0);
  add('hydrant', 3.9, PY, -21.2, 0);
  add('tree_bare', 3.95, PY, -28.6, 0);
  add('tree_bare', -3.95, PY, 10.2, 40);
  // (south footway: kept off the Tenement A stoop at x 17.6-19.5; FEEL r1 #2: with the sedan
  // beside it the lane past the stoop was 1.39 m and a walker closed it)
  add('tree_bare', 11.5, PY, -43.1, 0); // (out of Okoye's window view in 1.2)
  add('bin_bags', -5.9, PY, -13.5, 20);
  add('bin_bags', 36.3, PY, -50.95, -10);
  add('trash_can', 29.2, PY, -50.85, 0);
  // scaffold over the north footway (three bays: she walks under them)
  for (const x of [21.4, 24.0, 26.6]) add('scaffold_bay', x, PY, -52.85, 0);
  // cars parked at the kerbs, nose to tail with gaps; one under its cover for years
  add('car_sedan', 2.45, 0, 4.5, 90);
  add('car_sedan_b', 2.45, 0, -16, 90);
  add('car_sedan', 2.45, 0, -29.5, -90);
  add('car_covered', -2.45, 0, -5, 90);
  add('car_sedan_b', -2.45, 0, -24, -90);
  add('car_sedan', 14.6, 0, -44.45, 180); // by the tree, opposite the bus stop: clear of every stoop
  add('car_covered', -9.5, 0, -44.45, 0);
  add('car_sedan_b', 24, 0, -49.55, 0);
  add('car_sedan', 38.5, 0, -49.55, 180);
  // the hopscotch grid (chalk, half rained off) and puddles
  add('decal_hopscotch', 5.0, PY, -25.0, 0, { collide: false });
  for (const [x, y, z, rot] of PUDDLES) add(PUDDLE_ID[PUDDLES.findIndex((p) => p[0] === x && p[2] === z)], x, y, z, rot, { collide: false });
  farRows(add);
  return P;
}

/**
 * The streets past the barriers (ENG/ART r2: over every barrier the world used to stop 5-15 m
 * on, in a hard edge against the fog). Each street runs on, both sides built, and ends in a
 * building across it, so every sightline from where Leah can stand closes on the city:
 *   - her street south of the jersey barriers (z 11.6): on to z 24, closed by a shuttered
 *     depot and a house across the end (12.4 m from the barrier, the fog barely on it);
 *   - Main west of the road works (x -14): on to x -44.5 (30 m, the fog ~65 % on its end);
 *   - Main east of the jersey barriers (x 42.6): on to x 68.5 (26 m, ~50 %);
 *   - the two alleys off her street: a house's back across each, past the hoarding.
 * The far ends are a shutter on the road and a house beside it (a yard, a depot: the road
 * goes no further), standing at road level (y 0: on the footway's 0.15 a slot of fog would
 * show under them), dressed with what the closed street collects. No stoops or recesses
 * past the barriers matter (nobody reaches them); the cheap pieces (SM_Tenement_B, the
 * shopfronts, ~0.8-0.9k triangles) are used, never SM_Tenement_A (2.3k). Footways and road
 * tile on without overlaps (no coplanar slabs: no z-fighting at a distance); where a run
 * meets an end building it carries on under the building's front, out of sight.
 */
function farRows(add: (id: string, x: number, y: number, z: number, rot: number, opts?: PlacePropOptions) => void): void {
  // ---- her street, south: z 13 .. 24
  add('tenement_b', 6.5, PY, 21, -90);
  add('shopfront_pawn', -6.5, PY, 17, 90);
  add('tenement_b', -6.5, PY, 24, 90);
  add('shopfront_shuttered', -2.5, 0, 24, 180); // the end: a depot's shutter across the road (on the road: y 0)
  add('tenement_b', 4.5, 0, 24, 180);
  for (let k = 14; k <= 16; k++) {
    const z = -38.5 + 4 * k;
    add(k === 15 ? 'pavement_4_drain' : 'pavement_4', 5, 0, z, -90);
    add('pavement_4', -5, 0, z, 90);
  }
  for (let k = 15; k <= 16; k++) add('road_4', 0, 0, -41.5 + 4 * k, 90);
  add('car_covered', -2.45, 0, 18.6, -90);
  add('street_lamp', 3.8, PY, 21.5, -90);
  add('street_lamp', -3.72, PY, 15.5, 90);
  add('bin_bags', -5.7, PY, 22.9, 15);
  add('bin_bags', 1.6, PY, 23.0, -40);
  add('cone', -0.6, 0, 22.4, 0);

  // ---- the alleys off her street: the back of the next street's houses closes each one
  // (over the hoarding the gap between the side walls used to open on the fog)
  add('tenement_b', 14.5, PY, -5.5, -90);
  add('tenement_b', 14.5, PY, -30.75, -90);
  // and the alley floor runs on behind the hoarding to it (the hoarding is narrower than the alley)
  add('pavement_4', 12.5, 0, -5.5, 180);
  add('pavement_4', 12.5, 0, -30.75, 180, { scale: [1, 1, 3.5 / 3] });

  // ---- Main, west: x -20 .. -44.5
  add('shopfront_shuttered', -24, PY, -53.5, 0);
  add('tenement_b', -31, PY, -53.5, 0);
  add('shopfront_pawn', -38, PY, -53.5, 0);
  add('tenement_b', -45, PY, -53.5, 0);
  add('tenement_b', -31.5, PY, -40.5, 180);
  add('shopfront_laundry', -38.5, PY, -40.5, 180);
  add('tenement_b', -45.5, PY, -40.5, 180);
  add('shopfront_shuttered', -44.5, 0, -49.5, 90); // the end, across the road
  add('tenement_b', -44.5, 0, -42.5, 90);
  for (let k = 4; k <= 9; k++) add(k === 6 ? 'pavement_4_drain' : 'pavement_4', -8.5 - 4 * k, 0, -42, 180);
  for (let x = -22; x >= -46; x -= 4) add(x === -34 ? 'pavement_4_drain' : 'pavement_4', x, 0, -52, 0);
  for (let k = 5; k <= 10; k++) add(k === 8 ? 'road_4_manhole' : 'road_4', -5.5 - 4 * k, 0, -47, 0);
  add('street_lamp', -26, PY, -43.2, 180);
  add('street_lamp', -38, PY, -50.8, 0);
  add('car_sedan_b', -27.5, 0, -49.55, 0);
  add('car_covered', -36.5, 0, -44.45, 180);
  add('bin_bags', -42.6, PY, -52.6, 60);
  add('trash_can', -41.2, PY, -41.4, 0);

  // ---- Main, east: x 44.5 .. 68.5
  add('shopfront_shuttered', 52, PY, -53.5, 0);
  add('tenement_b', 59, PY, -53.5, 0);
  add('shopfront_pawn', 66, PY, -53.5, 0);
  add('tenement_b', 47.5, PY, -40.5, 180);
  add('shopfront_laundry', 54.5, PY, -40.5, 180);
  add('tenement_b', 61.5, PY, -40.5, 180);
  add('shopfront_shuttered', 68.5, PY, -40.5, 180);
  add('tenement_b', 68.5, 0, -50.5, -90); // the end, across the road
  add('shopfront_shuttered', 68.5, 0, -43.5, -90);
  for (let k = 10; k <= 15; k++) add(k === 12 ? 'pavement_4_drain' : 'pavement_4', 8.5 + 4 * k, 0, -42, 180);
  for (let x = 50; x <= 70; x += 4) add(x === 58 ? 'pavement_4_drain' : 'pavement_4', x, 0, -52, 0);
  for (let k = 11; k <= 16; k++) add(k === 13 ? 'road_4_manhole' : 'road_4', 5.5 + 4 * k, 0, -47, 0);
  add('street_lamp', 51, PY, -43.2, 180);
  add('street_lamp', 62, PY, -50.8, 0);
  add('car_sedan', 49.5, 0, -44.45, 180);
  add('car_sedan_b', 57, 0, -49.55, 0);
  add('cone', 47.2, 0, -46.2, 0);
  add('bin_bags', 66.4, PY, -41.3, -20);
  add('trash_can', 63.6, PY, -52.7, 0);
}


/**
 * The block's view zones for ViewCuller (viewCull.ts): her street (with its two alleys, to the
 * backs across their ends, and on south to the depot across its end) and Main Street (from end
 * building to end building, with the vacant lot behind the chain-link north of the junction)
 * see each other only through the junction's mouth, z -40.5, between the corner fronts
 * x -6.5..6.5. A batch drawn from a zone must touch one of its rects: a piece only seen down
 * an alley needs the alley in the zone.
 */
export const MAIN_STREET_ZONES: ViewZone[] = [
  {
    id: 'street',
    rects: [
      { minX: -6.5, maxX: 6.5, minZ: -40.5, maxZ: 24 },
      // the two alleys off her east side, to the backs that close them
      { minX: 6.5, maxX: 14.5, minZ: -7, maxZ: -4 },
      { minX: 6.5, maxX: 14.5, minZ: -32.5, maxZ: -29 },
    ],
  },
  { id: 'main', rects: [{ minX: -44.5, maxX: 68.5, minZ: -53.5, maxZ: -40.5 }, { minX: -6.5, maxX: 6.5, minZ: -75, maxZ: -53.5 }] },
];
export const MAIN_STREET_PORTALS: ViewPortal[] = [{ a: 'street', b: 'main', z: -40.5, x1: -6.5, x2: 6.5 }];

/**
 * Okoye's Repair interior frame (scene 1_2: shop x -3..3, z -3.5..3.5, floor y 0, the
 * storefront's outer face on z 3.7, the street door x 1.35..2.35) from this block's frame:
 * p' = p + offset (no turn). The shop's floor is the footway's level.
 */
export const MAIN_STREET_TO_SHOP = { offset: [-31, -PY, 57.2] as [number, number, number], rotY: 0 };

export interface CityBlockOptions {
  /** Added after the turn (metres, the target frame). */
  offset?: [number, number, number];
  /** Turn of the whole block about the origin, degrees (as placeProp rotY). */
  rotY?: number;
  /** Kit pieces to leave out (e.g. ['okoye_repair'] seen from inside the shop). */
  skip?: readonly string[];
  /** Only rows whose pivot falls in this XZ box (target frame): what a window can see. */
  within?: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Colliders (default true; false for a view through a window). */
  collide?: boolean;
  /** Material for Okoye's lightbox (emit_sign); absent = not drawn. */
  signMaterial?: THREE.MeshLambertMaterial;
}

/**
 * Lay the block (or a part of it) into a scene with placeProp, in the scene's frame.
 * Call the scene's flushProps() afterwards (or let enter() do it). For 1.2's window:
 *   placeCityBlock(this, mainStreetLayout(), { ...MAIN_STREET_TO_SHOP, skip: ['okoye_repair'],
 *     within: { minX: -16, maxX: 16, minZ: 3.6, maxZ: 26 }, collide: false });
 * Returns the number of rows placed.
 */
export function placeCityBlock(scene: BaseScene, places: readonly Place[], o: CityBlockOptions = {}): number {
  const [ox, oy, oz] = o.offset ?? [0, 0, 0];
  const turn = o.rotY ?? 0;
  const r = THREE.MathUtils.degToRad(turn);
  const c = Math.cos(r);
  const s = Math.sin(r);
  let n = 0;
  for (const [id, x, y, z, rot, opts] of places) {
    if (o.skip?.includes(id)) continue;
    const wx = x * c + z * s + ox;
    const wz = -x * s + z * c + oz;
    const w = o.within;
    if (w && (wx < w.minX || wx > w.maxX || wz < w.minZ || wz > w.maxZ)) continue;
    scene.placeProp(`model.city.${id}`, [wx, y + oy, wz], {
      ...opts,
      rotY: rot + turn,
      ...(o.collide === false ? { collide: false } : {}),
      ...(id === 'okoye_repair' && o.signMaterial ? { emitMaterial: o.signMaterial } : {}),
    });
    n++;
  }
  return n;
}
