import sys, glob; from PIL import Image
o, w, cols, *fs = sys.argv[1:]; w = int(w); cols = int(cols); im = []
for f in fs:
    a = Image.open(f).convert('RGBA'); a = a.resize((w, a.height * w // a.width)); b = Image.new('RGBA', a.size, (90, 150, 110, 255)); b.alpha_composite(a); im.append(b.convert('RGB'))
h = max(i.height for i in im); s = Image.new('RGB', (w * cols, h * -(-len(im) // cols)));
for i, a in enumerate(im): s.paste(a, (i % cols * w, i // cols * h))
s.save(o)
