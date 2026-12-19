"""
city_life: the dressing that makes the city kit's blocks lived in (Phase 8), written into
src/data/sets.json as two sets by this script. Run it after editing (and after
art/sets/curfew_route.py, whose rows it reads), then `npm run export:unreal`:

    python3 art/sets/city_life.py

  main_street_life   laid over `main_street` (1.1b)
  curfew_life        laid over `curfew_route` (1.3 at night, 2.2 by day, a thin layer in 2.7)

Same frame as those sets (main_street's world frame: metres, +Y up, -Z north, footway top
0.15, road 0). Every row hangs off a facade row of the base set: its dressing is drawn from a
random stream seeded by that facade's asset and position, so a building both sets share wears
the same washing, boards and posters in every scene.

What a facade may get (art/props/build_city_life.py, `model.life.*`):
  upstairs   plywood over a window, an AC unit and its rust, washing on a line, a dish, pigeons
             on a sill, damp and rust runs under sills, cables and Unity Night bunting across
             the street, a meter cupboard; glows `watchers` / `lit_rooms` (someone at the glass
             with their suit on: tex.window.watchers)
  the street posters over posters on shutters, the shops' displays behind their glass, an awning,
             litter, handbills, wet newspaper, oil, weeds at the wall's foot, bag piles, relief
             boxes, a mattress, a dumped set, steam grates, the ROOMS blade sign
Tags (a scene's placeSet filter): `life_flat` (cards of 2-4 triangles), `life_wall`,
`life_span`, `life_ground` (solid things with colliders), `life_day` (pigeons: never at night),
`life_sign`, `life_steam`.

Nothing solid is put within CLEAR m of a walked line: every `paths` entry, mark, spawn and
trigger of scenes 1_1b, 1_3, 2_2 and 2_7 (scenes.json), so the route sweeps and the walkers
keep their lanes; only flat cards and wall pieces go there. The same test keeps them off every `citizen_*` mark
(where someone stands) since marks are walked lines' ends.
"""

import json
import math
import os
import random
import re
import sys
import zlib

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'props'))
import city_fronts as cf  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SETS = os.path.join(ROOT, 'src', 'data', 'sets.json')
SCENES = os.path.join(ROOT, 'src', 'data', 'scenes.json')
C = 'model.city.'
L = 'model.life.'
CLEAR = 1.0
UNDERPASS_X = 60
SPAN = 13.0

with open(SETS) as f:
    sets_text = f.read()
data = json.loads(sets_text)
with open(SCENES) as f:
    scenes = json.load(f)['scenes']

# ---------------------------------------------------------------- facades (the kit's own layout)
# x of each window column, (sill z, height) of each floor's windows, the top, in the facade's
# frame (art/props/build_city_kit.py: x across, z up from its base, the street toward -y)
FACADES = {
    'tenement_a': {'w': 8.0, 'top': 12.5, 'cols': (-2.6, 0.0, 2.6), 'floors': [(1.65, 1.75), (4.65, 1.75), (7.65, 1.75), (10.65, 1.75)],
                   'skip': {(0, 0.0)}, 'kit_ac': {(2, 2.6)}, 'escape': (-3.55, 0.75), 'feet': (-3.3, 3.3)},
    'tenement_b': {'w': 6.0, 'top': 12.1, 'cols': (-1.6, 1.4), 'floors': [(4.1, 1.7), (7.1, 1.7), (10.1, 1.7)],
                   'skip': set(), 'kit_ac': {(1, -1.6)}, 'escape': None, 'feet': (0.2, 2.5)},
    'shopfront_pawn': {'w': 8.0, 'top': 10.8, 'cols': (-2.6, 0.0, 2.6), 'floors': [(4.95, 1.7), (7.95, 1.7)], 'skip': set(), 'kit_ac': set(), 'escape': None, 'shop': 'pawn'},
    'shopfront_laundry': {'w': 8.0, 'top': 10.8, 'cols': (-2.6, 0.0, 2.6), 'floors': [(4.95, 1.7), (7.95, 1.7)], 'skip': set(), 'kit_ac': {(1, 0.0)}, 'escape': None, 'shop': 'laundry'},
    'shopfront_shuttered': {'w': 8.0, 'top': 10.8, 'cols': (-2.6, 0.0, 2.6), 'floors': [(4.95, 1.7), (7.95, 1.7)], 'skip': set(), 'kit_ac': set(), 'escape': None, 'shop': 'shut'},
    'corner_store': {'w': 8.0, 'top': 10.6, 'cols': (-2.6, 0.0, 2.6), 'floors': [(4.85, 1.7), (7.85, 1.7)], 'skip': set(), 'kit_ac': set(), 'escape': None, 'shop': 'corner'},
}
# the named businesses and the later tenements (art/props/city_fronts.py, the kit's own numbers):
# a business's `shop` is its key there, dressed by its own glass (only the generic shuttered front
# takes the posters and an awning here)
for _kind in cf.WIDTH:
    _i = cf.facade_info(_kind)
    FACADES[_kind] = {'w': _i['w'], 'top': _i['top'], 'cols': _i['cols'], 'floors': _i['floors'], 'skip': _i['skip'],
                      'kit_ac': _i['kit_ac'], 'escape': _i['escape'], 'feet': _i.get('feet', (-_i['w'] / 2 + 0.6, _i['w'] / 2 - 0.6))}
    if _i['shop']:
        FACADES[_kind]['shop'] = 'shut' if _i['shop'] == 'shuttered_b' else _i['shop']
