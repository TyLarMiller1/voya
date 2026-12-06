"""
The Halcyon morning broadcast: the picture on Leah's TV in scene 1.1 (and on every set
that shows the state channel), built from code like the logo.

    python3 art/ui/build_halcyon_broadcast.py      (numpy + Pillow; DejaVu Sans for the type)

Writes art/textures/T_HalcyonBroadcast_D.png (the source; Unreal: the emissive texture of
MI_TVBroadcast, filter Nearest, no mips) and public/assets/textures/T_HalcyonBroadcast_D.png
(assets.json `tex.tv.halcyon`).

256 x 256, one atlas of broadcast "cards" at the screen's own pixel (a 4:3 card is 128 x 96:
the CRT in the apartment shows about that many pixels at examine distance). Rects are in
image pixels, origin top-left (the runtime flips v):
  card 0  (0,   0)-(128,  96)  the ident: Halcyon's halo mark, HALCYON, STAY BRIGHT. STAY SAFE.
  card 1  (128, 0)-(256,  96)  the night's count: a huge 0, SUITED CITIZENS LOST, DISTRICTS 2-9
  card 2  (0,  96)-(128, 192)  UNITY NIGHT / IN 30 DAYS / ONE CITY. ONE SIGNAL.
  card 3  (128,96)-(256, 192)  the presenter: a suited anchor at the desk, the chest screen
                               a square of snow, the lower third THE VOICE OF HALCYON
  osd     (0, 192)-(128,240)   POWER LOCKED, two lines of 17 px type and a padlock (the set's own green OSD box)
  osd     (128,192)-(256,240)  MUTE with a struck speaker and a dark volume bar
  ticker  (0, 240)-(256,248)   the crawl along the bottom of every card (scrolled by the scene)
Palette: the channel is the one clean, saturated thing in the city: a too-bright sky blue,
white and the halo's warm gold, so on a grey morning the screen is the alarm in the room.
Every random mark is seeded: the script reproduces the file exactly.
"""

import os

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
N = 256
rng = np.random.default_rng(1131)
BOLD = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
COND = '/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf'
MONO = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf'

SKY = (92, 170, 226)
SKY_DK = (34, 82, 140)
WHITE = (236, 242, 244)
GOLD = (246, 196, 92)
INK = (14, 30, 52)
OSD = (112, 238, 120)


def font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except OSError:
        return ImageFont.load_default()


def hard_text(img, xy, text, f, fill, anchor='mm', spacing=0):
    """Text drawn on a 1-bit layer (no anti-aliasing: every pixel on or off) and pasted in."""
    mask = Image.new('1', img.size, 0)
    d = ImageDraw.Draw(mask)
    d.fontmode = '1'
    d.text(xy, text, font=f, fill=1, anchor=anchor, spacing=spacing)
    img.paste(Image.new('RGB', img.size, fill), (0, 0), mask)


def gradient(img, box, top, bottom, steps=6):
    """Vertical gradient in hard bands (the set's few colours), Bayer-dithered at the band edges."""
    x0, y0, x1, y1 = box
    a = np.array(img)
    bayer = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16.0
    for y in range(y0, y1):
        t = (y - y0) / max(1, y1 - y0 - 1)
        for x in range(x0, x1):
            q = t * steps + (bayer[y % 4, x % 4] - 0.5)
            k = min(steps, max(0, int(np.floor(q + 0.5)))) / steps
            a[y, x] = [int(top[i] + (bottom[i] - top[i]) * k) for i in range(3)]
    img.paste(Image.fromarray(a))


def halo(d, cx, cy, r):
    """Halcyon's mark: a gold disc in a ring, three signal arcs rising off it like a calm sun."""
    for k, w in ((r + 9, 2), (r + 5, 2)):
        d.arc((cx - k, cy - k, cx + k, cy + k), 200, 340, fill=WHITE, width=w)
    d.ellipse((cx - r - 2, cy - r - 2, cx + r + 2, cy + r + 2), fill=WHITE)
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=GOLD)
    d.ellipse((cx - r + 3, cy - r + 3, cx + r - 3, cy + r - 3), fill=(252, 222, 140))
    # the horizon line through the disc: calm water
    d.rectangle((cx - r - 3, cy + 1, cx + r + 3, cy + 2), fill=SKY)


