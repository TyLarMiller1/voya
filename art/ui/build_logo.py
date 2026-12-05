"""
The title logotype, DISTORTED LIGHT, built from code like every other asset (no font).

    python3 art/ui/build_logo.py          (numpy only; Blender's bundled python works too)

Writes art/textures/T_Logo_DistortedLight.png (the source; Unreal: a UMG texture, filter
Nearest, no mips) and public/assets/ui/T_Logo_DistortedLight.png (assets.json `ui.logo`).

240 x 64 px at the game's own pixel (the title card shows it one image pixel per HUD
pixel: 320 x 240 view, so it is drawn on the same grid as everything else):
  - DISTORTED: hand-built letterforms, not a typeface. Heavy condensed capitals drawn as
    polygons and rasterised to the pixel grid: stems of uneven weight (the left stems
    heavier than the right, the bars heavier at the top than the bottom), clipped
    corners, an irregular width per letter, the cream of an old CRT caption darkening
    toward the foot in four dithered steps, grime eating the lower edges. TV static
    lives in the counters only (D, O, R, D). A tracking tear slips one band of rows
    through T and O two pixels sideways, with a red/cyan chroma split at its ends.
  - LIGHT: stamped into a small worn nicotine-yellow label plate with two rivets, like the
    maker's plate on a distortion suit's screen housing, between two amber rules.
Every random mark is seeded: the script reproduces the file exactly.
"""

import os
import struct
import zlib

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
W, H = 240, 64
rng = np.random.default_rng(1998)


def hexc(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32)


