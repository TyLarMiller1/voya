# finish.py [prefix]: from out/ up/ cut/ to web/photo/*.webp
import sys, os, glob, numpy as np, cv2; from PIL import Image
P = '/home/user/voya/soaker-derby/web/photo/'; only = sys.argv[1] if len(sys.argv) > 1 else ''
def save(a, n, q=80): Image.fromarray(a).save(P + n + '.webp', quality=q, method=5); print(n, a.shape, os.path.getsize(P + n + '.webp') // 1024, 'KB')
rgb = lambda f: cv2.cvtColor(cv2.imread(f), cv2.COLOR_BGR2RGB)
def cutout(f):
    a = cv2.imread(f, cv2.IMREAD_UNCHANGED); return cv2.cvtColor(a, cv2.COLOR_BGRA2RGBA)
def shrink(a, w, h): # by area, with the alpha multiplied in so edges stay clean
    f = a.astype(np.float32); al = f[..., 3:] / 255; f[..., :3] *= al; f = cv2.resize(f, (w, h), interpolation=cv2.INTER_AREA); f[..., :3] /= np.maximum(f[..., 3:] / 255, 1e-3); return np.clip(f, 0, 255).astype(np.uint8)
def keep(a, least=0.02): # drop stray specks
    n, L, S, _ = cv2.connectedComponentsWithStats((a[..., 3] > 40).astype(np.uint8)); big = S[1:, 4].max() if n > 1 else 0
    ok = np.isin(L, [i for i in range(1, n) if S[i, 4] > big * least]); ok = cv2.dilate(ok.astype(np.uint8), np.ones((5, 5))) > 0; a[..., 3] = np.where(ok, a[..., 3], 0); return a
def square(a, s, pad=0.94): # centred on its own bounds, filling `pad` of the frame
    y, x = np.where(a[..., 3] > 30); a = a[y.min():y.max() + 1, x.min():x.max() + 1]; h, w = a.shape[:2]; n = int(max(h, w) / pad); o = np.zeros((n, n, 4), np.uint8); o[(n - h) // 2:(n - h) // 2 + h, (n - w) // 2:(n - w) // 2 + w] = a; return shrink(o, s, s)
do = lambda n: n.startswith(only)
if do('booth-'):
    for f in sorted(glob.glob('up/s_*.png')):
        a = rgb(f); k = os.path.basename(f)[2:-4]; a = cv2.resize(a, (2048, 1152), interpolation=cv2.INTER_AREA)
        if k == 'fair': # the wall came out half cream, half red: mirror the red half over it
            y0, y1, x0 = 1152 * 318 // 576, 1152 * 415 // 576, 1384; r = a[y0:y1, x0:]; w = r.shape[1]; x = x0
            while x > 0: r = r[:, ::-1]; n = min(w, x); a[y0:y1, x - n:x] = r[:, w - n:]; x -= n
        save(a, 'booth-' + k, 78)
if do('sign-'):
    for f in sorted(glob.glob('up/n_*.png')): save(cv2.resize(rgb(f), (1280, 200), interpolation=cv2.INTER_AREA), 'sign-' + os.path.basename(f)[2:-4], 82)
if do('racer-'):
    for f in sorted(glob.glob('cut/r_*.png')):
        a = shrink(keep(cutout(f)), 640, 416); k = os.path.basename(f)[2:-4]; save(a, 'racer-' + k, 84)
        h = cv2.cvtColor(a[..., :3], cv2.COLOR_RGB2HSV).astype(np.float32); H, S, V = h[..., 0] * 2, h[..., 1] / 255, h[..., 2] / 255; Y, X = np.mgrid[:416, :640]
        ramp = lambda v, a, b: np.clip((v - a) / (b - a), 0, 1); band = lambda c, w: np.clip((w - np.abs(H - c)) / 10 + 1, 0, 1)
        blue = band(218, 24) * ramp(S, .35, .55) * ramp(V, .1, .2) * (X > 200) * (X < 520) * (Y < 262); yel = band(47, 13) * ramp(S, .45, .62) * ramp(V, .3, .45) * (X > 225) * (X < 375) * (Y > 160) * (Y < 250)
        m = np.zeros((416, 640, 3), np.float32); m[..., 0] = blue; m[..., 1] = yel; m = cv2.GaussianBlur(cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((5, 5))), (0, 0), .8); save((m * 255).astype(np.uint8), 'racer-' + k + '-mask', 80)
        L = a[..., :3] @ [.3, .59, .11]; print('  ', k, 'silk', L[blue > .8].mean().round(), 'cloth', L[yel > .8].mean().round() if (yel > .8).sum() > 200 else None, 'cloth at', X[yel > .8].mean().round() if (yel > .8).any() else 0, Y[yel > .8].mean().round() if (yel > .8).any() else 0)
if do('gun-'):
    for f in sorted(glob.glob('cut/g_*.png')): a = keep(cutout(f), .05)[1:511]; save(shrink(a, 672, 340), 'gun-' + os.path.basename(f)[2:-4], 84)
if do('target-'):
    for f in sorted(glob.glob('cut/t_*.png')): save(square(keep(cutout(f), .5), 288, .98), 'target-' + os.path.basename(f)[2:-4], 84)
if do('p-') or do('hat-'):
    for f in sorted(glob.glob('cut/p_*.png')):
        k = os.path.basename(f)[2:-4]; a = keep(cutout(f))
        if k in ('party', 'top', 'prop', 'crown'): save(square(a, 160, .98), 'hat-' + k, 84)
        elif k == 'waves': y, x = np.where(a[..., 3] > 30); a = a[y.min():y.max() + 1, x.min() + 8:x.max() - 7]; save(shrink(a, 1024, a.shape[0] * 1024 // a.shape[1]), 'p-waves', 80)
        elif k == 'balloon': # keep the shine, drop the colour, so any colour can be laid over it
            g = a[..., :3].max(2).astype(np.float32); g = np.clip(g / np.percentile(g[a[..., 3] > 200], 80), 0, 1) * 255; a[..., :3] = g[..., None].astype(np.uint8); save(square(a, 224), 'p-balloon', 84)
        else: save(square(a, 288), 'p-' + k, 84)
    for k in ('fire', 'jelly', 'hole'): # shot on black: brightness is the see-through part
        f = f'out/p_{k}.png'
        if not os.path.exists(f): continue
        a = rgb(f).astype(np.float32); L = a.max(2); al = np.clip((L - 14) / (110 if k == 'jelly' else 60), 0, 1)
        if k == 'hole': Y, X = np.mgrid[:512, :512]; al = np.maximum(al, (np.hypot(X - 256, Y - 256) < 110) * 1.0)
        if k == 'fire': save(cv2.resize(np.clip(a - 10, 0, 255).astype(np.uint8), (256, 256), interpolation=cv2.INTER_AREA), 'p-fire', 84); continue
        save(cv2.resize(np.dstack([a, al * 255]).astype(np.uint8), (288, 288), interpolation=cv2.INTER_AREA), 'p-' + k, 84)
