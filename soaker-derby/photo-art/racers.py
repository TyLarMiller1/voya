# racers.py name=out/a_x_1.png ... : cut figures drawn by jobs6.py become web/photo/racer-*.webp and masks. Every one gets
# the horse's own post and foot, so they all ride in the slots alike. Prints where the number and the hat go.
import sys, os, json, numpy as np, cv2; from PIL import Image
P = '/home/user/voya/soaker-derby/web/photo/'; W, H = 640, 416
hor = np.asarray(Image.open(P + 'racer-horse.webp').convert('RGBA')).copy(); hm = np.asarray(Image.open(P + 'racer-horse-mask.webp').convert('RGB')).astype(np.float32) / 255
def helmet(m): # where the helmet's crown is: the top of the blue
    y, x = np.where(m > .6); t = y.min(); q = y < t + 26; return x[q].mean(), t
hx0, hy0 = helmet(hm[..., 0]); HX, HY = 400 - hx0, 62 - hy0
X, Y = np.meshgrid(np.arange(W * 3) / 3, np.arange(H * 3) / 3); foot, px0 = 402, 320 # one clean cast iron post, the shape of the horse's
half = 13.5 + 24 * np.clip((Y - 338) / 48, 0, 1) ** 2.6; half = np.where(Y > 387, 41, half); half = np.where(Y > 393, 48, half); d_ = (X - px0) / half; inside = (np.abs(d_) < 1) & (Y < foot)
tone = 26 + 34 * np.exp(-((d_ + .45) / .16) ** 2) + 12 * np.exp(-((d_ - .7) / .12) ** 2) - 12 * np.abs(d_) ** 4 + 26 * (np.abs(Y - 388) < .8) + 30 * (np.abs(Y - 394) < .8); post = cv2.resize(np.dstack([tone * .95, tone, tone * 1.06, inside * 255.]).clip(0, 255).astype(np.float32), (W, H), interpolation=cv2.INTER_AREA)
if len(sys.argv) < 2: print('post at', px0, 'foot', foot, 'hat off', HX, HY); sys.exit()
info = {}
# where the picture hid the far front leg behind the near one: the near one again, further back in its stride, darker and behind the body [outline, shoulder, turn, size]
LEG = dict(camel=([(352, 228), (420, 214), (478, 268), (545, 318), (545, 366), (480, 360), (425, 300), (380, 262)], (388, 222), 23, .93), cow=([(424, 262), (452, 238), (500, 268), (556, 344), (556, 388), (508, 384), (470, 320), (438, 300)], (455, 250), 27, .92), tiger=([(436, 236), (500, 232), (560, 274), (625, 300), (625, 352), (560, 352), (505, 300), (450, 276)], (474, 236), 30, .94))
LEG.update(moose=([(392, 246), (430, 236), (480, 280), (530, 345), (530, 372), (468, 372), (455, 330), (410, 280)], (425, 244), 26, .93), ram=([(128, 250), (188, 256), (186, 282), (122, 318), (98, 370), (68, 358), (72, 326), (110, 268)], (178, 250), -34, .9)) # the ram's is a back leg
for arg in sys.argv[1:]:
    k, f = arg.split('='); a = cv2.cvtColor(cv2.imread((f if '/' in f else 'cut/' + f), cv2.IMREAD_UNCHANGED), cv2.COLOR_BGRA2RGBA).astype(np.float32); h, w = a.shape[:2]
    if k == 'hare': o_ = cv2.cvtColor(cv2.imread('out/' + os.path.basename(f)), cv2.COLOR_BGR2RGB).astype(np.float32); yy, xx = np.mgrid[:h, :w]; r = np.hypot(xx - 170, yy - 220) + 1.6 * np.sin(np.arctan2(yy - 220, xx - 170) * 31) + 1.2 * np.sin(np.arctan2(yy - 220, xx - 170) * 53); puff = np.clip((37 - r) / 4, 0, 1) * 255; a[..., :3] = np.where((a[..., 3:] < 200) & (puff[..., None] > 0), o_, a[..., :3]); a[..., 3] = np.maximum(a[..., 3], puff) # the cut-out lost its white tail
    n, L, S, _ = cv2.connectedComponentsWithStats((a[..., 3] > 40).astype(np.uint8)); big = S[1:, 4].max(); a[..., 3] *= np.isin(L, [i for i in range(1, n) if S[i, 4] > big * .02])
    V = a[..., :3].max(2); al = a[..., 3] > 128; dark = al & (V < 75)
    # the drawn post: the longest dark run of even width under the middle, its foot the wide dark plate below it
    band = dark[int(h * .84):int(h * .95)].sum(0); cols = np.where(dark[int(h * .72):int(h * .82)].mean(0) > .85)[0]; cols = cols[(cols > w * .35) & (cols < w * .65)]; px, pw = cols.mean(), cols.max() - cols.min() + 1
    rows = [y for y in range(int(h * .8), h) if dark[y, max(0, int(px) - 50):int(px) + 50].mean() > .8]; pt, pb = min(rows), max(rows); y = pt - 30
    while y > 0 and not (al[y, int(px - pw * 1.5) - 3] and al[y, int(px + pw * 1.5) + 3]): y -= 1
    belly = y
    # take away the plate and the post; anything that is not black stays (a toe over the plate)
    YY, XX = np.mgrid[:h, :w]; plate = (YY >= pt - 16) & (np.abs(XX - px) < 100) & (V < 170) & (V - a[..., :3].min(2) < 45); bar = (YY > belly) & (np.abs(XX - px) < pw / 2 + 5); a[..., 3] = np.where(plate | bar, 0, a[..., 3])
    n, L, S, _ = cv2.connectedComponentsWithStats((a[..., 3] > 40).astype(np.uint8)); big = S[1:, 4].max(); a[..., 3] *= np.isin(L, [i for i in range(1, n) if S[i, 4] > big * .02])
    y, x = np.where(a[..., 3] > 100); x0, x1, y0, y1 = x.min(), x.max(), y.min(), max(y.max(), pb - 8); s = min(626 / (x1 - x0), (foot - 20 - 32) / (y1 - y0)); cx = 320 - (x0 + x1) / 2 * s; ty = foot - 20 - y1 * s
    M = np.float32([[s, 0, cx], [0, s, ty]]); q = a.copy(); q[..., :3] *= q[..., 3:] / 255; big2 = cv2.warpAffine(q, M * np.float32([[2], [2]]) + 0, (W * 2, H * 2), flags=cv2.INTER_CUBIC); q = cv2.resize(big2, (W, H), interpolation=cv2.INTER_AREA); q = np.clip(q, 0, 255); q[..., :3] = np.clip(q[..., :3] / np.maximum(q[..., 3:] / 255, 1e-3), 0, 255)
    bx, by = px * s + cx, belly * s + ty; thin = (np.abs(np.arange(W)[None] - bx) < 95) & (np.arange(H)[:, None] > by + 35); q[..., 3] = np.where(thin, cv2.morphologyEx(q[..., 3], cv2.MORPH_OPEN, np.ones((6, 1))), q[..., 3]); # hairlines left of the drawn foot
    rod = cv2.warpAffine(post, np.float32([[1, 0, bx - px0], [0, 1, 0]]), (W, H)); rod[..., 3] *= np.arange(H)[:, None] > by - 26
    A, B = q[..., 3:] / 255, rod[..., 3:] / 255; o = A + B * (1 - A); q = np.dstack([(q[..., :3] * A + rod[..., :3] * B * (1 - A)) / np.maximum(o, 1e-3), o * 255])
    for e in dict(cow=[[(478, 314), (485, 317), (494, 328), (502, 341), (484, 343), (476, 330)]], tiger=[[(527, 294.5), (541, 299), (553, 308), (559, 316), (540, 318), (522, 306)]], moose=[[(458, 350), (472, 335), (482, 338), (497, 358), (499, 370), (460, 371)]]).get(k, []): q[..., 3] *= 1 - cv2.GaussianBlur(cv2.fillPoly(np.zeros((H, W), np.float32), [np.int32(e)], 1), (0, 0), .6) # its slivers
    if k in LEG:
        poly, c, ang, z = LEG[k]; m = cv2.GaussianBlur(cv2.fillPoly(np.zeros((H, W), np.float32), [np.int32(poly)], 1), (0, 0), 1); l = q.copy(); l[..., 3] *= m; l[..., :3] *= l[..., 3:] / 255; l = cv2.warpAffine(l, cv2.getRotationMatrix2D((float(c[0]), float(c[1])), -ang, z), (W, H), flags=cv2.INTER_CUBIC).clip(0, 255); l[..., :3] = l[..., :3] / np.maximum(l[..., 3:] / 255, 1e-3) * .66
        A, B = q[..., 3:] / 255, l[..., 3:] / 255; o = A + B * (1 - A); q = np.dstack([(q[..., :3] * A + l[..., :3] * B * (1 - A)) / np.maximum(o, 1e-3), o * 255])
    hsv = cv2.cvtColor(q[..., :3].astype(np.uint8), cv2.COLOR_RGB2HSV).astype(np.float32); Hu, Sa, Va = hsv[..., 0] * 2, hsv[..., 1] / 255, hsv[..., 2] / 255; ramp = lambda v, a, b: np.clip((v - a) / (b - a), 0, 1); bnd = lambda c, r: np.clip((r - np.abs(Hu - c)) / 8 + 1, 0, 1); vis = q[..., 3] / 255
    blue = bnd(213, 24) * ramp(Sa, .3, .5) * ramp(Va, .1, .2) * vis; rug = (bnd(315, 25) if k in ('duck', 'seahorse') else bnd(54, 11)) * ramp(Sa, .35, .6) * ramp(Va, .25, .4) * vis
    def main(m, c): # the biggest piece and what touches it, holes closed
        b = cv2.morphologyEx((m > .4).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((c, c))); n, L, S, _ = cv2.connectedComponentsWithStats(b); g = np.isin(L, [i for i in range(1, n) if S[i, 4] > S[1:, 4].max() * (.03 if k == 'dragon' else .15)]); return m * (cv2.dilate(g.astype(np.uint8), np.ones((5, 5))) > 0)
    def fill(m, most): n, L, S, _ = cv2.connectedComponentsWithStats((m < .5).astype(np.uint8)); return np.where(np.isin(L, [i for i in range(1, n) if S[i, 4] < most]), 1, m).astype(np.float32)
    blue = fill(main(blue, 5), 140); rug = main(rug, 9); hull = cv2.morphologyEx((rug > .4).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((31, 31))) > 0; rug = np.maximum(rug, hull * (bnd(315, 30) if k in ('duck', 'seahorse') else bnd(54, 16)) * ramp(Sa, .05, .12) * ramp(Va, .35, .5)) * vis; rug = fill(rug, 160) * (1 - blue)
    for m, want in ((blue, 112), (rug, 176)): # the game paints these: bring them to the brightness it expects
        L_ = q[..., :3] @ np.float32([.3, .59, .11]); r = want / max(1, L_[m > .8].mean()); g = np.repeat(np.clip(L_ * r, 0, 255)[..., None], 3, 2); t = m[..., None]; q[..., :3] = q[..., :3] * (1 - t) + (np.array([g[..., 0] * .32, g[..., 0] * .95, g[..., 0] * 1.9]).transpose(1, 2, 0) if want == 112 else g) * t
    q = np.clip(q, 0, 255).astype(np.uint8); m = np.zeros((H, W, 3), np.float32); m[..., 0], m[..., 1] = blue, rug; m = cv2.GaussianBlur(m, (0, 0), .7)
    Image.fromarray(q).save(P + f'racer-{k}.webp', quality=86, method=5); Image.fromarray((m * 255).astype(np.uint8)).save(P + f'racer-{k}-mask.webp', quality=80, method=5)
    d = cv2.distanceTransform((rug > .6).astype(np.uint8), cv2.DIST_L2, 5); ny, nx = np.unravel_index(d.argmax(), d.shape); hx, hy = helmet(blue); info[k] = dict(num=[int(nx), int(ny), int(min(50, d.max() * 1.75))], hat=[round(hx + HX), round(hy + HY), -.1], post=[round(bx), round(by)], scale=round(float(s), 2)); print(k, json.dumps(info[k]), os.path.getsize(P + f'racer-{k}.webp') // 1024, 'KB')
