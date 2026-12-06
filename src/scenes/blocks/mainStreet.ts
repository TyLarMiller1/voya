import type { ViewPortal, ViewZone } from './viewCull';

/**
 * Main Street and Leah's street, by day or night: the city kit's reference block
 * (art/props/build_city_kit.py, assets `model.city.*`). Its placement table is data:
 * src/data/sets.json set `main_street` (one row per SM_ piece: asset, pivot, yaw, scale,
 * flags, a section `tag`; `far_*` rows are the streets past the barriers, see below),
 * laid down with BaseScene.placeSet('main_street', opts). 1.1b (walkToWork) plays in it
 * as is (one batch set per 6 m cell: the set's `cullCell`); 1.2 sees it through Okoye's
 * window (placeSet with MAIN_STREET_TO_SHOP, `within`, no colliders); the title card's key
 * art is its near half of Main (titleStreet.ts); 1.3, 2.2 and the 2.7 chase can re-dress
 * it (add or drop rows, swap barriers). This file keeps the frame, the view zones and the
 * window offset: what code needs about the block.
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
 * The far rows (`far_*` tags; ENG/ART r2: over every barrier the world used to stop 5-15 m
 * on, in a hard edge against the fog): each street runs on past its barrier, both sides
 * built, and ends in a building across it, so every sightline from where Leah can stand
 * closes on the city: her street south of the jersey barriers (z 11.6) on to z 24, closed by
 * a shuttered depot and a house across the end; Main west of the road works (x -14) on to
 * x -44.5; Main east of the jersey barriers (x 42.6) on to x 68.5; the two alleys off her
 * street, a house's back across each, past the hoarding. The end buildings stand at road
 * level (y 0: on the footway's 0.15 a slot of fog would show under them); only the cheap
 * pieces (SM_Tenement_B, the shopfronts) are used past the barriers; footways and road tile
 * on without overlaps (no coplanar slabs).
 *
 * Seams: pieces only meet edge to edge (a facade's foot on a footway's back edge, an alley
 * slab against the footway), and the PS1 vertex snap opens pixel cracks there. The kit
 * closes them in the art, not here: each facade has a dark floor 5 cm under the footway top
 * reaching 10 cm in front of its face, and each slab a dark underlay 5 cm past its edges,
 * so a crack shows dark, never the sky (walkToWorkEdges paints the sky magenta and counts).
 *
 * Unreal: the table is a level layout, exported as DT_SetPlacements (Set main_street: an SM_
 * actor per row, m -> cm, (x, y, z) -> UE (-z, x, y), yaw sign flipped, Cell = its 6 m
 * culling cell; docs/UNREAL_HANDOFF.md "City kit").
 */

/** Footway top. */
export const PY = 0.15;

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
 * p' = p + offset (no turn). The shop's floor is the footway's level. For 1.2's window:
 *   this.placeSet('main_street', { ...MAIN_STREET_TO_SHOP, within, collide: false, ... });
 */
export const MAIN_STREET_TO_SHOP = { offset: [-31, -PY, 57.2] as [number, number, number], rotY: 0 };
