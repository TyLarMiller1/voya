"""
curfew_route: the set of scene 1.3 (Curfew Walk) and of the Act 2 chase (2.7), written into
src/data/sets.json (set `curfew_route`) by this script. The rows are data; this script only
lays them out (tiling the footways and roads, fitting facades to a frontage) so they stay
consistent. Run it after editing, then `npm run export:unreal`:

    python3 art/sets/curfew_route.py

Frame: the world frame of the city kit's reference block (sets.json `main_street`, see
src/scenes/blocks/mainStreet.ts): metres, +Y up, -Z north, footway top 0.15, road 0. The
curfew route is the long way round one city block from Okoye's Repair to Leah's door, because
Main Street's junction with her street is closed at curfew (a Halcyon checkpoint across Main
at x 19.5, crowd barriers and a road-works trailer):

  1. Main Street (east-west, road z -50.5..-43.5): Okoye's step (x 32.85), east along the south
     footway, under the SCAFFOLDING at the corner (the first chase landmark), to
  2. Harlow Street (north-south, road x 47.5..54.5, z -43.5..21): south, the scaffold run down
     its west footway, the ALLEY on its east side (x 57.5..66, z -17..-13) where the still figure
     stands facing the wall, to
  3. Cutler Street (east-west, road z 21..28): west, past the BURNED-OUT BUS against the north
     kerb (x 30) and the vacant lot behind the CHAIN-LINK FENCE on the south side (x 8..23), to
  4. her street (north-south, road x -3.5..3.5): north through the site gate in the hoarding
     at the jersey barriers (z 11.6) and under the scaffold bay, to her stoop (x 6.5, z 0).

Rows copied from `main_street` keep their place (her street north of Cutler, Main Street from
the checkpoint east); new rows extend the block east and south. The three landmarks are named
rows (`scaffold_*`, `bus_burned`, `lot_fence_*`) so the chase can re-dress them (collapse the
scaffold across Harlow, barricade the bus, open the fence) by filter + extra rows.

Cull zones (ViewCuller): main, harlow (+ its alley), cutler (+ the lot), her street; portals at
the three mouths (z = -40.5 Harlow/Main, z = 18 Harlow/Cutler and her street/Cutler).
"""

import json
import math
import os
import random
import re
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'props'))
import city_fronts as cf  # noqa: E402  (pure data: widths, windows, lit signs of the named fronts)

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SETS = os.path.join(ROOT, 'src', 'data', 'sets.json')
PY = 0.15
C = 'model.city.'
rows = []


def r(asset, pos, rotY=0, tag=None, **kw):
    row = {'asset': C + asset, 'pos': [round(v, 4) for v in pos]}
    if rotY:
        row['rotY'] = rotY
    for k in ('scale', 'collide', 'soft', 'surface', 'emit', 'water', 'mirrorY', 'variant', 'name'):
        if k in kw and kw[k] is not None:
            row[k] = kw[k]
    if tag:
        row['tag'] = tag
    rows.append(row)
    return row


# ---------------------------------------------------------------- copied rows (main_street)

with open(SETS) as f:
    sets_text = f.read()
data = json.loads(sets_text)
main = data['sets']['main_street']['placements']


def keep_main(p):
    """main_street rows the curfew route shares: all of 1.1b's block but its far west and far south, Main's east end reopened."""
    x, _, z = p['pos']
    a = p['asset'][len(C):]
    tag = p.get('tag', '')
    if tag in ('far_main_west', 'far_street_south'):
        return False
    if x < -12.5:
        return False  # Main west of the junction: past the fog from anywhere she can stand
    if tag == 'lot' and z < -62:
        return False  # the lot's back row north of Main: behind Main's north fronts from every street east of the checkpoint
    if a == 'hoarding' and abs(z - 11.6) < 0.1:
        return False  # her street's site gate: open at night (below)
    if z <= -38:
        # the east end: 1.1b's barriers at x 42.6 stay across the road and the north footway; the
        # south footway's hoarding and scaffold go (Harlow opens there)
        if tag == 'barriers' and x > 40 and a not in ('barrier_jersey', 'fence_chain_link'):
            return False
        if tag == 'far_main_east':
            if z > -47 and a not in ('pavement_4', 'pavement_4_drain') and not (x > 66 and a == 'shopfront_shuttered' and p.get('rotY') == -90):
                return False  # its south side (fronts, the lamp, the car, the cone, the bags) where Harlow opens;
                # the shuttered shop across the road's end stays: past the barriers at x 59 the street ends at it
            if a == 'cone':
                return False
        if a in ('pavement_4', 'pavement_4_drain') and -44 < z < -40 and 43 < x < 58:
            return False  # the south footway where Harlow's mouth and corners go
        if a in ('road_4', 'road_4_manhole') and 47 < x < 56:
            return False  # Harlow's junction
    return True


# Into the fog from anywhere she can stand: 1.3's fog (scenes.json 1_3 environment) is linear from
# 7 to 32 m against a night sky of the same colour, so past FOG_GONE m (60 %) a far front is a
# faint shape at the end of a street. A copied row whose nearest edge is farther than that from
# every footway and road she can reach goes (Main's two houses west of her street's junction, seen
# only from the checkpoint, and the small things past them): the street there ends in fog, and the
# scene graph stays under 100k triangles. WALK: x0, x1, z0, z1 of the streets she can reach, the
# cull zones' `stand` rects below (Main east of the checkpoint at x 19.5, Harlow and its alley up to its fence,
# Cutler between its ends, her street south of the checkpoint at z -12.6).
WALK = [(19.5, 58.0, -53.5, -40.5), (44.5, 57.5, -40.5, 18.0), (57.5, 60.9, -17.0, -13.0),
        (-19.5, 62.0, 18.0, 31.0), (-6.5, 6.5, -12.6, 18.0), (6.5, 14.5, -7.0, -4.0)]
FOG_GONE = 22.0
BIG = ('tenement_a', 'tenement_b', 'shopfront_pawn', 'shopfront_laundry', 'shopfront_shuttered',
       'corner_store', 'billboard_halcyon', 'okoye_repair') + tuple(cf.WIDTH)


def walk_dist(x, z):
    best = 1e9
    for x0, x1, z0, z1 in WALK:
        best = min(best, math.hypot(max(x0 - x, 0.0, x - x1), max(z0 - z, 0.0, z - z1)))
    return best


def in_fog_range(p):
    x, _, z = p['pos']
    reach = 4.5 if p['asset'][len(C):] in BIG else 1.5
    return walk_dist(x, z) - reach <= FOG_GONE


copied = [dict(p) for p in main if keep_main(p) and in_fog_range(p)]
for p in copied:
    rows.append(p)

# ---------------------------------------------------------------- helpers

rng = random.Random(1303)


