# cut.py out/x.png ... : cut each object out of its plain background with BiRefNet lite (MIT), into cut/x.png (RGBA)
import sys, os, numpy as np, onnxruntime as ort, cv2
o = ort.SessionOptions(); o.intra_op_num_threads = 4; o.enable_cpu_mem_arena = False; o.enable_mem_pattern = False; s = ort.InferenceSession(os.path.dirname(os.path.abspath(__file__)) + '/../real/models/matte/m.onnx', o, providers=['CPUExecutionProvider']); i = s.get_inputs()[0]; os.makedirs('cut', exist_ok=True)
for f in sys.argv[1:]:
    n = 'cut/' + os.path.basename(f)
    if os.path.exists(n) and os.path.getmtime(n) > os.path.getmtime(f): continue
    im = cv2.imread(f)[:, :, ::-1]; a = cv2.resize(im, (1024, 1024), interpolation=cv2.INTER_CUBIC).astype(np.float32) / 255; a = (a - [.485, .456, .406]) / [.229, .224, .225]
    r = s.run(None, {i.name: a.transpose(2, 0, 1)[None].astype(np.float32)})[-1][0, 0]; r = 1 / (1 + np.exp(-r)) if r.min() < -.01 or r.max() > 1.01 else r
    m = np.clip(cv2.resize(r, (im.shape[1], im.shape[0]), interpolation=cv2.INTER_CUBIC), 0, 1)
    # take the plain background's colour back out of soft edges
    b = np.median(np.concatenate([im[:12].reshape(-1, 3), im[:, :12].reshape(-1, 3)]), 0); q = im.astype(np.float32); k = np.maximum(m, .25)[..., None]; q = np.where((m > .02)[..., None], (q - b * (1 - k)) / k, q)
    cv2.imwrite(n, np.dstack([np.clip(q, 0, 255).astype(np.uint8)[:, :, ::-1], (m * 255).astype(np.uint8)])); print(n, flush=True)
