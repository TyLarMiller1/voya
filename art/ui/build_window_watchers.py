"""
The people behind the city's windows (Phase 8: a city that is lived in): one atlas of what a
window shows from the street when somebody is standing at it with their suit on.

    python3 art/ui/build_window_watchers.py      (numpy + Pillow)

Writes art/textures/T_WindowWatchers_D.png (the source; Unreal: the emissive texture of
MI_WindowWatcher, the cell a per-instance parameter: DT_Glows AtlasCell) and
public/assets/textures/T_WindowWatchers_D.png (assets.json `tex.window.watchers`).

256 x 256, a grid of 4 x 2 cells, each 64 x 128 px (a sash window, 1 : 1.75, drawn a little
taller), row-major from the top left; the index is a glow quad's `cell` (sets.json glows with
`falloff: "atlas"`, `grid: [4, 2]`). The glows are additive on the kit's dark glass, so black
here is "the dark room" and only what the screen lights shows:
  0  someone standing square to the glass: the chest screen's static, its light under the chin
     and along the shoulders, no face
  1  the same, half behind the curtain at the left
  2  two of them, a tall one and a child, the child's screen lower
  3  one sitting back in the room: a small screen low in the dark
  4  one close, a hand flat on the pane beside the screen
  5  a lit room (a bare bulb) and a figure's black shape against it, facing out
  6  a set left on in a dark room, a head between it and the window
  7  a gap in the curtains: a sliver of static, watching
Seeded: the script reproduces the file.
"""

import os

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
W, H = 64, 128
rng = np.random.default_rng(9031)
COLD = np.array((0.74, 0.86, 1.0), np.float32)
WARM = np.array((1.0, 0.72, 0.42), np.float32)


def blank():
    return np.zeros((H, W, 3), np.float32)