def ticker_band(img, y0):
    d = ImageDraw.Draw(img)
    d.rectangle((0, y0, img.width, y0 + 9), fill=INK)
    d.rectangle((0, y0, img.width, y0), fill=GOLD)


def card_ident(img):
    gradient(img, (0, 0, 128, 96), SKY, SKY_DK, 5)
    d = ImageDraw.Draw(img)
    halo(d, 64, 30, 12)
    hard_text(img, (64, 56), 'HALCYON', font(BOLD, 13), WHITE)
    hard_text(img, (64, 70), 'STAY BRIGHT.', font(COND, 10), GOLD)
    hard_text(img, (64, 80), 'STAY SAFE.', font(COND, 10), WHITE)
    ticker_band(img, 86)


def card_count(img):
    gradient(img, (0, 0, 128, 96), (84, 160, 218), (24, 60, 112), 5)
    d = ImageDraw.Draw(img)
    d.rectangle((0, 6, 128, 15), fill=INK)
    hard_text(img, (64, 11), 'LAST NIGHT', font(MONO, 8), GOLD)
    hard_text(img, (46, 46), '0', font(BOLD, 46), WHITE)
    hard_text(img, (92, 38), 'SUITED', font(COND, 9), WHITE)
    hard_text(img, (92, 48), 'CITIZENS', font(COND, 9), WHITE)
    hard_text(img, (92, 58), 'LOST', font(COND, 9), GOLD)
    hard_text(img, (64, 77), 'DISTRICTS 2-9', font(MONO, 8), WHITE)
    halo(d, 112, 26, 3)
    ticker_band(img, 86)


def card_unity(img):
    gradient(img, (0, 0, 128, 96), (40, 70, 128), (10, 22, 52), 6)
    d = ImageDraw.Draw(img)
    # thirty small suns in a row: the countdown
    for i in range(10):
        for j in range(3):
            x, y = 14 + i * 11, 58 + j * 7
            d.ellipse((x - 2, y - 2, x + 2, y + 2), fill=GOLD if (i + j * 10) == 0 else (120, 150, 196))
    hard_text(img, (64, 16), 'UNITY NIGHT', font(BOLD, 14), GOLD)
    hard_text(img, (64, 32), 'IN 30 DAYS', font(COND, 10), WHITE)
    hard_text(img, (64, 45), 'ONE CITY. ONE SIGNAL.', font(COND, 8), WHITE)
    ticker_band(img, 86)


def card_anchor(img):
    gradient(img, (0, 0, 128, 96), (70, 140, 200), (30, 72, 128), 4)
    d = ImageDraw.Draw(img)
    # the set: the halo mark huge and soft behind the anchor
    d.ellipse((58, 6, 118, 66), fill=(120, 182, 226))
    d.ellipse((66, 14, 110, 58), fill=(178, 210, 222))
    # the anchor: hair, a face lit flat from the front, a suit jacket, the suit's chest screen
    d.rectangle((60, 44, 68, 54), fill=(196, 156, 128))  # neck
    d.polygon([(38, 78), (44, 56), (56, 52), (72, 52), (84, 56), (90, 78)], fill=(26, 32, 40))  # shoulders and jacket
    d.ellipse((55, 24, 73, 46), fill=(206, 166, 136))  # face
    d.pieslice((53, 21, 75, 41), 180, 360, fill=(52, 38, 30))  # hair
    d.rectangle((53, 30, 55, 40), fill=(52, 38, 30))
    d.rectangle((60, 34, 62, 35), fill=(60, 46, 40))  # eyes: two dark dashes, nothing behind them
    d.rectangle((66, 34, 68, 35), fill=(60, 46, 40))
    d.rectangle((61, 41, 67, 41), fill=(150, 96, 84))  # a held smile
    # the chest screen: a box of snow strapped on, a pale bezel
    d.rectangle((54, 57, 74, 73), fill=(200, 204, 196))
    snow = (rng.random((13, 17)) * 200 + 40).astype(np.uint8)
    a = np.array(img)
    a[59:72, 56:73] = np.stack([snow, snow, snow * 0.96], -1).astype(np.uint8)
    img.paste(Image.fromarray(a))
    d = ImageDraw.Draw(img)
    # the desk
    d.rectangle((0, 74, 128, 86), fill=(232, 236, 238))
    d.rectangle((0, 74, 128, 75), fill=GOLD)
    # lower third
    d.rectangle((4, 64, 46, 72), fill=INK)
    hard_text(img, (25, 68), 'HALCYON', font(MONO, 7), GOLD)
    halo(d, 112, 13, 3)
    ticker_band(img, 86)


