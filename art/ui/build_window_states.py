"""
The lit windows of the night city: one small atlas of what a window shows from the street,
built from code like the broadcast cards.

    python3 art/ui/build_window_states.py      (numpy + Pillow)

Writes art/textures/T_WindowStates_D.png (the source; Unreal: the emissive texture of
MI_WindowGlow, filter Nearest, no mips, the cell a per-instance parameter: DT_Glows
AtlasCell) and public/assets/textures/T_WindowStates_D.png (assets.json `tex.window.states`).

128 x 128, a grid of 4 x 2 cells, each 32 x 64 px (a sash window's 1 : 1.75, drawn a little
taller): row-major from the top left, the index a glow quad's `cell` (sets.json glows with
`falloff: "atlas"`, `grid: [4, 2]`):
  0  curtains drawn: a rust-red fabric in folds, the lamp behind showing at the gap
  1  a blind half down: its slats over the top half, the lamplit room below
  2  someone's back: a figure standing too still in a lamplit room, facing in
  3  a bare bulb: nicotine-yellow walls, the bulb's hot spot, a wardrobe's dark side
  4  net curtain: an off-white lace, the light through it soft and even
  5  venetian blind shut: bars of light between the slats
  6  a TV left on: a dark room, the set's cold patch low and its light on the ceiling
  7  dark, a cracked pane: nothing on, a faint streak of the street's reflection
Every cell has the sash's frame and meeting rail (2 px, so they hold at a distance) and the
glass's grime. Shapes are drawn in 2-4 px blocks: at 20 m a window is ~8 px wide on the
320 x 240 picture and the atlas is sampled nearest, so fine detail would crawl.
The glow's colour multiplies it (the runtime's `color`, `opacity` and per-quad `c`): the warm
cells carry their own hue, so the glows are near-white. Seeded: the script reproduces the file.
"""

import os

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
W, H = 32, 64
rng = np.random.default_rng(4713)


def blank(rgb):
    a = np.zeros((H, W, 3), np.float32)
    a[:] = np.array(rgb, np.float32) / 255.0
    return a


def vgrad(a, top, bottom, y0=0, y1=H):
    """Multiply rows y0..y1 by a ramp from `top` to `bottom`."""
    k = np.linspace(top, bottom, y1 - y0, dtype=np.float32)[:, None, None]
    a[y0:y1] *= k


def spot(a, cx, cy, r, gain, rgb=(255, 255, 255)):
    """A soft bright spot (a lamp seen through the room), added."""
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    d = np.sqrt(((xx - cx) / r) ** 2 + ((yy - cy) / (r * 1.3)) ** 2)
    w = np.clip(1 - d, 0, 1) ** 1.6 * gain
    a += w[..., None] * (np.array(rgb, np.float32) / 255.0)


def frame(a, value=0.035):
    """The sash: a 2 px frame round the opening, the meeting rail, a glazing bar in each sash."""
    a[:2] = a[-2:] = value
    a[:, :2] = a[:, -2:] = value
    a[30:33] = value * 1.4  # the meeting rail (heavier: the two sashes overlap)
    a[2:30, 15:17] *= 0.25
    a[33:62, 15:17] *= 0.25


