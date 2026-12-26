# signs2.py: the fourteen later signs, painted over the first sign: its frame in another colour, a new panel, new words in Rye (SIL OFL)
import numpy as np, cv2; from PIL import Image, ImageDraw, ImageFont, ImageFilter
P = '/home/user/voya/soaker-derby/web/photo/'; B = np.asarray(Image.open(P + 'sign-derby.webp').convert('RGB').resize((1280, 200), 1)).astype(np.float32); H, W = B.shape[:2]
# words, letter colour, outline, shadow, panel, frame
S = dict(cans=('MILK CAN ALLEY', '#b3261c', '#fff6df', '#2a1208', '#f1dfae', '#a8791c'), cake=('BIRTHDAY BLOWOUT', '#fff4fa', '#c22a77', '#6d1644', '#f59ac4', '#38a9a4'), gopher=('GOPHER GULCH', '#5a2c10', '#f7d9a0', '#2b1306', '#d99a52', '#7a4a22'), bear=('SLEEPING BEAR', '#ffd98a', '#5d3a12', '#10160c', '#2f4a2c', '#5b3d20'),
  mill=('WINDMILL LINKS', '#f07a1c', '#ffffff', '#1f3a1a', '#5fa548', '#e9e4d6'), ice=('FROSTBITE FALLS', '#f4fcff', '#2f7fb8', '#0d2f52', '#6db8de', '#cfe6f2'), jungle=('MONKEY BUSINESS', '#f3d14a', '#3a2408', '#0d1a0a', '#27583a', '#6b7a34'), pirate=('BROADSIDE BAY', '#e9dcc0', '#8d1d16', '#0b0706', '#1f1a1c', '#8d1d16'),
  train=('MIDNIGHT EXPRESS', '#e9c365', '#4c2d08', '#07110c', '#143c2c', '#7b1f1a'), fiesta=('BALLOON FIESTA', '#e23b3b', '#fff6df', '#1c3f6b', '#8fcdf0', '#f0a81e'), pharaoh=('SCALES OF THE PHARAOH', '#f7cf62', '#5e3a06', '#071a33', '#174a86', '#c08a24'), clock=('CLOCKWORK TOWER', '#eab765', '#3b1d08', '#120904', '#4a2f1d', '#a5622c'),
  neon=('NEON ARCADE', '#ff4fc3', '#ffd9f3', '#12e0ff', '#120a2c', '#1b2a6e'), ufo=('COSMIC CORNFIELD', '#c8ff5a', '#1d3a08', '#08130a', '#2a2f3f', '#557a2c'))
