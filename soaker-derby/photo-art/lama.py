import numpy as np,onnxruntime as ort,cv2
# Fill in what stands behind the horses, jet, gun and hands. Works in 512 windows, one after the other.
im=cv2.imread('out/src.jpg'); H,W=im.shape[:2]; m=np.zeros((H,W),np.uint8)
P=lambda *p: cv2.fillPoly(m,[np.array(p,np.int32)],255)
P((312,272),(312,240),(425,200),(500,204),(530,205),(615,205),(618,285),(555,310),(528,362),(520,368),(372,368),(376,330),(338,332),(312,302)) # the pack
P((708,322),(708,268),(770,238),(815,238),(858,262),(852,328),(708,328))    # the red horse
P((640,175),(700,175),(705,440),(725,525),(800,535),(850,580),(885,650),(985,756),(375,756),(355,756),(470,600),(520,545),(600,520),(632,440)) # jet, gun and hands
P((430,345),(910,345),(910,415),(430,415)); P((500,195),(510,195),(510,235),(500,235))
m=cv2.dilate(m,np.ones((7,7),np.uint8)); cv2.imwrite('out/mask.png',m)
s=ort.InferenceSession('models/lama/m.onnx',providers=['CPUExecutionProvider']); out=im.copy(); left=m.copy()
def go(x,y,w,h):
    global out
    c=out[y:y+h,x:x+w]; k=left[y:y+h,x:x+w]; a=cv2.resize(c,(512,512),interpolation=cv2.INTER_AREA if w>512 else cv2.INTER_CUBIC); b=(cv2.resize(k,(512,512),interpolation=cv2.INTER_NEAREST)>0).astype(np.float32)
    r=s.run(None,{'image':(a[:,:,::-1].astype(np.float32)/255).transpose(2,0,1)[None],'mask':b[None,None]})[0][0].transpose(1,2,0)[:,:,::-1]
    if r.max()<2: r=r*255
    r=cv2.resize(np.clip(r,0,255).astype(np.uint8),(w,h),interpolation=cv2.INTER_CUBIC); f=cv2.GaussianBlur((k>0).astype(np.float32),(0,0),1.2)[...,None]; f=np.maximum(f,(k>0)[...,None]); out[y:y+h,x:x+w]=(c*(1-f)+r*f).astype(np.uint8); left[y:y+h,x:x+w]=0
go(230,0,512,420); go(640,0,512,420); go(330,300,760,456); cv2.imwrite('out/plate.png',out)