# Halcyon's fitting centre is the one clean front: nothing boarded, rusted or hung on its windows
FACADES['shopfront_halcyon']['skip'] = {(fi, x) for fi in range(len(FACADES['shopfront_halcyon']['floors'])) for x in FACADES['shopfront_halcyon']['cols']}
# solid pieces: the radius of their footprint (m) for the clearance test
SOLID = {'bag_pile': 1.0, 'crates': 0.75, 'mattress': 0.75, 'dumped_tv': 0.4}


def lines_of(ids):
    """Every walked line and stood-on point of the scenes that lay these sets: segments [(x0, z0, x1, z1)]."""
    segs = []
    for sid in ids:
        s = scenes.get(sid, {})
        for p in (s.get('paths') or {}).values():
            pts = p['points']
            for a, b in zip(pts, pts[1:]):
                segs.append((a[0], a[2], b[0], b[2]))
        for m in (s.get('marks') or {}).values():
            if 'pos' in m:
                segs.append((m['pos'][0], m['pos'][2], m['pos'][0], m['pos'][2]))
        for sp in (s.get('spawns') or {}).values():
            segs.append((sp['pos'][0], sp['pos'][2], sp['pos'][0], sp['pos'][2]))
        for t in (s.get('triggers') or []):
            if isinstance(t, dict) and 'pos' in t:
                segs.append((t['pos'][0], t['pos'][2], t['pos'][0], t['pos'][2]))
        for it in (s.get('interactables') or []):
            if isinstance(it, dict) and 'pos' in it:
                segs.append((it['pos'][0], it['pos'][2], it['pos'][0], it['pos'][2]))
    return segs


def seg_dist(px, pz, s):
    x0, z0, x1, z1 = s
    dx, dz = x1 - x0, z1 - z0
    d2 = dx * dx + dz * dz
    t = 0.0 if d2 < 1e-9 else max(0.0, min(1.0, ((px - x0) * dx + (pz - z0) * dz) / d2))
    return math.hypot(px - (x0 + dx * t), pz - (z0 + dz * t))


