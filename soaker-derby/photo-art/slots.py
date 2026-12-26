# slots.py web/photo/booth-*.webp : find the dark slots across the track (rows of 756) and how level they are
import sys, numpy as np; from PIL import Image
for f in sys.argv[1:]:
    a = np.asarray(Image.open(f).convert('L').resize((1344, 756)), np.float32); r = []
    for x0, x1 in ((440, 640), (700, 900)):
        p = a[250:370, x0:x1].mean(1); s = p - np.convolve(np.pad(p, 5, 'edge'), np.ones(11) / 11, 'valid'); r.append([250 + i for i in range(1, 119) if s[i] < -6 and s[i] <= s[i - 1] and s[i] <= s[i + 1]])
    print(f.split('-')[-1][:-5].ljust(8), *r)
