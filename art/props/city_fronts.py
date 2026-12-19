"""
city_fronts: the city's businesses and its later tenements, as data (pure Python, no Blender).

One table read by three scripts, so a front is described once:
  art/props/build_city_kit.py   builds each piece (SM_Shopfront_<Name>, SM_Tenement_<X>) from its row
  art/props/citykit_atlas.py    paints each business's fascia, window, door and sign furniture into
                                T_CityFronts_D (1024 x 512, M_CityFronts) at the regions packed here
  art/sets/curfew_route.py,     read `facade_info(kind)` (window columns, floors, top, lit signs) for
  art/sets/city_life.py         the lit windows, the night signs and the dressing

Owner's playtest 3 (docs/horror-direction.md, "The streets"): no business twice in a set, every
street its own trade. Main Street is the commercial street (the pharmacy on her corner, the
Halcyon fitting centre across from it, the liquor store at the checkpoint, check cashing across
from Okoye's, the pawn, the bakery, the chicken shop; the barber, the phone repair and a storefront
church west of her street); her street is residential (the corner store, the laundromat, the dry
cleaner at the Main end); Harlow is the scaffold side and the market side (the video shop closing
down under the scaffolding, the butcher, the market hall, the greengrocer); Cutler is the dead
street (the noodle house Peter passes, the electronics shop gutted by the fire that took the bus,
the travel agent and the shoe repair shuttered for good). The year is on props only: posters,
notices and dates (2017), never in a name.

A shop row (SHOPS): the piece's name, its width W (8 or 6 m), the ground floor's height G, the
storeys over it, the wall, the trim colour (pilasters, risers, the fascia board), the top
(cornice | bracket | flat | pediment), the ground floor's layout:
  right | left | centre   glass over a riser and a recessed door (the door at the right, left or
                          middle; 0.9 m deep with its threshold step, as the pawn's)
  half                    as right, the roller shutter half down over the glass
  shutter                 the roller shutter down over all of it
  boarded                 plywood over the window and the door
  burned                  as right, gutted by fire: soot up the front, the glass gone
  hall                    a market hall's gateway: a deep hall seen through a chain-link gate,
                          shuttered stall bays either side
the fascia's style (board | lightbox), the upper windows (K_WIN_ letters of T_CityKit_D), and the
sign furniture: ('blade', x, z) a sign on a bracket out over the footway, ('cross', x, z) the
pharmacy's cross, ('pole', x, z) the barber's pole, ('awning', x0, x1, z) a striped awning,
('banner', x, z, w, h) a cloth banner, ('plaque', x, z) a date stone on the parapet, ('ac', x, z).
`glow`: lit at night (the scene's glow decals: art/sets/curfew_route.py), as (x, z, w, h, group)
in the front's frame (x across, z up, on the face).

Regions: T_CityFronts_D is 1024 x 512 (power of two; filtered and mipmapped like the kit's
atlases). REG[name] is (x0, y0, x1, y1) in its pixels, rows bottom-up; `kit_region(r)` turns one
into the city kit's 256-unit atlas space (KMesh divides by 256: u = x / 1024 = (x / 4) / 256).
"""

FRONTS_W, FRONTS_H = 1024, 512

# tiling wall and trim surfaces (64 px = one 1.6 m repeat: 40 texels/m like the kit's walls;
# trims 32 px a 1.6 m repeat like K_TRIM)
TILES = ['paintbrick', 'stucco', 'darkbrick', 'renderblue', 'tile_green', 'tile_white', 'clad', 'ply']
TRIMS = ['oxblood', 'bottle', 'navy', 'cream', 'mustard', 'black', 'teal', 'red', 'grey', 'brown', 'purple', 'white']

# ---------------------------------------------------------------- the businesses

