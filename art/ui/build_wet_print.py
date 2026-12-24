"""
One wet footprint on floorboards (1.7, haunt 1_7_wet_prints), built from code like the glass smear.

    python3 art/ui/build_wet_print.py      (numpy + Pillow)

Writes art/textures/T_WetPrint_D.png (the source; Unreal: the decal material MI_WetPrint) and
public/assets/textures/T_WetPrint_D.png (assets.json `tex.wet.print`). 64 x 128 RGBA, a bare left
foot, toes at the top: long and narrow, the toes too long. Black water: a dark film with a pale
wet edge; alpha carries the shape. Seeded: the script reproduces the file.
"""
import os

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
W, H = 64, 128
rng = np.random.default_rng(1708)


def build():
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    f = np.full((H, W), 9.0, np.float32)

    def ell(cx, cy, rx, ry):
        np.minimum(f, ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2, out=f)

    ell(30, 108, 11, 14)                      # heel
    for i in range(10):                       # the outer edge of the sole, the arch left dry
        ell(23 + i * 0.3, 98 - i * 4, 7 + i * 0.7, 7)
    ell(31, 56, 17, 13)                       # ball
    for cx, cy, rx, ry in ((44, 30, 6, 12), (34, 24, 4.4, 13), (26, 27, 4, 12), (18.5, 33, 3.6, 10), (12, 41, 3.2, 8)):
        ell(cx, cy, rx, ry)
    f += (rng.random((H // 4, W // 4)).repeat(4, 0).repeat(4, 1) - 0.5).astype(np.float32) * 0.35
    inside = np.clip((1.12 - f) / 0.25, 0, 1)
    rim = np.clip(1 - np.abs(f - 0.88) / 0.28, 0, 1)
    # drops thrown off the toes
    drops = np.zeros((H, W), np.float32)
    for _ in range(9):
        cx, cy, r = rng.uniform(6, 58), rng.uniform(3, 60), rng.uniform(0.9, 2.2)
        drops = np.maximum(drops, np.clip(1.4 - np.hypot(xx - cx, yy - cy) / r, 0, 1))
    a = np.clip(np.maximum(inside * 0.88, drops * 0.8), 0, 1)
    g = 0.05 + 0.62 * rim * inside + 0.25 * drops
    out = np.stack([g * 0.86, g * 0.96, g * 1.05, a], -1)
    img = Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')
    for path in ('art/textures/T_WetPrint_D.png', 'public/assets/textures/T_WetPrint_D.png'):
        img.save(os.path.join(ROOT, path), optimize=False)
        print('wrote', path)


if __name__ == '__main__':
    build()