def footway_ns(x, z0, z1, side, tag, drain_every=3):
    """Footway tiles along a north-south kerb: `side` +1 east footway (kerb west, rot -90), -1 west (rot 90)."""
    rot = -90 if side > 0 else 90
    n = int((z1 - z0) // 4)
    z = z0
    for i in range(n):
        r('pavement_4_drain' if i % drain_every == drain_every - 1 else 'pavement_4', (x, 0, z + 2), rot, tag)
        z += 4
    rest = z1 - z
    if rest > 0.05:
        r('pavement_4', (x, 0, z + rest / 2), rot, tag, scale=[round(rest / 4, 4), 1, 1])


def footway_ew(z, x0, x1, side, tag, drain_every=3):
    """Footway tiles along an east-west kerb: `side` +1 south footway (kerb north, rot 180), -1 north (rot 0)."""
    rot = 180 if side > 0 else 0
    n = int((x1 - x0) // 4)
    x = x0
    for i in range(n):
        r('pavement_4_drain' if i % drain_every == 1 else 'pavement_4', (x + 2, 0, z), rot, tag)
        x += 4
    rest = x1 - x
    if rest > 0.05:
        r('pavement_4', (x + rest / 2, 0, z), rot, tag, scale=[round(rest / 4, 4), 1, 1])


def road_ns(x, z0, z1, tag, manhole=None):
    n = int((z1 - z0) // 4)
    z = z0
    for i in range(n):
        r('road_4_manhole' if manhole is not None and i == manhole else 'road_4', (x, 0, z + 2), 90, tag)
        z += 4
    rest = z1 - z
    if rest > 0.05:
        r('road_4', (x, 0, z + rest / 2), 90, tag, scale=[round(rest / 4, 4), 1, 1])


def road_ew(z, x0, x1, tag, manhole=None):
    n = int((x1 - x0) // 4)
    x = x0
    for i in range(n):
        r('road_4_manhole' if manhole is not None and i == manhole else 'road_4', (x + 2, 0, z), 0, tag)
        x += 4
    rest = x1 - x
    if rest > 0.05:
        r('road_4', (x + rest / 2, 0, z), 0, tag, scale=[round(rest / 4, 4), 1, 1])


WIDTH = {'tenement_a': 8, 'tenement_b': 6, 'shopfront_pawn': 8, 'shopfront_laundry': 8, 'shopfront_shuttered': 8, 'corner_store': 8}
WIDTH.update(cf.WIDTH)   # the named businesses and the later tenements (art/props/city_fronts.py)


def frontage(line, a0, a1, axis, rot, seq, tag, y=PY):
    """Facades along a building line from a0 to a1 (a0 < a1) on `axis` ('x' or 'z'); the last is stretched to fit (0.8..1.3)."""
    a = a0
    out = []
    for i, name in enumerate(seq):
        w = WIDTH[name]
        left = a1 - a
        if left <= 0.01:
            break
        last = i == len(seq) - 1 or left < w + 0.8 * 6
        sx = 1.0
        if last:
            sx = left / w
            w = left
        c = a + w / 2
        pos = (line, y, c) if axis == 'z' else (c, y, line)
        out.append(r(name, pos, rot, tag, scale=[round(sx, 4), 1, 1] if abs(sx - 1) > 1e-3 else None))
        a += w
        if last:
            break
    assert abs(a - a1) < 0.02, (tag, a, a1)
    for o in out:
        assert 'scale' not in o or 0.79 < o['scale'][0] < 1.31, (tag, o)
    return out


# ---------------------------------------------------------------- 1. Main Street at curfew

# the checkpoint west of Okoye's: Main closed at curfew, the way home the short way barred
for i, z in enumerate((-49.35, -47.05, -44.75)):
    r('barrier_crowd', (19.5, 0, z), 90, 'checkpoint', name=f'checkpoint_barrier_{i}')
r('road_works', (16.0, 0, -47.0), 90, 'checkpoint', name='checkpoint_works')
r('hoarding', (19.5, PY, -42.05), 90, 'checkpoint', name='checkpoint_south')
r('fence_chain_link', (19.5, PY, -51.95), 90, 'checkpoint', name='checkpoint_north')
r('cone', (20.6, 0, -49.8), 0, 'checkpoint')
r('cone', (20.7, 0, -44.2), 0, 'checkpoint')
r('cone', (21.4, 0, -47.6), 0, 'checkpoint')

# her street closed north of the corner store: the same checkpoint's other side
for i, x in enumerate((-2.3, 0.0, 2.3)):
    r('barrier_crowd', (x, 0, -12.6), 0, 'checkpoint', name=f'checkpoint_street_{i}')
r('hoarding', (5.05, PY, -12.6), 0, 'checkpoint', name='checkpoint_street_east')
r('fence_chain_link', (-5.0, PY, -12.6), 0, 'checkpoint', name='checkpoint_street_west')
r('cone', (1.3, 0, -11.7), 0, 'checkpoint')
r('cone', (-1.9, 0, -11.6), 0, 'checkpoint')

# the corner with Harlow: the south footway on to the kerb corner, the junction
footway_ew(-42, 42.5, 44.5, +1, 'main_corner')
r('kerb_corner', (46, 0, -42), 180, 'main_corner')
r('kerb_corner', (56, 0, -42), -90, 'main_corner')
r('road_junction', (51, 0, -47), 0, 'main_corner')
r('road_4', (55.0, 0, -47), 0, 'main_corner', scale=[0.25, 1, 1])
r('pavement_4', (58.0, 0, -42), 180, 'main_corner', scale=[0.25, 1, 1])

# Main closed east of Harlow too (FEEL p4r2 #1: the road ran on into the fog past the last front
# and she walked off its end): the checkpoint's twin across Main at x 59, facing west, the
# street beyond it running on into the fog behind the barriers
r('hoarding', (60.2, 0, -45.9), -90, 'main_east_closed', name='main_east_hoarding')
for i, z in enumerate((-49.35, -47.05, -44.75)):
    r('barrier_crowd', (59.0, 0, z), -90, 'main_east_closed', name=f'main_east_barrier_{i}')
r('fence_chain_link', (59.0, PY, -42.0), -90, 'main_east_closed', name='main_east_south')
r('fence_chain_link', (59.0, PY, -51.95), -90, 'main_east_closed', name='main_east_north')
r('cone', (58.1, 0, -48.2), 0, 'main_east_closed')
r('cone', (58.3, 0, -45.6), 0, 'main_east_closed')

# ---------------------------------------------------------------- 2. Harlow Street

HX = 51.0
road_ns(HX, -43.5, 21.0, 'harlow', manhole=7)
footway_ns(HX - 5, -40.5, 18.0, -1, 'harlow')
# east footway: broken by the alley's mouth (z -17..-13)
footway_ns(HX + 5, -40.5, -17.0, +1, 'harlow')
footway_ns(HX + 5, -13.0, 18.0, +1, 'harlow')
r('pavement_4', (HX + 5, 0, -15.0), -90, 'harlow')  # across the alley's mouth
# the alley: a slab of footway back to the wall that closes it
r('pavement_4', (59.5, 0, -15.0), 180, 'harlow_alley', scale=[1, 1, 1.3333])
r('pavement_4', (63.5, 0, -15.0), 180, 'harlow_alley', scale=[1, 1, 1.3333])
r('pavement_4', (66.0, 0, -15.0), 180, 'harlow_alley', scale=[0.25, 1, 1.3333])
r('tenement_b', (66.5, PY, -15.0), -90, 'harlow_alley', name='alley_back')
r('bin_bags', (59.55, PY, -16.35), 20, 'harlow_alley')
r('trash_can', (62.2, PY, -16.4), 0, 'harlow_alley')
# (the second bag pile deep in the alley went for the barriers' triangles: 1.3's graph sits at the 100k cap)
r('decal_puddle_b', (61.4, PY, -14.6), 75, 'harlow_alley', collide=False, water=[1, 0.45])
# a site fence across the alley 3.5 m in, two panels lapped at a post: the figure stands two metres
# beyond it under its bulb, seen through the chain-link, never reached (FEEL p4r3 #2: she walked up to its back)
r('fence_chain_link', (61.0, PY, -15.5), 90, 'harlow_alley', name='alley_fence_0')
r('fence_chain_link', (60.92, PY, -12.6), 90, 'harlow_alley', name='alley_fence_1')
# the site's jersey barriers along the fence's foot (knee high: the figure stays in view over them),
# so she stops a metre short of the wire and the chain-link never fills the view in giant checks
# (FEEL p4r5 #7: pressed to the fence its alpha-tested mesh magnified to 30-pixel squares)
r('barrier_jersey', (60.4, PY, -16.0), 90, 'harlow_alley', name='alley_barrier_0')
r('barrier_jersey', (60.4, PY, -14.0), 90, 'harlow_alley', name='alley_barrier_1')

# west side: the corner tenement's side wall (Main's row), then fronts to Cutler's corner
# Harlow is the market street: the video shop and the cobbler under the scaffold's west side, the
# butcher, the old covered market (its arch the street's landmark) and the greengrocer on the east;
# every business here is the only one of its kind on the route (tests/cityFronts.test.ts)
frontage(HX - 6.5, -31.5, 18.0, 'z', 90, ['tenement_b2', 'shopfront_video', 'tenement_d', 'tenement_e', 'tenement_b', 'shopfront_shoes', 'tenement_b'], 'harlow_west')
# east side: the corner block on Main, fronts to the alley, past it to Cutler
frontage(HX + 6.5, -40.5, -17.0, 'z', -90, ['shopfront_butcher', 'tenement_d', 'tenement_e', 'tenement_b'], 'harlow_east')
frontage(HX + 6.5, -13.0, 18.0, 'z', -90, ['shopfront_market', 'tenement_c', 'shopfront_greengrocer', 'tenement_b2'], 'harlow_east')

# THE SCAFFOLDING: a run of bays down the west footway from the corner, a tunnel she walks
# through (posts and boards; the street side netted at the top lift). Chase: it collapses
# across Harlow.
for i, z in enumerate((-41.9, -39.3, -36.7, -34.1, -31.5, -28.9)):
    r('scaffold_bay', (HX - 6.5 + 0.7, PY, z), 90, 'scaffold', name=f'scaffold_{i}')
r('hoarding', (HX - 6.5 + 0.08, PY, -26.4), 180, 'scaffold', collide=True)
r('cone', (HX - 3.75, 0, -27.4), 0, 'scaffold')
# the bags sit against the shopfront past the hoarding's brace, off the footway's line: the scaffold's
# south mouth keeps >= 1.0 m clear between the brace and the kerb (the route, and the 2.7 chase, run it)
r('bin_bags', (HX - 6.3, PY, -23.7), 75, 'scaffold')

# furniture: lamps alternate sides, cars parked, the stuff of a street
for z, side in ((-33.0, +1), (-20.0, -1), (-6.0, +1), (8.0, -1)):
    if side > 0:
        r('street_lamp', (HX + 3.8, PY, z), -90, 'harlow', emit='lamp', name=f'lamp_harlow_{int(abs(z))}')
    else:
        r('street_lamp', (HX - 3.72, PY, z), 90, 'harlow', emit='lamp', name=f'lamp_harlow_{int(abs(z))}w')
r('car_sedan_b', (HX + 2.45, 0, -27.0), 90, 'harlow')
r('car_covered', (HX - 2.45, 0, -12.0), -90, 'harlow')
r('car_sedan', (HX + 2.45, 0, 2.0), 90, 'harlow')
r('car_sedan_b', (HX - 2.45, 0, 11.5), -90, 'harlow')
r('trash_can', (HX - 3.95, PY, -16.8), 0, 'harlow')
r('hydrant', (HX + 3.9, PY, -8.0), 0, 'harlow')
r('newsbox', (HX - 3.9, PY, -2.5), 90, 'harlow')
r('tree_bare', (HX + 3.95, PY, 6.5), 110, 'harlow')
r('bin_bags', (HX + 5.9, PY, -21.5), -15, 'harlow')
r('bin_bags', (HX - 5.8, PY, 4.0), 40, 'harlow')
r('decal_puddle_a', (HX - 1.6, 0, -18.5), 0, 'harlow', collide=False, water=[1.2, 0.55])
r('decal_puddle_b', (HX - 5.2, PY, -9.4), 90, 'harlow', collide=False, water=[1, 0.45])
r('decal_puddle_a', (HX + 1.2, 0, 9.0), 90, 'harlow', collide=False, water=[1.2, 0.55])

# ---------------------------------------------------------------- 3. Cutler Street

CZ = 24.5
r('road_junction', (HX, 0, CZ), 0, 'cutler')
r('road_junction', (0, 0, CZ), 0, 'cutler')
road_ew(CZ, 3.5, 47.5, 'cutler', manhole=5)
road_ew(CZ, 54.5, 66.5, 'cutler')
road_ew(CZ, -19.5, -3.5, 'cutler')
# north footway (z 18..21): her street's corners, Harlow's corners
r('kerb_corner', (5, 0, 19.5), 0, 'cutler')
r('kerb_corner', (-5, 0, 19.5), 90, 'cutler')
r('kerb_corner', (HX - 5, 0, 19.5), 90, 'cutler')
r('kerb_corner', (HX + 5, 0, 19.5), 0, 'cutler')
footway_ew(19.5, 6.5, 44.5, -1, 'cutler')
footway_ew(19.5, 57.5, 66.5, -1, 'cutler')
footway_ew(19.5, -19.5, -6.5, -1, 'cutler')
# south footway (z 28..31), one run end to end
footway_ew(29.5, -19.5, 66.5, +1, 'cutler')
# north side: between her street's corner block (x 6.5..15.5) and Harlow's (35.5..44.5)
# Cutler is the dead street: the noodle house shut (2.2's sign), the burned-out electronics shop
# opposite the burned bus, the travel agent's shutter down, a front nobody let
frontage(18.0, 15.5, 35.5, 'x', 0, ['tenement_b2', 'shopfront_noodle', 'tenement_f'], 'cutler_north')
frontage(18.0, -23.5, -15.5, 'x', 0, ['shopfront_shuttered_b'], 'cutler_north')
# south side: fronts, the vacant lot behind the fence (x 8..23), fronts on to the east end
frontage(31.0, -19.5, 8.0, 'x', 180, ['tenement_d', 'shopfront_travel', 'tenement_c', 'tenement_b'], 'cutler_south')
frontage(31.0, 23.0, 66.5, 'x', 180, ['tenement_b', 'shopfront_electronics', 'tenement_c', 'tenement_f', 'shopfront_shuttered', 'tenement_b2'], 'cutler_south')
# the ends: across Cutler east past Harlow, and west past her street
r('tenement_b', (66.5, 0, 21.5), -90, 'cutler_far')
r('shopfront_shuttered_b', (66.5, 0, 28.5), -90, 'cutler_far')
r('barrier_jersey', (62.0, 0, 22.5), 90, 'cutler_far')
r('barrier_jersey', (62.0, 0, 24.5), 90, 'cutler_far')
r('barrier_jersey', (62.0, 0, 26.5), 90, 'cutler_far')
r('tenement_b', (-19.5, 0, 21.5), 90, 'cutler_far')
r('shopfront_shuttered_b', (-19.5, 0, 28.5), 90, 'cutler_far')

# THE BURNED-OUT BUS: against the north kerb, nose west, its doors to the footway she walks.
# Chase: a police barricade closes the footway beside it.
r('bus_burned', (30.0, 0, 22.45), 180, 'bus', name='bus_burned')
r('cone', (36.2, 0, 21.6), 0, 'bus')
r('cone', (23.6, 0, 22.0), 0, 'bus')
r('decal_puddle_a', (27.5, 0, 26.0), 10, 'bus', collide=False, water=[1.2, 0.55])

# THE CHAIN-LINK FENCE: the vacant lot's front on the south footway's back edge (background
# tonight; the way through in the chase)
for i in range(5):
    r('fence_chain_link', (9.5 + 3 * i, PY, 31.0), 0, 'lot_fence', name=f'lot_fence_{i}')
# the lot: cracked slab, rubbish, a covered car, Halcyon's billboard over it, the backs beyond
for ix, x in enumerate((10.0, 14.0, 18.0, 22.0)):
    for iz, z in enumerate((32.5, 35.5, 38.5)):
        r('pavement_4_drain' if (ix + iz) % 4 == 2 else 'pavement_4', (x, 0, z), 180, 'lot')
r('billboard_halcyon', (15.5, PY, 40.6), 180, 'lot', name='lot_billboard')
r('car_covered', (19.6, PY, 35.2), 30, 'lot')
r('bin_bags', (11.2, PY, 33.4), 60, 'lot')
r('bin_bags', (13.0, PY, 38.8), -20, 'lot')
r('trash_can', (21.4, PY, 32.2), 0, 'lot')
r('decal_puddle_b', (16.0, PY, 34.0), 0, 'lot', collide=False)
for x, kind in ((11.0, 'tenement_b2'), (17.0, 'tenement_b'), (23.0, 'tenement_d')):
    r(kind, (x, PY, 41.0), 180, 'lot')
# the backs either side of the lot's, closing the metre between the Cutler fronts' rears (z 40)
# and this row (z 41): from the footway the slot showed the sky as a pale post (ART p4r2 #12)
r('tenement_b', (5.0, PY, 41.0), 180, 'lot')
r('tenement_b', (29.0, PY, 41.0), 180, 'lot')

# furniture
for x, side in ((40.0, -1), (26.0, +1), (12.0, -1), (-10.0, +1), (60.0, +1)):
    if side < 0:
        r('street_lamp', (x, PY, 20.8), 0, 'cutler', emit='lamp', name=f'lamp_cutler_{int(x)}'.replace('-', 'm') + f'')
    else:
        r('street_lamp', (x, PY, 28.2), 180, 'cutler', emit='lamp', name=f'lamp_cutler_{int(x)}'.replace('-', 'm') + f's')
r('car_sedan', (44.0, 0, 26.55), 180, 'cutler')
r('car_sedan_b', (8.5, 0, 26.55), 180, 'cutler')
r('car_covered', (-12.0, 0, 22.45), 0, 'cutler')
r('trash_can', (17.8, PY, 18.7), 0, 'cutler')
r('bin_bags', (21.0, PY, 18.6), 160, 'cutler')
r('hydrant', (34.0, PY, 20.7), 0, 'cutler')
r('tree_bare', (2.5 + 3.5, PY, 28.4), 20, 'cutler')
r('decal_puddle_b', (40.0, PY, 19.4), 0, 'cutler', collide=False, water=[1, 0.45])
r('decal_puddle_a', (14.0, 0, 22.2), 80, 'cutler', collide=False, water=[1.2, 0.55])

# ---------------------------------------------------------------- 4. her street, Cutler to her door

r('road_4', (0, 0, 18.75), 90, 'her_street', scale=[1.125, 1, 1])
r('pavement_4', (5, 0, 16.75), -90, 'her_street', scale=[0.625, 1, 1])
r('pavement_4', (-5, 0, 16.75), 90, 'her_street', scale=[0.625, 1, 1])
r('tenement_d', (-6.5, PY, 15.5), 90, 'her_street', scale=[0.8333, 1, 1])
# the site gate in the hoarding across her footway at the jersey barriers: left open tonight
r('hoarding', (6.2, PY, 10.45), 90, 'her_street', name='site_gate')
r('street_lamp', (-3.72, PY, 15.5), 90, 'her_street', emit='lamp', name='lamp_her_south')
# the glazed light in her street door (SM_DoorGlass_Street), over SM_Tenement_A's painted door: 1.5 cm proud of
# the recess back (local z -0.35), its bead's foot 1.1 m up the door (the door's foot is the stoop top, 0.9);
# its glass is the `glass` emit slot (1.3: the street behind her in it, and the figure)
r('door_glass_street', (6.845, PY + 0.9 + 1.1, 0), -90, 'her_street', emit='glass', name='leah_door_glass')

# ---------------------------------------------------------------- names for the scene

# Leah's building (her stoop, her door): the copied row at (6.5, 0.15, 0)
for p in rows:
    if p['asset'] == C + 'tenement_a' and p['pos'] == [6.5, 0.15, 0]:
        p['name'] = 'leah_building'
    if p['asset'] == C + 'okoye_repair':
        p['name'] = 'okoye_repair'

# lamp rows copied from main_street get names too (the scene lights a few of them)
seen = set()
for p in rows:
    if p['asset'] == C + 'street_lamp' and 'name' not in p:
        n = f"lamp_{int(round(p['pos'][0]))}".replace('-', 'm') + f"_{int(round(abs(p['pos'][2])))}"
        while n in seen:
            n += 'b'
        p['name'] = n
    if 'name' in p:
        assert p['name'] not in seen, p['name']
        seen.add(p['name'])

# not every lamp works (ART p4r2 #12: 25 identical pools in a row): one on Harlow long dead, its
# lens dark and no pool under it, so the street has a stretch of dark between two pools to walk
# into; one on Cutler guttering (its lens and pool its own, the scene stutters them: curfewWalk.ts)
LAMP_DEAD = 'lamp_harlow_6'
LAMP_GUTTER = 'lamp_cutler_26s'
for p in rows:
    if p.get('name') == LAMP_DEAD:
        p['emit'] = 'lamp_dead'
    elif p.get('name') == LAMP_GUTTER:
        p['emit'] = 'lamp_gutter'
assert sum(p.get('emit') in ('lamp_dead', 'lamp_gutter') for p in rows) == 2

# ---------------------------------------------------------------- cull zones and portals

cull = {
    'zones': [
        {'id': 'main', 'rects': [{'minX': -12.5, 'maxX': 72, 'minZ': -54.5, 'maxZ': -40.5}, {'minX': -6.5, 'maxX': 6.5, 'minZ': -75, 'maxZ': -53.5}], 'stand': [{'minX': 19.5, 'maxX': 58, 'minZ': -53.5, 'maxZ': -40.5}], 'note': "Main Street from past the junction (behind the checkpoint) to the east end, 1 m behind its north building line, and the vacant lot north of the junction"},
        {'id': 'harlow', 'rects': [{'minX': 44.5, 'maxX': 57.5, 'minZ': -40.5, 'maxZ': 18}, {'minX': 57.5, 'maxX': 68, 'minZ': -17, 'maxZ': -13}], 'stand': [{'minX': 44.5, 'maxX': 57.5, 'minZ': -40.5, 'maxZ': 18}, {'minX': 57.5, 'maxX': 60.9, 'minZ': -17, 'maxZ': -13}], 'note': 'Harlow Street from Main to Cutler, and the alley off its east side to the back that closes it; she stands only up to the site fence 3.5 m in (alley_fence_*)'},
        {'id': 'cutler', 'rects': [{'minX': -19.5, 'maxX': 66.5, 'minZ': 18, 'maxZ': 31}, {'minX': 8, 'maxX': 23, 'minZ': 31, 'maxZ': 41}], 'stand': [{'minX': -19.5, 'maxX': 62, 'minZ': 18, 'maxZ': 31}], 'note': 'Cutler Street end to end, and the vacant lot behind the chain-link'},
        {'id': 'her', 'rects': [{'minX': -6.5, 'maxX': 6.5, 'minZ': -40.5, 'maxZ': 18}, {'minX': 6.5, 'maxX': 14.5, 'minZ': -7, 'maxZ': -4}, {'minX': 6.5, 'maxX': 14.5, 'minZ': -32.5, 'maxZ': -29}], 'stand': [{'minX': -6.5, 'maxX': 6.5, 'minZ': -12.6, 'maxZ': 18}, {'minX': 6.5, 'maxX': 14.5, 'minZ': -7, 'maxZ': -4}], 'note': "her street from Main's junction (closed) to Cutler, and the two alleys off its east side"},
    ],
    'portals': [
        {'a': 'harlow', 'b': 'main', 'z': -40.5, 'x1': 44.5, 'x2': 57.5, 'note': "Harlow's mouth on Main"},
        {'a': 'harlow', 'b': 'cutler', 'z': 18, 'x1': 44.5, 'x2': 57.5, 'note': "Harlow's mouth on Cutler"},
        {'a': 'her', 'b': 'cutler', 'z': 18, 'x1': -6.5, 'x2': 6.5, 'note': "her street's mouth on Cutler"},
        {'a': 'her', 'b': 'main', 'z': -40.5, 'x1': -6.5, 'x2': 6.5, 'note': "her street's mouth on Main (behind the checkpoint)"},
    ],
}

# ---------------------------------------------------------------- baked night light

# every working street lamp: a sodium pool (wide, low) and its head's glow on the walls near it,
# each lamp its own strength and reach (an old lens, a new one, a filthy one); the guttering lamp's
# at half, none for the dead one
LAMP_POOL = [1.05, 0.56, 0.2]
bake = []
brng = random.Random(2612)
for p in rows:
    if p['asset'] != C + 'street_lamp' or p.get('emit') == 'lamp_dead':
        continue
    x, y, z = p['pos']
    rot = p.get('rotY', 0)
    # SOCKET_Light (0, -1.85, 6.85) Blender -> three (0, 6.85, 1.85) local, turned by rotY
    a = math.radians(rot)
    lx, lz = 0.0, 1.85
    wx = x + lx * math.cos(a) + lz * math.sin(a)
    wz = z - lx * math.sin(a) + lz * math.cos(a)
    k = 0.5 if p.get('emit') == 'lamp_gutter' else 0.78 + 0.34 * brng.random()
    bake.append({'id': f"pool_{p['name']}", 'pos': [round(wx, 3), 5.2, round(wz, 3)], 'radius': round(8.2 + 2.6 * brng.random(), 2),
                 'color': [round(c * k, 3) for c in LAMP_POOL], 'wrap': 0.25, 'pow': round(1.5 + 0.5 * brng.random(), 2)})
# Okoye's lightbox and window, still lit as she leaves
bake.append({'id': 'okoye_window', 'pos': [30.1, 1.95, -53.66], 'radius': 2.6, 'color': [1.1, 0.7, 0.36], 'wrap': 1.0, 'dir': [0, 0, -1], 'pow': 0.9, 'note': "Okoye's lamps behind the display glass"})
bake.append({'id': 'okoye_spill', 'pos': [31.0, 1.3, -53.3], 'radius': 4.2, 'color': [0.5, 0.33, 0.16], 'wrap': 0.35, 'dir': [0, 0, 1], 'pow': 1.4, 'note': "the shop's light out on the step and the footway"})
# her stoop's lamp over the door
bake.append({'id': 'stoop', 'pos': [6.0, 3.9, 0.0], 'radius': 4.0, 'color': [0.9, 0.62, 0.3], 'wrap': 0.3, 'pow': 1.6, 'note': "the bulb over her building's door: the stoop, the railings, the reveal"})
# the alley's bulb over a side door (the figure stands under it)
bake.append({'id': 'alley_bulb', 'pos': [63.4, 3.0, -13.6], 'radius': 5.5, 'color': [0.55, 0.62, 0.5], 'wrap': 0.3, 'pow': 1.5, 'note': "a caged bulb on the alley's north wall over the figure: a cold green-white pool on the walls and slabs round it"})
# the checkpoint's work lamp (the road-works trailer)
bake.append({'id': 'checkpoint', 'pos': [16.0, 2.4, -47.0], 'radius': 7.0, 'color': [0.95, 0.5, 0.18], 'wrap': 0.3, 'pow': 1.5, 'note': "the road-works trailer's amber lamp at the checkpoint"})
# the billboard's tubes over the lot
bake.append({'id': 'billboard', 'pos': [15.5, 7.0, 39.4], 'radius': 9.0, 'color': [0.35, 0.42, 0.5], 'wrap': 0.3, 'dir': [0, 0, -1], 'pow': 1.4, 'note': "Halcyon's billboard lit over the lot: a cold wash on the fence and the footway"})
# the jersey barriers across Main at x 42.6 (1.1b's line, kept across the road and the north footway):
# lamp_37_43's light thrown on along the road catches their faces (FEEL p4r10 #5: unlit, the line
# read as an invisible wall at night), so the slab reads as a lit barrier before she reaches it
bake.append({'id': 'barrier_main', 'pos': [39.6, 1.8, -46.9], 'radius': 5.0, 'color': [1.05, 0.58, 0.22], 'wrap': 0.4, 'dir': [1, 0, 0], 'pow': 1.0,
             'note': "lamp_37_43's sodium carried on down Main onto the jersey barriers' west faces and tops (and the road at their feet)"})

# ---------------------------------------------------------------- glow decals (night)

# Light on the wet street and in the windows: scenes merge each glow into one additive decal mesh
# (one draw call), so a glow here is a list of quads. Variant "night".
glows = []


def turn(x0, z0, rot, lx, lz):
    a = math.radians(rot)
    return x0 + lx * math.cos(a) + lz * math.sin(a), z0 - lx * math.sin(a) + lz * math.cos(a)


pools, sheen, gutter, gutter_spill = [], [], [], []
# the pools' shapes (art/ui/build_lamp_pools.py, T_LampPools_D: 4 x 2 cells; 6 is the failing
# lamp's): drawn so that no two neighbours along a street share one, each turned along its road
# (its +u toward the kerb under the head), sized and levelled its own way
prng = random.Random(2613)
POOL_CELLS = [0, 1, 2, 3, 4, 5, 7]
last = -1
for p in rows:
    if p['asset'] != C + 'street_lamp' or p.get('emit') == 'lamp_dead':
        continue
    x, y, z = p['pos']
    rot = p.get('rotY', 0)
    hx, hz = turn(x, z, rot, 0.0, 1.85)
    # the pool on the road under the head (road level), and its spill back over the footway (footway top)
    cell = 6 if p.get('emit') == 'lamp_gutter' else prng.choice([c for c in POOL_CELLS if c != last])
    last = cell
    w = 6.2 + 1.8 * prng.random()
    q = {'size': [round(w, 2), round(w * (0.85 + 0.3 * prng.random()), 2)], 'pos': [round(hx, 3), 0.012, round(hz, 3)], 'rx': -90,
         'ry': round(rot - 90 + (prng.random() - 0.5) * 24, 1), 'c': round(0.7 + 0.45 * prng.random(), 2), 'cell': cell}
    fx, fz = turn(x, z, rot, 0.0, -1.2)
    f = {'size': [round(4.8 + 1.6 * prng.random(), 2), 2.6], 'pos': [round(fx, 3), 0.163, round(fz, 3)], 'rx': -90, 'ry': rot, 'c': round(0.6 + 0.35 * prng.random(), 2)}
    if p.get('emit') == 'lamp_gutter':
        q['c'], f['c'] = 1.0, 0.8
        gutter.append(q)
        gutter_spill.append(f)
    else:
        pools.append(q)
        sheen.append(f)
glows.append({'id': 'lamp_pools', 'color': '#ff9a40', 'opacity': 0.34, 'falloff': 'atlas', 'atlas': 'tex.lamp.pools', 'grid': [4, 2], 'variant': 'night', 'quads': pools,
              'note': "the sodium pool on the wet road under every working lamp, each its cell of the pools atlas (puddles bright, the dry crown dull, an arm's or a sign's shadow across one)"})
glows.append({'id': 'lamp_footway', 'color': '#ff9c48', 'opacity': 0.2, 'falloff': 'radial', 'variant': 'night', 'quads': sheen,
              'note': "each lamp's spill back over its footway, kerb to wall"})
glows.append({'id': 'lamp_gutter', 'color': '#ff9a40', 'opacity': 0.3, 'falloff': 'atlas', 'atlas': 'tex.lamp.pools', 'grid': [4, 2], 'variant': 'night', 'quads': gutter,
              'note': "the guttering lamp's pool on Cutler (its failing cell): the scene stutters it with the lens"})
glows.append({'id': 'lamp_gutter_spill', 'color': '#ff9c48', 'opacity': 0.18, 'falloff': 'radial', 'variant': 'night', 'quads': gutter_spill,
              'note': "the guttering lamp's spill over its footway, stuttered with it"})

# Lit windows: SM_Tenement_A / _B and the shopfronts' upper floors (window centres in the facade's frame:
# x along the front, y up from the pivot; the glass 0.14 m behind the front). Seeded: about one in four lit
# warm, one in twelve TV-blue; a third of the warm ones are switched off as the curfew sirens start.
WINDOWS = {
    'tenement_a': [(x, 0.9 + 3 * fl + 0.75 + 0.875, 1.0, 1.75) for fl in range(4) for x in (-2.6, 0.0, 2.6) if not (fl == 0 and x == 0.0)],
    'tenement_b': [(1.2, 1.0 + 0.85, 1.1, 1.7)] + [(x, 0.3 + 3 * fl + 0.8 + 0.85, 1.0, 1.7) for fl in range(1, 4) for x in (-1.6, 1.4)],
}
for k in ('shopfront_pawn', 'shopfront_laundry', 'shopfront_shuttered'):
    WINDOWS[k] = [(x, 3.9 + 0.35 + 3 * fl + 0.7 + 0.85, 1.0, 1.7) for fl in range(2) for x in (-2.6, 0.0, 2.6)]
for k in cf.WIDTH:
    if k not in WINDOWS:
        WINDOWS[k] = cf.facade_info(k)['windows']
warm, tv, out = [], [], []
wrng = random.Random(1313)
# the window states' draws have their own stream, so the lit windows' places and levels stay as they were
srng = random.Random(1314)
# atlas cells of a lamplit room (6 is the TV's); the dark, cracked pane (7) one draw in ten
LIT_CELLS = [0, 0, 1, 1, 2, 3, 3, 4, 5, 7]
for p in rows:
    kind = p['asset'][len(C):]
    if kind not in WINDOWS or p.get('name') == 'leah_building':
        continue
    x0, y0, z0 = p['pos']
    rot = p.get('rotY', 0)
    sx = p.get('scale', [1, 1, 1])[0]
    for (lx, ly, w, h) in WINDOWS[kind]:
        r_ = wrng.random()
        if r_ > 0.34:
            continue
        wx, wz = turn(x0, z0, rot, lx * sx, -0.12)
        q = {'size': [round(w * sx * 0.92, 3), round(h * 0.94, 3)], 'pos': [round(wx, 3), round(y0 + ly, 3), round(wz, 3)], 'ry': rot, 'c': round(0.55 + 0.45 * wrng.random(), 2)}
        # what the window shows (art/ui/build_window_states.py): its atlas cell, and +-30 % on its brightness
        q['cell'] = 6 if r_ < 0.06 else LIT_CELLS[int(srng.random() * len(LIT_CELLS))]
        q['c'] = round(q['c'] * (0.7 + 0.6 * srng.random()), 2)
        if r_ < 0.06:
            tv.append(q)
        elif r_ < 0.15:
            out.append(q)
        else:
            warm.append(q)
ATLAS = {'falloff': 'atlas', 'atlas': 'tex.window.states', 'grid': [4, 2], 'fogFloor': 0.35}
glows.append({'id': 'windows_warm', 'color': '#ffe8d0', 'opacity': 0.52, **ATLAS, 'variant': 'night', 'quads': warm,
              'note': 'lit rooms upstairs along the route, each its cell of the window-states atlas (curtains, a blind, a back, a bare bulb, lace, slats, one in ten dark and cracked); in fog they fade toward black, keeping fogFloor'})
glows.append({'id': 'windows_tv', 'color': '#c4d4ff', 'opacity': 0.42, **ATLAS, 'variant': 'night', 'quads': tv,
              'note': "a set left on in an upstairs room (atlas cell 6): the cold blue that flickers (Halcyon's late broadcast)"})
glows.append({'id': 'windows_curfew', 'color': '#ffe8d0', 'opacity': 0.52, **ATLAS, 'variant': 'night', 'quads': out,
              'note': 'rooms lit until the curfew sirens: the scene puts them out as the wail starts'})
# The named businesses still lit after curfew (art/props/city_fronts.py `glow`): the pharmacy's
# green cross and its strip-lit shelves, the liquor store's red tubes behind its bars, Halcyon's
# lightbox and its two lit mannequins: the only colour on the route at night, so each one is a
# landmark. A glow on a blade sign (the cross) lights both its faces; one on the fascia sits on the
# board's face, one in the glass just in front of the window's back.
SHOP_GLOW = {'green': ('#5dff8a', 0.55), 'red': ('#ff3424', 0.6), 'cold': ('#c8e4ff', 0.34)}
shop_quads = {g: [] for g in SHOP_GLOW}
for p in rows:
    kind = p['asset'][len(C):]
    info = cf.facade_info(kind)
    if not info or not info['glow']:
        continue
    S = cf.SHOPS[info['shop']]
    deep = 0.34 if S.get('fascia') == 'lightbox' else 0.22
    blades = [f[1] for f in S['furniture'] if f[0] in ('cross', 'blade')]
    x0, y0, z0 = p['pos']
    rot = p.get('rotY', 0)
    for (gx, gz, w, h, group) in info['glow']:
        if any(abs(gx - bx) < 0.01 for bx in blades):
            for side in (-1, 1):
                wx, wz = turn(x0, z0, rot, gx + side * 0.04, 0.62)
                shop_quads[group].append({'size': [w, h], 'pos': [round(wx, 3), round(y0 + gz, 3), round(wz, 3)], 'ry': (rot + 90 * side) % 360 - (360 if (rot + 90 * side) % 360 > 180 else 0)})
            continue
        lz = deep + 0.02 if gz > 2.8 else -0.09
        wx, wz = turn(x0, z0, rot, gx, lz)
        shop_quads[group].append({'size': [w, h], 'pos': [round(wx, 3), round(y0 + gz, 3), round(wz, 3)], 'ry': rot})
for g, (col, op) in SHOP_GLOW.items():
    if shop_quads[g]:
        glows.append({'id': f'shop_{g}', 'color': col, 'opacity': op, 'falloff': 'radial', 'variant': 'night', 'quads': shop_quads[g],
                      'note': f"the {g} light of the businesses still lit after curfew (art/props/city_fronts.py glow): signs and shop glass"})
glows.append({'id': 'stoop_pool', 'color': '#ffae60', 'opacity': 0.34, 'falloff': 'radial', 'variant': 'night',
              'quads': [{'size': [3.6, 3.0], 'pos': [4.9, 0.163, 0.0], 'rx': -90, 'ry': 90}], 'note': "the bulb over her door, on the footway at the foot of her stoop"})
glows.append({'id': 'alley_pool', 'color': '#bfe0c4', 'opacity': 0.26, 'falloff': 'radial', 'variant': 'night',
              'quads': [{'size': [3.6, 3.2], 'pos': [63.1, 0.163, -15.0], 'rx': -90}], 'note': "the alley's caged bulb on the slabs where the figure stands"})
# the jersey barriers across Main (x 42.6, z -50.6..-43.2): a hazard band of red and white
# retroreflective blocks along their west faces at knee height (touching, alternating, as road-works boards are),
# catching the lamps, and the sodium pool carried on to their feet, so the line reads as a barrier
# from either side, never as a lane marking or nothing (FEEL p4r10 #5)
band_w, band_r = [], []
for p in rows:
    if p['asset'] != C + 'barrier_jersey' or abs(p['pos'][0] - 42.6) > 0.01:
        continue
    _, _, z0 = p['pos']
    # the west faces only (the side she walks up to: past the line is out of bounds), four blocks a
    # slab: 32 triangles in all, so 1.3's graph stays under its 100k cap
    fx = 42.6 - 0.18
    for k in range(4):
        dz = -0.72 + k * 0.48
        q = {'size': [0.48, 0.14], 'pos': [round(fx, 3), 0.55, round(z0 + dz, 3)], 'ry': -90}
        (band_w if k % 2 == 0 else band_r).append(q)
glows.append({'id': 'barrier_band', 'color': '#ffd9a0', 'opacity': 0.26, 'falloff': 'flat', 'variant': 'night', 'quads': band_w,
              'note': "the white strips of the hazard band on the jersey barriers across Main (west faces): the lamps catch them, so the line reads as a barrier in the dark"})
glows.append({'id': 'barrier_band_red', 'color': '#ff3a1c', 'opacity': 0.7, 'falloff': 'flat', 'variant': 'night', 'quads': band_r,
              'note': "the red strips between them"})
glows.append({'id': 'barrier_pool', 'color': '#ff9c48', 'opacity': 0.22, 'falloff': 'radial', 'variant': 'night',
              'quads': [{'size': [3.4, 6.4], 'pos': [41.4, 0.012, -46.9], 'rx': -90}], 'note': "lamp_37_43's sodium on the wet road at the barriers' feet"})
# the alley figure's own chest screen on the slabs in front of it and, fainter, on the back wall it
# faces (figure_alley at x 63.0 facing the back wall at x 66.5): a cold, uneven wash beyond its
# silhouette, so from the street its dark back cuts against light instead of sinking into the
# dark (FEEL p4r10 #4: it read as a lamp). The scene shows it only while the figure stands there.
glows.append({'id': 'alley_wash', 'color': '#a6d6cc', 'opacity': 0.5, 'falloff': 'radial', 'variant': 'night',
              'quads': [{'size': [2.6, 2.6], 'pos': [66.43, 1.3, -15.2], 'ry': -90, 'c': 0.45},
                        {'size': [1.7, 1.3], 'pos': [64.0, 0.163, -15.2], 'rx': -90, 'c': 0.7}],
              'note': "the alley figure's chest screen on the slabs in front of it and on the back wall it faces: its silhouette against cold light from the street (shown while it stands there)"})
glows.append({'id': 'billboard_wash', 'color': '#a8c0d8', 'opacity': 0.12, 'falloff': 'radial', 'variant': 'night',
              'quads': [{'size': [12.0, 6.0], 'pos': [15.5, 0.163, 36.5], 'rx': -90}], 'note': "Halcyon's billboard tubes on the lot's slabs"})

# ---------------------------------------------------------------- write

set_def = {
    'frame': "Scene 1.3's curfew route (and the 2.7 chase): main_street's world frame (metres, +Y up, -Z north, footway top 0.15, road 0). Main Street from the curfew checkpoint at x 19.5 east past Okoye's to Harlow Street (road x 47.5..54.5), Harlow south to Cutler Street (road z 21..28), Cutler west to her street (road x -3.5..3.5), her street north to her stoop (x 6.5, z 0). Written by art/sets/curfew_route.py; rows copied from main_street keep their place. Named landmarks: scaffold_*, bus_burned, lot_fence_*, site_gate, leah_building.",
    'cullCell': 6,
    'cull': cull,
    'bake': {'night': bake},
    'glows': glows,
    'placements': rows,
}


def dumps_set(s, set_id='curfew_route'):
    out = [f'    "{set_id}": {{']
    keys = [k for k in ['frame', 'cullCell', 'cull', 'bake', 'glows', 'placements'] if k in s]
    for i, k in enumerate(keys):
        comma = ',' if i < len(keys) - 1 else ''
        if k == 'cull':
            out.append('      "cull": {')
            out.append('        "zones": [')
            out.append(',\n'.join('          ' + json.dumps(z) for z in s['cull']['zones']))
            out.append('        ],')
            out.append('        "portals": [')
            out.append(',\n'.join('          ' + json.dumps(p) for p in s['cull']['portals']))
            out.append('        ]')
            out.append('      }' + comma)
        elif k == 'bake':
            out.append('      "bake": {')
            out.append('        "night": [')
            out.append(',\n'.join('          ' + json.dumps(b) for b in s['bake']['night']))
            out.append('        ]')
            out.append('      }' + comma)
        elif k == 'glows':
            out.append('      "glows": [')
            out.append(',\n'.join('        ' + json.dumps(g) for g in s['glows']))
            out.append('      ]' + comma)
        elif k == 'placements':
            out.append('      "placements": [')
            out.append(',\n'.join('        ' + json.dumps(p) for p in s['placements']))
            out.append('      ]')
        else:
            out.append(f'      {json.dumps(k)}: {json.dumps(s[k])}{comma}')
    out.append('    }')
    return '\n'.join(out)


# ---------------------------------------------------------------- the chase (2.7): chase_route
#
# 2.7 lays curfew_route at night minus the rows CHASE_DROPS names, then chase_route over it: the
# barriers shifted, so the way 1.3 taught is shut and the chase goes through tighter, darker
# places. She runs it the other way round from 1.3: from beyond her stoop (where the depot's
# streets come in) south through the site gate, east along Cutler, north up Harlow, west along
# Main to Okoye's floodlit door. In order:
#   1. Cutler is cordoned at the burned bus: police barricades (chase_cordon_*) from the north
#      building line to the lot fence at x 19.7, beacons on three of them.
#   2. The lot fence is the only way on: lot_fence_1 cut and peeled back (chase_fence_torn, the
#      SQUEEZE: 0.75 m wide, 1.9 m high: she passes standing, sideways); lot_fence_4 is gone
#      (the cordon's panels came from it), the lot's exit back onto Cutler east of the cordon.
#   3. Across the lot, its old party wall (chase_lot_wall, 1.0-1.2 m) splits it: the VAULT is
#      where it is knocked down to 0.85 m. The lot's back strip (z 40..41, between the side
#      buildings and the tenements behind) gets its slabs and is shut at both ends (hoardings).
#   4. Harlow: the scaffold's last two bays (scaffold_4, scaffold_5) have come down across the
#      whole street (chase_scaffold_collapsed, 2.4 m heap from building line to building line);
#      the CRAWL under its fallen platform is 1.2 m wide and 1.25 m high (crouched she is 1.10 m,
#      standing 1.75: crouch-only).
#   5. Main: Okoye's front with its door standing open (chase_okoye_open replaces okoye_repair)
#      and two old floodlights blazing over it (chase_flood_w / _e, emit slot `flood`); the catch
#      is at the corner under the scaffold, 18 m from his door.
#   6. Wayfinding (Phase 8, the owner: "i'm not sure where to go. we should make the hole in the
#      fense more obvious and the fact that you can vault over the wall easier to understand"):
#      Cutler WEST of her street is shut by a site hoarding from building line to building line
#      (chase_cutler_shut_*: it was an open, dark 18 m dead end, fatal as a wrong turn), so at
#      the corner there is the cordon's blue to the east, a wall to the west, and the one warm
#      light on the street over the cut in the fence: a working lamp at the fence's foot, its
#      head over the gap (chase_gap_lamp; pool_chase_gap, gap_pool), cones either side of the
#      cut. The same lamp reaches over the fence onto the lot wall's notch (vault_notch), and a
#      pair of cones stands at the notch's foot on her side.
# Clearances: the route line (CHASE_PATH) keeps >= 1.0 m either side everywhere but the three
# tight places: the squeeze (0.75 m, standing), the vault (over 0.85 m), the crawl (1.2 m wide,
# 1.25 m high, crouched); the lot exit between the dropped panel's post (x 20) and the bin at
# x 21.4 is 1.05 m.
# Marks and the path for scenes.json `2_7` (this script never writes scenes.json): run
#   python3 art/sets/curfew_route.py --marks
# to print them (CHASE_MARKS, CHASE_PATH) without touching sets.json.

CHASE_DROPS = ['scaffold_4', 'scaffold_5', 'lot_fence_1', 'lot_fence_4', 'okoye_repair',
               'checkpoint_barrier_0', 'checkpoint_barrier_1', 'checkpoint_barrier_2',
               'checkpoint_street_0', 'checkpoint_street_1', 'checkpoint_street_2',
               'main_east_barrier_0', 'main_east_barrier_1', 'main_east_barrier_2', 'checkpoint_works']

chase_rows = []


def cr(asset, pos, rotY=0, tag=None, **kw):
    row = {'asset': C + asset, 'pos': [round(v, 4) for v in pos]}
    if rotY:
        row['rotY'] = rotY
    for k in ('scale', 'collide', 'soft', 'emit', 'name'):
        if k in kw and kw[k] is not None:
            row[k] = kw[k]
    if tag:
        row['tag'] = tag
    chase_rows.append(row)
    return row


# 1. the cordon across Cutler at x 19.7, west of the bus (x 24.4..35.6): one panel on each
# footway, three across the road (staggered a hand's width so their ends overlap, never z-fight);
# faces west (the side she runs up to), its beacons at the panels' south ends
CORDON_X = 19.7
for i, (z, y, dx, beacon) in enumerate(((19.5, PY, 0.0, True), (22.3, 0.0, 0.0, False), (24.5, 0.0, 0.12, True),
                                        (26.7, 0.0, 0.0, False), (29.5, PY, 0.0, True))):
    cr('barrier_police', (CORDON_X + dx, y, z), -90, 'chase_cordon', emit='beacon' if beacon else None, name=f'chase_cordon_{i}')
# cones fanned in front of it
cr('cone', (18.6, 0.0, 22.9), 0, 'chase_cordon')
cr('cone', (18.9, 0.0, 26.1), 0, 'chase_cordon')

# 1b. the barriers have shifted: the checkpoint's crowd barriers (Main west of Okoye's, her street
# north of the corner store, Main east of Harlow) are concrete now, four jersey blocks (2.0 m) on
# each line where three crowd panels (2.3 m) stood, their ends under the line's hoarding and fence;
# the road works behind the Main line are gone (theChase.ts also clears the closed streets' clutter)
for i, z in enumerate((-50.0, -48.0, -46.0, -44.0)):
    cr('barrier_jersey', (19.5, 0.0, z), 90, 'chase_checkpoint', name=f'chase_checkpoint_main_{i}')
for i, x in enumerate((-3.0, -1.0, 1.0, 3.0)):
    cr('barrier_jersey', (x, 0.0, -12.6), 0, 'chase_checkpoint', name=f'chase_checkpoint_street_{i}')
for i, z in enumerate((-50.0, -48.0, -46.0, -44.0)):
    cr('barrier_jersey', (59.0, 0.0, z), -90, 'chase_checkpoint', name=f'chase_checkpoint_east_{i}')

# 2. the fence: lot_fence_1's panel (12.5, z 31) cut and peeled, the flap folded out to the street;
# turned 180 so its -Y (the cut's street side) faces Cutler: the gap is x 11.67..12.42
cr('fence_torn', (12.5, PY, 31.0), 180, 'chase_lot', name='chase_fence_torn')

# 2b. the way through is the one lit place on Cutler: a lamp on the south footway at the fence's
# foot, turned along it so its head hangs over the cut (SOCKET_Light 1.85 m out: x 12.45); its
# pole is 1.45 m west of the route line. Cones either side of the cut, where the crew left them
cr('street_lamp', (10.6, PY, 30.45), 90, 'chase_lot', emit='lamp', name='chase_gap_lamp')
cr('cone', (11.15, PY, 30.3), 0, 'chase_lot', name='chase_gap_cone_w')
cr('cone', (13.2, PY, 30.2), 0, 'chase_lot', name='chase_gap_cone_e')
# and Cutler west of her street is shut: a site hoarding across it at x -7.5, building line to
# building line (z 18..31), its face to the corner she comes round (the last panel a hand's width
# back so the overlap never z-fights)
for i, (z, y, dx) in enumerate(((19.2, PY, 0.0), (21.6, 0.0, 0.0), (24.0, 0.0, 0.0), (26.4, 0.0, 0.0), (28.8, 0.0, 0.0), (29.8, PY, -0.06))):
    cr('hoarding', (-7.5 + dx, y, z), 90, 'chase_cutler_shut', name=f'chase_cutler_shut_{i}')

# 3. the party wall down the lot (x 16.6, z 31..41), the vault where it is down to 0.85 m (z 34.5)
cr('lot_wall', (16.6, PY, 36.0), 90, 'chase_lot', name='chase_lot_wall')
# two cones at the notch's foot on her side, either side of the way over
cr('cone', (15.75, PY, 33.75), 0, 'chase_lot', name='chase_vault_cone_n')
cr('cone', (15.8, PY, 35.3), 0, 'chase_lot', name='chase_vault_cone_s')
# the lot's back strip: slabs from z 40 to 41 under the tenements behind, its ends shut
for x in (10.0, 14.0, 18.0, 22.0):
    cr('pavement_4', (x, 0, 40.5), 180, 'chase_lot', scale=[1, 1, 0.3333])
cr('hoarding', (8.1, PY, 40.5), 90, 'chase_lot', name='chase_lot_shut_w')
cr('hoarding', (22.9, PY, 40.5), -90, 'chase_lot', name='chase_lot_shut_e')

# 4. the scaffold down across Harlow (road x 47.5..54.5, building lines x 44.5 and 57.5): the
# crawl at x 48.9..50.1, its mouths at z -29.8 (south, where she comes) and -32.2 (north)
cr('scaffold_collapsed', (51.0, 0.0, -31.0), 0, 'chase_harlow', name='chase_scaffold_collapsed')

# 5. Okoye's: the front with its door open, the floodlights on brackets over the sign
cr('okoye_repair_open', (31.0, PY, -53.5), 0, 'chase_okoye', emit='doorway', name='chase_okoye_open')
cr('floodlight', (31.0 - 2.2, PY + 4.4, -53.5), 0, 'chase_okoye', emit='flood', name='chase_flood_w')
cr('floodlight', (31.0 + 2.2, PY + 4.4, -53.5), 0, 'chase_okoye', emit='flood', name='chase_flood_e')

chase_bake = [
    {'id': 'flood_w', 'pos': [28.8, 4.0, -52.3], 'radius': 16.0, 'color': [1.35, 1.2, 0.92], 'wrap': 0.2, 'pow': 1.4},
    {'id': 'flood_e', 'pos': [33.2, 4.0, -52.3], 'radius': 16.0, 'color': [1.35, 1.2, 0.92], 'wrap': 0.2, 'pow': 1.4},
    {'id': 'okoye_doorway', 'pos': [32.85, 1.3, -52.6], 'radius': 4.5, 'color': [0.95, 0.66, 0.34], 'wrap': 0.3, 'pow': 1.8},
    # the shop's light inside the open door: the vestibule's walls and the swung leaf burn amber
    # behind Okoye on his step, so from the corner he stands against a lit doorway
    {'id': 'okoye_vestibule', 'pos': [33.15, 1.5, -54.45], 'radius': 3.4, 'color': [3.4, 2.1, 0.95], 'wrap': 0.2, 'pow': 0.8, 'dir': [-0.958, 0.0, -0.287]},
    {'id': 'cordon_beacons', 'pos': [19.0, 1.4, 24.5], 'radius': 7.0, 'color': [0.22, 0.32, 0.85], 'wrap': 0.3, 'pow': 1.6},
    # the lamp over the cut in the fence: the brightest pool on Cutler (the other lamps' are 0.78..1.12 of LAMP_POOL)
    {'id': 'pool_chase_gap', 'pos': [12.45, 5.2, 30.45], 'radius': 10.5, 'color': [round(c * 1.7, 3) for c in LAMP_POOL], 'wrap': 0.3, 'pow': 1.3,
     'note': "chase_gap_lamp's sodium on the footway, the cut fence and its peeled flap, and over the fence onto the lot's slabs"},
    # ... carried onto the party wall's west face at the notch, 5.4 m on: the low place reads lit against the dark wall either side
    {'id': 'vault_notch', 'pos': [15.2, 1.6, 34.5], 'radius': 2.6, 'color': [1.25, 0.7, 0.26], 'wrap': 0.4, 'pow': 1.1, 'dir': [1, 0, 0],
     'note': "the gap lamp's light on the lot wall's notch and the cones at its foot: the vault"},
    # the hoarding shutting Cutler west catches lamp_cutler_12's light, so it reads as a wall, not as more dark street
    {'id': 'cutler_shut', 'pos': [-3.5, 2.6, 24.5], 'radius': 8.0, 'color': [0.62, 0.34, 0.13], 'wrap': 0.4, 'pow': 1.0, 'dir': [-1, 0, 0],
     'note': "the street's sodium on the hoarding across Cutler west of her street"},
]
chase_glows = [
    {'id': 'flood_pool', 'color': '#fff0d0', 'opacity': 0.5, 'falloff': 'radial', 'variant': 'night',
     'quads': [{'size': [9.0, 3.0], 'pos': [31.0, 0.163, -52.0], 'rx': -90},
               {'size': [14.0, 9.0], 'pos': [31.0, 0.012, -47.2], 'rx': -90, 'c': 0.8},
               {'size': [10.0, 4.0], 'pos': [31.5, 0.163, -42.2], 'rx': -90, 'c': 0.45}],
     'note': "Okoye's floodlights blazing on his footway, across Main and onto the far footway: the light at the end of the street"},
    {'id': 'flood_facade', 'color': '#fff0d0', 'opacity': 0.3, 'falloff': 'radial', 'variant': 'night',
     'quads': [{'size': [8.0, 3.6], 'pos': [31.0, 2.6, -53.62]}],
     'note': 'their spill back up his front, under the brackets'},
    {'id': 'doorway_spill', 'color': '#ffb060', 'opacity': 0.42, 'falloff': 'radial', 'variant': 'night',
     'quads': [{'size': [1.8, 2.2], 'pos': [32.85, 0.163, -52.6], 'rx': -90}],
     'note': 'the shop light through the open door on the step and the footway'},
    {'id': 'doorway_light', 'color': '#ffb060', 'opacity': 0.85, 'falloff': 'panel', 'variant': 'night', 'fogFloor': 0.5,
     'quads': [{'size': [0.6, 2.0], 'pos': [32.52, 1.16, -54.1], 'ry': 43}],
     'note': "the shop's light in the open door, turned to the corner: the lit doorway Okoye stands in when he shouts"},
    {'id': 'gap_pool', 'color': '#ffb060', 'opacity': 0.5, 'falloff': 'radial', 'variant': 'night',
     'quads': [{'size': [6.4, 3.4], 'pos': [12.3, 0.164, 29.6], 'rx': -90},
               {'size': [5.0, 4.2], 'pos': [12.6, 0.164, 33.0], 'rx': -90, 'c': 0.85},
               {'size': [3.2, 3.6], 'pos': [15.4, 0.165, 34.5], 'rx': -90, 'c': 0.6}],
     'note': "chase_gap_lamp's pool on the footway at the cut in the fence, through it onto the lot, and at the foot of the wall's notch: the way on is the lit way"},
    {'id': 'cordon_beacon', 'color': '#5a7cff', 'opacity': 0.28, 'falloff': 'radial', 'variant': 'night',
     'quads': [{'size': [5.0, 9.0], 'pos': [18.6, 0.012, 24.5], 'rx': -90},
               {'size': [4.0, 3.0], 'pos': [18.6, 0.163, 19.5], 'rx': -90, 'c': 0.7},
               {'size': [4.0, 3.0], 'pos': [18.6, 0.163, 29.5], 'rx': -90, 'c': 0.7}],
     'note': "the cordon's beacons on the wet road in front of it (the scene turns them)"},
]

chase_def = {
    'frame': "Scene 2.7's chase, laid over curfew_route (same frame: main_street's world frame, metres, +Y up, -Z north, footway top 0.15, road 0) after dropping its rows " + ', '.join(CHASE_DROPS) + ": the cordon across Cutler at the bus (chase_cordon_*), the lot fence cut (chase_fence_torn, the squeeze 0.75 x 1.9 m), the lot's party wall (chase_lot_wall, the vault at 0.85 m), the scaffold down across Harlow (chase_scaffold_collapsed, the crawl 1.2 m wide, 1.25 m high), Okoye's door open under two floodlights (chase_okoye_open, chase_flood_*). Written by art/sets/curfew_route.py (its marks and path: --marks).",
    'cullCell': 6,
    'bake': {'night': chase_bake},
    'glows': chase_glows,
    'placements': chase_rows,
}

# marks for scenes.json 2_7 (feet, world frame; yaw as scenes.json marks: face = a point to turn to)
CHASE_MARKS = {
    'chase_start': {'pos': [5.0, 0.15, 3.0], 'face': [5.0, 11.6], 'note': "Leah's spawn: her street just south of her stoop, running south (the depot's streets behind her)"},
    'chase_eater_start': {'pos': [5.0, 0.15, -9.0], 'face': [5.0, 3.0], 'note': 'the eater behind her, north up her street'},
    'chase_cordon': {'pos': [17.6, 0.0, 24.5], 'face': [19.7, 24.5], 'note': 'in front of the police cordon across Cutler: the way 1.3 went is shut'},
    'chase_squeeze_in': {'pos': [12.05, 0.15, 30.2], 'face': [12.05, 31.8], 'note': 'the torn fence, street side (gap x 11.67..12.42, 1.9 m high: sideways, standing)'},
    'chase_squeeze_out': {'pos': [12.05, 0.15, 31.8], 'face': [14.5, 34.5], 'note': 'the torn fence, lot side'},
    'chase_vault_in': {'pos': [15.95, 0.15, 34.5], 'face': [17.25, 34.5], 'note': "the lot wall's west face at the notch (top 0.85 m above the slabs: 1.0 m above the road)"},
    'chase_vault_out': {'pos': [17.25, 0.15, 34.5], 'face': [20.5, 31.5], 'note': "the lot wall's east face at the notch"},
    'chase_lot_exit': {'pos': [20.5, 0.15, 30.4], 'face': [24.0, 27.0], 'note': "where lot_fence_4 stood: back onto Cutler east of the cordon (1.05 m between the post and the bin)"},
    'chase_crawl_in': {'pos': [49.5, 0.0, -29.4], 'face': [49.5, -32.6], 'note': "the collapsed scaffold's south mouth: crouch (1.25 m clear, 1.2 m wide)"},
    'chase_crawl_out': {'pos': [49.5, 0.0, -32.6], 'face': [49.5, -38.0], 'note': 'its north mouth'},
    'chase_okoye_seen': {'pos': [49.6, 0.0, -38.0], 'face': [32.85, -53.4], 'note': "Okoye's floodlights come into view past the corner: \"Leah! Run!\" (28 m to his door)"},
    'chase_catch': {'pos': [46.6, 0.15, -41.8], 'face': [32.85, -53.4], 'note': "the scripted catch: twenty yards (18 m) from his door, at the corner under the scaffold's last standing bay"},
    'chase_okoye_door': {'pos': [32.75, 0.21, -53.85], 'face': [46.6, -41.8], 'note': "Okoye in his open doorway on the step (SM_OkoyeRepair_Open SOCKET_Threshold), facing the corner"},
}
CHASE_PATH = {'points': [[5.0, 0.15, 3.0], [5.0, 0.15, 11.6], [5.0, 0.15, 19.5], [9.5, 0.0, 23.6], [12.05, 0.15, 29.6],
                         [12.05, 0.15, 31.8], [14.5, 0.15, 34.5], [15.95, 0.15, 34.5], [17.25, 0.15, 34.5], [20.5, 0.15, 32.3],
                         [20.5, 0.15, 30.4], [23.5, 0.0, 27.0], [36.0, 0.0, 26.2], [40.5, 0.0, 24.8], [50.7, 0.0, 22.0],
                         [50.7, 0.0, -26.0], [49.5, 0.0, -29.4], [49.5, 0.0, -32.6], [49.6, 0.0, -38.0], [46.6, 0.15, -41.8]],
              'speed': 3.4}  # her street to the catch (the eater's spline follows it); squeeze 5-6, vault 7-8, crawl 16-17

if '--marks' in __import__('sys').argv:
    print(json.dumps({'marks': CHASE_MARKS, 'paths': {'chase': CHASE_PATH}}, indent=2))
    raise SystemExit(0)

text = sets_text
m = re.search(r',\n    "curfew_route": \{.*?\n    \}(?=\n  \}\n\}\s*$)', text, re.S)
if m:
    text = text[: m.start()] + text[m.end():]
# chase_route sits before depot_nine (art/sets/depot_nine.py writes its set just before
# curfew_route, so both scripts reproduce the file whichever runs last), else just before
# curfew_route (the last set, which this script rewrites)
m = re.search(r'\n    "chase_route": \{.*?\n    \},', text, re.S) or re.search(r',\n    "chase_route": \{.*?\n    \}(?=\n  \}\n\}\s*$)', text, re.S)
if m:
    text = text[: m.start()] + text[m.end():]
tail = re.search(r'\n  \}\n\}\s*$', text)
assert tail, 'sets.json: unexpected tail'
if '\n    "depot_nine": {' in text:
    anchor = text.index('\n    "depot_nine": {')
    text = text[:anchor] + '\n' + dumps_set(chase_def, 'chase_route') + ',' + text[anchor:]
    tail = re.search(r'\n  \}\n\}\s*$', text)
    text = text[: tail.start()] + ',\n' + dumps_set(set_def) + text[tail.start():]
else:
    text = text[: tail.start()] + ',\n' + dumps_set(chase_def, 'chase_route') + ',\n' + dumps_set(set_def) + text[tail.start():]
json.loads(text)
with open(SETS, 'w') as f:
    f.write(text)
print(f'chase_route: {len(chase_rows)} rows, drops {", ".join(CHASE_DROPS)}')
print(f'curfew_route: {len(rows)} rows ({len(copied)} from main_street), {len(bake)} bake emitters, glows ' + ', '.join(f"{g['id']} {len(g['quads'])}" for g in glows))
