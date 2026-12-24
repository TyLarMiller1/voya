"""
Scene 2.6's Halcyon Depot 9 (and the loading bay 2.7's chase leaves from): writes the set
`depot_nine` in src/data/sets.json from the layout below (plain Python, no Blender):

    python3 art/sets/depot_nine.py

The rows are data; this script only places them. tests/depotNine.test.ts reruns it on a copy of
sets.json and fails on any difference: edit the script, never the rows. The set is written just
before `curfew_route` (art/sets/curfew_route.py rewrites the file's last set, so that one stays
last). The pieces are the depot kit (art/props/build_depot_kit.py, assets `model.depot.*`).

Frame: the depot's own (metres, +Y up, -Z north, floor top 0). The hall is x -2..38, z 0..-26
inside its walls (eaves 7.2 m), steel portal columns every 6 m. Behind the chain-link store
fence on the north wall (x 9..27) the suit store runs on north to z -50: the far rows, never
reached, carry the suits on into the fog so they read as thousands.
  - side door: south wall at x 0 (door_side: the leaf, hinged at x 0.49, swinging into the hall),
    badge_reader beside it, the EXIT sign over it.
  - charging rows: eight rows along z at x 7.0 .. 27.3 (2.9 m pitch: aisles 2.28 m clear between
    the rails' colliders), each three 5 m rails (rack_<row a..h><1..3>, 1 the south one) with
    1.5 m cross gaps at z -9..-10.5 and -15.5..-17; four rails of children's suits, three thinned.
    Four rails have a gap to hide in (rack_c1, f3, g1, h3: suitrail_nook), four are bare: the scene
    hangs its own suits on them (rack_b1, b3, e1, e3: suitrail_bare).
  - scanner gates facing west in two lines: row d (scanner_a south, scanner_d north) and row h
    (scanner_c south, scanner_b north), the rows' cross gaps stacked shut (shut_*): checked below.
  - cross aisles: z 0..-4 (south, walkway lines on z -2) and z -22..-26 (north, lines on z -24).
  - locker room: x -2..4, z -10..-18 (blockwork partitions, the door gap at z -15 on x 4);
    locker_bank_a, locker_bank_b (Peter's: its third locker), locker_peter (his door, hinged on
    z -14.41, closed), peter_note on his shelf.
  - shipping office: x 30..38, z -18..-26 (glazed partitions; office_door hinged at z -21.89),
    office_desk, manifests on it, desk_lamp, filing cabinet, chair.
  - loading bay: x 34..38, z -1..-12: roller shutters (z -1..-5 and -7..-11) on the east wall,
    bay_light over the hatching between them; Peter's phone is the scene's (suggested mark
    bay_phone at (35.6, 0, -6.0), under the lamp's pool).
Named rows: door_side, badge_reader, exit_door, exit_bay, rack_*, scanner_*, locker_bank_a,
locker_bank_b, locker_peter, peter_note, office_door, office_desk, manifests, desk_lamp,
bay_light, hb_* (the high-bay lamps), sign_depot9, cover_* (crouch cover), fence_*.
Tags: shell, roof, far (the store beyond the fence), rows, gates, lockers, office, bay, cover,
lamps, paint.
"""

import json
import math
import os
import re
import struct
from collections import deque

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SETS = os.path.join(ROOT, 'src', 'data', 'sets.json')
GLB = os.path.join(ROOT, 'public', 'assets', 'models', 'props', 'depot')
D = 'model.depot.'
rows = []


def r(asset, pos, rotY=0, tag=None, **kw):
    row = {'asset': D + asset, 'pos': [round(v, 4) for v in pos]}
    if rotY:
        row['rotY'] = rotY
    for k in ('scale', 'collide', 'soft', 'surface', 'emit', 'name'):
        if k in kw and kw[k] is not None:
            row[k] = kw[k]
    if tag:
        row['tag'] = tag
    rows.append(row)
    return row


