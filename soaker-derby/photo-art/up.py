# up.py out/x.png ... : x4 with Real-ESRGAN (BSD-3), one process per core, into up/x.png
import sys, os, numpy as np, onnxruntime as ort, cv2, multiprocessing as mp
M, T = 12, 104
def init():
    global s; o = ort.SessionOptions(); o.intra_op_num_threads = 1; o.inter_op_num_threads = 1; s = ort.InferenceSession(os.path.dirname(os.path.abspath(__file__)) + '/../real/models/esr/m.onnx', o, providers=['CPUExecutionProvider'])
def one(t): return (np.clip(s.run(None, {'image': t.transpose(2, 0, 1)[None]})[0][0].transpose(1, 2, 0)[M*4:-M*4, M*4:-M*4], 0, 1) * 255).round().astype(np.uint8)
if __name__ == '__main__':
    os.makedirs('up', exist_ok=True)
    with mp.Pool(int(os.environ.get('N', 4)), init) as P:
        for f in sys.argv[1:]:
            n = 'up/' + os.path.basename(f)
            if os.path.exists(n): continue
            im = cv2.imread(f)[:, :, ::-1].astype(np.float32) / 255; h, w = im.shape[:2]; p = np.pad(im, ((M, M + T), (M, M + T), (0, 0)), 'reflect'); at = [(y, x) for y in range(0, h, T) for x in range(0, w, T)]; o = np.zeros((h * 4 + T * 4, w * 4 + T * 4, 3), np.uint8)
            for (y, x), q in zip(at, P.imap(one, [p[y:y + 128, x:x + 128] for y, x in at])): o[y*4:y*4 + T*4, x*4:x*4 + T*4] = q
            cv2.imwrite(n, o[:h * 4, :w * 4, ::-1]); print(n, flush=True)
