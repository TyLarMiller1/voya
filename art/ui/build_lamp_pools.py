"""
The sodium pools under the night city's street lamps: one small atlas of how a lamp's light
lies on a wet road, built from code like the window states.

    python3 art/ui/build_lamp_pools.py      (numpy + Pillow)

Writes art/textures/T_LampPools_D.png (the source; Unreal: the emissive mask of MI_LampPool,
a deferred decal, filter Nearest, no mips, the cell a per-instance parameter: DT_Glows
AtlasCell) and public/assets/textures/T_LampPools_D.png (assets.json `tex.lamp.pools`).

256 x 128, a grid of 4 x 2 cells of 64 x 64 px, row-major from the top left, the index a glow
quad's `cell` (sets.json curfew_route glow `lamp_pools`, `falloff: "atlas"`, `grid: [4, 2]`).
ART p4r2 #12: every lamp threw the same perfect oval. Each cell is one lamp's pool, never a
clean ellipse: the head's hot spot off centre toward the kerb, the light broken by the road
(wet patches catch it bright, dry crown and patched asphalt drink it), a hard shadow where
the lamp's own arm or a sign crosses it.
  0  a broad pool, the camber's dry crown a dull band across it, two puddles bright
  1  long along the road, one big puddle at its near edge holding the hot spot
  2  tight and hot: a newer lens, a hard rim, the arm's shadow a dark bar through it
  3  lopsided: the head tilted, a bright core and a long tail one way
  4  two lobes: a parked sign's shadow splitting it, patched asphalt dark in one
  5  wide and weak: a filthy lens, low contrast, mottled
  6  ragged and dim: a failing lamp's pool (the guttering lamp on Cutler)
  7  a pool cut by a straight shadow edge (a building corner) along one side
Mostly grey (the glow's sodium colour tints it), each lamp's warmth its own: a new lens a
little whiter, a filthy one browner, the failing one deep orange. The wet/dry breakup is drawn
in 4-8 px cells so it holds at 320 x 240 under nearest sampling; every pool reaches black before its cell's edge, so the quad
never shows. Seeded: the script reproduces the file.
"""

import os

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
N = 64


