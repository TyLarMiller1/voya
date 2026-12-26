# tint.py: the second pass painted three signs' panels white; give them their colour back (out/m_x.png -> out/c_x.png)
import cv2, numpy as np
for k,(c,s0,s1) in dict(grand=((122,16,22),.3,.52),mirror=((178,18,112),.3,.5),void=((26,20,40),.2,.32)).items():
    a=cv2.cvtColor(cv2.imread(f'out/m_{k}.png'),cv2.COLOR_BGR2RGB).astype(np.float32); hsv=cv2.cvtColor(a.astype(np.uint8),cv2.COLOR_RGB2HSV); S=hsv[...,1]/255.; warm=a[...,0]>a[...,2]
    if k=='void': S=np.where(warm&(S<.45),0,S)
    w=1-np.clip((S-s0)/(s1-s0),0,1); w=w*w*(3-2*w); R=np.zeros(S.shape,np.float32); R[28:134,30:994]=1; R=cv2.GaussianBlur(R,(0,0),1.2)
    pan=(S<s0+.05).astype(np.uint8); n,L,st,_=cv2.connectedComponentsWithStats(pan); thick=cv2.erode(pan,np.ones((4,4))); ok=[i for i in range(1,n) if st[i,4]>50 and (thick[L==i]).sum()>10]
    near=cv2.GaussianBlur(cv2.dilate(np.isin(L,ok).astype(np.float32),np.ones((3,3))),(0,0),.7); w=(w*R*np.clip(near,0,1))[...,None]
    cv2.imwrite(f'out/c_{k}.png',np.clip(a*(1-w)+a/228*np.array(c)*w,0,255).astype(np.uint8)[:,:,::-1])