SHOPS = {
    'pharmacy': dict(
        piece='SM_Shopfront_Pharmacy', W=8, floors=2, wall='render', trim='white', top='cornice', layout='right',
        upper='ABADAC', furniture=[('cross', -3.55, 3.55), ('plaque', 0.0, None)],
        glow=[(-3.55, 3.55, 1.1, 1.1, 'green'), (-1.3, 1.75, 4.2, 2.0, 'cold')],
        note="the all-night pharmacy across Main from Okoye's: PHARMACY over 24 HR on a white board, the green cross out over the footway, shelves under strip light, a flu-shot poster dated 2017"),
    'liquor': dict(
        piece='SM_Shopfront_Liquor', W=8, floors=2, wall='brick', trim='black', top='flat', layout='left',
        upper='CADBAA', furniture=[('blade', 3.55, 3.4), ('ac', 2.6, 5.9)],
        glow=[(1.3, 1.9, 3.6, 1.4, 'red')],
        note="the liquor store on Main, the checkpoint's side: LIQUOR in red tubes behind bars, bottles and LOTTO cards, a beer blade sign"),
    'checks': dict(
        piece='SM_Shopfront_Checks', W=8, floors=2, wall='brick2', trim='navy', top='bracket', layout='right', fascia='lightbox',
        upper='ADABAE', furniture=[],
        note="check cashing on her street, a door up from the corner store: CHECKS CASHED yellow on blue, PAYDAY LOANS, bars on the glass, a tax-refund poster for 2017"),
    'halcyon': dict(
        piece='SM_Shopfront_Halcyon', W=8, floors=2, wall='render', trim='white', top='flat', layout='centre', fascia='lightbox',
        clad=True, upper='AAAAAA', furniture=[],
        glow=[(0.0, 3.25, 6.0, 0.8, 'cold'), (-2.4, 1.6, 2.3, 2.0, 'cold'), (2.4, 1.6, 2.3, 2.0, 'cold')],
        note="Halcyon's fitting centre: the one clean front on the street, white cladding, the sun mark, two faceless mannequins in this year's suits with their screens lit, FROM $299 2017 MODEL"),
    'bakery': dict(
        piece='SM_Shopfront_Bakery', W=8, floors=2, wall='brick', trim='cream', top='cornice', layout='right',
        upper='BAEACA', furniture=[('awning', -3.6, 1.2, 3.0)],
        note="Rosa's bakery: the striped awning, bare racks and a SOLD OUT card, two loaves left"),
    'takeaway': dict(
        piece='SM_Shopfront_Takeaway', W=6, floors=3, wall='paintbrick', trim='red', top='flat', layout='left', fascia='lightbox',
        upper='ACBADA', furniture=[],
        note="GOLDEN CHICKEN, the takeaway: a red and yellow lightbox, the menu boards in the window, grease on the glass"),
    'phone': dict(
        piece='SM_Shopfront_Phone', W=6, floors=3, wall='render', trim='grey', top='cornice', layout='right', fascia='lightbox',
        upper='ABAECA', furniture=[('blade', 2.75, 3.5)],
        note="phone repair: FIX MOBILE, REPAIR UNLOCK, cases on pegboard, SCREENS FIXED"),
    'barber': dict(
        piece='SM_Shopfront_Barber', W=6, floors=3, wall='darkbrick', trim='oxblood', top='bracket', layout='left',
        upper='ADABCA', furniture=[('pole', 2.65, 1.9)],
        note="SAL'S BARBER: the pole, the chair and the mirror through the glass, CUTS $12"),
    'church': dict(
        piece='SM_Shopfront_Church', W=8, floors=2, wall='stucco', trim='navy', top='pediment', layout='centre',
        upper='BBCBBA', furniture=[('plaque', 0.0, None)],
        note="a storefront church: NEW LIGHT GOSPEL hand-painted, nets and a plywood cross in the glass, ALL WELCOME SUNDAY 10AM"),
    'cleaners': dict(
        piece='SM_Shopfront_Cleaners', W=8, floors=2, wall='brick', trim='teal', top='cornice', layout='right',
        upper='ACABAD', furniture=[('blade', 3.55, 3.4)],
        note="SUPREME CLEANERS, 1 HOUR: rails of coats in plastic, the counter, a ticket machine"),
    'laundry_unused': None,
    'bar': dict(
        piece='SM_Shopfront_Bar', W=8, floors=2, wall='brick', trim='bottle', top='cornice', layout='boarded', tiles='tile_green',
        upper='CCACDC', furniture=[('blade', -3.55, 3.4)],
        note="THE ANCHOR, a corner bar boarded up: green tiles, plywood sprayed with tags and a CLOSED BY ORDER notice, the ALES blade sign rusting"),
    'hardware': dict(
        piece='SM_Shopfront_Hardware', W=8, floors=2, wall='brick2', trim='mustard', top='bracket', layout='left',
        upper='ABADAC', furniture=[('blade', -3.55, 3.4)],
        note="KOWALSKI HARDWARE, EST 1958: buckets, chain, a padlock display, KEYS CUT"),
    'video': dict(
        piece='SM_Shopfront_Video', W=8, floors=2, wall='paintbrick', trim='purple', top='flat', layout='right',
        upper='CACBAD', furniture=[('banner', 0.0, 2.72, 5.8, 0.42)],
        note="VIDEO PALACE closing down: whitewashed glass, EVERYTHING MUST GO, LAST DAY 30 SEPT 2017, a CLOSING DOWN SALE banner"),
    'butcher': dict(
        piece='SM_Shopfront_Butcher', W=8, floors=2, wall='brick', trim='red', top='cornice', layout='half', tiles='tile_white',
        upper='ABACAE', furniture=[],
        note="J. MORRIS & SON, FAMILY BUTCHER: white tiles, the shutter half down over an empty slab and the hooks"),
    'market': dict(
        piece='SM_Shopfront_Market', W=8, floors=2, wall='brick2', trim='bottle', top='pediment', layout='hall',
        upper='AACAAB', furniture=[('plaque', 0.0, None)],
        note="the HARLOW MARKET gateway: a deep hall of shut stalls under hanging bulbs behind a chain-link gate, 1931 on the date stone"),
    'greengrocer': dict(
        piece='SM_Shopfront_Greengrocer', W=8, floors=2, wall='stucco', trim='bottle', top='flat', layout='left',
        upper='ADAEAB', furniture=[('awning', -0.8, 3.6, 3.0)],
        note="FRESH FRUIT & VEG: the green awning, crates half empty, chalk prices"),
    'noodle': dict(
        piece='SM_Shopfront_Noodle', W=8, floors=2, wall='render', trim='red', top='cornice', layout='right',
        upper='ACABAD', furniture=[],
        note="the noodle house Peter passes (Closed. Still closed.): chairs up on the tables, paper lanterns, a CLOSED card"),
    'electronics': dict(
        piece='SM_Shopfront_Electronics', W=8, floors=2, wall='brick', trim='black', top='cornice', layout='burned',
        upper='CCCCCC', furniture=[],
        note="the electronics shop across from the bus, gutted the same night: soot up the front, the glass gone, the sign burned to ELEC"),
    'travel': dict(
        piece='SM_Shopfront_Travel', W=8, floors=2, wall='render', trim='teal', top='flat', layout='shutter',
        upper='ABCADA', furniture=[],
        note="SUNWAY TRAVEL, shuttered for good: a faded beach in the transom, a TO LET board"),
    'shoes': dict(
        piece='SM_Shopfront_Shoes', W=8, floors=2, wall='darkbrick', trim='brown', top='bracket', layout='shutter',
        upper='CABACA', furniture=[('blade', 3.55, 3.4)],
        note="SHOE REPAIR, KEYS CUT, shut: the boot blade sign, the shutter tagged"),
    'shuttered_b': dict(
        piece='SM_Shopfront_Shuttered_B', W=8, floors=2, wall='brick2', trim='grey', top='flat', layout='shutter',
        upper='ACAAAC', furniture=[],
        note="a shop nobody remembers: a blank board, FOR LEASE, the shutter down (the streets' far ends, in the fog)"),
}
del SHOPS['laundry_unused']