# ---------------------------------------------------------------- the shell

H = 7.2
for x in range(0, 37, 6):
    for z in range(-3, -28, -6):
        r('floor_6', (x, 0, z), tag='shell')
        r('roofbay_6_duct' if x in (12, 24) else 'roofbay_6', (x, 0, z), tag='roof')
# south wall (faces north into the hall): the side door's bay at x 0
for x in range(0, 37, 6):
    r('wall_6_door' if x == 0 else ('wall_6_window' if x in (12, 24) else 'wall_6'), (x, 0, 0), 180, tag='shell')
# north wall: the store fence between x 9 and 27
for x in (0, 6, 30, 36):
    r('wall_6_window' if x == 30 else 'wall_6', (x, 0, -26), tag='shell')
for i, x in enumerate((10.5, 13.5, 16.5, 19.5, 22.5, 25.5)):
    r('fence_3_sign' if x == 16.5 else 'fence_3', (x, 0, -26), name=f'fence_{i}', tag='shell')
# west and east walls; the two roller shutters of the loading bay on the east
for z in (-3, -9, -15, -21, -27):
    r('wall_6_window' if z == -9 else 'wall_6', (-2, 0, z), 90, tag='shell')
    r('wall_6_roller' if z in (-3, -9) else 'wall_6', (38, 0, z), -90, tag='shell')
r('sign_depot9', (6.2, 4.2, -26), name='sign_depot9', tag='shell')
r('decal_seep', (-2, 1.2, -6.4), 90, tag='paint')
r('decal_seep', (32.4, 1.2, -26), tag='paint')
r('decal_seep', (21.0, 1.2, 0), 180, tag='paint')

# the suit store beyond the fence: walls, floor, roof, the first rails whole, then cards into the fog
for z in (-29, -35, -41, -47):
    r('wall_6', (9, 0, z), 90, tag='far')
    r('wall_6', (27, 0, z), -90, tag='far')
for x in (12, 18, 24):
    r('wall_6', (x, 0, -50), tag='far')
    for z in (-29, -35, -41, -47):
        r('floor_6', (x, 0, z), tag='far')
        r('roofbay_6', (x, 0, z), tag='far')
for x in (13, 18, 23):
    r('suitrail_kids' if x == 18 else 'suitrail_sparse', (x, 0, -28.6), emit='screen', tag='far', collide=False)
for k in range(8):
    z = -31.2 - 2.5 * k
    for x in (13, 18, 23):
        r('suitrail_far', (x, 0, z), emit='screen', tag='far', collide=False)

# ---------------------------------------------------------------- the charging rows

ROW_X = [7.0, 9.9, 12.8, 15.7, 18.6, 21.5, 24.4, 27.3]
SEG_Z = [-6.5, -13.0, -19.5]
KIDS = {('c', 2), ('f', 1), ('d', 3), ('g', 2)}
SPARSE = {('b', 2), ('e', 2), ('h', 1)}
# a gap among the suits to crouch in (scenes.json 2_6 marks hide_*, stealth.hides): by the first gate,
# in the guard's aisle, by the second line's south gate, and across from the office door (that one is
# also the one way through row h without a scanner: two guards watch it)
NOOK = {('c', 1), ('f', 3), ('g', 1), ('h', 3)}
# rails the scene hangs its own suits on (depot/hangingSuits.ts: they can move)
BARE = {('b', 1), ('b', 3), ('e', 1), ('e', 3)}
for i, x in enumerate(ROW_X):
    letter = 'abcdefgh'[i]
    for j, z in enumerate(SEG_Z):
        key = (letter, j + 1)
        asset = ('suitrail_kids' if key in KIDS else 'suitrail_sparse' if key in SPARSE else 'suitrail_nook' if key in NOOK
                 else 'suitrail_bare' if key in BARE else 'suitrail')
        r(asset, (x, 0, z), 90 if i % 2 == 0 else -90, emit='screen', name=f'rack_{letter}{j + 1}', tag='rows')