def build(base_id, scene_ids, far_tags):
    base = data['sets'][base_id]['placements']
    walked = lines_of(scene_ids)
    solids = [(p['pos'][0], p['pos'][2], 1.6) for p in base if p['asset'][len(C):] in ('car_sedan', 'car_sedan_b', 'car_covered', 'bus_stop', 'bus_burned', 'scaffold_bay', 'tree_bare', 'road_works')]
    # the kerb's furniture counts wider (1.75 m): a pile at the wall abreast of a bin at the kerb would
    # leave less than 1.5 m of footway between them (1.1b's footway sweep)
    solids += [(p['pos'][0], p['pos'][2], 1.75) for p in base if p['asset'][len(C):] in ('trash_can', 'bin_bags', 'hydrant', 'newsbox', 'street_lamp', 'barrier_jersey', 'barrier_crowd', 'hoarding', 'fence_chain_link', 'cone')]
    fronts = [p for p in base if p['asset'][len(C):] in FACADES]
    rows, watchers, lit = [], [], []
    count = {}

    def world(p, bx, by, bz):
        """A point of facade row p's frame (x across, y into the wall, z up) in the world."""
        th = math.radians(p.get('rotY', 0))
        lx, lz = bx, -by
        return [round(p['pos'][0] + lx * math.cos(th) + lz * math.sin(th), 3), round(p['pos'][1] + bz, 3), round(p['pos'][2] - lx * math.sin(th) + lz * math.cos(th), 3)]

    seen = {}

    def put(p, asset, bx, by, bz, tag, yaw=0.0, **kw):
        if asset == 'pigeons_ledge':
            # one roost in three is kept (56 triangles each; counted, not rolled, so nothing else moves)
            seen['pigeons'] = seen.get('pigeons', 0) + 1
            if seen['pigeons'] % 3 != 1:
                return None
        pos = world(p, bx, by, bz)
        row = {'asset': L + asset, 'pos': pos}
        ry = (p.get('rotY', 0) + yaw) % 360
        if ry > 180:
            ry -= 360
        if abs(ry) > 1e-6:
            row['rotY'] = round(ry, 2)
        for k in ('scale', 'collide', 'soft', 'emit', 'name'):
            if k in kw:
                row[k] = kw[k]
        row['tag'] = tag
        rows.append(row)
        count[asset] = count.get(asset, 0) + 1
        return row

    def free(p, bx, by, radius):
        """May a solid of `radius` stand at this spot of the facade's frame? Clear of every walked line and of the base set's furniture."""
        x, _, z = world(p, bx, by, 0)
        if any(seg_dist(x, z, s) < CLEAR + radius for s in walked):
            return False
        return all(math.hypot(x - sx, z - sz) > radius + sr for sx, sz, sr in solids)

    def opposite(p):
        """Is there a front facing this one across a 13 m street? (a span needs both walls)"""
        x, _, z = world(p, 0, -SPAN, 0)
        return any(math.hypot(q['pos'][0] - x, q['pos'][2] - z) < 4.2 and abs(((q.get('rotY', 0) - p.get('rotY', 0)) % 360) - 180) < 1 for q in fronts)

    for p in fronts:
        kind = p['asset'][len(C):]
        F = FACADES[kind]
        tag = p.get('tag', '')
        far = tag in far_tags
        if tag == 'cutler_far' and p['pos'][0] > UNDERPASS_X:   # 2.2 lays the underpass's portal over these two fronts (petersRouteLogic.routeKeep)
            continue
        rng = random.Random(zlib.crc32(f"{kind}:{p['pos'][0]:.2f}:{p['pos'][2]:.2f}".encode()))
        R = rng.random
        boarded = set()
        # ---- upstairs, window by window
        for fi, (zs, wh) in enumerate(F['floors']):
            for cx in F['cols']:
                if (fi, cx) in F['skip']:
                    continue
                roll = R()
                on_escape = F['escape'] is not None and F['escape'][0] < cx < F['escape'][1] and fi >= 1
                if roll < 0.12:
                    put(p, 'ply_board_a' if R() < 0.55 else 'ply_board_b', cx, 0, zs - 0.03, 'life_wall')
                    boarded.add((fi, cx))
                elif roll < 0.19 and (fi, cx) not in F['kit_ac'] and not on_escape and not far:
                    put(p, 'ac_unit', cx, 0, zs + 0.02, 'life_wall')
                elif roll < 0.25 and not on_escape and not far:
                    put(p, 'pigeons_ledge', cx, 0.02, zs, 'life_day')
                elif roll < 0.36 and fi <= 2:
                    q = {'size': [0.92, round(wh - 0.1, 3)], 'pos': world(p, cx, 0.12, zs + wh / 2), 'ry': p.get('rotY', 0), 'c': round(0.6 + 0.4 * R(), 2)}
                    cell = rng.choice([0, 0, 1, 2, 3, 4, 7, 7, 5, 6])
                    q['cell'] = cell
                    (lit if cell in (5, 6) else watchers).append(q)
                if fi >= 2 and R() < 0.16 and (fi, cx) not in boarded:
                    put(p, 'run_damp', cx + (R() - 0.5) * 0.3, 0, zs - 0.1 - 3.3, 'life_flat')
                elif fi >= 1 and R() < 0.1:
                    put(p, 'run_rust', cx + (R() - 0.5) * 0.4, 0, zs - 0.1 - 2.7, 'life_flat')
        # washing between two windows, a floor or two up, clear of the fire escape
        if not far and len(F['cols']) >= 2 and R() < 0.3:
            fi = rng.choice([i for i in range(len(F['floors'])) if F['floors'][i][0] > 4])
            xa, xb = (F['cols'][-2], F['cols'][-1])
            if F['escape'] is None or xa > F['escape'][1] - 0.2:
                put(p, 'laundry', (xa + xb) / 2, 0, F['floors'][fi][0] - 0.25, 'life_wall')
        if not far and R() < 0.22:
            xs = F['cols']
            put(p, 'sat_dish', (xs[0] + xs[1]) / 2 + (R() - 0.5) * 0.3, 0, F['floors'][-1][0] + 0.5 + R() * 0.6, 'life_wall')
        if R() < 0.2 and not far:
            put(p, 'pigeons_ledge', (R() - 0.5) * (F['w'] - 2), -0.2, F['top'] - (0.26 if 'shop' not in F else 0.21), 'life_day')
        # ---- across the street
        if not far and p.get('rotY', 0) in (-90, 180) and opposite(p):   # from the east and south fronts only: one span a pair
            if R() < 0.34:
                put(p, 'cable_span', (R() - 0.5) * 3, 0, 8.4 + R() * 2.4, 'life_span')
            elif R() < 0.1:
                put(p, 'bunting', (R() - 0.5) * 3, 0, 7.2 + R() * 0.8, 'life_span')
        # ---- the street
        shop = F.get('shop')
        if shop == 'pawn':
            put(p, 'display_pawn', -1.3, 0.0, 0.6, 'life_flat')
        elif shop == 'laundry':
            put(p, 'display_laundry', -1.3, 0.0, 0.6, 'life_flat')
            put(p, 'awning', 0.0, -0.24, 2.2, 'life_wall')
        elif shop in ('shut', 'corner'):
            if R() < 0.62:
                put(p, 'posters_a' if R() < 0.5 else 'posters_b', (-0.6 if shop == 'corner' else 0.4) + (R() - 0.5) * 0.8, -0.05, 0.55 + R() * 0.25, 'life_flat')
            if shop == 'shut' and R() < 0.3 and not far:
                put(p, 'awning', 0.0, -0.26, 2.25, 'life_wall')
        if kind in ('tenement_b', 'tenement_b2') and R() < 0.3 and not far:
            put(p, 'meter_box', 2.45, 0, 0.9, 'life_wall')
        if far:
            continue
        lo, hi = F.get('feet', (-F['w'] / 2 + 0.6, F['w'] / 2 - 0.6))
        if R() < 0.42:
            put(p, 'weeds', rng.choice([lo, hi]) + (R() - 0.5) * 0.4, 0, 0.0, 'life_flat')
        for _ in range(2 if R() < 0.3 else 1):
            if R() < 0.7:
                put(p, rng.choice(['litter_a', 'litter_b', 'litter_a', 'leaflets', 'newspaper']), (R() - 0.5) * (F['w'] - 1.8), -(0.75 + R() * 1.5), 0.0, 'life_flat', yaw=R() * 360)
        if R() < 0.3:   # the gutter: what the rain carries to the kerb (the road, 0.15 down)
            put(p, rng.choice(['litter_b', 'newspaper', 'leaflets', 'oil']), (R() - 0.5) * (F['w'] - 1), -(3.25 + R() * 0.5), -0.15, 'life_flat', yaw=R() * 360)
        if R() < 0.14:
            put(p, 'oil', (R() - 0.5) * 6, -(5.2 + R() * 2.4), -0.15, 'life_flat', yaw=R() * 360)
        # solids, hard against the wall, only where nobody's line passes
        roll = R()
        solid = None
        if roll < 0.16:
            solid = ('bag_pile', rng.choice([lo, hi]), -0.72, 0.0)
        elif roll < 0.26:
            solid = ('crates', rng.choice([lo, hi]), -0.38, R() * 30 - 15)
        elif roll < 0.33:
            solid = ('mattress', rng.choice([lo, hi]) * 0.9, -0.02, 0.0)
        elif roll < 0.4:
            solid = ('dumped_tv', rng.choice([lo, hi]) + (R() - 0.5), -0.55, R() * 360)
        if solid and free(p, solid[1], solid[2], SOLID[solid[0]]):
            kw = {'soft': True} if solid[0] in ('bag_pile', 'mattress') else {}
            put(p, solid[0], solid[1], solid[2], 0.0, 'life_ground', yaw=solid[3], **kw)
            x, _, z = world(p, solid[1], solid[2], 0)
            solids.append((x, z, SOLID[solid[0]]))
    return rows, watchers, lit, count, fronts, world, put, free


