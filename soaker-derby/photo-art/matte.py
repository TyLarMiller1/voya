import sys,numpy as np,onnxruntime as ort,cv2
o=ort.SessionOptions(); o.intra_op_num_threads=2; s=ort.InferenceSession('models/matte/m.onnx',o,providers=['CPUExecutionProvider']); i=s.get_inputs()[0]
for n in sys.argv[1:]:
    im=cv2.imread(f'out/{n}.png')[:,:,::-1]; a=cv2.resize(im,(1024,1024),interpolation=cv2.INTER_AREA).astype(np.float32)/255; a=(a-[.485,.456,.406])/[.229,.224,.225]
    r=s.run(None,{i.name:a.transpose(2,0,1)[None].astype(np.float32)})[-1][0,0]; r=1/(1+np.exp(-r)) if r.min()<-.01 or r.max()>1.01 else r
    m=cv2.resize(r,(im.shape[1],im.shape[0]),interpolation=cv2.INTER_CUBIC); cv2.imwrite(f'out/{n}.m.png',(np.clip(m,0,1)*255).astype(np.uint8))
    bg=np.full_like(im,(60,200,90)); v=(im*np.clip(m,0,1)[...,None]+bg*(1-np.clip(m,0,1)[...,None])).astype(np.uint8); cv2.imwrite(f'out/{n}.v.png',v[:,:,::-1])
