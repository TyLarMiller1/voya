# signs.py: letters for the signs the picture model misspelt, drawn in Rye (SIL OFL) over its own empty sign, for a second pass
import numpy as np; from fontTools.ttLib import TTFont; from PIL import Image, ImageDraw, ImageFont, ImageFilter
f = TTFont('font/package/files/rye-latin-400-normal.woff2'); f.flavor = None; f.save('font/rye.ttf')
W = dict(pier=('STORMY PIER', '#152a66', '#c9a24a', '#0a1020'), reef=('PUFFERFISH REEF', '#ff7d68', '#fff1dc', '#0b4a52'), mirror=('THREE-MIRROR MONTE', '#ffc93c', '#7a4a08', '#3a0428'), grand=('THE GRAND SOAK-OFF', '#ffc93c', '#fff0b8', '#2a0508'), void=('EVENT HORIZON', '#b9a4f0', '#ffffff', '#2c1a66'))
K = 4
for k, (t, c, line, sh) in W.items():
    im = Image.open(f'out/n_{k}.png').convert('RGB'); a = np.asarray(im).copy(); x0, x1, y0, y1 = 104, 920, 32, 128
    pal = a[y0:y1, x0:x1].reshape(-1, 3); q = (pal // 24 * 24); u, n = np.unique(q, axis=0, return_counts=True)
    bg = {'pier': np.array([226, 217, 202]), 'mirror': np.array([196, 14, 120]), 'grand': np.array([104, 14, 18])}.get(k, np.median(pal[(q == u[n.argmax()]).all(1)], 0)); g = np.random.default_rng(1).normal(0, 2, (y1 - y0, x1 - x0, 1)); a[y0:y1, x0:x1] = np.clip(bg + g, 0, 255); im = Image.fromarray(a).resize((1024 * K, 160 * K), 3)
    s = 104 * K
    while True:
        F = ImageFont.truetype('font/rye.ttf', s); b = F.getbbox(t)
        if b[2] - b[0] <= 800 * K and b[3] - b[1] <= 84 * K: break
        s -= 4
    # stretch to the sign's height, like the first sign's tall letters
    L = Image.new('L', (b[2] - b[0] + 40, b[3] - b[1] + 40)); ImageDraw.Draw(L).text((20 - b[0], 20 - b[1]), t, 255, F); h = min(82 * K, int(L.height * 1.45)); L = L.resize((L.width, h), 3); x, y = (1024 * K - L.width) // 2, 80 * K - h // 2
    ink = lambda m, col, dx=0, dy=0: im.paste(Image.new('RGB', m.size, col), (x + dx, y + dy), m)
    fat = L.filter(ImageFilter.MaxFilter(9)); ink(fat, sh, 14, 14); ink(fat, line); ink(L, sh); ink(L.filter(ImageFilter.MinFilter(5)), c); im.resize((1024, 160), 1).save(f'in/n_{k}.png')
