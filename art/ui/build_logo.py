"""
The title logotype, DISTORTED LIGHT, built from code like every other asset (no font).

    python3 art/ui/build_logo.py          (numpy only; Blender's bundled python works too)

Writes art/textures/T_Logo_DistortedLight.png (the source; Unreal: a UMG texture, filter
Nearest, no mips) and public/assets/ui/T_Logo_DistortedLight.png (assets.json `ui.logo`).

256 x 64 px (power of two), drawn at the game's own pixel: the title card and P.2's logo card
show it one image pixel per HUD pixel (320 x 240 view), on the same grid as the monospace UI.

The look is a title burned into a worn tape, not a game's box art: restrained, cold, a little
broken.
  - DISTORTED: a thin, condensed capital drawn as polygons and rasterised to the pixel grid
    (stems 3 px, bars 2-3 px, 30 px cap height, wide tracking). Every vertex is nudged by a
    fraction of a pixel and every letter sits a pixel up or down, so the edges step unevenly,
    like a character generator's caption copied down three generations. Dirty off-white (the
    UI's bone), flat: no gradient, no bevel, no chrome. A CRT's scanline darkens every other
    row of the ink; grime bites the lower edges. TV static fills the counters (D, O, R, D).
    One tracking tear: a band of two rows through T-O-R slips 3 px right, a red fringe
    where it leaves, a cyan fringe where it lands.
  - LIGHT: small, tracked out, in a dim sodium amber, broken by the scanlines (one row dropped
    out, one row slipped a pixel), between two hairline rules.
  - A 1 px near-black outline for legibility over any backdrop; no drop shadow (the menu
    CSS adds its own chroma fringe).
Every random mark is seeded: the script reproduces the file exactly.
"""

import os
import struct
import zlib

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
W, H = 256, 64
rng = np.random.default_rng(1998)


def hexc(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32)


def poly_mask(polys, ox, oy, w=W, h=H):
    """Union of polygons (pixels, y down) offset by (ox, oy), sampled at pixel centres (even-odd per polygon)."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32) + 0.5
    union = np.zeros((h, w), bool)
    for poly in polys:
        inside = np.zeros((h, w), bool)
        p = [(ox + x, oy + y) for x, y in poly]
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


def jitter(polys, amt):
    """Nudge every vertex by up to `amt` px (seeded): a hand-cut edge, not a font's."""
    return [[(x + (rng.random() - 0.5) * 2 * amt, y + (rng.random() - 0.5) * 2 * amt) for x, y in poly] for poly in polys]


# DISTORTED: (width, solids, counters) in pixels, cap height 30, y down. Stems 3, bars 2.5.
CAP = 30
BIG = {
    'D': (15, [[(0, 0), (10, 0), (15, 5), (15, 25), (10, 30), (0, 30)]],
          [[(3, 2.5), (9, 2.5), (12, 5.5), (12, 24.5), (9, 27.5), (3, 27.5)]]),
    'I': (3, [R(0, 0, 3, 30)], []),
    'S': (14, [R(1, 0, 14, 2.5), R(0, 1, 3, 15), R(1, 13.5, 13, 16), R(11, 15, 14, 29), R(0, 27.5, 13, 30), R(11, 1, 14, 6), R(0, 24, 3, 29)],
          []),
    'T': (15, [R(0, 0, 15, 2.5), R(6, 2.5, 9, 30)], []),
    'O': (15, [[(3, 0), (12, 0), (15, 3), (15, 27), (12, 30), (3, 30), (0, 27), (0, 3)]],
          [[(4, 2.5), (11, 2.5), (12, 3.5), (12, 26.5), (11, 27.5), (4, 27.5), (3, 26.5), (3, 3.5)]]),
    'R': (15, [R(0, 0, 3, 30), [(0, 0), (11, 0), (15, 4), (15, 12), (11, 16), (0, 16)], [(6, 15), (9.5, 15), (15, 30), (11.5, 30)]],
          [[(3, 2.5), (10, 2.5), (12, 4.5), (12, 11.5), (10, 13.5), (3, 13.5)]]),
    'E': (12, [R(0, 0, 3, 30), R(0, 0, 12, 2.5), R(0, 13.5, 10, 16), R(0, 27.5, 12, 30)], []),
}
WORD = 'DISTORTED'
TRACK = 6
LIFT = [0, 1, 0, -1, 0, 0, 1, 0, -1]

# LIGHT: cap height 11, stems 2, tracked out.
SMALL = {
    'L': (7, [R(0, 0, 2, 11), R(0, 9, 7, 11)]),
    'I': (2, [R(0, 0, 2, 11)]),
    'G': (8, [R(1, 0, 8, 2), R(0, 1, 2, 10), R(1, 9, 8, 11), R(6, 5, 8, 10), R(4, 5, 8, 7)]),
    'H': (8, [R(0, 0, 2, 11), R(6, 0, 8, 11), R(0, 4.5, 8, 6.5)]),
    'T': (8, [R(0, 0, 8, 2), R(3, 0, 5, 11)]),
}
SMALL_TRACK = 8

BONE = hexc('#d8d0bc')
BONE_LO = hexc('#b4ab95')
AMBER = hexc('#c29a56')
RULE = hexc('#6e5634')