# ---------------------------------------------------------------- the later tenements

TENEMENTS = {
    'tenement_c': dict(
        piece='SM_Tenement_C', W=8, floors=3, wall='paintbrick', top='bracket', door='centre',
        note="painted brick (an old green going back to red), three storeys over a ground floor at grade, a bracketed cornice"),
    'tenement_d': dict(
        piece='SM_Tenement_D', W=6, floors=1, wall='stucco', top='flat', door='left',
        note="a low stucco house of two storeys between the tall ones, a parapet, the ground window barred"),
    'tenement_e': dict(
        piece='SM_Tenement_E', W=8, floors=4, wall='brick2', top='cornice', door='centre', bays=True,
        note="yellow brick with two bays up three floors, four storeys over the ground floor"),
    'tenement_f': dict(
        piece='SM_Tenement_F', W=6, floors=5, wall='darkbrick', top='flat', door='left', escape=True,
        note="tall and narrow: six storeys of sooted brick, a fire escape up the front"),
    'tenement_b2': dict(
        piece='SM_Tenement_B2', W=6, floors=3, wall='renderblue', top='cornice', door='left', like_b=True,
        note="SM_Tenement_B's house in a dusty blue render"),
}

# ---------------------------------------------------------------- the atlas's regions (pixels of T_CityFronts_D)


