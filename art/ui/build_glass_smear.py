"""
What Jump 2 leaves on Leah's window (1.7, scares.json 1_7_window_slam): the grease and breath
of something that hit the glass from outside, built from code like the window atlas.

    python3 art/ui/build_glass_smear.py      (numpy + Pillow)

Writes art/textures/T_GlassSmear_D.png (the source; Unreal: the opacity/colour of the decal
material MI_GlassSmear on the window pane, filter Nearest, no mips) and
public/assets/textures/T_GlassSmear_D.png (assets.json `tex.glass.smear`).

64 x 64 RGBA, two cells of 32 x 64 (u 0..0.5, 0.5..1):
  0  a left palm print: the heel of the hand, the palm's pad and five splayed fingers in
     greasy grey, smeared down a little where the hand slid (the take's press slides 12 cm);
     the right hand is the same cell mirrored
  1  the face's print: a misted oval where the stocking pressed, fogged at its edge by breath,
     a darker knit grain across it and a drag streak down from the chin
The colour is a pale dirty grey (it is lit by the dawn behind the glass and the room in
front); alpha carries the shape. Drawn in 2 px blocks, so at 320 x 240 from 0.6 m it reads
as a print, not as noise. Seeded: the script reproduces the file.
"""

import os

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
W, H = 32, 64
rng = np.random.default_rng(1707)


def blobs(a, pts, w=1.0):
    """Soft ellipses (cx, cy, rx, ry, strength) added to alpha."""
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    for cx, cy, rx, ry, s in pts:
        d = ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2
        a += w * s * np.clip(1.15 - d, 0, 1)
    return a


def finger(a, x0, y0, x1, y1, r, s):
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    dx, dy = x1 - x0, y1 - y0
    ln2 = dx * dx + dy * dy
    t = np.clip(((xx - x0) * dx + (yy - y0) * dy) / ln2, 0, 1)
    px, py = x0 + t * dx, y0 + t * dy
    d = np.sqrt((xx - px) ** 2 + (yy - py) ** 2) / r
    a += s * np.clip(1.2 - d, 0, 1) * (0.75 + 0.25 * t)
    return a


def palm():
    a = np.zeros((H, W), np.float32)
    # the palm's pad and heel (the hand's line runs up; the thumb on the cell's right, toward the face)
    blobs(a, [(16, 40, 7.5, 9, 0.85), (15, 50, 5.5, 4.5, 0.7), (11, 34, 3.5, 3, 0.4)])
    # four fingers splayed up and out, the thumb out to the side
    for x0, x1, y1, r in ((10, 4, 6, 2.2), (14, 12, 3, 2.3), (18, 20, 4, 2.2), (21, 27, 9, 2.0)):
        finger(a, x0, 31, x1, y1, r, 0.8)
    finger(a, 22, 42, 30, 34, 2.3, 0.75)
    # it slid down the glass: streaks under the heel and the pad
    for x in (11, 14, 17, 20):
        n = rng.integers(5, 10)
        a[54:54 + n, x:x + 2] += 0.35
    return a


def face():
    a = np.zeros((H, W), np.float32)
    # the misted oval where the stocking pressed, breath fog round its edge
    blobs(a, [(16, 26, 10, 14, 0.75), (16, 28, 13, 17, 0.3), (16, 22, 7, 8, 0.45)])
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    # the knit: alternate 2 px columns lighter and darker over the print
    a *= np.where((xx // 2) % 2 == 0, 1.0, 0.72)
    # the drag down from the chin as it slid
    for x in (13, 16, 19):
        n = rng.integers(10, 18)
        a[40:40 + n, x:x + 2] += 0.3
    return a


def build():
    out = np.zeros((H, W * 2, 4), np.float32)
    for i, alpha in enumerate((palm(), face())):
        # 2 px blocks: average each 2x2 and spread it back
        b = alpha.reshape(H // 2, 2, W // 2, 2).mean(axis=(1, 3))
        b = np.repeat(np.repeat(b, 2, axis=0), 2, axis=1)
        b += (rng.random((H, W)).astype(np.float32) - 0.5) * 0.12 * (b > 0.05)
        b = np.clip(b, 0, 0.9)
        grey = 0.62 + 0.18 * rng.random((H, W)).astype(np.float32)
        cell = out[:, i * W:(i + 1) * W]
        cell[..., 0] = grey * 0.97
        cell[..., 1] = grey
        cell[..., 2] = grey * 1.02
        cell[..., 3] = b
    img = Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')
    for path in ('art/textures/T_GlassSmear_D.png', 'public/assets/textures/T_GlassSmear_D.png'):
        p = os.path.join(ROOT, path)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        img.save(p, optimize=False)
        print('wrote', path)


if __name__ == '__main__':
    build()
