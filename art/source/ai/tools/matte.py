"""Foreground matte with BiRefNet (MIT): python -I seg.py <in.png> <out_rgba.png>"""
import sys, torch, numpy as np
from PIL import Image
from transformers import AutoModelForImageSegmentation
from torchvision import transforms
torch.set_num_threads(4)
m = AutoModelForImageSegmentation.from_pretrained('ZhengPeng7/BiRefNet', revision='ee8863f3d5a45cee9a24359528309b5b8b8ced06', trust_remote_code=True).eval().float()
tf = transforms.Compose([transforms.Resize((1024, 1024)), transforms.ToTensor(), transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225])])
for src, dst in zip(sys.argv[1::2], sys.argv[2::2]):
    im = Image.open(src).convert('RGB')
    with torch.no_grad():
        p = m(tf(im)[None])[-1].sigmoid()[0, 0].numpy()
    a = Image.fromarray((p * 255).astype(np.uint8)).resize(im.size, Image.BILINEAR)
    out = im.copy(); out.putalpha(a); out.save(dst)
    print(dst, flush=True)