def grime(a):
    """Dirty glass: a little uneven in 2 px blocks, the bottom corners darker (soot, condensation)."""
    g = 1 + (rng.random((H // 2, W // 2, 1)).astype(np.float32) - 0.5) * 0.14
    a *= np.repeat(np.repeat(g, 2, 0), 2, 1)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    corner = np.clip(1 - (np.minimum(xx, W - 1 - xx) / 10.0), 0, 1) * np.clip((yy - 40) / 24.0, 0, 1)
    a *= (1 - 0.35 * corner)[..., None]


def curtains():
    a = blank((196, 92, 58))
    # folds: 4 px bands of light and shade, the gap in the middle lit by the lamp behind
    for x in range(0, W, 4):
        a[:, x:x + 2] *= 0.72 + 0.1 * rng.random()
    a[:, 14:18] = np.array((255, 208, 140), np.float32) / 255.0
    vgrad(a, 0.85, 1.05)
    # tiebacks: the curtains gathered a little lower down
    a[40:44, 4:12] *= 0.6
    a[40:44, 20:28] *= 0.6
    return a


def half_blind():
    a = blank((236, 178, 104))
    spot(a, 10, 44, 14, 0.35, (255, 220, 160))
    vgrad(a, 1.05, 0.55, 26, H)
    # the blind over the top: pale, its slats every 3 px, its bottom rail
    b = np.array((168, 150, 120), np.float32) / 255.0
    for y in range(2, 27):
        a[y] = b * (0.62 if y % 3 == 0 else 0.8)
    a[26:28] = b * 0.45
    # the cord hanging down one side
    a[28:46, 26] *= 0.5
    return a


def figure_back():
    a = blank((226, 160, 92))
    spot(a, 22, 18, 12, 0.3, (255, 214, 150))
    vgrad(a, 1.05, 0.7)
    # a figure seen from behind, standing still: head, neck, shoulders, the back to the sill
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    head = ((xx - 12) / 4.5) ** 2 + ((yy - 24) / 5.5) ** 2 < 1
    body = (yy > 30) & (np.abs(xx - 12) < 3 + np.clip((yy - 30) * 0.9, 0, 7))
    a[head | body] = np.array((22, 16, 14), np.float32) / 255.0
    return a


def bare_bulb():
    a = blank((176, 164, 92))  # nicotine walls under a bare bulb
    spot(a, 18, 8, 16, 0.65, (255, 236, 170))
    vgrad(a, 1.0, 0.6)
    a[18:62, 2:8] *= 0.3  # a wardrobe's dark side
    a[52:62, 8:30] *= 0.7  # a chair back, the table edge
    return a


def net_curtain():
    a = blank((214, 200, 170))
    # the lace: a 4 px lattice, faint, and a scalloped hem
    for y in range(0, H, 4):
        a[y] *= 0.86
    for x in range(0, W, 4):
        a[:, x] *= 0.9
    for x in range(0, W, 6):
        a[56:60, x:x + 3] *= 0.7
    spot(a, 16, 30, 18, 0.15)
    return a


def venetian_shut():
    a = blank((240, 196, 120))
    for y in range(2, H - 2):
        a[y] *= 0.95 if (y // 2) % 2 == 0 else 0.22
    vgrad(a, 0.9, 1.0)
    return a


def tv_room():
    a = blank((24, 30, 44))
    # the set's cold patch low on the right, its light thrown up the wall and onto the ceiling
    spot(a, 22, 50, 9, 1.0, (176, 206, 255))
    spot(a, 18, 6, 22, 0.35, (120, 150, 220))
    a[47:55, 18:27] = np.array((214, 230, 255), np.float32) / 255.0
    a[47:49, 18:27] *= 0.7  # a scan band across the picture
    return a


def dark_cracked():
    a = blank((10, 11, 14))
    # the street's reflection, one dull diagonal streak; a crack from the corner, a shard taped
    for y in range(4, 34):
        x = 22 - (y - 4) // 2
        a[y, max(2, x):max(2, x) + 3] = np.array((44, 48, 56), np.float32) / 255.0
    for y in range(36, 60):
        x = 4 + (y - 36) // 3
        a[y, x] = np.array((70, 72, 76), np.float32) / 255.0
    a[44:47, 18:28] = np.array((52, 50, 42), np.float32) / 255.0
    return a


CELLS = [curtains, half_blind, figure_back, bare_bulb, net_curtain, venetian_shut, tv_room, dark_cracked]


def main():
    img = np.zeros((H * 2, W * 4, 3), np.float32)
    for i, fn in enumerate(CELLS):
        a = fn()
        grime(a)
        frame(a)
        cx, cy = i % 4, i // 4
        img[cy * H:(cy + 1) * H, cx * W:(cx + 1) * W] = a
    out = Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGB')
    for path in ('art/textures/T_WindowStates_D.png', 'public/assets/textures/T_WindowStates_D.png'):
        p = os.path.join(ROOT, path)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        out.save(p, optimize=True)
    print('T_WindowStates_D.png', out.size)


if __name__ == '__main__':
    main()