def _sizes():
    """(name, w, h) for every region, in the order they are packed."""
    out = [(f'tile_{t}' if not t.startswith('tile_') else t, 64, 64) for t in TILES]
    out += [(f'trim_{t}', 32, 32) for t in TRIMS]
    for k, s in SHOPS.items():
        W = s['W']
        out.append((f'{k}_fascia', 192 if W == 8 else 144, 24))
        if s['layout'] == 'hall':
            out.append((f'{k}_window', 96, 96))   # the hall's back: the stalls receding
            out.append((f'{k}_door', 64, 32))     # its side walls (stall shutters)
        elif s['layout'] == 'shutter':
            out.append((f'{k}_window', 64, 32))   # the transom / board over the shutter
        else:
            out.append((f'{k}_window', 128 if W == 8 else 96, 64))
            out.append((f'{k}_door', 32, 64))
        for fu in s['furniture']:
            kind = fu[0]
            if kind in ('blade', 'cross'):
                out.append((f'{k}_{kind}', 32, 32))
            elif kind == 'pole':
                out.append((f'{k}_pole', 16, 32))
            elif kind == 'awning':
                out.append((f'{k}_awning', 64, 32))
            elif kind == 'banner':
                out.append((f'{k}_banner', 128, 16))
            elif kind == 'plaque':
                out.append((f'{k}_plaque', 32, 16))
    return out


def _pack():
    """Shelf packing, tallest first (stable): deterministic, so painter and builder agree."""
    items = sorted(_sizes(), key=lambda t: -t[2])
    reg = {}
    x = y = 0
    shelf = 0
    for name, w, h in items:
        if x + w > FRONTS_W:
            x = 0
            y += shelf
            shelf = 0
        reg[name] = (x, y, x + w, y + h)
        x += w
        shelf = max(shelf, h)
    assert y + shelf <= FRONTS_H, f'T_CityFronts_D: {y + shelf} rows of {FRONTS_H}'
    return reg


REG = _pack()


def kit_region(r):
    """A T_CityFronts_D pixel region in the kit's 256-unit atlas space (KMesh divides UVs by 256)."""
    x0, y0, x1, y1 = r
    return (x0 * 256.0 / FRONTS_W, y0 * 256.0 / FRONTS_H, x1 * 256.0 / FRONTS_W, y1 * 256.0 / FRONTS_H)


# ---------------------------------------------------------------- facades, for the set scripts

def shop_top(s):
    return s.get('G', 3.9) + s['floors'] * 3.0 + 0.9


