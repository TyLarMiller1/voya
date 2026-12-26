import sys,numpy as np,cv2,glob
name,w,h=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); o=np.zeros((h*4,w*4,3),np.uint8)
for f in glob.glob(f'out/{name}.*.npz'):
    z=np.load(f)
    for k in z.files: y,x=[int(v)*4 for v in k.split('_')]; t=z[k][:o.shape[0]-y,:o.shape[1]-x]; o[y:y+t.shape[0],x:x+t.shape[1]]=t
cv2.imwrite(f'out/{name}.png',o[:,:,::-1])
