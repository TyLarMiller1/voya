# guns.py name... : the prize soakers. The owner's red gun, hands and mount as photographed; its paint changed with light and wear kept;
# its own nozzle (and for two of them its body) taken away; the parts from guns3d.py put on.
import sys, os, numpy as np, cv2; from PIL import Image
P = '/home/user/voya/soaker-derby/web/photo/'; base = np.asarray(Image.open(P + 'gun-brass.webp').convert('RGBA')).astype(np.float32); H, W = base.shape[:2]; k = W / 1008
lab = cv2.cvtColor(base[..., :3].astype(np.uint8), cv2.COLOR_RGB2LAB); lab[..., 1:] = cv2.GaussianBlur(cv2.medianBlur(lab[..., 1:], 5), (0, 0), 2.5); hsv = cv2.cvtColor(cv2.cvtColor(lab, cv2.COLOR_LAB2RGB), cv2.COLOR_RGB2HSV).astype(np.float32); hue = (hsv[..., 0] * 2 + 180) % 360 - 180; sat, val = hsv[..., 1] / 255, hsv[..., 2] / 255; Y, X = np.mgrid[:H, :W] / k; ramp = lambda v, a, b: np.clip((v - a) / (b - a), 0, 1)
reg = (((X > 440) & (X < 575) & (Y < 268)) | ((X > 300) & (X < 456) & (Y > 170) & (Y < 462)) | ((X > 550) & (X < 716) & (Y > 170) & (Y < 462)))
ab = lab[..., 1].astype(np.float32) - 128; red = reg * np.maximum(ramp(ab, 27, 37) * ramp(sat, .5, .62), ramp(ab, 12, 20) * ramp(sat, .72, .82) * ramp(16 - np.abs(hue), 0, 4)); red = np.maximum(red, reg * ramp(ab, 9, 20) * (Y < 222)); red = cv2.GaussianBlur(cv2.morphologyEx(red.astype(np.float32), cv2.MORPH_CLOSE, np.ones((5, 5))), (0, 0), 1)
lb = lab.astype(np.float32) - 128; near = cv2.dilate((red > .3).astype(np.uint8), np.ones((25, 25))) * reg; rim = cv2.GaussianBlur((near * ramp(lb[..., 1], 5, 10) * ramp(lb[..., 1] - lb[..., 2], -3, 2) * (red < .95) * (Y < 262)).astype(np.float32), (0, 0), 1) # a red rim where paint meets bare metal: make it metal
if '-m' in sys.argv: Image.fromarray(np.dstack([base[..., 0] * 0 + 255 * red, base[..., 1], base[..., 2]]).clip(0, 255).astype(np.uint8)).save('../n.png'); print(red.sum()); sys.exit()
PAINT = dict(triple=((250, 178, 10), 1.0), pump=((242, 98, 14), .95), frost=((158, 208, 232), .8), hose=None, mortar=((96, 108, 50), 1.0)); NOBODY = ('hose', 'mortar')
for n in sys.argv[1:]:
    a = base.copy()
    if PAINT[n]: g_ = a[..., :3] @ np.float32([.45, .45, .1]); a[..., :3] += (g_[..., None] * np.float32([1, .98, .94]) - a[..., :3]) * (rim * (1 - red))[..., None]
    c = a[..., :3]
    if PAINT[n]: # by how light the red was: shadows go dark, chalky highlights stay pale
        col, g = PAINT[n]; v = c.max(2) / 190; w = np.clip(c.min(2) / 255 * 1.5 - .12, 0, .55); t = np.array(col, np.float32)[None, None] * np.clip(v, 0, 1.5)[..., None] ** g; t = t + (245 - t) * (w * ramp(v, .75, 1.2))[..., None]; a[..., :3] = c + (t - c) * red[..., None]
    cut = (Y < 101) if n not in NOBODY else ((Y < 101) | (cv2.fillConvexPoly(np.zeros((H, W), np.uint8), (np.array([(446, 172), (452, 99), (562, 99), (565, 172), (565, 268), (446, 268)]) * k).astype(np.int32), 1) > 0)); a[..., 3] = np.where(cut, 0, a[..., 3])
    if n == 'frost': # rime where cold air settles: on top edges and in patches
        r = np.random.default_rng(3); no = sum(cv2.resize(r.random((max(2, H // s), max(2, W // s))).astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC) * q for s, q in ((90, .4), (30, .3), (9, .2), (3, .12))); top = cv2.GaussianBlur(((a[..., 3] > 128) & reg).astype(np.float32), (0, 0), 6 * k) ; body = (X > 452) & (X < 560) & (Y < 186); f = np.clip((no + (1 - top) * .7 + body * .1 - .62) * 3.2, 0, .85) * cv2.GaussianBlur(((red > .3) * reg).astype(np.float32), (0, 0), 2); a[..., :3] = a[..., :3] * (1 - f[..., None]) + np.array([240, 248, 253]) * f[..., None]
    b = cv2.imread(f'g3/{n}.png', cv2.IMREAD_UNCHANGED); b = cv2.cvtColor(b, cv2.COLOR_BGRA2RGBA).astype(np.float32); b = cv2.warpAffine(b, np.float32([[W / b.shape[1], 0, 0], [0, W / b.shape[1], -k]]), (W, H), flags=cv2.INTER_AREA)
    A, B = b[..., 3:] / 255, a[..., 3:] / 255; o = A + B * (1 - A); q = np.dstack([(b[..., :3] * A + a[..., :3] * B * (1 - A)) / np.maximum(o, 1e-3), o * 255]).clip(0, 255).astype(np.uint8)
    Image.fromarray(q).save(P + f'gun-{n}.webp', quality=82, method=5); print(n, os.path.getsize(P + f'gun-{n}.webp') // 1024, 'KB')
