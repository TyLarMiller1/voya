"""
1.3's small wrong things (haunts, src/data/haunts.json pool `1_3_street`): one atlas of the same
man, as windows show him from the street, and of the riders on the burned bus.

    python3 art/ui/build_curfew_haunts.py      (numpy + Pillow)

Writes art/textures/T_CurfewHaunts_D.png (the source; Unreal: the emissive texture of
MI_WindowWatcher, the cell a per-instance parameter: DT_Glows AtlasCell) and
public/assets/textures/T_CurfewHaunts_D.png (assets.json `tex.window.haunts`).

256 x 128, a grid of 4 x 1 cells of 64 x 128 px, row-major; the index is a glow quad's `cell`
(scenes.json 1_3 glows, `falloff: "atlas"`, `grid: [4, 1]`). Additive on dark glass: black is the
dark, only light shows. The man is the same black cut-out in all three rooms, in the same place,
so a wall of windows reads as one man many times over:
  0  a lit room and his back
  1  the same room, turned round: his chest screen lit
  2  the same, his head tipped right over
  3  a rider in the dark: a chest screen, its light under the chin and along the shoulders
Seeded: the script reproduces the file.
"""

import os

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
W, H = 64, 128
rng = np.random.default_rng(1313)
COLD = np.array((0.74, 0.88, 1.0), np.float32)
WARM = np.array((1.0, 0.74, 0.42), np.float32)
YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)


def room():
    """A plain lit room: a bare wall, brighter by the bulb; nothing in it to hide him."""
    a = np.zeros((H, W, 3), np.float32)
    d = np.sqrt(((XX - 32) / 46) ** 2 + ((YY - 30) / 90) ** 2)
    a[:] = WARM * (0.5 + 0.5 * np.clip(1 - d, 0, 1))[..., None]
    a[:] *= np.linspace(1.0, 0.72, H, dtype=np.float32)[:, None, None]
    a[:, :6] *= 0.55     # curtains drawn right back
    a[:, -6:] *= 0.55
    return a


def man(tilt=0.0):
    """His outline: a narrow head, a long neck, square shoulders over the suit's boxes, arms straight down."""
    t = np.deg2rad(tilt)
    nx, ny = 32.0, 46.0                                # the neck's root: the head turns about it
    dx, dy = XX - nx, YY - ny
    hx = dx * np.cos(t) + dy * np.sin(t)
    hy = -dx * np.sin(t) + dy * np.cos(t)
    head = ((hx / 6.6) ** 2 + ((hy + 17.5) / 10.0) ** 2) < 1
    neck = (np.abs(hx) < 3.0) & (hy > -10) & (hy < 3)
    shoulders = (YY >= 45) & (np.abs(XX - 32) < 6 + np.clip((YY - 45) * 2.6, 0, 11.5))
    body = (YY >= 50) & (np.abs(XX - 32) < 14.5)
    arms = (YY >= 49) & (YY < 104) & (np.abs(XX - 32) < 18.5) & (np.abs(XX - 32) > 15.5)
    return head | neck | shoulders | body | arms


def static(a, x0, y0, x1, y1, gain):
    h, w = y1 - y0, x1 - x0
    g = rng.random(((h + 1) // 2, (w + 1) // 2)).astype(np.float32)
    g = np.repeat(np.repeat(g, 2, 0), 2, 1)[:h, :w]
    a[y0:y1, x0:x1] = (0.45 + 0.55 * g)[..., None] * COLD * gain


def back():
    a = room()
    a[man()] = 0
    return a


def facing(tilt=0.0):
    a = room()
    a[man(tilt)] = 0
    static(a, 22, 60, 42, 78, 1.0)
    return a


def rider():
    a = np.zeros((H, W, 3), np.float32)
    d = np.sqrt(((XX - 32) / 30) ** 2 + ((YY - 84) / 44) ** 2)
    a += (np.clip(1 - d, 0, 1) ** 1.6 * 0.2)[..., None] * COLD
    m = man()
    inner = np.zeros_like(m)
    inner[2:-1, 1:-1] = m[2:-1, 1:-1] & m[:-3, 1:-1] & m[2:-1, :-2] & m[2:-1, 2:]
    a[m] *= 0.25
    a[m & ~inner & (YY < 100)] = COLD * 0.42           # his edge, from the others' screens
    chin = m & (YY > 32) & (YY < 44)
    a[chin] += COLD * 0.4
    static(a, 21, 62, 43, 82, 1.0)
    a[118:] *= np.linspace(1, 0, H - 118, dtype=np.float32)[:, None, None]
    return a


def sash(a):
    """A thin frame and one meeting rail low enough to leave his head and his screen clear."""
    a[:3] = a[-3:] = 0.01
    a[:, :3] = a[:, -3:] = 0.01
    a[88:91] = 0.01


def main():
    img = np.zeros((H, W * 4, 3), np.float32)
    for i, (fn, framed) in enumerate(((back, True), (facing, True), (lambda: facing(38.0), True), (rider, False))):
        a = fn()
        if framed:
            g = 1 + (rng.random((H // 2, W // 2, 1)).astype(np.float32) - 0.5) * 0.16
            a *= np.repeat(np.repeat(g, 2, 0), 2, 1)
            sash(a)
        img[:, i * W:(i + 1) * W] = a
    out = Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGB')
    for path in ('art/textures/T_CurfewHaunts_D.png', 'public/assets/textures/T_CurfewHaunts_D.png'):
        out.save(os.path.join(ROOT, path), optimize=True)
    print('T_CurfewHaunts_D.png', out.size)


if __name__ == '__main__':
    main()