# two lines of gates across the hall, on row d and on row h: a gate on each walkway, the rows' cross
# gaps stacked shut, so the way east always goes through a scanner (or, on row h, the hide_h nook)
GATE_D, GATE_H = 15.7, 27.3
for name, x, z in (('scanner_a', GATE_D, -2.15), ('scanner_b', GATE_H, -23.95), ('scanner_c', GATE_H, -2.15), ('scanner_d', GATE_D, -23.95)):
    r('scannergate', (x, 0, z), -90, emit='sweep', name=name, tag='gates')
r('cratestack', (GATE_D, 0, -9.75), 90, name='shut_d_south', tag='gates')
r('barrels', (GATE_D, 0, -16.25), name='shut_d_north', tag='gates')
r('barrels', (GATE_H, 0, -9.75), 90, name='shut_h_south', tag='gates')
r('cratestack', (GATE_H, 0, -16.25), 90, name='shut_h_north', tag='gates')

# walkway lines on the cross aisles (the guards' beat), keep-clear hatching at the shutters
for x in (6, 12, 18, 24):
    r('decal_lane', (x, 0, -2.0), tag='paint')
    r('decal_lane', (x, 0, -24.0), tag='paint')
r('decal_lane', (30, 0, -2.0), tag='paint')
r('decal_hatch', (36.4, 0, -3), tag='paint')
r('decal_hatch', (36.4, 0, -9), tag='paint')
r('decal_tyre', (32.6, 0, -9.6), 30, tag='paint')
r('decal_oil', (33.4, 0, -13.2), tag='paint')
r('decal_oil', (19.9, 0, -12.2), 70, tag='paint')
r('decal_oil', (3.2, 0, -22.6), 140, tag='paint')
r('drain', (2.6, 0, -3.4), tag='paint')
r('drain', (17.15, 0, -9.75), tag='paint')
r('drain', (35.2, 0, -16.4), tag='paint')
r('decal_scuff', (0, 0, -0.9), tag='paint')
r('decal_scuff', (4.6, 0, -15.0), 90, tag='paint')
r('decal_scuff', (29.4, 0, -21.4), 90, tag='paint')

# ---------------------------------------------------------------- the side door

r('sidedoor', (0.49, 0, 0.1), 180, name='door_side', tag='shell')
r('badgereader', (0.85, 1.3, 0), 180, emit='led', name='badge_reader', tag='shell')
r('exitsign', (0, 2.45, 0), 180, emit='exit', name='exit_door', tag='lamps')
r('exitsign', (38, 5.3, -6.0), -90, emit='exit', name='exit_bay', tag='lamps')

# ---------------------------------------------------------------- locker room

for z, kind in ((-11, 'partition_2'), (-13, 'partition_2'), (-15, 'partition_2_door'), (-17, 'partition_2')):
    r(kind, (4, 0, z), 90, tag='lockers')
for x in (-1, 1, 3):
    r('partition_2', (x, 0, -10), tag='lockers')
    r('partition_2', (x, 0, -18), tag='lockers')
r('lockerbank', (-1.65, 0, -11.8), 90, name='locker_bank_a', tag='lockers')
r('lockerbank_open', (-1.65, 0, -14.8), 90, name='locker_bank_b', tag='lockers')
r('lockerdoor', (-1.404, 0, -14.41), 90, name='locker_peter', tag='lockers')
r('peter_note', (-1.65, 1.51, -14.6), 90, name='peter_note', tag='lockers')
r('bench', (0.3, 0, -13.6), 90, tag='lockers')
r('crate', (2.6, 0, -16.9), 4, name='cover_lockers', tag='cover')

# ---------------------------------------------------------------- shipping office