def special(base_id, rows, fronts, world, put, free, picks):
    """The few hand-picked pieces: steam grates on the footway, the ROOMS sign (named rows)."""
    for name, asset, (fx, fz), (bx, by, bz), tag, kw in picks:
        p = min(fronts, key=lambda q: math.hypot(q['pos'][0] - fx, q['pos'][2] - fz))
        if math.hypot(p['pos'][0] - fx, p['pos'][2] - fz) > 0.6:
            raise SystemExit(f'{base_id}: no facade at {fx}, {fz} for {name}')
        put(p, asset, bx, by, bz, tag, name=name, **kw)


def glow_list(watchers, lit, variant_note):
    ATLAS = {'falloff': 'atlas', 'atlas': 'tex.window.watchers', 'grid': [4, 2], 'fogFloor': 0.3}
    out = []
    if watchers:
        out.append({'id': 'watchers', 'color': '#c8dcff', 'opacity': 0.8, **ATLAS, 'quads': watchers,
                    'note': 'someone standing at an upstairs window with their suit on (tex.window.watchers cells 0-4, 7): the screen and what it lights of them; the scene re-rolls each one\'s level like static' + variant_note})
    if lit:
        out.append({'id': 'lit_rooms', 'color': '#fff0e0', 'opacity': 0.7, **ATLAS, 'quads': lit,
                    'note': 'a room with its light on by day and a shape against it, or a set left on (cells 5, 6)' + variant_note})
    return out