def upper_cols(W):
    return (-2.6, 0.0, 2.6) if W == 8 else (-1.4, 1.4)


def tenement_layout(t):
    """A later tenement's numbers: its ground floor's height, storey, top, window columns and floors' sills."""
    W = t['W']
    G = 0.3
    ST = 3.0
    n = t['floors']
    top = G + (n + 1) * ST + 0.3
    cols = (-2.6, 0.0, 2.6) if W == 8 else (-1.4, 1.4)
    if t.get('bays'):
        cols = (-2.3, 0.0, 2.3)
    sills = [G + fl * ST + 0.8 for fl in range(n + 1)]
    return {'G': G, 'ST': ST, 'top': top, 'cols': cols, 'sills': sills}


def facade_info(kind):
    """
    What the set scripts need of a front (kind = the asset id after model.city.): its width, the
    windows' centres (x, z) with their sizes for lit rooms, the floors as (sill, height) and the
    columns, the top, and its shop (for the dressing) or None. None for a kind that is no front.
    """
    for k, s in SHOPS.items():
        if s['piece'][3:].lower() == kind:
            W, G = s['W'], s.get('G', 3.9)
            cols = upper_cols(W)
            floors = [(G + 0.35 + fl * 3.0 + 0.7, 1.7) for fl in range(s['floors'])]
            wins = [(x, z + h / 2, 1.0, h) for z, h in floors for x in cols]
            # the kit's own AC units (`ac` furniture) sit under a window: no second one there
            kit_ac = {(min(range(len(floors)), key=lambda i: abs(floors[i][0] + 0.85 - f[2])), min(cols, key=lambda c: abs(c - f[1])))
                      for f in s['furniture'] if f[0] == 'ac'}
            return {'w': float(W), 'top': shop_top(s), 'cols': cols, 'floors': floors, 'windows': wins, 'shop': k,
                    'layout': s['layout'], 'glow': s.get('glow', []), 'awning': any(f[0] == 'awning' for f in s['furniture']),
                    'skip': set(), 'kit_ac': kit_ac, 'escape': None}
    for k, t in TENEMENTS.items():
        if k == kind and t.get('like_b'):
            floors = [(4.1, 1.7), (7.1, 1.7), (10.1, 1.7)]
            wins = [(1.2, 1.85, 1.1, 1.7)] + [(x, z + 0.85, 1.0, 1.7) for z, _ in floors for x in (-1.6, 1.4)]
            return {'w': 6.0, 'top': 12.1, 'cols': (-1.6, 1.4), 'floors': floors, 'windows': wins, 'shop': None,
                    'layout': None, 'glow': [], 'awning': False, 'escape': None, 'skip': set(), 'kit_ac': {(1, -1.6)}, 'feet': (0.2, 2.5)}
        if k == kind:
            L = tenement_layout(t)
            floors = [(z, 1.7) for z in L['sills'][1:]]
            # a bay (floors 1-3 at x +-2.3) stands 0.55 m proud: nothing hangs on its glass, no lit room behind it
            bays = {(fi, x) for fi in range(min(3, len(floors))) for x in (-2.3, 2.3)} if t.get('bays') else set()
            wins = [(x, z + 0.85, 1.0, 1.7) for fi, (z, _) in enumerate(floors) for x in L['cols'] if (fi, x) not in bays]
            kit_ac = {(1, 2.6)} if k == 'tenement_c' else set()
            return {'w': float(t['W']), 'top': L['top'], 'cols': L['cols'], 'floors': floors, 'windows': wins, 'shop': None,
                    'layout': None, 'glow': [], 'awning': False, 'escape': (-2.9, 0.4) if t.get('escape') else None,
                    'skip': bays, 'kit_ac': kit_ac}
    return None


WIDTH = {s['piece'][3:].lower(): float(s['W']) for s in SHOPS.values()}
WIDTH.update({k: float(t['W']) for k, t in TENEMENTS.items()})