for z, kind in ((-19, 'officewall_2'), (-21, 'officewall_door'), (-23, 'officewall_2'), (-25, 'officewall_2')):
    r(kind, (30, 0, z), -90, tag='office')
for x in (31, 33, 35, 37):
    r('officewall_2', (x, 0, -18), 180, tag='office')
r('officedoor', (30, 0, -21.89), -90, name='office_door', tag='office')
# Phase 8 (the owner: "the door in the shipping building was hard to see"): a bulkhead lamp on the
# partition over the office door, the one warm light on that wall (its pool and its light on the
# leaf are scenes.json 2_6 bake `office_door_lamp`, glow `office_door_pool`)
r('baylamp', (29.94, 2.42, -21.45), -90, emit='lamp', name='office_light', tag='office')
r('officedesk', (35, 0, -25.3), name='office_desk', tag='office')
r('manifests', (34.95, 0.75, -25.15), name='manifests', tag='office')
r('desklamp', (34.9, 0.75, -25.6), emit='lamp', name='desk_lamp', tag='office')
r('officechair', (35.1, 0, -24.35), 170, tag='office')
r('filingcabinet', (37.55, 0, -22.0), -90, tag='office')

# ---------------------------------------------------------------- cover (crouch-high and over)

r('crate', (5.0, 0, -4.6), 10, name='cover_west_a', tag='cover')
r('cratestack', (2.4, 0, -6.6), name='cover_west_b', tag='cover')
r('palletstack', (5.3, 0, -21.4), 90, name='cover_west_c', tag='cover')
r('palletwrapped', (1.9, 0, -21.2), 15, name='cover_west_d', tag='cover')
r('palletwrapped', (0.4, 0, -24.4), -6, name='cover_west_e', tag='cover')
r('chargecabinet', (6.0, 0, -25.45), emit='led', name='cover_cab_a', tag='cover')
r('chargecabinet', (28.5, 0, -25.45), emit='led', name='cover_cab_b', tag='cover')
r('chargecabinet', (25.08, 0, -13.0), 90, emit='led', name='cover_cab_c', tag='cover')
r('crate', (10.74, 0, -13.0), 90, name='cover_aisle_a', tag='cover')
r('cablespool', (19.4, 0, -6.2), name='cover_aisle_b', tag='cover')
r('crate', (31.0, 0, -2.2), -8, name='cover_bay_a', tag='cover')
r('cratestack', (32.4, 0, -16.6), 3, name='cover_bay_b', tag='cover')
r('forklift', (33.4, 0, -13.6), 200, name='cover_forklift', tag='cover')
r('barrels', (36.6, 0, -15.6), name='cover_bay_c', tag='cover')
r('palletstack', (36.9, 0, -12.6), 90, name='cover_bay_d', tag='cover')
r('cablespool', (31.6, 0, -10.6), name='cover_bay_e', tag='cover')
r('palletwrapped', (31.2, 0, -6.2), 90, name='cover_bay_f', tag='cover')

# ---------------------------------------------------------------- lamps (the fittings; their light is the scene's)

for name, x, z in (('hb_west', 3, -5), ('hb_north', 17.15, -23.0), ('hb_bay', 34, -13), ('hb_lockers', 1, -21), ('hb_south', 22.95, -2.2),
                   ('hb_far', 18, -40)):
    r('highbay', (x, H, z), emit='lamp', name=name, tag='far' if name == 'hb_far' else 'lamps')
r('baylamp', (38, 4.6, -6.0), -90, emit='lamp', name='bay_light', tag='bay')

# ---------------------------------------------------------------- cull zones

cull = {
    'zones': [
        {'id': 'hall', 'rects': [{'minX': -2, 'maxX': 38, 'minZ': -26, 'maxZ': 0}], 'stand': [{'minX': -2, 'maxX': 38, 'minZ': -26, 'maxZ': 0}],
         'note': 'the charging hall, the locker room and the office inside it'},
        {'id': 'store', 'rects': [{'minX': 9, 'maxX': 27, 'minZ': -50, 'maxZ': -26}],
         'note': 'the suit store beyond the chain-link: seen, never reached (no stand box)'},
    ],
    'portals': [
        {'a': 'hall', 'b': 'store', 'z': -26, 'x1': 9, 'x2': 27, 'note': 'the store fence'},
    ],
}