def dumps_set(s, set_id):
    out = [f'    "{set_id}": {{']
    keys = [k for k in ['frame', 'cullCell', 'glows', 'placements'] if k in s]
    for i, k in enumerate(keys):
        comma = ',' if i < len(keys) - 1 else ''
        if k == 'glows':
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


SCENE_IDS = ['1_1b', '1_3', '2_2', '2_7']
FAR = ('far_street_south', 'far_alleys', 'far_main_west', 'far_main_east', 'cutler_far')

text = sets_text
for set_id, base_id, picks in (
    ('main_street_life', 'main_street', [
        ('rooms_sign', 'blade_sign', (25.5, -40.5), (-0.1, 0.0, 4.4), 'life_sign', {'emit': 'sign'}),
        ('steam_main', 'steam_grate', (25.5, -40.5), (2.4, -2.2, 0.0), 'life_steam', {}),
        ('steam_street', 'steam_grate', (-6.5, -19.0), (1.5, -2.2, 0.0), 'life_steam', {}),
    ]),
    ('curfew_life', 'curfew_route', [
        ('rooms_sign', 'blade_sign', (25.5, -40.5), (-0.1, 0.0, 4.4), 'life_sign', {'emit': 'sign'}),
        ('steam_main', 'steam_grate', (25.5, -40.5), (2.4, -2.2, 0.0), 'life_steam', {}),
        ('steam_harlow', 'steam_grate', (57.5, -29.5), (0.0, -2.2, 0.0), 'life_steam', {}),
        ('steam_cutler', 'steam_grate', (25.5, 18.0), (0.0, -2.2, 0.0), 'life_steam', {}),
    ]),
):
    rows, watchers, lit, count, fronts, world, put, free = build(base_id, SCENE_IDS, FAR)
    special(base_id, rows, fronts, world, put, free, picks)
    s = {
        'frame': f"The lived-in dressing of `{base_id}` (same frame: main_street's world frame, metres, +Y up, -Z north, footway top 0.15, road 0), laid over it. Written by art/sets/city_life.py from the base set's facade rows: never edit the rows, edit the script. Tags: life_flat (cards), life_wall, life_span (cables, bunting), life_ground (solids), life_day (pigeons), life_sign, life_steam.",
        'cullCell': 12,
        'glows': glow_list(watchers, lit, ''),
        'placements': rows,
    }
    m = re.search(r'\n    "%s": \{.*?\n    \},' % set_id, text, re.S)
    if m:
        text = text[: m.start()] + text[m.end():]
    anchor = text.index('\n    "peter_route": {')
    text = text[:anchor] + '\n' + dumps_set(s, set_id) + ',' + text[anchor:]
    print(f'{set_id}: {len(rows)} rows, watchers {len(watchers)}, lit rooms {len(lit)}; ' + ', '.join(f'{k} {v}' for k, v in sorted(count.items())))
json.loads(text)
with open(SETS, 'w') as f:
    f.write(text)
