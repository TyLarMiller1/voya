"""Run TripoSR (MIT) on CPU: image -> vertex-coloured mesh (.ply / .obj).
usage: python -I tsr_run.py <triposr_src> <image.png> <out_prefix> [mc_res] [threshold]"""
import sys, types
src, img_path, out = sys.argv[1], sys.argv[2], sys.argv[3]
res = int(sys.argv[4]) if len(sys.argv) > 4 else 256
sys.path.insert(0, src)
import numpy as np, torch
from skimage import measure

def marching_cubes(level, iso):
    v, f, _n, _ = measure.marching_cubes(level.numpy(), iso)
    return torch.from_numpy(v.copy()).float(), torch.from_numpy(f.astype(np.int64).copy())
m = types.ModuleType('torchmcubes'); m.marching_cubes = marching_cubes; sys.modules['torchmcubes'] = m
r = types.ModuleType('rembg'); r.remove = None; r.new_session = None; sys.modules['rembg'] = r
from PIL import Image
from scipy import ndimage
from tsr.system import TSR
from tsr.utils import resize_foreground
torch.set_num_threads(4)

def matte(im, close=71, thr=22):
    """The figure is darker than its plain (vignetted) background: the background estimated by a
    wide grey closing (it erases anything dark narrower than `close` px), the figure where the
    image is `thr` levels under it; the largest blob, holes filled."""
    a = np.asarray(im.convert('RGB')).astype(np.float32)
    g = ndimage.gaussian_filter(a.mean(axis=-1), 1.5)
    bg = ndimage.grey_closing(g, size=(close, close))
    bg = ndimage.uniform_filter(bg, 15)
    fg = (bg - g) > thr
    fg = ndimage.binary_opening(fg, iterations=1)
    lab, n = ndimage.label(fg)
    if n > 1:
        sizes = ndimage.sum(fg, lab, range(1, n + 1))
        fg = lab == (1 + int(np.argmax(sizes)))
    fg = ndimage.binary_fill_holes(fg)
    rgba = np.dstack([a, fg.astype(np.float32) * 255]).astype(np.uint8)
    return Image.fromarray(rgba, 'RGBA')

model = TSR.from_pretrained('stabilityai/TripoSR', config_name='config.yaml', weight_name='model.ckpt')
model.renderer.set_chunk_size(8192)
src_im = Image.open(img_path)
if src_im.mode == 'RGBA':
    a0 = np.asarray(src_im).copy(); a0[..., 3] = np.where(a0[..., 3] > 128, 255, 0); im = Image.fromarray(a0, 'RGBA')
else:
    im = matte(src_im)
im.save(out + '_matte.png')
im = resize_foreground(im, 0.85)
a = np.asarray(im).astype(np.float32) / 255.0
a = a[:, :, :3] * a[:, :, 3:4] + (1 - a[:, :, 3:4]) * 0.5
im = Image.fromarray((a * 255.0).astype(np.uint8))
im.save(out + '_input.png')
import os
codes_path = out + '_codes.pt'
if os.path.exists(codes_path):
    codes = torch.load(codes_path)
else:
    with torch.no_grad():
        codes = model([im], device='cpu')
    torch.save(codes, codes_path)
for t in [float(x) for x in str(sys.argv[5] if len(sys.argv) > 5 else '25').split(',')]:
    mesh = model.extract_mesh(codes, True, resolution=res, threshold=t)[0]
    mesh.export(f'{out}_t{int(t)}.ply')
    print('thr', t, 'verts', len(mesh.vertices), 'faces', len(mesh.faces), flush=True)