# ---------------------------------------------------------------- checks

def assets_known():
    path = os.path.join(ROOT, 'src', 'data', 'assets.json')
    if not os.path.exists(path):
        return
    with open(path) as f:
        a = json.load(f)
    ids = set(a.get('assets', a).keys()) if isinstance(a, dict) else set()
    missing = sorted({row['asset'] for row in rows} - ids)
    assert not missing, f'assets.json lacks {missing}'


def glb_ucx(path):
    """The UCX_ boxes of a GLB in its own frame (three: +Y up), from the accessors' min/max."""
    with open(path, 'rb') as f:
        data = f.read()
    n = struct.unpack_from('<I', data, 12)[0]
    g = json.loads(data[20:20 + n])
    out = []
    for node in g.get('nodes', []):
        if not node.get('name', '').startswith('UCX_') or 'mesh' not in node:
            continue
        acc = g['accessors'][g['meshes'][node['mesh']]['primitives'][0]['attributes']['POSITION']]
        t = node.get('translation', [0, 0, 0])
        out.append(([acc['min'][i] + t[i] for i in range(3)], [acc['max'][i] + t[i] for i in range(3)]))
    return out


def blocked(rad):
    """A 10 cm grid of where her body (its radius `rad`) cannot stand, from every row's UCX boxes."""
    with open(os.path.join(ROOT, 'src', 'data', 'assets.json')) as f:
        srcs = {k: v.get('src') for k, v in json.load(f)['assets'].items()}
    cache = {}
    grid = bytearray(NX * NZ)
    for row in rows:
        if row.get('collide') is False:
            continue
        if row.get('name') in ('door_side', 'office_door', 'locker_peter'):
            continue     # hinged leaves: the scene swings them open (depotNine.ts leaf())
        # the GLB its asset names (assets.json src: the exact, case-sensitive file name)
        file = os.path.join(ROOT, 'public', 'assets', srcs.get(row['asset']) or 'missing.glb')
        if file not in cache:
            cache[file] = glb_ucx(file) if os.path.exists(file) else []
        a = math.radians(row.get('rotY', 0))
        c, s = math.cos(a), math.sin(a)
        px, py, pz = row['pos']
        for lo, hi in cache[file]:
            if hi[1] + py < 0.25 or lo[1] + py > 1.8:
                continue     # under a step or over her head
            pts = [(lx, lz) for lx in (lo[0], hi[0]) for lz in (lo[2], hi[2])]
            ws = [(px + c * lx + s * lz, pz - s * lx + c * lz) for lx, lz in pts]
            shut(grid, min(p[0] for p in ws) - rad, max(p[0] for p in ws) + rad, min(p[1] for p in ws) - rad, max(p[1] for p in ws) + rad)
    return grid


CELL = 0.1
X0, Z0, NX, NZ = -2.5, -26.5, 410, 270


def shut(grid, x0, x1, z0, z1):
    for i in range(max(0, math.ceil((x0 - X0) / CELL)), min(NX, int((x1 - X0) / CELL) + 1)):
        for j in range(max(0, math.ceil((z0 - Z0) / CELL)), min(NZ, int((z1 - Z0) / CELL) + 1)):
            grid[j * NX + i] = 1


def idx(x, z):
    return round((z - Z0) / CELL) * NX + round((x - X0) / CELL)


