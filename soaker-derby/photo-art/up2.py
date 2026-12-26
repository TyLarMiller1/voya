import sys,time,numpy as np,onnxruntime as ort,cv2
# x4 a set of regions: file x y w h out ... in 128 px tiles with a 12 px margin
i,n=int(sys.argv[1]),int(sys.argv[2]); o=ort.SessionOptions(); o.intra_op_num_threads=1; o.inter_op_num_threads=1
s=ort.InferenceSession('models/esr/m.onnx',o,providers=['CPUExecutionProvider']); M=12; T=104; k=0
for f,x0,y0,w,h,name in [a.split(',') for a in sys.argv[3:]]:
    x0,y0,w,h=map(int,(x0,y0,w,h)); im=cv2.imread(f)[:,:,::-1].astype(np.float32)/255; p=np.pad(im,((M,M+T),(M,M+T),(0,0)),'reflect'); r={}
    for y in range(0,h,T):
        for x in range(0,w,T):
            k+=1
            if k%n!=i: continue
            t=p[y0+y:y0+y+128,x0+x:x0+x+128]; q=s.run(None,{'image':t.transpose(2,0,1)[None]})[0][0].transpose(1,2,0)[M*4:-M*4,M*4:-M*4]; r[f'{y}_{x}']=(np.clip(q,0,1)*255).round().astype(np.uint8)
    np.savez(f'out/{name}.{i}.npz',**r); print(name,i,flush=True)