def static(a, x0, y0, x1, y1, gain=1.0, cell=2):
    """A suit screen full of snow (rows top-down), in `cell` px blocks, with a bright bezel line."""
    h, w = y1 - y0, x1 - x0
    g = rng.random(((h + cell - 1) // cell, (w + cell - 1) // cell)).astype(np.float32)
    g = np.repeat(np.repeat(g, cell, 0), cell, 1)[:h, :w]
    a[y0:y1, x0:x1] = (0.35 + 0.65 * g)[..., None] * COLD * gain


def glow(a, cx, cy, rx, ry, gain, col=COLD):
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    d = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2)
    a += (np.clip(1 - d, 0, 1) ** 1.8 * gain)[..., None] * col


def body(a, cx, top, scale=1.0, lit=0.16):
    """What a screen's light finds of its wearer: the jaw's underside, the shoulders' line, the arms' inner edges."""
    s = scale
    sh = int(top + 24 * s)
    half = int(17 * s)
    a[sh:sh + 2, cx - half:cx + half] += COLD * lit * 0.8                 # the shoulder line
    for x in (cx - half, cx + half - 2):
        a[sh:sh + int(40 * s), x:x + 2] += COLD * lit * 0.45              # the upper arms
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    head = (((xx - cx) / (8 * s)) ** 2 + ((yy - (top + 11 * s)) / (11 * s)) ** 2) < 1
    under = head & (yy > top + 13 * s)
    a[under] += COLD * lit * 1.1                                          # under the chin: no features
    rim = head & ~((((xx - cx) / (7 * s)) ** 2 + ((yy - (top + 11 * s)) / (10 * s)) ** 2) < 1)
    a[rim] += COLD * lit * 0.35


def watcher(a, cx, top, scale=1.0, gain=1.0):
    s = scale
    body(a, cx, top, s)
    x0, x1 = cx - int(12 * s), cx + int(12 * s)
    y0, y1 = int(top + 32 * s), int(top + 52 * s)
    glow(a, cx, (y0 + y1) / 2, 30 * s, 30 * s, 0.22 * gain)
    static(a, x0, y0, x1, y1, gain)
    a[y0 - 1:y0, x0 - 1:x1 + 1] = COLD * 0.25
    a[y1:y1 + 1, x0 - 1:x1 + 1] = COLD * 0.25


def standing():
    a = blank()
    watcher(a, 32, 22)
    return a


def behind_curtain():
    a = blank()
    watcher(a, 26, 24)
    a[:, :22] *= 0.12
    for x in range(0, 22, 5):
        a[4:124, x:x + 1] += COLD * 0.05
    return a


def two():
    a = blank()
    watcher(a, 24, 18)
    watcher(a, 46, 58, 0.62, 0.9)
    return a


def sitting():
    a = blank()
    glow(a, 38, 92, 26, 22, 0.14)
    static(a, 30, 84, 46, 97, 0.8)
    a[80:82, 30:46] += COLD * 0.12
    return a


def hand():
    a = blank()
    watcher(a, 36, 16, 1.15)
    # the hand flat on the pane: a palm and four fingers, lit from the side by the screen
    px, py = 9, 60
    a[py:py + 13, px:px + 11] += COLD * 0.3
    for i in range(4):
        a[py - 11 + (1 if i in (0, 3) else 0):py, px + i * 3:px + i * 3 + 2] += COLD * 0.3
    a[py + 4:py + 8, px + 11:px + 15] += COLD * 0.26
    return a


def lit_room():
    a = blank()
    a[:] = WARM * 0.34
    a[:] *= np.linspace(1.15, 0.6, H, dtype=np.float32)[:, None, None]
    glow(a, 46, 22, 14, 14, 0.9, WARM)
    a[20:24, 45:48] = (1.0, 0.95, 0.8)
    a[0:20, 46:47] *= 0.4
    a[70:128, 0:18] *= 0.45    # a wardrobe's side
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    fig = (((xx - 28) / 8.0) ** 2 + ((yy - 44) / 11.0) ** 2 < 1) | ((yy > 56) & (np.abs(xx - 28) < 16 - np.clip((yy - 100) / 6.0, 0, 3)))
    a[fig] *= 0.06
    static(a, 18, 66, 38, 82, 0.5)
    return a


def tv_room():
    a = blank()
    glow(a, 44, 96, 30, 26, 0.3)
    glow(a, 32, 10, 40, 16, 0.1)
    static(a, 34, 88, 56, 104, 0.9)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    head = (((xx - 24) / 9.0) ** 2 + ((yy - 84) / 11.0) ** 2 < 1) | ((yy > 94) & (np.abs(xx - 24) < 15))
    a[head] *= 0.05
    return a


def curtain_gap():
    a = blank()
    watcher(a, 32, 26)
    a[:, :27] *= 0.03
    a[:, 36:] *= 0.03
    for x in (25, 26, 36, 37):
        a[6:122, x] += COLD * 0.04
    return a


def frame(a, value=0.012):
    """The sash in front: a frame round the opening, the meeting rail, a glazing bar in each sash."""
    a[:3] = a[-3:] = value
    a[:, :3] = a[:, -3:] = value
    a[61:66] = value
    a[3:61, 31:33] *= 0.2
    a[66:125, 31:33] *= 0.2


def grime(a):
    g = 1 + (rng.random((H // 2, W // 2, 1)).astype(np.float32) - 0.5) * 0.2
    a *= np.repeat(np.repeat(g, 2, 0), 2, 1)
    for _ in range(5):     # runs down the glass
        x = int(rng.random() * W)
        a[int(rng.random() * 40):, x] *= 0.7


CELLS = [standing, behind_curtain, two, sitting, hand, lit_room, tv_room, curtain_gap]


def main():
    img = np.zeros((H * 2, W * 4, 3), np.float32)
    for i, fn in enumerate(CELLS):
        a = fn()
        grime(a)
        frame(a)
        cx, cy = i % 4, i // 4
        img[cy * H:(cy + 1) * H, cx * W:(cx + 1) * W] = a
    out = Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGB')
    for path in ('art/textures/T_WindowWatchers_D.png', 'public/assets/textures/T_WindowWatchers_D.png'):
        p = os.path.join(ROOT, path)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        out.save(p, optimize=True)
    print('T_WindowWatchers_D.png', out.size)


if __name__ == '__main__':
    main()
