import cv2,numpy as np
O='../web/photo/'; big=cv2.imread('out/big.png'); K=4
def save(n,im,q=84): cv2.imwrite(O+n+'.webp',im,[cv2.IMWRITE_WEBP_QUALITY,q])
R=lambda im,k: cv2.resize(im,None,fx=k,fy=k,interpolation=cv2.INTER_AREA)
c=lambda x,y,w,h: big[y*K:(y+h)*K,x*K:(x+w)*K].copy()
save('sign',R(c(268,45,810,129),.62),86)
# scenery: sign taken down (cloth behind it), fence carried on behind the horses
s=c(0,0,1344,394); col=s[:, 246*K:262*K].mean(1)[:,None]; w=(1086-262)*K; y0,y1=46*K,176*K
cl=np.repeat(col[y0:y1],w,1); n=cv2.GaussianBlur(np.random.default_rng(3).normal(0,1,(y1-y0,w)).astype(np.float32),(0,0),14); n/=n.std(); fold=np.sin(np.arange(w)/K/19)[None,:]*7+np.sin(np.arange(w)/K/7.3)[None,:]*3; cl=cl*.72+(n*3+fold)[...,None]; s[y0:y1,262*K:1086*K]=np.clip(cl,0,255)
f0,f1=229*K,255*K; src=s[f0:f1,800*K:1000*K].copy(); a=np.ones((f1-f0,200*K,1),np.float32); a[:3*K]*=np.linspace(0,1,3*K)[:,None,None]; a[-K:]*=np.linspace(1,0,K)[:,None,None]
for x,t in ((383,src),(583,src[:,::-1])): d=s[f0:f1,x*K:(x+200)*K]; w_=min(d.shape[1],(762-x)*K); d[:,:w_]=(d*(1-a)+t*a)[:,:w_]
save('scene',R(s,.5),80)
# steel without its bullseyes
im=cv2.imread('out/plate.png')[392:583,0:512]; m=np.zeros(im.shape[:2],np.uint8)
for x in (7,173,339,506): cv2.circle(m,(x,79),53,255,-1); cv2.rectangle(m,(x-26,125),(x+26,146),255,-1)
hi=R(c(0,392,512,191),.5).astype(np.float32); W5=1024; st=hi.copy(); rg=np.random.default_rng(1)
cen=[7,173,339,506]; clean=[(64,112),(230,280),(397,446)]; cols=[hi[:,a*2:b_*2].mean(1) for a,b_ in clean]; mid=[(a+b_)/2*2 for a,b_ in clean]
X_=np.arange(W5); base=np.stack([[np.interp(X_,mid,[cc[y,ch] for cc in cols]) for ch in range(3)] for y in range(hi.shape[0])]).transpose(0,2,1)
br=cv2.GaussianBlur(rg.normal(0,1,(382,W5)).astype(np.float32),(0,0),sigmaX=.8,sigmaY=26); br/=br.std(); fi=rg.normal(0,1,(382,W5)); stain=cv2.GaussianBlur(rg.normal(0,1,(382,W5)).astype(np.float32),(0,0),22); stain/=stain.std(); base=base+(br*2.2+fi*1.2+stain*2.5)[...,None]
m=np.zeros((382,W5),np.float32)
for x in cen: cv2.circle(m,(x*2,158),112,1,-1); cv2.rectangle(m,(x*2-60,240),(x*2+60,300),1,-1)
m=cv2.GaussianBlur(m,(0,0),7)[...,None]; st=hi*(1-m)+base*m; fd=np.clip((np.arange(230)-150)/60.,0,1)[None,:,None]; e=st[:18,230:460][:,::-1].copy(); st[:18,:230]=e*(1-fd)+st[:18,:230]*fd
save('steel',np.clip(st,0,255).astype(np.uint8),84)
save('counter',R(c(0,583,1344,173),.5),80)
# bullseye
t=c(287,418,104,104); al=np.zeros(t.shape[:2],np.uint8); cv2.circle(al,(52*4+2,52*4+4),50*4-3,255,-1,cv2.LINE_AA); save('target',np.dstack([t,cv2.GaussianBlur(al,(0,0),1.2)]),88)
# horse: brown one, with the red one's tail
b=cv2.imread('out/brown.png'); bm=cv2.imread('out/brown.m.png',0).astype(np.float32)/255; r=cv2.imread('out/red.png'); rm=cv2.imread('out/red.m.png',0).astype(np.float32)/255
dx,dy=-20,8; T=np.float32([[1,0,dx],[0,1,dy]]); r2=cv2.warpAffine(r,T,(640,416)).astype(np.float32); q=np.zeros((416,640),np.float32); cv2.fillPoly(q,[np.array([(40,150),(176,150),(196,166),(178,196),(150,232),(40,232)],np.int32)],1); r2m=cv2.warpAffine(rm,T,(640,416))*cv2.GaussianBlur(q,(0,0),2)
g=r2.mean(2,keepdims=True); r2=g*np.array([.62,.7,.78],np.float32)*.8; under=np.clip(r2m-bm,0,1); A=bm+under; col=(b*bm[...,None]+r2*under[...,None])/np.maximum(A,1e-3)[...,None]
h,sa,v=[x.astype(np.float32) for x in cv2.split(cv2.cvtColor(np.clip(col,0,255).astype(np.uint8),cv2.COLOR_BGR2HSV))]; box=lambda x0,y0,x1,y1: np.pad(np.ones((y1-y0,x1-x0),np.float32),((y0,416-y1),(x0,640-x1)))
silk=((h>88)&(h<128)&(sa>60)).astype(np.float32)*box(290,40,460,170); cloth=((h>17)&(h<34)&(sa>120)&(v>110)).astype(np.float32)*box(250,155,400,245)
qz=np.zeros((416,640),np.uint8); cv2.fillPoly(qz,[np.array([(273,163),(388,172),(376,240),(260,232)],np.int32)],255); num=np.zeros_like(qz); cv2.rectangle(num,(274,180),(310,229),255,-1); clean=np.clip(col,0,255).astype(np.uint8); clean=cv2.inpaint(clean,num,5,cv2.INPAINT_TELEA); col=clean.astype(np.float32); cloth=np.maximum(cloth,(num>0)*1.)
coat=((h<24)|(h>165)).astype(np.float32)*(sa>45)*(v>28)*(1-cloth)*(1-silk); jock=np.zeros((416,640),np.uint8); cv2.fillPoly(jock,[np.array([(285,150),(300,90),(400,45),(450,60),(455,125),(448,150),(392,158),(380,235),(330,245),(328,175),(290,160)],np.int32)],255); coat*=(jock==0); coat[245:416,335:380]*=0; coat[355:416,290:430]*=0; coat[150:236,0:158]*=0; B=lambda x: (cv2.GaussianBlur(cv2.morphologyEx(x.astype(np.float32),cv2.MORPH_CLOSE,np.ones((5,5))),(0,0),1.1)*255).clip(0,255).astype(np.uint8)
cv2.imwrite(O+'horse-mask.webp',cv2.merge([B(coat),B(cloth),B(silk)]),[cv2.IMWRITE_WEBP_QUALITY,90]); save('horse',np.dstack([np.clip(col,0,255).astype(np.uint8),(A.clip(0,1)*255).astype(np.uint8)]),90)
# gun and hands: nothing of the bullseye behind the nozzle
g=cv2.imread('out/gun.png'); gm=cv2.imread('out/gun.m.png',0); f=2688/1280; k=np.zeros_like(gm); H,W=gm.shape; Y=lambda x,y:(int(x*f),int((y-416)*f))
cv2.fillPoly(k,[np.array([Y(614,512),Y(626,506),Y(654,506),Y(666,512),Y(669,543),Y(690,546),Y(703,585),Y(712,642),(W,Y(0,642)[1]),(W,H),(0,H),(0,Y(0,642)[1]),Y(568,642),Y(577,585),Y(592,546),Y(611,543)],np.int32)],255); gm=np.minimum(gm,cv2.GaussianBlur(k,(0,0),1.5)); save('gun',R(np.dstack([g,gm]),.6),88)
bg=np.full((416,640,3),(60,200,90),np.uint8); A3=A[...,None].clip(0,1); v1=(col*A3+bg*(1-A3)).astype(np.uint8); v2=cv2.merge([B(coat),B(cloth),B(silk)]); ga=(cv2.GaussianBlur(k,(0,0),1.5)*0+gm)[...,None]/255.; gv=R((g*ga+np.array([60,200,90])*(1-ga)).astype(np.uint8),.2976)[:416,:]
W2=1600; fit=lambda i: cv2.resize(i,(W2,int(i.shape[0]*W2/i.shape[1])),interpolation=cv2.INTER_AREA); cv2.imwrite('out/v4.png',cv2.vconcat([fit(s),fit(np.clip(st,0,255).astype(np.uint8)),fit(cv2.hconcat([v1,v2,cv2.resize(gv,(int(gv.shape[1]*416/gv.shape[0]),416))]))]))

import json
def blobs(x0,y0,x1,y1,lo,amin,amax):
    q=big[y0*K:y1*K,x0*K:x1*K]; hs=cv2.cvtColor(q,cv2.COLOR_BGR2HSV); b_=((hs[...,2]>lo)&(hs[...,1]<110)).astype(np.uint8); b_=cv2.morphologyEx(b_,cv2.MORPH_CLOSE,np.ones((5,5))); n,_,st_,ce=cv2.connectedComponentsWithStats(b_); return [[round(x0+ce[i][0]/K,1),round(y0+ce[i][1]/K,1)] for i in range(1,n) if amin<st_[i][4]<amax]
sg=[p for p in blobs(268,45,1080,176,225,40,1400) if p[1]<64 or p[1]>152 or p[0]<285 or p[0]>1062]; st2=[p for p in blobs(60,0,215,85,225,60,2500)+blobs(1130,0,1290,85,225,60,2500)]
print(len(sg),json.dumps(sg)); print(len(st2),json.dumps(st2)); cv2.imwrite('out/v5.png',np.clip(st,0,255).astype(np.uint8))