hx = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32)
x0, x1, y0, y1 = 40, 1240, 32, 168 # the panel inside the gilt line
hsv = cv2.cvtColor(B.astype(np.uint8), cv2.COLOR_RGB2HSV).astype(np.float32); L = B @ [.3, .59, .11]
red = np.clip((hsv[..., 1] - 110) / 60, 0, 1) * np.clip((24 - np.minimum(hsv[..., 0], 180 - hsv[..., 0])) / 6, 0, 1) * np.clip((190 - B[..., 1]) / 50, 0, 1); red[y0:y1, x0:x1] = 0; red = cv2.GaussianBlur(red, (0, 0), .7)[..., None]
# panel light: the photograph's own, letters smoothed away; ornaments kept as a mask
pan = L[y0:y1, x0:x1]; med = np.median(pan); orn = np.zeros((H, W), np.float32); o = np.clip((med - 22 - L) / 40, 0, 1); orn[y0:y1, x0:x0 + 84] = o[y0:y1, x0:x0 + 84]; orn[y0:y1, x1 - 84:x1] = o[y0:y1, x1 - 84:x1]
Y, X = np.mgrid[:H, :W]; light = 1.08 - .2 * ((X - W / 2) / (W / 2)) ** 2 - .16 * np.abs((Y - H / 2) / (H / 2)) ** 1.6
r = np.random.default_rng(3); grain = cv2.GaussianBlur(r.normal(0, 1, (H, W)).astype(np.float32), (0, 0), 14, sigmaY=1.2); grain /= grain.std(); fine = r.normal(0, 1, (H, W)); blot = cv2.GaussianBlur(r.normal(0, 1, (H, W)).astype(np.float32), (0, 0), 30); blot /= blot.std(); chips = cv2.GaussianBlur((r.random((H, W)) > .99985).astype(np.float32), (0, 0), 1.3) * 9
edge = np.zeros((H, W), np.float32); edge[y0:y1, x0:x1] = 1; edge = cv2.GaussianBlur(edge, (0, 0), 1)[..., None]; rim = np.zeros((H, W), np.float32); rim[y0:y1, x0:x1] = 1; rim = cv2.GaussianBlur(rim, (0, 0), 7)
K = 3
for k, (t, c, line, sh, panel, frame) in S.items():
    neon = k == 'neon'; f = hx(frame); fl = L / 78; im = B * (1 - red) + np.clip(f * fl[..., None], 0, 255) * red
    p = hx(panel) * (light * (1 + .035 * grain + .02 * fine + .05 * blot) * (.55 + .45 * np.clip(rim * 2 - 1, 0, 1)))[..., None]; p = p * (1 - np.clip(chips, 0, .5)[..., None]); gold = hx('#c9973a' if hx(panel).mean() < 130 else sh); p = p * (1 - orn[..., None] * .8) + gold * orn[..., None] * .8; im = im * (1 - edge) + p * edge
    s = 150 * K
    while True:
        F = ImageFont.truetype('font/rye.ttf', s); b = F.getbbox(t)
        if b[2] - b[0] <= 985 * K and b[3] - b[1] <= 100 * K: break
        s -= 3
    M = Image.new('L', (b[2] - b[0], b[3] - b[1])); ImageDraw.Draw(M).text((-b[0], -b[1]), t, 255, F); h = min(104 * K, int(M.height * 1.5)); M = M.resize((M.width, h), 3); G = Image.new('L', (W * K, H * K)); G.paste(M, ((W * K - M.width) // 2, (H * K - h) // 2)); m = np.asarray(G).astype(np.uint8)
    dn = lambda a: cv2.resize(a.astype(np.float32), (W, H), interpolation=cv2.INTER_AREA)[..., None] / 255
    fat = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13))); drop = cv2.GaussianBlur(np.roll(np.roll(fat, 5 * K, 0), 4 * K, 1), (0, 0), 1.2 * K); soft = cv2.GaussianBlur(np.roll(np.roll(fat, 7 * K, 0), 6 * K, 1), (0, 0), 6 * K)
    dist = np.minimum(cv2.distanceTransform((m > 128).astype(np.uint8), cv2.DIST_L2, 5), 5 * K); g = cv2.GaussianBlur(dist, (0, 0), K * .8); gy, gx = np.gradient(g); bevel = cv2.resize((-(gy * .85 + gx * .5)).astype(np.float32), (W, H), interpolation=cv2.INTER_AREA) # light from above, on a rounded edge
    im = im * (1 - dn(soft) * .4); body = hx(c) * ((1.1 - .28 * (Y - 48) / 104) * (1 + .03 * fine + .04 * blot))[..., None]; body = np.where(bevel[..., None] < 0, body + (255 - body) * np.clip(-bevel, 0, 1)[..., None] * .6, body * (1 - np.clip(bevel, 0, 1)[..., None] * .55))
    if neon:
        for q, sg, a in ((sh, 16, .8), (c, 8, .9)): im = im + hx(q) * dn(cv2.GaussianBlur(fat, (0, 0), sg * K)) * a * .7
        tube = cv2.subtract(fat, cv2.erode(m, np.ones((9, 9)))); im = im * (1 - dn(m) * .75); im = im * (1 - dn(tube)) + hx(line) * dn(tube); im = im + hx(c) * dn(cv2.GaussianBlur(tube, (0, 0), 3 * K)) * .8
    else: im = im * (1 - dn(drop)) + hx(sh) * dn(drop); im = im * (1 - dn(fat)) + hx(line) * (1.05 - .15 * (Y - 48) / 104)[..., None] * dn(fat); im = im * (1 - dn(m)) + body * dn(m)
    if neon or k in ('pirate',): pass
    Image.fromarray(np.clip(im, 0, 255).astype(np.uint8)).save(P + f'sign-{k}.webp', quality=84, method=5)