def flood(grid):
    start = idx(0, -1.2)
    assert not grid[start], 'depot_nine: the spawn inside the side door is not clear'
    seen = bytearray(NX * NZ)
    seen[start] = 1
    q = deque([start])
    while q:
        k = q.popleft()
        i, j = k % NX, k // NX
        for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ii, jj = i + di, j + dj
            if 0 <= ii < NX and 0 <= jj < NZ:
                kk = jj * NX + ii
                if not grid[kk] and not seen[kk]:
                    seen[kk] = 1
                    q.append(kk)
    return seen


GOALS = {'office (at the desk, short of the chair)': (35.0, -23.3), 'locker room (Peter\'s locker)': (-0.6, -14.6), 'loading bay (bay_phone)': (35.6, -6.0),
         'north cross aisle': (17.15, -24.0), 'aisle d-e': (17.15, -13.0), 'aisle a-b': (8.45, -13.0), 'aisle g-h': (25.85, -13.0),
         'hide_c': (12.8, -6.5), 'hide_f': (21.5, -19.5), 'hide_g': (24.4, -6.5), 'hide_h': (27.3, -19.5)}


def clearance():
    """Every goal reachable from inside the side door (5 cm to spare round her body); and no way east
    past row d but through one of its two arches, nor past row h but its arches or the hide_h nook."""
    if not os.path.isdir(GLB):
        print('depot_nine: no GLBs (art/props/build_depot_kit.py not run here): clearance check skipped')
        return
    seen = flood(blocked(0.35))
    bad = [g for g, (x, z) in GOALS.items() if not seen[idx(x, z)]]
    assert not bad, f'depot_nine: no way from the side door to {bad}'
    print(f'depot_nine: every goal ({len(GOALS)}) reachable from the side door')
    arch = 1.45
    for x, gates, extra in ((GATE_D, (-2.15, -23.95), ()), (GATE_H, (-2.15, -23.95), (-19.5,))):
        grid = blocked(0.29)
        for z in gates + extra:
            shut(grid, x - 0.2, x + 0.2, z - arch, z + arch)
        assert not flood(grid)[idx(35.0, -23.3)], f'depot_nine: a way round the gates at x {x}'
    print('depot_nine: no way round either line of gates')


assets_known()
clearance()

# ---------------------------------------------------------------- write

set_def = {
    'frame': "Scene 2.6's Halcyon Depot 9 (2.7 leaves from its loading bay): the depot's own frame (metres, +Y up, -Z north, floor 0). The hall x -2..38, z 0..-26, eaves 7.2; side door on the south wall at x 0; eight charging rows x 7.0..27.3 along z -4..-22; locker room x -2..4, z -10..-18; shipping office x 30..38, z -18..-26; loading bay x 34..38, z -1..-12 (roller shutters on the east wall); the suit store beyond the north fence (x 9..27) to z -50, never reached. Written by art/sets/depot_nine.py.",
    'cullCell': 6,
    'cull': cull,
    'placements': rows,
}


def dumps_set(s):
    out = ['    "depot_nine": {']
    keys = ['frame', 'cullCell', 'cull', 'placements']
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
        elif k == 'placements':
            out.append('      "placements": [')
            out.append(',\n'.join('        ' + json.dumps(p) for p in s['placements']))
            out.append('      ]')
        else:
            out.append(f'      {json.dumps(k)}: {json.dumps(s[k])}{comma}')
    out.append('    }')
    return '\n'.join(out)


with open(SETS) as f:
    text = f.read()
m = re.search(r'\n    "depot_nine": \{.*?\n    \},', text, re.S)
if m:
    text = text[: m.start()] + text[m.end():]
anchor = text.index('\n    "curfew_route": {')
text = text[:anchor] + '\n' + dumps_set(set_def) + ',' + text[anchor:]
json.loads(text)
with open(SETS, 'w') as f:
    f.write(text)
names = [row['name'] for row in rows if 'name' in row]
assert len(names) == len(set(names)), 'depot_nine: duplicate row names'
print(f'depot_nine: {len(rows)} rows, {len(names)} named')