def osd(img):
    """
    The set's own OSD, two full-width bands (128 x 48 each, drawn across the picture's
    width as an opaque box, FEEL r6 #1: the old 8 px type was a 2-3 pixel smear at 320 x 240
    from where she presses the button). Phosphor green on black, the type 16-17 px (a
    stroke of two texels), so each word reads from the prompt distance.
    """
    d = ImageDraw.Draw(img)
    dim = (30, 70, 34)
    # POWER LOCKED: a padlock, the two words stacked big, a rule under them
    d.rectangle((0, 192, 128, 240), fill=(0, 0, 0))
    d.rectangle((2, 194, 125, 237), outline=dim)
    d.rectangle((9, 213, 27, 229), fill=OSD)  # the lock's body
    d.arc((11, 200, 25, 222), 180, 360, fill=OSD, width=3)  # its shackle
    d.line((11, 211, 11, 214), fill=OSD, width=3)
    d.line((24, 211, 24, 214), fill=OSD, width=3)
    d.rectangle((17, 218, 19, 224), fill=(0, 0, 0))  # the keyhole
    hard_text(img, (78, 205), 'POWER', font(MONO, 17), OSD)
    hard_text(img, (78, 225), 'LOCKED', font(MONO, 17), OSD)
    # MUTE: the struck speaker, the word, the volume bar with every tick dark
    d.rectangle((128, 192, 256, 240), fill=(0, 0, 0))
    d.rectangle((130, 194, 253, 237), outline=dim)
    d.polygon([(137, 205), (144, 205), (153, 197), (153, 221), (144, 213), (137, 213)], fill=OSD)
    d.line((157, 202, 167, 216), fill=OSD, width=3)
    d.line((167, 202, 157, 216), fill=OSD, width=3)
    hard_text(img, (212, 209), 'MUTE', font(MONO, 20), OSD)
    for i in range(16):
        d.rectangle((140 + i * 7, 228, 143 + i * 7, 233), fill=dim)


def ticker(img):
    d = ImageDraw.Draw(img)
    d.rectangle((0, 240, 256, 248), fill=INK)
    hard_text(img, (2, 244), 'STAY BRIGHT. STAY SAFE. + CURFEW AT DUSK + KEEP YOUR SUIT CHARGED + ', font(MONO, 7), WHITE, anchor='lm')


def crt_grain(img):
    """A broadcast that went through a transmitter and an aerial: a faint line-to-line wobble in value."""
    a = np.array(img).astype(np.float32)
    rows = 1 + (rng.random((N, 1, 1)) - 0.5) * 0.06
    a[:192] *= rows[:192]
    img.paste(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)))


def main():
    img = Image.new('RGB', (N, N), (0, 0, 0))
    for fn, (x, y) in ((card_ident, (0, 0)), (card_count, (128, 0)), (card_unity, (0, 96)), (card_anchor, (128, 96))):
        c = Image.new('RGB', (128, 96), (0, 0, 0))
        fn(c)
        img.paste(c, (x, y))
    osd(img)
    ticker(img)
    crt_grain(img)
    for path in ('art/textures/T_HalcyonBroadcast_D.png', 'public/assets/textures/T_HalcyonBroadcast_D.png'):
        p = os.path.join(ROOT, path)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        img.save(p, optimize=True)
    print('T_HalcyonBroadcast_D.png', img.size)


if __name__ == '__main__':
    main()
