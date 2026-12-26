import sys; from PIL import Image; P='/home/user/voya/soaker-derby/web/photo/'; ks=sys.argv[2:]; S=Image.new('RGB',(5*380,((len(ks)+4)//5)*247),(90,120,90))
import numpy as np
for i,k in enumerate(ks):
    a=Image.open(P+f'racer-{k}.webp').convert('RGBA'); m=np.asarray(Image.open(P+f'racer-{k}-mask.webp').convert('RGB')).astype(float)/255; r=np.asarray(a).astype(float); c=r[...,:3]; c=c*(1-m[...,:1])+np.array([240,40,200])*m[...,:1]*(c.max(2,keepdims=True)/255); c=c*(1-m[...,1:2])+np.array([20,230,230])*m[...,1:2]*(c.max(2,keepdims=True)/255)
    q=Image.fromarray(np.dstack([c,r[...,3]]).clip(0,255).astype('uint8')).resize((380,247)); S.paste(q,(i%5*380,i//5*247),q)
S.save(sys.argv[1])
