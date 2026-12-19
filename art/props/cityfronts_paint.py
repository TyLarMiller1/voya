"""
T_CityFronts_D (1024 x 512, M_CityFronts): the businesses of the city kit and the later
tenements' walls, painted from code like the kit's other atlases (citykit_atlas.Canvas: the
game's pixel font made bold for every word, hard-edged stains, drips, grain).

  tiles   painted brick, stucco, sooted brick, blue render, green and white glazed tiles,
          Halcyon's cladding, weathered plywood (64 px, one 1.6 m repeat, tileable)
  trims   twelve shop paints (32 px, one 1.6 m repeat): pilasters, risers, fascia boards
  shops   for each business of art/props/city_fronts.py: its fascia (the name, 192 x 24 for an
          8 m front: letters about 0.45 m tall, square on the wall), its window (what is behind
          the glass, 128 x 64 for 4.6 x 2.0 m), its door, and its signs (blade, cross, pole,
          awning, banner, date stone)

Regions come from city_fronts.REG (packed there, read by the kit builder too). Rows bottom-up.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np  # noqa: E402
from citykit_atlas import Canvas, bricks  # noqa: E402
import city_fronts as cf  # noqa: E402

REG = cf.REG


def R(name):
    return REG[name]


def size(r):
    return r[2] - r[0], r[3] - r[1]


# ---------------------------------------------------------------- helpers

def wear(p, r, k=1.0, drips=4, col='#1a1612'):
    w, h = size(r)
    p.mottle(r, max(4, w // 16), 0.1 * k, steps=3)
    if drips:
        p.runs(r, 0, w, h - 1, drips, (2, max(3, h // 3)), col, 0.35 * k)
    p.grain(r, 0.05 * k)


def board(p, r, bg, ink, lines, frame=None, shadow=None, k=1.0, gap=1):
    """A fascia: `lines` as (text, sx, sy[, colour[, bold]]), stacked and centred."""
    w, h = size(r)
    p.fill(r, bg)
    p.mottle(r, 8, 0.1, steps=3)
    if frame:
        p.frame(r, 0, 0, w, h, frame, 1)
    tot = sum(7 * ln[2] for ln in lines) + gap * (len(lines) - 1)
    y = max(1, (h - tot) // 2)
    for ln in lines:
        t, sx, sy = ln[0], ln[1], ln[2]
        col = ln[3] if len(ln) > 3 else ink
        bold = ln[4] if len(ln) > 4 else True
        while sx > 1 and p.sign_width(t, sx, bold=bold) > w - 4:
            sx -= 1   # too long for the board at that width: condensed, the height kept
        tw = p.sign_width(t, sx, bold=bold)
        assert tw <= w, (t, tw, w)
        p.sign_text(r, max(0, (w - tw) // 2), y, t, col, sx=sx, sy=sy, bold=bold, k=k, shadow=shadow)
        y += 7 * sy + gap


def text_c(p, r, y, t, col, sx=1, sy=1, bold=False, k=1.0, x=None, shadow=None):
    """Text centred across the region (or at x), y from the region's top."""
    w, _ = size(r)
    tw = p.sign_width(t, sx, bold=bold)
    p.sign_text(r, (w - tw) // 2 if x is None else x, y, t, col, sx=sx, sy=sy, bold=bold, k=k, shadow=shadow)


def text_w(p, t, sx=1, bold=False):
    return p.sign_width(t, sx, bold=bold)


def glass(p, r, k=0.5, streaks=3, tint='#8a98a2'):
    """What the glass does over a display: a cold sheen in diagonal bands, the corners darker."""
    w, h = size(r)
    reg = p.reg(r)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    rng = p.rng
    band = np.zeros((h, w), np.float32)
    for _ in range(streaks):
        c = rng.random() * (w + h)
        wd = 3 + rng.random() * 8
        band = np.maximum(band, np.clip(1 - np.abs(xx + yy * 0.8 - c) / wd, 0, 1))
    t = p.hex(tint)
    reg[:] = reg * (1 - 0.25 * k * band[:, :, None]) + t * (0.25 * k * band[:, :, None])
    edge = np.minimum(np.minimum(xx, w - 1 - xx), np.minimum(yy, h - 1 - yy))
    reg *= (0.78 + 0.22 * np.clip(edge / 6.0, 0, 1))[:, :, None]


def mullions(p, r, xs, col, t=2):
    _, h = size(r)
    for x in xs:
        p.rect(r, x, 0, x + t, h, col)


def bars(p, r, col='#26241f', step=7, t=1, rail=True):
    """A security grille over the glass: bars, rails, rust."""
    w, h = size(r)
    for x in range(step // 2, w, step):
        p.rect(r, x, 0, x + t, h, col)
        p.rect(r, x + t, 0, x + t + 1, h, '#000000', 0.25)
    if rail:
        for y in (3, h // 2, h - 4):
            p.rect(r, 0, y, w, y + 2, col)
    p.runs(r, 0, w, h - 5, 5, (3, 10), '#5a3a20', 0.4)


def whitewash(p, r, k=0.85, col='#c4c2b4'):
    """Glass whitewashed from inside: swirls of whiting, thin at the edges."""
    w, h = size(r)
    reg = p.reg(r)
    nz = p.tfbm(w, h, 10)
    a = np.clip(k * (0.55 + 0.6 * nz), 0, 1)[:, :, None]
    reg[:] = reg * (1 - a) + p.hex(col) * a
    for i in range(0, w, 5):
        y0 = int(h * 0.1 + (i * 37 % 13))
        p.line(r, (i, y0), (i + 6, min(h - 2, y0 + 20)), 0.85, '#d2d0c2')


def shelves(p, r, x0, x1, ys, palette, rng, item=(3, 6), gap=0.15, empty=0.0, shelf='#4a463c'):
    """Shelves (y = each shelf's top surface, rows up) stocked with boxes/bottles of `palette`."""
    for y in ys:
        p.rect(r, x0, y - 1, x1, y, shelf)
        p.rect(r, x0, y - 2, x1, y - 1, '#000000', 0.35)
        x = x0 + 1
        while x < x1 - 2:
            iw = int(item[0] + rng.random() * 2)
            ih = int(item[1] * (0.6 + 0.5 * rng.random()))
            if rng.random() > empty:
                c = palette[int(rng.random() * len(palette))]
                p.rect(r, x, y, min(x1, x + iw), y + ih, c)
                p.rect(r, x, y + ih - 1, min(x1, x + iw), y + ih, '#ffffff', 0.15)
                p.rect(r, min(x1, x + iw) - 1, y, min(x1, x + iw), y + ih, '#000000', 0.3)
            x += iw + (1 if rng.random() > gap else 2)


def poster_card(p, r, x, y, w, h, bg, lines, ink, fade=0.1):
    """A small card or poster stuck to the glass: `lines` as (text, bold) top to bottom."""
    p.rect(r, x, y, x + w, y + h, bg)
    p.rect(r, x, y, x + w, y + 1, '#000000', 0.3)
    yy = 2
    for t, bold in lines:
        tw = p.sign_width(t, bold=bold)
        reg = (r[0] + x, r[1] + y, r[0] + x + w, r[1] + y + h)
        p.sign_text(reg, max(0, (w - tw) // 2), yy, t, ink, bold=bold)
        yy += 8
    if fade:
        p.rect(r, x, y, x + w, y + h, '#c8c4b0', fade)


def door_glazed(p, r, frame, glass_col='#1e2428', card=None, card_ink='#7a2418', inside='#2a2a26', kick='#3a3630', bars_=False):
    """A shop door seen in its recess: frame, a tall glass panel (the dark shop through it), a kick panel, a handle, a card."""
    w, h = size(r)
    p.fill(r, frame)
    p.mottle(r, 4, 0.1, steps=3)
    p.rect(r, 3, 14, w - 3, h - 4, glass_col)
    p.rect(r, 4, 15, w - 4, 30, inside, 0.6)
    for i in range(10):
        p.rect(r, 4 + i, h - 8 - i, 6 + i, h - 7 - i, '#5a6670', 0.5)
    p.rect(r, 2, 2, w - 2, 12, kick)
    p.rect(r, 2, 12, w - 2, 13, '#000000', 0.4)
    p.rect(r, w - 6, 30, w - 4, 38, '#9a8a5a')
    if bars_:
        for x in range(5, w - 3, 4):
            p.rect(r, x, 14, x + 1, h - 4, '#24221e')
    if card:
        cw = min(w - 8, max(14, text_w(p, card) + 2))
        cx = (w - cw) // 2
        p.rect(r, cx, 34, cx + cw, 43, '#d0c8aa')
        p.sign_text((r[0] + cx, r[1] + 34, r[0] + cx + cw, r[1] + 43), max(0, (cw - text_w(p, card)) // 2), 1, card, card_ink, bold=False)
    p.grain(r, 0.05)


def chair_up(p, r, x, y, col='#3a2e26'):
    """A chair turned up on a table: the seat and four legs in the air."""
    p.rect(r, x, y, x + 9, y + 2, col)
    for dx in (0, 3, 6, 8):
        p.rect(r, x + dx, y + 2, x + dx + 1, y + 8, col)


def mannequin(p, r, x, y, s, screen=True, body='#2a2e36'):
    """A faceless mannequin in a Halcyon suit: head, shoulders, the chest panel (lit snow)."""
    reg = p.reg(r)
    hh, ww = reg.shape[:2]
    b = p.hex(body)
    for yy in range(int(26 * s)):
        t = yy / (26 * s)
        half = int((3.2 + 1.6 * (1 - abs(t - 0.6) * 1.5)) * s)
        for xx in range(x - half, x + half + 1):
            if 0 <= xx < ww and 0 <= y + yy < hh:
                reg[y + yy, xx] = b * (0.85 + 0.15 * (xx - x + half) / max(1, 2 * half))
    hy = y + int(26 * s)
    for yy in range(int(6 * s)):
        for xx in range(x - int(2.2 * s), x + int(2.2 * s) + 1):
            if 0 <= xx < ww and 0 <= hy + yy < hh:
                reg[hy + yy, xx] = p.hex('#d8d6cc') * 0.85
    if screen:
        rng = p.rng
        for yy in range(y + int(13 * s), y + int(21 * s)):
            for xx in range(x - int(2.6 * s), x + int(2.6 * s)):
                if 0 <= xx < ww and 0 <= yy < hh:
                    v = 0.55 + 0.45 * rng.random()
                    reg[yy, xx] = np.array([v * 0.86, v * 0.95, v], np.float32)


# ---------------------------------------------------------------- tiles and trims

def paint_tiles(p):
    rng = p.rng
    # painted brick: an old oxide green over red brick, flaking in patches (tileable)
    r = R('tile_paintbrick')
    bricks(p, r, '#7a3e2c', '#5a5448', 8, 4, 0.14, seed=41)
    reg = p.reg(r)
    w, h = size(r)
    nz = p.tfbm(w, h, 14)
    paint = nz > 0.38
    g = p.hex('#4c5e4a')
    reg[paint] = reg[paint] * 0.25 + g * 0.75
    edge = paint & ~(np.roll(paint, 1, 0) & np.roll(paint, -1, 0) & np.roll(paint, 1, 1) & np.roll(paint, -1, 1))
    reg[edge] *= 0.7
    p.streaks(r, 6, '#2a2a22', 0.18, (1, 2))
    p.grain(r, 0.05)
    # stucco: a pinkish beige gone grey, hairline cracks, tileable
    r = R('tile_stucco')
    p.fill(r, '#a08e7e')
    p.tmottle(r, 12, 0.08, steps=4)
    p.grain(r, 0.07)
    for _ in range(5):
        p.crack(r, int(rng.random() * 64), int(rng.random() * 64), 30, 0.6)
    p.streaks(r, 5, '#5a5048', 0.14, (1, 3))
    # sooted brick: purple-brown, black at the joints
    r = R('tile_darkbrick')
    bricks(p, r, '#4e3430', '#2a2624', 8, 4, 0.18, seed=43)
    p.tmottle(r, 16, 0.12, steps=3)
    p.streaks(r, 8, '#141210', 0.22, (1, 3))
    p.grain(r, 0.05)
    # render painted a dusty blue, blown in places
    r = R('tile_renderblue')
    p.fill(r, '#6a7a84')
    p.tmottle(r, 14, 0.1, steps=4)
    p.grain(r, 0.08)
    p.streaks(r, 7, '#3a4246', 0.18, (1, 3))
    for _ in range(3):
        p.crack(r, int(rng.random() * 64), int(rng.random() * 64), 24, 0.6)
    # glazed tiles: bottle green (the bar), white (the butcher): 4 x 4 texel tiles, crazed
    for nm, base, grout in (('tile_green', '#2e4a3a', '#1a221c'), ('tile_white', '#c8c8be', '#8a8a80')):
        r = R(nm)
        p.fill(r, base)
        reg = p.reg(r)
        reg[::5, :] = p.hex(grout)
        reg[:, ::5] = p.hex(grout)
        reg[2::5, 1::5] *= 1.12
        p.tmottle(r, 16, 0.08, steps=3)
        p.streaks(r, 4, '#3a3428', 0.15, (1, 2))
        p.grain(r, 0.04)
    # Halcyon's cladding: white composite panels, navy joints, too clean
    r = R('tile_clad')
    p.fill(r, '#d4d8da')
    reg = p.reg(r)
    reg[::32, :] = p.hex('#4a5666')
    reg[:, ::32] = p.hex('#4a5666')
    reg[1::32, :] *= 0.92
    p.tmottle(r, 32, 0.03, steps=4)
    # weathered plywood, boards joined every 32 texels, nail lines
    r = R('tile_ply')
    p.fill(r, '#8a7a5e')
    p.tmottle(r, 10, 0.12, steps=4)
    reg = p.reg(r)
    for x in range(64):
        reg[:, x] *= 0.94 + 0.06 * math.sin(x * 1.7)
    reg[:, ::32] = p.hex('#3a3226')
    for y in range(4, 64, 16):
        reg[y, 2::32] = p.hex('#2a2620')
        reg[y, 29::32] = p.hex('#2a2620')
    p.streaks(r, 6, '#4a4030', 0.25, (1, 3))
    p.grain(r, 0.06)
    # trims: a shop's paint over timber, chipped to the undercoat and grey wood
    paints = {'oxblood': '#5a2420', 'bottle': '#24392e', 'navy': '#22283a', 'cream': '#b4a888', 'mustard': '#9a7a32',
              'black': '#1c1c1a', 'teal': '#2a4a4c', 'red': '#7a2a22', 'grey': '#55585a', 'brown': '#4a3424',
              'purple': '#3e2a48', 'white': '#c4c6c2'}
    for k, c in paints.items():
        r = R(f'trim_{k}')
        p.fill(r, c)
        p.tmottle(r, 8, 0.1, steps=3)
        for _ in range(10):
            x, y = int(rng.random() * 30), int(rng.random() * 30)
            p.rect(r, x, y, x + 2, y + 1, '#6a6050', 0.7)
        p.grain(r, 0.06)


# ---------------------------------------------------------------- the businesses, one painter each

def pharmacy(p):
    rng = np.random.default_rng(101)
    board(p, R('pharmacy_fascia'), '#d8dcd6', '#1e6a3a', [('PHARMACY', 2, 2), ('OPEN 24 HOURS', 1, 1, '#3a4a42', False)], frame='#8a948e')
    wear(p, R('pharmacy_fascia'), 0.8, 3)
    r = R('pharmacy_window')
    w, h = size(r)
    p.fill(r, '#c8ccc4')
    p.rect(r, 0, 0, w, 4, '#6a6e66')
    shelves(p, r, 2, w - 40, [6, 20, 34, 48], ['#d8d4c4', '#3a6aa0', '#c43a32', '#e8e4d6', '#5a9a6a', '#d0b040'], rng, item=(3, 7))
    poster_card(p, r, w - 36, 22, 30, 32, '#e4e4dc', [('FLU', True), ('SHOTS', True), ('2017', False)], '#1e5a8a', 0.05)
    p.rect(r, w - 34, 8, w - 8, 16, '#1e6a3a')
    text_c(p, (r[0] + w - 34, r[1] + 8, r[0] + w - 8, r[1] + 16), 1, 'RX', '#e8ece6', bold=True)
    for x in range(4, w - 4, 16):
        p.rect(r, x, h - 3, x + 10, h - 2, '#f2f4f0')
    glass(p, r, 0.6)
    p.grain(r, 0.03)
    door_glazed(p, R('pharmacy_door'), '#c4c6c2', card='PUSH', card_ink='#1e6a3a', inside='#b8bcb4')
    r = R('pharmacy_cross')
    p.fill(r, '#141614')
    p.rect(r, 11, 3, 21, 29, '#2c9a4c')
    p.rect(r, 3, 11, 29, 21, '#2c9a4c')
    p.rect(r, 12, 4, 20, 28, '#5ac87a')
    p.rect(r, 4, 12, 28, 20, '#5ac87a')
    p.grain(r, 0.04)
    r = R('pharmacy_plaque')
    p.fill(r, '#8a8676')
    text_c(p, r, 4, '1926', '#3a3830', bold=True)
    wear(p, r, 1.0, 2)


def liquor(p):
    rng = np.random.default_rng(102)
    board(p, R('liquor_fascia'), '#1a1a18', '#c8c2b0', [('LIQUOR', 2, 2, '#c83a2a'), ('BEER  WINE  SPIRITS', 1, 1, '#b8b4a4', False)])
    wear(p, R('liquor_fascia'), 1.0, 5)
    r = R('liquor_window')
    w, h = size(r)
    p.fill(r, '#2a2622')
    shelves(p, r, 2, w - 2, [8, 24, 40], ['#3a5a2a', '#6a3a1a', '#2a2a2a', '#8a6a2a', '#5a1a1a', '#a89a70'], rng, item=(2, 10), gap=0.05)
    # LIQUOR in red tubes and LOTTO on a card, hung inside the glass
    p.rect(r, 8, 44, 70, 58, '#100c0a')
    p.sign_text(r, 12, 8, 'LIQUOR', '#ff5a3a', bold=True)
    p.sign_text(r, 12, 8, 'LIQUOR', '#ffb08a', bold=False, k=0.6)
    poster_card(p, r, w - 38, 34, 32, 18, '#d8c040', [('LOTTO', True), ('$ 40 M', False)], '#2a1a14', 0.0)
    bars(p, r, step=8)
    glass(p, r, 0.4)
    door_glazed(p, R('liquor_door'), '#1c1c1a', card='21+ ID', card_ink='#7a1a14', bars_=True)
    r = R('liquor_blade')
    p.fill(r, '#c8b880')
    p.frame(r, 0, 0, 32, 32, '#2a2622', 2)
    text_c(p, r, 6, 'COLD', '#7a1a14', bold=True)
    text_c(p, r, 17, 'BEER', '#1a1a18', bold=True)
    wear(p, r, 1.0, 3, '#5a3a20')


def checks(p):
    rng = np.random.default_rng(103)
    board(p, R('checks_fascia'), '#22407a', '#f2d040', [('CHECKS CASHED', 2, 2), ('PAYDAY LOANS  MONEY ORDERS', 1, 1, '#e8e8e0', False)], frame='#f2d040')
    wear(p, R('checks_fascia'), 0.7, 3)
    r = R('checks_window')
    w, h = size(r)
    p.fill(r, '#3a3a36')
    p.rect(r, 0, 0, w, 20, '#5a5850')
    poster_card(p, r, 4, 24, 34, 34, '#f2d040', [('TAX', True), ('REFUND', True), ('2017', True)], '#22407a', 0.05)
    poster_card(p, r, 44, 30, 36, 26, '#e8e6dc', [('CASH', True), ('TODAY', True)], '#b8261e', 0.05)
    poster_card(p, r, 86, 26, 36, 30, '#22407a', [('NO ID', True), ('NO', True), ('CHECK', True)], '#f2d040', 0.05)
    for i in range(3):
        x = 8 + i * 40
        p.rect(r, x, 4, x + 28, 18, '#2a2824')
        p.rect(r, x + 2, 6, x + 26, 16, '#4a6a5a', 0.6)
    bars(p, r, step=6)
    glass(p, r, 0.4)
    door_glazed(p, R('checks_door'), '#22283a', card='OPEN', card_ink='#22407a', bars_=True)


def halcyon(p):
    rng = np.random.default_rng(104)
    r = R('halcyon_fascia')
    w, h = size(r)
    p.fill(r, '#eef0f0')
    p.rect(r, 0, 0, w, 3, '#24344c')
    # the sun mark at the left, the name, the line under it
    reg = p.reg(r)
    cx, cy = 18, 13
    for y in range(h):
        for x in range(36):
            d = math.hypot(x - cx, y - cy)
            if d < 7:
                reg[y, x] = p.hex('#d8a040')
            elif d < 10 and (int(math.degrees(math.atan2(y - cy, x - cx)) + 360) // 30) % 2 == 0:
                reg[y, x] = p.hex('#d8a040') * 0.9
    p.sign_text(r, 40, 2, 'HALCYON', '#24344c', sx=2, sy=2)
    p.sign_text(r, 42, 17, 'FITTING CENTRE', '#4a5a72', bold=False)
    r = R('halcyon_window')
    w, h = size(r)
    p.fill(r, '#dfe4e8')
    yy = np.arange(h, dtype=np.float32)[:, None]
    p.reg(r)[:] *= (0.86 + 0.14 * yy / h)[:, :, None]
    p.rect(r, 0, 0, w, 6, '#b8bcc0')
    # two mannequins in this year's suit in each half (the window is two panes either side of the door)
    for x in (16, 44, 84, 112):
        mannequin(p, r, x, 6, 1.6)
    poster_card(p, r, 38, 42, 24, 16, '#24344c', [('$299', True)], '#eef0f0', 0.0)
    p.sign_text(r, 68, 2, 'STAY SAFE', '#24344c', bold=True)
    p.sign_text(r, 6, 54, '2017 MODEL', '#4a5a72', bold=False)
    glass(p, r, 0.35, 2, '#ffffff')
    r = R('halcyon_door')
    door_glazed(p, r, '#c8ccd0', glass_col='#b8c4cc', card='WELCOME', card_ink='#24344c', inside='#dfe4e8', kick='#9aa0a6')


def bakery(p):
    rng = np.random.default_rng(105)
    board(p, R('bakery_fascia'), '#efe6d0', '#7a2a22', [("ROSA'S BAKERY", 2, 2), ('BREAD  CAKES  SINCE 1971', 1, 1, '#5a4a3a', False)], frame='#7a2a22')
    wear(p, R('bakery_fascia'), 1.0, 5)
    r = R('bakery_window')
    w, h = size(r)
    p.fill(r, '#5a4a3a')
    for y in (10, 26, 42):
        p.rect(r, 4, y - 1, w - 4, y, '#2a2018')
        for x in range(6, w - 10, 12):
            if rng.random() < 0.12:
                p.rect(r, x, y, x + 9, y + 4, '#b8823a')
                p.rect(r, x + 1, y + 3, x + 8, y + 5, '#d8a45a')
            else:
                p.rect(r, x, y, x + 9, y + 1, '#c8bca0', 0.5)
    poster_card(p, r, w - 44, 46, 38, 12, '#e8e0cc', [('SOLD OUT', True)], '#7a2a22', 0.0)
    glass(p, r, 0.5)
    door_glazed(p, R('bakery_door'), '#b4a888', card='CLOSED', card_ink='#7a2a22')
    r = R('bakery_awning')
    w, h = size(r)
    p.fill(r, '#c8c0aa')
    p.stripes(r, 8, 4, '#8a2a22')
    p.rect(r, 0, 0, w, 8, '#8a2a22')
    text_c(p, (r[0], r[1], r[2], r[1] + 8), 0, 'BAKERY', '#e8e0cc', bold=False)
    wear(p, r, 1.0, 6, '#2a2018')


def takeaway(p):
    rng = np.random.default_rng(106)
    r = R('takeaway_fascia')
    board(p, r, '#b8261e', '#f2c838', [('GOLDEN CHICKEN', 2, 2, '#f2c838'), ('BURGERS  KEBAB  PIZZA', 1, 1, '#f2ece0', False)], frame='#f2c838', shadow='#4a0e0a')
    wear(p, r, 0.6, 3)
    r = R('takeaway_window')
    w, h = size(r)
    p.fill(r, '#3a2a22')
    # menu boards with photos and prices along the top, the counter below
    for i in range(3):
        x = 4 + i * 30
        p.rect(r, x, 34, x + 26, 60, '#1a1a18')
        for j in range(3):
            y = 36 + j * 8
            p.rect(r, x + 2, y, x + 9, y + 6, ['#c87a2a', '#a83a22', '#d8b04a'][(i + j) % 3])
            p.rect(r, x + 11, y + 2, x + 24, y + 3, '#e8e0cc')
    p.rect(r, 0, 0, w, 16, '#8a8478')
    p.rect(r, 0, 16, w, 18, '#c8c4b4')
    p.stain(r, 40, 24, 22, 8, '#8a7a4a', 0.3, 0.9, 0.5)
    glass(p, r, 0.4)
    door_glazed(p, R('takeaway_door'), '#7a2a22', card='CLOSED', card_ink='#b8261e')


def phone(p):
    rng = np.random.default_rng(107)
    r = R('phone_fascia')
    board(p, r, '#1e2a3a', '#e8ecf0', [('FIX MOBILE', 2, 2, '#58c8e8'), ('REPAIR  UNLOCK  CASES', 1, 1, '#e8ecf0', False)], shadow='#0a1018')
    wear(p, r, 0.6, 2)
    r = R('phone_window')
    w, h = size(r)
    p.fill(r, '#d0c8b8')
    # pegboard of phone cases
    reg = p.reg(r)
    reg[2:h - 2:3, 2:w - 30:3] *= 0.8
    for x in range(4, w - 34, 8):
        for y in range(8, h - 6, 14):
            p.rect(r, x, y, x + 5, y + 10, ['#2a2a2a', '#c83a6a', '#3a6aa0', '#e8e0cc', '#6a9a3a'][int(rng.random() * 5)])
            p.rect(r, x + 1, y + 7, x + 2, y + 9, '#000000', 0.5)
    poster_card(p, r, w - 30, 30, 26, 28, '#f2d040', [('SCRN', True), ('FIXED', True), ('$49', True)], '#1e2a3a', 0.0)
    glass(p, r, 0.5)
    door_glazed(p, R('phone_door'), '#55585a', card='OPEN', card_ink='#1e2a3a')
    r = R('phone_blade')
    p.fill(r, '#1e2a3a')
    p.rect(r, 10, 4, 22, 28, '#0a0e12')
    p.rect(r, 11, 7, 21, 25, '#58c8e8')
    p.rect(r, 14, 5, 18, 6, '#58c8e8')
    p.grain(r, 0.04)


def barber(p):
    board(p, R('barber_fascia'), '#2a1a18', '#e8dcc0', [("SAL'S BARBER", 2, 2, '#e8dcc0'), ('GENTS  CUTS  SHAVES', 1, 1, '#c8a870', False)], frame='#c8a870', shadow='#000000')
    wear(p, R('barber_fascia'), 1.0, 4)
    r = R('barber_window')
    w, h = size(r)
    p.fill(r, '#4a3e36')
    p.rect(r, 0, 0, w, 6, '#2a2420')
    p.rect(r, 10, 26, 56, 58, '#6a7a7e')      # the mirror on the back wall
    p.frame(r, 10, 26, 56, 58, '#2a2420', 2)
    # the chair: red seat, chrome base
    p.rect(r, 26, 6, 32, 10, '#8a8a84')
    p.rect(r, 20, 10, 40, 16, '#7a1e1a')
    p.rect(r, 22, 16, 38, 30, '#8a2420')
    p.rect(r, 18, 14, 22, 20, '#7a1e1a')
    p.rect(r, 38, 14, 42, 20, '#7a1e1a')
    poster_card(p, r, w - 30, 30, 26, 18, '#e8dcc0', [('CUTS', True), ('$12', True)], '#2a1a18', 0.0)
    glass(p, r, 0.5)
    door_glazed(p, R('barber_door'), '#5a2420', card='CLOSED', card_ink='#2a1a18')
    r = R('barber_pole')
    w, h = size(r)
    reg = p.reg(r)
    for y in range(h):
        for x in range(w):
            s = (x * 2 + y) % 12
            reg[y, x] = p.hex('#b8261e') if s < 4 else (p.hex('#2a4a8a') if s < 6 else p.hex('#e8e4da'))
    reg[:] *= (0.75 + 0.25 * np.sin(np.arange(w) / w * math.pi))[None, :, None]
    p.grain(r, 0.04)


def church(p):
    rng = np.random.default_rng(108)
    board(p, R('church_fascia'), '#2a3a5c', '#e8e4d6', [('NEW LIGHT GOSPEL', 2, 2), ('CHURCH OF THE LIVING WORD', 1, 1, '#d8c890', False)], frame='#d8c890')
    wear(p, R('church_fascia'), 1.0, 5)
    r = R('church_window')
    w, h = size(r)
    p.fill(r, '#b8ae94')
    # nets across both panes, a plywood cross in the left, a hand-lettered card in the right
    for y in range(0, h, 2):
        p.rect(r, 0, y, w, y + 1, '#c8c0a8', 0.6)
    for x in (24, 100):
        p.rect(r, x - 1, 0, x + 2, h, '#9a9078')
    p.rect(r, 28, 10, 34, 56, '#6a4a2a')
    p.rect(r, 20, 40, 42, 46, '#6a4a2a')
    poster_card(p, r, 74, 20, 46, 34, '#e8e4d6', [('ALL', True), ('WELCOME', True), ('SUN 10AM', False)], '#2a3a5c', 0.0)
    glass(p, r, 0.4)
    door_glazed(p, R('church_door'), '#22283a', glass_col='#a8a08a', card='PRAY', card_ink='#2a3a5c', inside='#b8ae94')
    r = R('church_plaque')
    p.fill(r, '#9a947e')
    text_c(p, r, 4, 'GRACE', '#2a2a26', bold=False)
    wear(p, r, 1.0, 2)


def cleaners(p):
    rng = np.random.default_rng(109)
    board(p, R('cleaners_fascia'), '#2a4a4c', '#e8e8e0', [('SUPREME CLEANERS', 2, 2), ('DRY CLEANING  1 HOUR', 1, 1, '#b8d0cc', False)], frame='#b8d0cc')
    wear(p, R('cleaners_fascia'), 1.0, 4)
    r = R('cleaners_window')
    w, h = size(r)
    p.fill(r, '#5a5a54')
    # the rail of coats in plastic, the counter in front
    p.rect(r, 0, 54, w, 56, '#8a8a84')
    for x in range(2, w - 4, 6):
        c = ['#3a3a42', '#6a5a4a', '#2a2a2a', '#8a7a6a', '#4a5a6a', '#7a3a3a'][int(rng.random() * 6)]
        ln = int(26 + rng.random() * 14)
        p.rect(r, x, 54 - ln, x + 5, 54, c)
        p.rect(r, x, 54 - ln, x + 5, 54, '#d8dcd8', 0.28)
        p.rect(r, x + 2, 54, x + 3, 57, '#8a8a84')
    p.rect(r, 0, 0, w, 14, '#a89a7a')
    p.rect(r, 0, 14, w, 16, '#6a5e4a')
    poster_card(p, r, 6, 18, 36, 12, '#e8e8e0', [('1 HOUR', True)], '#2a4a4c', 0.0)
    glass(p, r, 0.5)
    door_glazed(p, R('cleaners_door'), '#2a4a4c', card='CLOSED', card_ink='#2a4a4c')
    r = R('cleaners_blade')
    p.fill(r, '#e8e8e0')
    p.frame(r, 0, 0, 32, 32, '#2a4a4c', 2)
    p.line(r, (8, 10), (16, 24), 1.0, '#2a4a4c')
    p.line(r, (24, 10), (16, 24), 1.0, '#2a4a4c')
    p.rect(r, 7, 9, 25, 11, '#2a4a4c')
    p.rect(r, 15, 24, 17, 27, '#2a4a4c')
    wear(p, r, 1.0, 2, '#3a4040')


def bar(p):
    board(p, R('bar_fascia'), '#1e2e24', '#d8c890', [('THE ANCHOR', 2, 2, '#d8c890'), ('ALES  STOUT  SPIRITS', 1, 1, '#b8ae88', False)], frame='#d8c890')
    wear(p, R('bar_fascia'), 1.2, 6)
    # the window boarded: plywood sheets, tags, a CLOSED BY ORDER notice
    r = R('bar_window')
    w, h = size(r)
    p.fill(r, '#86765a')
    p.mottle(r, 10, 0.12, steps=4)
    for x in (0, 42, 86):
        p.rect(r, x, 0, x + 1, h, '#3a3226')
    for x in range(2, w, 14):
        p.rect(r, x, 4, x + 1, 5, '#2a2620')
        p.rect(r, x, h - 5, x + 1, h - 4, '#2a2620')
    p.line(r, (6, 8), (40, 40), 1.0, '#2a2a30')
    p.line(r, (7, 8), (41, 40), 1.0, '#2a2a30')
    p.sign_text(r, 50, 10, 'KRAZ', '#8a2a5a', sx=2, sy=2)
    poster_card(p, r, 92, 18, 30, 34, '#e8e6dc', [('CLOSED', True), ('BY', False), ('ORDER', True)], '#1e1e1e', 0.1)
    p.sign_text(r, 96, 44, '2017', '#3a3a36', bold=False)
    p.runs(r, 0, w, h - 2, 8, (6, 20), '#3a3226', 0.4)
    p.grain(r, 0.06)
    r = R('bar_door')
    w, h = size(r)
    p.fill(r, '#7a6a50')
    p.mottle(r, 6, 0.12, steps=4)
    p.rect(r, 0, 32, w, 33, '#3a3226')
    p.sign_text(r, 3, 10, 'NO', '#c8c4b4', bold=True)
    p.grain(r, 0.06)
    r = R('bar_blade')
    p.fill(r, '#1e2e24')
    p.frame(r, 0, 0, 32, 32, '#a89a6a', 1)
    text_c(p, r, 3, 'ALES', '#d8c890', bold=True)
    p.rect(r, 11, 12, 21, 26, '#a89a6a')       # a tankard
    p.rect(r, 21, 15, 24, 22, '#a89a6a')
    p.rect(r, 12, 13, 20, 22, '#3a2a18')
    wear(p, r, 1.2, 4, '#5a3a20')


def hardware(p):
    rng = np.random.default_rng(110)
    board(p, R('hardware_fascia'), '#9a7a32', '#1c1c1a', [('KOWALSKI HARDWARE', 2, 2), ('TOOLS  PAINT  LOCKS  EST 1958', 1, 1, '#2a2418', False)], frame='#2a2418')
    wear(p, R('hardware_fascia'), 1.0, 5)
    r = R('hardware_window')
    w, h = size(r)
    p.fill(r, '#4a4438')
    for x in range(30, w - 4, 4):     # chain hanging in loops
        p.rect(r, x, 30 + (x % 8 == 0) * 2, x + 2, 56, '#7a7a74', 0.8)
    for i in range(4):                # galvanised buckets on the floor
        x = 6 + i * 16
        p.rect(r, x, 2, x + 12, 16, '#9aa0a0')
        p.rect(r, x, 15, x + 12, 16, '#5a6060')
    for i in range(6):                # padlocks on a card
        x, y = 70 + (i % 3) * 14, 26 + (i // 3) * 14
        p.rect(r, x, y, x + 10, y + 12, '#d8d0b0')
        p.rect(r, x + 3, y + 2, x + 7, y + 7, '#b89a3a')
        p.rect(r, x + 4, y + 7, x + 6, y + 10, '#8a8a84')
    poster_card(p, r, 4, 40, 22, 16, '#e8e0c8', [('KEYS', True)], '#7a2418', 0.0)
    glass(p, r, 0.5)
    door_glazed(p, R('hardware_door'), '#9a7a32', card='CLOSED', card_ink='#1c1c1a', bars_=True)
    r = R('hardware_blade')
    p.fill(r, '#1c1c1a')
    p.rect(r, 6, 12, 26, 20, '#c8b880')         # a key
    p.rect(r, 6, 8, 12, 24, '#c8b880')
    p.rect(r, 8, 12, 10, 20, '#1c1c1a')
    p.rect(r, 20, 8, 22, 12, '#c8b880')
    p.rect(r, 24, 8, 26, 12, '#c8b880')
    text_c(p, r, 24, 'CUT', '#c8b880', bold=False)
    wear(p, r, 1.0, 2, '#5a3a20')


def video(p):
    board(p, R('video_fascia'), '#3e2a48', '#f2d040', [('VIDEO PALACE', 2, 2, '#f2d040'), ('DVD  BLU-RAY  GAMES  RENTALS', 1, 1, '#d8c8e0', False)], frame='#f2d040', shadow='#140a18')
    wear(p, R('video_fascia'), 1.0, 5)
    r = R('video_window')
    w, h = size(r)
    p.fill(r, '#3a3440')
    for x in range(4, w - 4, 6):        # shelves of cases behind the whitewash
        p.rect(r, x, 8, x + 4, 30, ['#2a3a6a', '#8a2a2a', '#1a1a1a', '#d8b040'][int(p.rng.random() * 4)])
    whitewash(p, r, 0.75)
    p.sign_text(r, 6, 6, 'EVERYTHING', '#b8261e', bold=True)
    p.sign_text(r, 6, 16, 'MUST GO', '#b8261e', sx=2, sy=2)
    p.sign_text(r, 6, 40, 'LAST DAY', '#2a2a30', bold=False)
    p.sign_text(r, 6, 49, '30 SEPT 2017', '#2a2a30', bold=False)
    p.sign_text(r, 86, 34, '70%', '#b8261e', sx=2, sy=2)
    p.sign_text(r, 92, 52, 'OFF', '#b8261e', bold=True)
    p.grain(r, 0.04)
    door_glazed(p, R('video_door'), '#3e2a48', glass_col='#a8a6a0', card='SALE', card_ink='#b8261e', inside='#c4c2b4')
    r = R('video_banner')
    w, h = size(r)
    p.fill(r, '#d8d4c4')
    p.rect(r, 0, 0, w, 2, '#b8261e')
    p.rect(r, 0, h - 2, w, h, '#b8261e')
    text_c(p, r, 4, 'CLOSING DOWN SALE', '#b8261e', bold=True)
    wear(p, r, 0.8, 4, '#5a5048')


def butcher(p):
    board(p, R('butcher_fascia'), '#7a2a22', '#efe8d8', [('J. MORRIS & SON', 2, 2), ('FAMILY BUTCHER  QUALITY MEATS', 1, 1, '#e8d8c0', False)], frame='#efe8d8')
    wear(p, R('butcher_fascia'), 1.0, 5)
    r = R('butcher_window')
    w, h = size(r)
    p.fill(r, '#d8d8d0')
    reg = p.reg(r)
    reg[::5, :] *= 0.88
    reg[:, ::5] *= 0.88
    p.rect(r, 0, 0, w, 18, '#e8e8e2')           # the empty slab
    p.rect(r, 0, 18, w, 20, '#8a8a84')
    for x in range(10, w - 10, 14):            # hooks on the rail, nothing on them
        p.rect(r, x, 50, x + 1, 56, '#6a6a66')
        p.rect(r, x - 1, 48, x + 2, 50, '#6a6a66')
    p.rect(r, 0, 56, w, 58, '#6a6a66')
    for x in (12, 40, 70):                     # plastic parsley along the slab
        p.rect(r, x, 18, x + 18, 21, '#3a7a3a')
    p.stain(r, 92, 10, 10, 4, '#8a6a5a', 0.3, 0.9, 0.5)
    glass(p, r, 0.5)
    door_glazed(p, R('butcher_door'), '#7a2a22', card='CLOSED', card_ink='#7a2a22')


def market(p):
    # the gateway's name board
    r = R('market_fascia')
    board(p, r, '#24392e', '#e0d098', [('HARLOW MARKET', 2, 2), ('STALLS  PRODUCE  FISH  FLOWERS', 1, 1, '#c8c0a0', False)], frame='#e0d098')
    wear(p, r, 1.2, 6)
    # the hall's far end seen down its aisle: stalls shut under hanging bulbs, the roof's trusses
    r = R('market_window')
    w, h = size(r)
    p.fill(r, '#1a1a18')
    reg = p.reg(r)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cx = w / 2
    vp = h * 0.42
    floor = yy < vp
    reg[floor] = p.hex('#2a2a26') * (0.6 + 0.4 * (1 - yy[floor] / vp))[:, None]
    for i in range(1, 7):                      # stall fronts receding either side
        t = i / 7
        x0 = int(cx - (cx - 2) * (1 - t))
        x1 = int(cx + (cx - 2) * (1 - t))
        top = int(vp + (h - vp) * (1 - t) * 0.7)
        bot = int(vp * t)
        col = ['#3a4a3a', '#4a3a2a', '#3a3a4a'][i % 3]
        p.rect(r, max(0, x0 - 6), bot, x0, top, col)
        p.rect(r, x1, bot, min(w, x1 + 6), top, col)
        p.rect(r, max(0, x0 - 6), top - 2, x0, top, '#c8b880')
        p.rect(r, x1, top - 2, min(w, x1 + 6), top, '#c8b880')
        by = int(top + 6 * (1 - t))
        if by < h - 2:
            p.rect(r, int(cx - 10 * (1 - t)) - 1, by, int(cx - 10 * (1 - t)) + 1, by + 2, '#ffd890')
            p.rect(r, int(cx + 10 * (1 - t)) - 1, by, int(cx + 10 * (1 - t)) + 1, by + 2, '#ffd890')
    for x in range(0, w, 16):
        p.line(r, (x, h - 1), (int(cx), int(vp + 8)), 0.5, '#3a3a34')
    p.grain(r, 0.05)
    # its side walls: the end stall's shutter and its board
    r = R('market_door')
    w, h = size(r)
    p.fill(r, '#5a5e5a')
    for y in range(0, h, 3):
        p.rect(r, 0, y, w, y + 1, '#3a3e3a')
    p.rect(r, 0, h - 7, w, h, '#24392e')
    text_c(p, r, 0, 'FISH', '#e0d098', bold=False)
    p.runs(r, 0, w, h - 8, 4, (4, 14), '#3a2a1a', 0.4)
    p.grain(r, 0.05)
    r = R('market_plaque')
    p.fill(r, '#a89a7a')
    p.frame(r, 0, 0, 32, 16, '#6a5e4a', 1)
    text_c(p, r, 4, '1931', '#3a3428', bold=True)
    wear(p, r, 1.0, 2)


def greengrocer(p):
    rng = np.random.default_rng(111)
    board(p, R('greengrocer_fascia'), '#24392e', '#e8e0c0', [('FRESH FRUIT & VEG', 2, 2), ('GREENGROCER  FLOWERS', 1, 1, '#c8d0a8', False)], frame='#e8e0c0')
    wear(p, R('greengrocer_fascia'), 1.0, 5)
    r = R('greengrocer_window')
    w, h = size(r)
    p.fill(r, '#3a3428')
    for row, y in enumerate((2, 22, 42)):      # tiers of crates, most of them empty
        for x in range(4, w - 4, 20):
            p.rect(r, x, y, x + 18, y + 12, '#8a6a42')
            p.rect(r, x, y + 4, x + 18, y + 5, '#5a4428')
            if rng.random() < 0.4:
                c = ['#b8642a', '#7a8a2a', '#a82a22', '#c8a830', '#4a6a2a'][int(rng.random() * 5)]
                for k in range(5):
                    xx = x + 2 + int(rng.random() * 13)
                    p.rect(r, xx, y + 8, xx + 3, y + 12, c)
            if rng.random() < 0.5 and y + 19 < h:
                p.rect(r, x + 1, y + 11, x + 17, y + 19, '#1a1a18')
                p.sign_text(r, x + 2, h - (y + 19), '50C', '#e8e8e0', bold=False)
    glass(p, r, 0.5)
    door_glazed(p, R('greengrocer_door'), '#24392e', card='CLOSED', card_ink='#24392e')
    r = R('greengrocer_awning')
    w, h = size(r)
    p.fill(r, '#d0ccb8')
    p.stripes(r, 8, 4, '#2a5a3a')
    p.rect(r, 0, 0, w, 8, '#2a5a3a')
    text_c(p, (r[0], r[1], r[2], r[1] + 8), 0, 'FRUIT VEG', '#e8e0c0', bold=False)
    wear(p, r, 1.0, 6, '#2a2018')


def noodle(p):
    rng = np.random.default_rng(112)
    board(p, R('noodle_fascia'), '#7a2a22', '#e8c860', [('NOODLE HOUSE', 2, 2), ('DUMPLINGS  SOUP  TAKE OUT', 1, 1, '#e8d8b0', False)], frame='#e8c860', shadow='#3a1410')
    wear(p, R('noodle_fascia'), 1.2, 6)
    r = R('noodle_window')
    w, h = size(r)
    p.fill(r, '#2e2622')
    p.rect(r, 0, 0, w, 6, '#3a2e26')
    for x in range(4, w - 20, 24):             # tables with the chairs up on them
        p.rect(r, x, 16, x + 20, 18, '#4a3a2e')
        p.rect(r, x + 9, 6, x + 11, 16, '#4a3a2e')
        chair_up(p, r, x + 1, 18)
        chair_up(p, r, x + 10, 18)
    for x in (16, 56, 96):                     # paper lanterns, unlit
        p.rect(r, x, 46, x + 10, 56, '#8a2a22')
        p.rect(r, x, 50, x + 10, 51, '#5a1a14')
        p.rect(r, x + 4, 56, x + 6, 64, '#2a2018')
    poster_card(p, r, w - 36, 28, 30, 12, '#e8e0cc', [('CLOSED', True)], '#7a2a22', 0.1)
    glass(p, r, 0.55)
    door_glazed(p, R('noodle_door'), '#7a2a22', card='CLOSED', card_ink='#7a2a22')


def electronics(p):
    # the fascia burned: the first letters left, the rest charred off the board
    r = R('electronics_fascia')
    board(p, r, '#1a1a1c', '#c8ccd0', [('ELECTRONICS', 2, 2), ('TV  AUDIO  PHONES  REPAIRS', 1, 1, '#a8acb0', False)])
    reg = p.reg(r)
    w, h = size(r)
    nz = p.tfbm(w, h, 10)
    xx = np.arange(w, dtype=np.float32)[None, :] / w
    burnt = (nz + xx * 1.1) > 0.95
    reg[burnt] = reg[burnt] * 0.12 + p.hex('#0e0c0a') * 0.88
    p.runs(r, 0, w, h - 1, 10, (4, 20), '#0a0a0a', 0.6)
    # the shop gutted: blackened walls, a melted set on its side, the floor ash
    r = R('electronics_window')
    w, h = size(r)
    p.fill(r, '#141210')
    p.mottle(r, 6, 0.3, steps=4)
    p.rect(r, 0, 0, w, 10, '#2a2622')
    p.speckle(r, 60, '#4a4440', 0.8)
    p.rect(r, 20, 10, 44, 26, '#1a1816')
    p.rect(r, 22, 12, 40, 24, '#0a0a0a')
    p.rect(r, 70, 10, 100, 18, '#262220')
    for x in range(0, w, 3):                   # soot climbing out of the frame
        ln = int(20 + 30 * p.rng.random())
        p.rect(r, x, h - ln, x + 2, h, '#050505', 0.5)
    for _ in range(6):                         # what glass is left in the corners
        x = int(p.rng.random() * w)
        p.line(r, (x, 0), (x + 8, 12), 0.7, '#6a7278')
    p.grain(r, 0.08)
    r = R('electronics_door')
    w, h = size(r)
    p.fill(r, '#1a1816')
    p.mottle(r, 4, 0.3, steps=3)
    p.rect(r, 3, 14, w - 3, h - 4, '#080706')
    p.rect(r, 2, 2, w - 2, 12, '#2a2622')
    p.grain(r, 0.08)


def travel(p):
    board(p, R('travel_fascia'), '#2a4a4c', '#e8d8a0', [('SUNWAY TRAVEL', 2, 2), ('FLIGHTS  CRUISES  HOLIDAYS', 1, 1, '#c8d8d0', False)], frame='#e8d8a0')
    wear(p, R('travel_fascia'), 1.4, 7)
    # over the shutter: a sun-bleached beach poster in the transom, the TO LET board pasted beside it
    r = R('travel_window')
    w, h = size(r)
    p.fill(r, '#8ab0b8')
    p.rect(r, 0, 0, w, 12, '#d8c890')
    p.rect(r, 0, 12, w, 14, '#e8e4d8')
    reg = p.reg(r)
    for y in range(h):
        for x in range(26):
            if math.hypot(x - 12, y - 22) < 5:
                reg[y, x] = p.hex('#e8c860')
    p.rect(r, w - 24, 2, w - 2, h - 2, '#d8d4c4')
    text_c(p, (r[0] + w - 24, r[1], r[2] - 2, r[3]), 6, 'TO', '#b8261e', bold=True)
    text_c(p, (r[0] + w - 24, r[1], r[2] - 2, r[3]), 16, 'LET', '#b8261e', bold=True)
    p.rect(r, 0, 0, w - 24, h, '#d8d4c4', 0.45)
    p.grain(r, 0.06)


def shoes(p):
    board(p, R('shoes_fascia'), '#4a3424', '#e0c890', [('SHOE REPAIR', 2, 2), ('HEELS  SOLES  KEYS CUT', 1, 1, '#c8b890', False)], frame='#e0c890')
    wear(p, R('shoes_fascia'), 1.2, 6)
    r = R('shoes_window')
    w, h = size(r)
    p.fill(r, '#4a3424')
    p.mottle(r, 6, 0.12, steps=3)
    text_c(p, r, 6, 'WHILE U WAIT', '#e0c890', bold=False)
    text_c(p, r, 18, 'SINCE 1964', '#c8b890', bold=False)
    wear(p, r, 1.2, 5)
    r = R('shoes_blade')
    p.fill(r, '#1c1c1a')
    p.rect(r, 8, 6, 14, 24, '#8a5a2a')         # a boot
    p.rect(r, 8, 6, 24, 11, '#8a5a2a')
    p.rect(r, 8, 5, 25, 7, '#2a1a10')
    p.frame(r, 0, 0, 32, 32, '#e0c890', 1)
    wear(p, r, 1.2, 3, '#5a3a20')


def shuttered_b(p):
    board(p, R('shuttered_b_fascia'), '#3a3c3c', '#8a8c88', [('', 1, 1)])
    wear(p, R('shuttered_b_fascia'), 1.4, 7)
    r = R('shuttered_b_window')
    w, h = size(r)
    p.fill(r, '#c8c4b4')
    p.frame(r, 0, 0, w, h, '#b8261e', 2)
    text_c(p, r, 4, 'FOR', '#b8261e', bold=True)
    text_c(p, r, 13, 'LEASE', '#b8261e', bold=True)
    text_c(p, r, 23, '555-0144', '#2a2a26', bold=False)
    wear(p, r, 1.0, 3)


PAINTERS = [pharmacy, liquor, checks, halcyon, bakery, takeaway, phone, barber, church, cleaners, bar, hardware,
            video, butcher, market, greengrocer, noodle, electronics, travel, shoes, shuttered_b]


def paint_fronts(path):
    """T_CityFronts_D: 1024 x 512, every region of city_fronts.REG painted."""
    import bpy
    p = Canvas(cf.FRONTS_W, seed=2017, base=(0.3, 0.3, 0.3))
    p.img = np.ones((cf.FRONTS_H, cf.FRONTS_W, 3), np.float32) * 0.3
    paint_tiles(p)
    for fn in PAINTERS:
        assert fn.__name__ in cf.SHOPS, fn.__name__
        fn(p)
    p.posterize(48)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    name = 'T_CityFronts_D'
    img = bpy.data.images.get(name) or bpy.data.images.new(name, cf.FRONTS_W, cf.FRONTS_H, alpha=False)
    rgba = np.ones((cf.FRONTS_H, cf.FRONTS_W, 4), np.float32)
    rgba[:, :, :3] = np.clip(p.img, 0, 1)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    return img