def build():
    rgb = np.zeros((H, W, 3), np.float32)
    alpha = np.zeros((H, W), np.float32)

    # ---- DISTORTED
    total = sum(BIG[c][0] for c in WORD) + TRACK * (len(WORD) - 1)
    x0 = (W - total) // 2
    top = 5
    ink = np.zeros((H, W), bool)
    counters = np.zeros((H, W), bool)
    letter_of = np.full((H, W), -1, np.int32)
    x = x0
    for i, c in enumerate(WORD):
        w, solids, cuts = BIG[c]
        oy = top + LIFT[i]
        m = poly_mask(jitter(solids, 0.35), x, oy)
        if cuts:
            cm = poly_mask(jitter(cuts, 0.3), x, oy)
            m &= ~cm
            counters |= cm & ~m
        ink |= m
        letter_of[m] = i
        x += w + TRACK
    word_x1 = x - TRACK

    # grime: bites out of the lower edges, pocks, a dry-brush thinning on the left of two letters
    edge_lo = ink & ~np.roll(ink, -1, 0)
    ink &= ~(edge_lo & (rng.random((H, W)) < 0.22))
    pock = ink & (rng.random((H, W)) < 0.015)

    # the tracking tear through T-O-R: three rows slip 3 px right
    band = np.zeros((H, W), bool)
    cols = np.where((letter_of == 3) | (letter_of == 4) | (letter_of == 5))[1]
    bx0, bx1 = cols.min() - 2, cols.max() + 5
    ty = top + 18
    band[ty:ty + 2, bx0:bx1] = True
    SHIFT = 3
    moved = np.zeros_like(ink)
    moved_c = np.zeros_like(counters)
    moved[:, SHIFT:] = (ink & band)[:, :-SHIFT]
    moved_c[:, SHIFT:] = (counters & band)[:, :-SHIFT]
    ink = (ink & ~band) | moved
    counters = (counters & ~band) | (moved_c & ~ink)
    red = np.zeros_like(ink)
    cyan = np.zeros_like(ink)
    red[:, :-1] = moved[:, 1:]          # where the slipped ink came from (its left edges)
    cyan[:, 1:] = moved[:, :-1]         # where it landed (its right edges)
    red &= ~ink & band
    cyan &= ~ink & ~red & band

    # colour: flat bone, a CRT scanline darkening every other row, the foot of each stroke a
    # step dimmer only where grime has eaten it (no gradient)
    yy, xx = np.mgrid[0:H, 0:W]
    col = np.zeros((H, W, 3), np.float32) + BONE
    col[(yy % 2) == 1] *= 0.86
    worn = ink & ~np.roll(ink, -1, 0)
    col[worn] = BONE_LO
    col[pock] = hexc('#6c6556')
    rgb[ink] = col[ink]
    alpha[ink] = 1

    # static in the counters: sparse grey snow on the dark, never as bright as the ink (the
    # counter stays a hole you see the scene through; the snow sits in it)
    snow = rng.random((H, W)).astype(np.float32)
    grain = counters & (rng.random((H, W)) < 0.42)
    lvl = 0.22 + 0.4 * snow
    lvl[(yy % 2) == 1] *= 0.7
    rgb[grain] = lvl[grain, None] * hexc('#c4ccd0')
    alpha[grain] = 0.85
    dark = counters & ~grain
    rgb[dark] = hexc('#0c0d0e')
    alpha[dark] = 0.55

    rgb[red] = hexc('#c8281e') * 0.9
    alpha[red] = 0.9
    rgb[cyan] = hexc('#2aa8c8') * 0.85
    alpha[cyan] = 0.8

    # ---- LIGHT
    st = sum(SMALL[c][0] for c in 'LIGHT') + SMALL_TRACK * 4
    lx0 = (W - st) // 2
    ly = top + CAP + 8
    small = np.zeros((H, W), bool)
    x = lx0
    for c in 'LIGHT':
        w, solids = SMALL[c]
        small |= poly_mask(jitter(solids, 0.2), x, ly)
        x += w + SMALL_TRACK
    lx1 = x - SMALL_TRACK
    # broken by the scanlines: one row dropped out, the row under it slipped a pixel right
    small[ly + 3] = False
    row = ly + 7
    slipped = np.zeros_like(small)
    slipped[row, 1:] = small[row, :-1]
    small[row] = slipped[row]
    lc = np.zeros((H, W, 3), np.float32) + AMBER
    lc[(yy % 2) == 1] *= 0.86
    rgb[small] = lc[small]
    alpha[small] = 1
    # hairline rules out to the word's width, each broken once
    ry = ly + 5
    for a, b in ((x0 + 1, lx0 - 8), (lx1 + 8, word_x1 - 1)):
        seg = np.zeros(W, bool)
        seg[a:b] = True
        gap = a + int(rng.random() * max(1, b - a - 6))
        seg[gap:gap + 2] = False
        rgb[ry, seg] = RULE
        alpha[ry, seg] = 1

    # ---- a 1 px near-black outline around everything (legible over any backdrop)
    solid = alpha > 0
    out = np.zeros_like(solid)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dy or dx:
                out |= np.roll(np.roll(solid, dy, 0), dx, 1)
    out &= ~solid
    rgba = np.zeros((H, W, 4), np.float32)
    rgba[out, :3] = hexc('#060607')
    rgba[out, 3] = 0.9
    rgba[solid, :3] = rgb[solid]
    rgba[solid, 3] = alpha[solid]
    rgb8 = np.clip(np.round(rgba[:, :, :3]), 0, 255).astype(np.uint8)
    a8 = np.round(rgba[:, :, 3] * 255).astype(np.uint8)
    return rgb8, a8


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
