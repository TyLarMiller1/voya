"""
Two pictures a suit's screen shows for a beat instead of its static (Act 2 scare map,
scares.json `screenFlash`), drawn from code like the window atlas:

    python3 art/ui/build_screen_frames.py      (numpy + Pillow)

T_ScreenFace_D (2.1 The Visit, `tex.screen.face`): for one frame, the Halcyon Rep's even white
screen shows Leah's own face, from the front, as a dead channel would hold it: a pale tired face
in a dark field, the hair drawn back, the eyes two dark pits looking out of the glass, the
mouth a flat line; coarse scan lines, the picture's top rolled a few lines out of sync, grain.

T_ScreenFrozen_D (2.2 Peter's Route, `tex.screen.frozen`): Peter's suit, turned over in the
flood, shows a frozen frame from that night: the underpass's fluorescent behind, Peter's head
and shoulders from the front lit by his own screen, and right behind him a tall shape whose
head is out of the top of the frame, its long arm along his shoulder. A tear across it, the
frame's lower lines slipped sideways, grain.

Both 64 x 48 RGB, grey (the screen's material tints them: the Rep's even white, Peter's cold
blue-white), drawn in whole pixels at 320 x 240 scale. Seeded: the script reproduces the files.
Writes art/textures/T_Screen{Face,Frozen}_D.png (the sources; Unreal: the emissive of
MI_SuitScreen's picture slot, filter Nearest, no mips) and public/assets/textures/ (assets.json).
"""

import os

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
W, H = 64, 48
rng = np.random.default_rng(2122)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)


def ell(cx, cy, rx, ry):
    """A soft-edged ellipse mask (0..1), y down."""
    d = ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2
    return np.clip((1.0 - d) * 3.0, 0, 1)


def rect(x0, y0, x1, y1):
    return ((xx >= x0) & (xx < x1) & (yy >= y0) & (yy < y1)).astype(np.float32)


def finish(img, roll=0, slip=None, tear=None):
    """The channel's damage: scan lines, a rolled top, slipped lines, grain, a soft vignette."""
    out = img.copy()
    if roll:
        out[:roll] = np.roll(img[-roll:], 3, axis=1) * 0.6
        out[roll:] = img[:-roll]
    if slip:
        y0, dx = slip
        out[y0:] = np.roll(out[y0:], dx, axis=1)
    if tear is not None:
        out[tear:tear + 1] = 0.9
        out[tear + 1:tear + 2] *= 0.4
    out *= np.where(yy % 2 == 0, 1.0, 0.78)
    out += (rng.random((H, W)).astype(np.float32) - 0.5) * 0.16
    v = 1.0 - 0.35 * (((xx - W / 2) / (W / 2)) ** 2 + ((yy - H / 2) / (H / 2)) ** 2)
    return np.clip(out * v, 0, 1)


def face():
    img = np.full((H, W), 0.1, np.float32)
    # the hair drawn back: a dark cap over the head and down behind the ears
    hair = ell(32, 19, 14.5, 17)
    img = img * (1 - hair) + 0.2 * hair
    # the face: a pale oval, lit flat from the glass
    f = ell(32, 25, 11, 15)
    img = img * (1 - f) + 0.78 * f
    # the hairline across the brow
    img -= 0.45 * rect(21, 9, 43, 13) * ell(32, 10, 12, 5)
    # cheek and jaw shading, the nose's shadow, the eye sockets (the eyes look out at her)
    img -= 0.18 * (ell(23, 28, 3, 7) + ell(41, 28, 3, 7))
    for ex in (26.5, 37.5):
        img -= 0.5 * ell(ex, 22, 3.6, 2.2)
        img -= 0.25 * ell(ex, 22, 1.2, 1.2)
        img += 0.25 * ell(ex + 0.6, 21.4, 0.6, 0.6)
    img -= 0.3 * rect(31, 23, 33, 31) * 0.6
    img -= 0.28 * ell(32, 30.5, 2.6, 1.2)
    # the mouth: a flat line, not a smile
    img -= 0.42 * rect(28, 35, 37, 36)
    # the neck and her collar going down out of the frame
    img = np.maximum(img, 0.5 * rect(27, 38, 37, 48))
    img -= 0.25 * rect(27, 38, 37, 40)
    img = np.maximum(img, 0.22 * rect(16, 43, 48, 48))
    return finish(np.clip(img, 0, 1), roll=3)


def frozen():
    # the underpass behind: the fluorescent's white bar high on the left, the tunnel falling to black
    img = np.full((H, W), 0.16, np.float32)
    img += 0.12 * np.clip(1 - np.abs(yy - 30) / 18, 0, 1)
    img = np.maximum(img, 0.95 * rect(6, 4, 22, 6))
    img += 0.18 * ell(14, 6, 14, 6)
    # the tall shape right behind him: a narrow body rising out of the top of the frame, a
    # long arm bent along his right shoulder, a hand too long hanging past it
    img += 0.2 * np.clip((xx - 30) / 20, 0, 1) * np.clip(1 - yy / 40, 0, 1)   # the far lights behind it
    tall = np.maximum.reduce([
        rect(40, 0, 45, 4),                                  # its neck, the head out of frame
        ell(42.5, 7, 10.5, 3.5) * rect(30, 4, 56, 12),       # shoulders, too narrow and too high
        rect(35, 6, 50, 48) * np.clip(1 - np.abs(xx - 42.5) / 9, 0, 1) * 1.8,
    ])
    tall = np.clip(tall, 0, 1)
    rim = np.clip(tall - np.roll(tall, 1, axis=1), 0, 1)     # the fluorescent catching its left edge
    img = img * (1 - 0.95 * tall) + 0.35 * rim
    arm = rect(22, 27, 40, 30)
    img = img * (1 - 0.9 * arm)
    hand = rect(21, 27, 24, 37)
    img = img * (1 - 0.9 * hand)
    for fx in (21, 23):
        img = img * (1 - 0.9 * rect(fx, 37, fx + 1, 41))
    # Peter: head and shoulders from the front, lit by his own screen from below
    sh = ell(29, 48, 17, 12)
    img = img * (1 - sh) + 0.38 * sh
    head = ell(29, 23, 7.5, 9.5)
    img = img * (1 - head) + 0.6 * head
    img += 0.15 * head * np.clip((yy - 18) / 12, 0, 1)
    img -= 0.4 * ell(29, 15, 8, 3.5) * head          # his hair
    for ex in (26, 32):
        img -= 0.35 * ell(ex, 21.5, 1.8, 1.2)         # eyes, wide
    img -= 0.3 * ell(29, 28.5, 2.2, 1.4)              # the open mouth
    # the shape's arm across him again (in front of his shoulder)
    img = img * (1 - 0.85 * rect(30, 28, 40, 31))
    # the time code's dead block at the bottom left
    img = np.maximum(img, 0.7 * rect(3, 42, 15, 44))
    return finish(np.clip(img, 0, 1), slip=(36, -3), tear=33)


def build():
    for name, img in (('T_ScreenFace_D', face()), ('T_ScreenFrozen_D', frozen())):
        g = (img * 255 + 0.5).astype(np.uint8)
        rgb = Image.fromarray(np.stack([g, g, g], axis=-1), 'RGB')
        for path in (f'art/textures/{name}.png', f'public/assets/textures/{name}.png'):
            p = os.path.join(ROOT, path)
            os.makedirs(os.path.dirname(p), exist_ok=True)
            rgb.save(p, optimize=False)
            print('wrote', path)


if __name__ == '__main__':
    build()