def poly_mask(polys, ox, oy, s, w, h):
    """Union of polygons (glyph units, y down) scaled by s and offset, sampled at pixel centres."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32) + 0.5
    union = np.zeros((h, w), bool)
    for poly in polys:
        inside = np.zeros((h, w), bool)
        p = [(ox + x * s, oy + y * s) for x, y in poly]
        n = len(p)
        for i in range(n):
            x0, y0 = p[i]
            x1, y1 = p[(i + 1) % n]
            if y0 == y1:
                continue
            cond = (yy >= min(y0, y1)) & (yy < max(y0, y1))
            xi = x0 + (yy - y0) * (x1 - x0) / (y1 - y0)
            inside ^= cond & (xx < xi)
        union |= inside
    return union


def R(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


# Glyphs: (width, [solid polygons], [cut polygons]) in units of a 22-unit cap height.
# Hand-set: left stems 5, right stems 4, top bars 4, bottom bars 3-4, corners clipped.
GLYPHS = {
    'D': (18, [[(0, 0), (12, 0), (18, 6), (18, 16), (12, 22), (0, 22)]],
          [[(5, 4), (11, 4), (14, 7), (14, 15), (11, 18.5), (5, 18.5)]]),
    'I': (6, [[(0, 0), (6, 0), (6, 22), (0.5, 22)]], []),
    'S': (16, [R(2, 0, 16, 4), R(0, 2, 5, 11.5), R(1.5, 9, 14, 13), R(11, 11, 16, 20), R(0, 18.5, 14, 22), R(11.5, 3, 16, 7), R(0, 15, 5, 19)],
          [[(0, 0), (3, 0), (0, 3)], [(16, 22), (13, 22), (16, 19)], [(5, 4), (6.5, 4), (5, 5.5)]]),
    'T': (16, [R(0, 0, 16, 5), R(5, 5, 10.5, 22)], [[(0, 5), (0, 3.5), (1.5, 5)]]),
    'O': (18, [[(4, 0), (14, 0), (18, 4), (18, 18), (14, 22), (4, 22), (0, 18), (0, 4)]],
          [[(6.5, 4), (11.5, 4), (14, 6.5), (14, 15.5), (11.5, 18.5), (6.5, 18.5), (5, 16), (5, 6.5)]]),
    'R': (17, [R(0, 0, 5, 22), [(0, 0), (12, 0), (17, 4), (17, 9.5), (13, 13.5), (0, 13.5)], [(7.5, 12.5), (12.5, 12.5), (17, 22), (11.5, 22)]],
          [[(5, 4), (11, 4), (12.5, 5.5), (12.5, 8.5), (11, 10), (5, 10)]]),
    'E': (14, [R(0, 0, 5, 22), R(0, 0, 14, 4), R(0, 9, 11, 12.5), R(0, 18.5, 14.5, 22)], []),
}
WORD = 'DISTORTED'
S = 1.27           # unit -> pixels (cap height 28 px)
GAP = 3.2          # units between letters
KERN = {('T', 'O'): -1.2, ('O', 'R'): -0.4, ('R', 'T'): -0.8}
LIFT = [0, -1, 0, 0, 1, 0, -1, 0, 1]  # a pixel up or down per letter: set by hand, not by a font


def build():
    img = np.zeros((H, W, 3), np.float32)
    alpha = np.zeros((H, W), np.float32)
    # ---- DISTORTED
    widths = [GLYPHS[c][0] for c in WORD]
    total = sum(widths) + GAP * (len(WORD) - 1) + sum(KERN.get((a, b), 0) for a, b in zip(WORD, WORD[1:]))
    x = (W - total * S) / 2
    top = 4
    ink = np.zeros((H, W), bool)
    counters = np.zeros((H, W), bool)
    letter_of = np.full((H, W), -1, np.int32)
    for i, c in enumerate(WORD):
        w, solids, cuts = GLYPHS[c]
        oy = top + LIFT[i]
        m = poly_mask(solids, x, oy, S, W, H)
        if cuts:
            m &= ~poly_mask(cuts, x, oy, S, W, H)
        # counters: inside the glyph's outer hull but not ink (D, O, R)
        if c in 'DOR':
            hull = poly_mask([solids[0] if c != 'R' else solids[1]], x, oy, S, W, H)
            counters |= hull & ~m
        ink |= m
        letter_of[m] = i
        x += (w + GAP + (KERN.get((c, WORD[i + 1]), 0) if i + 1 < len(WORD) else 0)) * S
    # grime: bites out of the lower edges and a few pocks (a worn caption card, not a clean font)
    edge_lo = ink & ~np.roll(ink, -1, 0)
    bite = edge_lo & (rng.random((H, W)) < 0.18)
    ink &= ~bite
    pock = ink & (rng.random((H, W)) < 0.012)
    # the tracking tear: rows 14-16 of the word through T and O slip 2 px right (less, and the O's
    # left stroke would break and the O read as a 3)
    band = np.zeros((H, W), bool)
    t_cols = np.where((letter_of == 3) | (letter_of == 4))[1]
    bx0, bx1 = t_cols.min() - 1, t_cols.max() + 4
    band[top + 14:top + 17, bx0:bx1] = True
    moved_ink = np.zeros_like(ink)
    moved_cnt = np.zeros_like(counters)
    moved_ink[:, 2:] = (ink & band)[:, :-2]
    moved_cnt[:, 2:] = (counters & band)[:, :-2]
    ink = (ink & ~band) | moved_ink
    counters = (counters & ~band) | (moved_cnt & ~ink)
    red = np.zeros_like(ink)
    cyan = np.zeros_like(ink)
    red[:, :-1] = moved_ink[:, 1:]
    cyan[:, 1:] = moved_ink[:, :-1]
    red &= ~ink
    cyan &= ~ink & ~red
    # ---- colours: cream, four dithered steps darker toward the foot, a hot top edge
    bayer = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], np.float32) / 16
    steps = [hexc('#f4ead4'), hexc('#ded2b8'), hexc('#c4b698'), hexc('#a6977a')]
    yy, xx = np.mgrid[0:H, 0:W]
    f = np.clip((yy - top) / 28.0, 0, 0.999) * 3
    lv = np.floor(f + bayer[yy % 4, xx % 4]).astype(int).clip(0, 3)
    cream = np.stack(steps)[lv]
    img[ink] = cream[ink]
    edge_hi = ink & ~np.roll(ink, 1, 0)
    img[edge_hi] = hexc('#fff8ea')
    img[pock] = hexc('#7c705c')
    img[ink & np.roll(edge_lo, 0, 0) & ~edge_hi] *= 0.82
    alpha[ink] = 1
    # static in the counters: phosphor-grey snow, dim, never brighter than the letters
    snow = rng.random((H, W)).astype(np.float32)
    snow = np.where(snow < 0.5, snow * 0.35, 0.18 + snow * 0.5)
    img[counters] = (snow[counters, None] * hexc('#c8d4dc'))
    alpha[counters] = 1
    img[red] = hexc('#d8281e') * 0.85
    alpha[red] = 0.85
    img[cyan] = hexc('#28b4d8') * 0.8
    alpha[cyan] = 0.75
    # ---- LIGHT on a maker's plate
    py0, ph, pw = 40, 17, 72
    px0 = (W - pw) // 2
    plate = np.zeros((H, W), bool)
    plate[py0:py0 + ph, px0:px0 + pw] = True
    for cy, cx in ((py0, px0), (py0, px0 + pw - 1), (py0 + ph - 1, px0), (py0 + ph - 1, px0 + pw - 1), (py0 + ph - 1, px0 + pw - 2)):
        plate[cy, cx] = False  # worn corners
    pcol = np.zeros((H, W, 3), np.float32) + hexc('#bd8732')
    mott = rng.random((H, W)).astype(np.float32)
    pcol *= (0.9 + 0.14 * mott)[:, :, None]
    pcol[py0, :] = hexc('#d9a95a')
    pcol[py0 + ph - 1, :] = hexc('#7a5226')
    pcol[:, px0] = hexc('#8a5e2c')
    pcol[:, px0 + pw - 1] = hexc('#704a22')
    for k in range(5):  # scratches
        sy = py0 + 2 + int(rng.random() * (ph - 4))
        sx = px0 + 3 + int(rng.random() * (pw - 16))
        ln = 4 + int(rng.random() * 9)
        pcol[sy, sx:sx + ln] *= 0.78
    for rx in (px0 + 4, px0 + pw - 6):  # rivets
        ry = py0 + ph // 2 - 1
        pcol[ry:ry + 2, rx:rx + 2] = hexc('#3c2a14')
        pcol[ry, rx] = hexc('#e8c47e')
    L = {
        'L': ['##....', '##....', '##....', '##....', '##....', '##....', '##....', '######', '######'],
        'I': ['##', '##', '##', '##', '##', '##', '##', '##', '##'],
        'G': ['.####.', '##..##', '##....', '##....', '##.###', '##..##', '##..##', '##..##', '.####.'],
        'H': ['##..##', '##..##', '##..##', '##..##', '######', '######', '##..##', '##..##', '##..##'],
        'T': ['######', '######', '..##..', '..##..', '..##..', '..##..', '..##..', '..##..', '..##..'],
    }
    word = 'LIGHT'
    tw = sum(len(L[c][0]) for c in word) + 3 * (len(word) - 1)
    tx = px0 + (pw - tw) // 2
    ty = py0 + (ph - 9) // 2
    stamp = np.zeros((H, W), bool)
    for c in word:
        for r, row in enumerate(L[c]):
            for k, ch in enumerate(row):
                if ch == '#':
                    stamp[ty + r, tx + k] = True
        tx += len(L[c][0]) + 3
    stamp &= ~(rng.random((H, W)) < 0.07)  # the stamp's ink rubbed off in places
    pcol[stamp] = hexc('#1e140a')
    img[plate] = pcol[plate]
    alpha[plate] = 1
    # amber rules either side of the plate
    for a, b in ((44, px0 - 7), (px0 + pw + 7, W - 44)):
        img[py0 + 8:py0 + 10, a:b] = hexc('#7a5226')
        alpha[py0 + 8:py0 + 10, a:b] = 1
    # ---- a hard 1-px black outline and a 2-px drop shadow under everything
    solid = alpha > 0
    out = np.zeros_like(solid)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            out |= np.roll(np.roll(solid, dy, 0), dx, 1)
    shadow = np.zeros_like(solid)
    shadow[2:, 2:] = (solid | out)[:-2, :-2]
    rgba = np.zeros((H, W, 4), np.float32)
    rgba[shadow, 3] = 0.75
    rgba[out, 3] = 1.0
    rgba[out, :3] = hexc('#040404')
    rgba[solid, :3] = img[solid]
    rgba[solid, 3] = alpha[solid]
    return np.clip(np.round(rgba[:, :, [0, 1, 2]].clip(0, 255)), 0, 255).astype(np.uint8), np.round(rgba[:, :, 3] * 255).astype(np.uint8)


def write_png(path, rgb, a):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    h, w = a.shape
    px = np.dstack([rgb, a]).astype(np.uint8)
    raw = b''.join(b'\x00' + px[y].tobytes() for y in range(h))

    def chunk(t, d):
        c = struct.pack('>I', len(d)) + t + d
        return c + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


if __name__ == '__main__':
    rgb, a = build()
    for p in ('art/textures/T_Logo_DistortedLight.png', 'public/assets/ui/T_Logo_DistortedLight.png'):
        write_png(os.path.join(ROOT, p), rgb, a)
        print('wrote', p)
