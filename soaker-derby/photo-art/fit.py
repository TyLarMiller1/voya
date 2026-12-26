import numpy as np
from scipy.optimize import least_squares as L
pl=[(402,426,-.5,-.5),(606,426,.5,-.5),(417,342,-.5,.5),(587,342,.5,.5)]
def cam(p,P):
    f,D,H,a,cy=p[:5]; P=np.atleast_2d(P)-np.array([0,-D,H]); c,s=np.cos(a),np.sin(a) # a: looking down
    y=P[:,1]*c-P[:,2]*s; z=P[:,1]*s+P[:,2]*c; return np.c_[504+f*P[:,0]/y, cy-f*z/y]
def box(p): # near top centre y0,z0 ; width w ; height h ; length l ; pitch t
    y0,z0,w,h,l,t,ln=p[5:]; c,s=np.cos(t),np.sin(t); up=np.array([0,-s,c]); fw=np.array([0,c,s]); o=np.array([0,y0,z0]); x=np.array([w/2,0,0])
    return np.array([o-x,o+x,o-x-up*h,o+x-up*h,o-x+fw*l,o+x+fw*l,o-up*h*.45+fw*(l+ln)])
uv=np.array([(455,186),(558,186),(452,262),(558,262),(467,103),(544,103),(506,76)])
def r(p): return np.r_[(cam(p,[(x,y,0) for _,_,x,y in pl])-[(u,v) for u,v,_,_ in pl]).ravel(),(cam(p,box(p))-uv).ravel(), (p[4]-256)*.02, (p[5]+.25)*8, (p[10]-.06)*20, (p[8]-.42)*10]
best=None
for D in (4,7):
  for a in (.4,.7):
    q=L(r,[900,D,D*.6,a,256,-.25,.9,.5,.4,1.,.1,.2]); best=q if best is None or q.cost<best.cost else best
np.set_printoptions(precision=3,suppress=True); print(best.cost); print(best.x); print(cam(best.x,box(best.x))-uv)