def noise(cell, seed):
    r = np.random.default_rng(seed)
    g = r.random((N // cell + 2, N // cell + 2))
    ys = np.arange(N) / cell
    y0 = np.floor(ys).astype(int)
    f = ys - y0
    f = f * f * (3 - 2 * f)
    a = g[y0][:, y0]
    b = g[y0][:, y0 + 1]
    c = g[y0 + 1][:, y0]
    d = g[y0 + 1][:, y0 + 1]
    fx, fy = f[None, :], f[:, None]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) + 0.5
U = (xx - N / 2) / (N / 2)   # -1..1 across the cell (the road's width: +u toward the kerb under the head)
V = (yy - N / 2) / (N / 2)   # -1..1 along the road


def pool(cx, cy, rx, ry, power=1.6, rot=0.0):
    c, s = np.cos(rot), np.sin(rot)
    u = (U - cx) * c + (V - cy) * s
    v = -(U - cx) * s + (V - cy) * c
    d = np.sqrt((u / rx) ** 2 + (v / ry) ** 2)
    return np.clip(1 - d, 0, 1) ** power


def wet(seed, cut=0.55, cell=8):
    """The road's wet / dry breakup: >1 in puddles and sheen, <1 on dry crown and patches."""
    n = noise(cell, seed) * 0.65 + noise(cell // 2, seed + 1) * 0.35
    return np.where(n > cut, 1.0 + 1.4 * (n - cut) / (1 - cut), 0.55 + 0.45 * n / cut)


def puddle(cx, cy, rx, ry, seed, gain=1.0):
    n = noise(4, seed)
    d = np.sqrt(((U - cx) / rx) ** 2 + ((V - cy) / ry) ** 2)
    return np.where(d < 0.8 + 0.4 * n, gain, 0.0)


def edge_fade(img):
    r = np.sqrt(U ** 2 + V ** 2)
    return img * np.clip((1.0 - r) / 0.12, 0, 1)


cells = []
# 0 broad, a dry crown band, two puddles
a = pool(0.1, 0.0, 0.85, 0.9) * wet(11)
a *= 1 - 0.45 * (np.abs(U + 0.35) < 0.12)
a += 0.55 * pool(0.1, 0.0, 0.85, 0.9, 1.0) * (puddle(0.35, -0.3, 0.16, 0.1, 12) + puddle(-0.2, 0.4, 0.12, 0.18, 13))
cells.append(a)
# 1 long along the road, a big puddle at its near edge
a = pool(0.15, 0.05, 0.55, 0.95, 1.4) * wet(21, 0.6)
a += 0.7 * pool(0.15, 0.05, 0.55, 0.95, 0.8) * puddle(0.05, 0.45, 0.3, 0.22, 22)
cells.append(a)
# 2 tight and hot, the arm's shadow a bar through it
a = pool(0.2, 0.0, 0.6, 0.6, 1.1) * wet(31, 0.62)
a *= 1 - 0.75 * ((np.abs(V - 0.05) < 0.06) & (U > -0.1))
cells.append(a * 1.15)
# 3 lopsided: a bright core, a long tail
a = 0.9 * pool(0.35, -0.2, 0.42, 0.5, 1.3) + 0.55 * pool(-0.1, 0.25, 0.75, 0.6, 1.8, 0.5)
cells.append(a * wet(41, 0.5))
# 4 two lobes, a sign's shadow between, patched asphalt in one
a = pool(0.1, 0.0, 0.8, 0.85) * wet(51, 0.55)
a *= 1 - 0.85 * (np.abs(U - 0.05 - 0.15 * V) < 0.07)
a *= np.where((U > 0.2) & (V > 0.1) & (V < 0.55) & (U < 0.6), 0.45, 1.0)
cells.append(a)
# 5 wide and weak, mottled
a = 0.6 * pool(0.0, 0.0, 0.92, 0.92, 1.2) * (0.6 + 0.6 * noise(6, 61)) * wet(62, 0.6, 16)
cells.append(a)
# 6 ragged and dim, a failing lamp
n = noise(8, 71)
a = 0.55 * pool(0.1, 0.1, 0.7 + 0.0 * n, 0.65, 1.9) * (0.4 + 0.9 * n) * wet(72, 0.58)
cells.append(a)
# 7 cut by a building corner's straight shadow along one side
a = pool(0.0, 0.0, 0.85, 0.85, 1.5) * wet(81, 0.55)
a *= np.where(U + 0.25 * V < -0.3, 0.12, 1.0)
cells.append(a)

# per cell, the lens's warmth (multiplies the grey; the glow's #ff9a40 on top)
TINT = [(1.0, 1.0, 1.0), (1.0, 0.95, 0.88), (1.0, 1.06, 1.14), (1.0, 0.96, 0.86),
        (1.0, 1.0, 0.96), (0.94, 0.84, 0.7), (1.0, 0.86, 0.66), (1.0, 1.0, 1.0)]
out = np.zeros((2 * N, 4 * N, 3), np.float32)
for i, c in enumerate(cells):
    c = edge_fade(np.clip(c, 0, None))
    c = c / max(1e-6, np.percentile(c, 99.7)) * 0.95
    # hard levels (the hand-painted CLUT look; no smooth airbrush): at ~11 cm a texel on the road
    # the breakup reads as wet and dry asphalt, not as a mosaic
    c = np.round(np.clip(c, 0, 1) * 20) / 20
    r, col = divmod(i, 4)
    out[r * N:(r + 1) * N, col * N:(col + 1) * N] = c[:, :, None] * np.array(TINT[i], np.float32) / 1.14

rgb = (np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)
for rel in ('art/textures/T_LampPools_D.png', 'public/assets/textures/T_LampPools_D.png'):
    p = os.path.join(ROOT, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    Image.fromarray(rgb, 'RGB').save(p, optimize=True)
    print('wrote', rel)
