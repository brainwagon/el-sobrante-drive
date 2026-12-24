# individual trees from lidar canopy + near-infrared greenness
import sys;sys.path.insert(0,'.')
from common import *
import json,numpy as np,cv2,pickle,shapely,time
from scipy import ndimage as ni
N=6912;t0=time.time()
C=np.load('chm.npy');MU=np.load('multi.npy').astype(np.float32)
im=np.load('dl/img/naip2024.npy');nd=(im[3].astype(np.float32)-im[0])/(im[3].astype(np.float32)+im[0]+1)
nd=cv2.resize(nd,(N,N),interpolation=cv2.INTER_AREA);rgb=np.stack([cv2.resize(cv2.GaussianBlur(im[k],(0,0),2),(N,N),interpolation=cv2.INTER_AREA) for k in range(3)],-1)
print('ndvi pct',np.percentile(nd,[10,50,90]))
U,S,Um=pickle.load(open('polys.pkl','rb'))
B=json.load(open('build.json'))
bm=np.zeros((N,N),np.uint8)
for b in B:
    if b['t']==0:
        for x,z,w,h,a,k,e,s in b['r']:
            c,s_=np.cos(a),np.sin(a);w/=2;h/=2
            q=np.array([(x+u*w*c-v*h*s_,z+u*w*s_+v*h*c) for u,v in((-1,-1),(1,-1),(1,1),(-1,1))]);cv2.fillPoly(bm,[np.round((q+HALF)*16).astype(np.int32)],1,shift=4)
    else: cv2.fillPoly(bm,[np.round((np.array(b['p']).reshape(-1,2)+HALF)*16).astype(np.int32)],1,shift=4)
rm=np.zeros((N,N),np.uint8)
for q in shapely.get_parts(U):
    cv2.fillPoly(rm,[np.round((np.array(r.coords)+HALF)*16).astype(np.int32) for r in [q.exterior,*q.interiors]],1,shift=4)
veg=(C>2.)&(C<62)&(bm==0)&((MU>.12)|(nd>.12))&(nd>-.02)
veg=ni.binary_opening(veg,iterations=1)|(veg&(C>4)&(nd>.1))
CS=cv2.GaussianBlur(np.where(veg,C,0),(0,0),1.0)
taken=np.zeros((N,N),bool);out=[]
# larger trees need a wider search window
for hmin,hmax,win in((18,70,9),(10,18,7),(5,10,5),(2.,5,3)):
    mx=cv2.dilate(CS,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(win,win)))
    pk=(CS>=mx-1e-6)&veg&(C>=hmin)&(C<hmax)
    zz,xx=np.nonzero(pk);out.append(np.c_[xx,zz,C[zz,xx]])
P=np.concatenate(out);print('peaks',[len(o) for o in out])
o=np.argsort(-P[:,2]);P=P[o]
# greedy spacing, crown radius from height and local openness
frac=cv2.blur(veg.astype(np.float32),(9,9));occ=np.zeros((N,N),bool);keep=[]
dist=ni.distance_transform_edt(veg)
hard=cv2.dilate(rm,np.ones((3,3),np.uint8))
for q in shapely.get_parts(S):
    if q.geom_type=='Polygon': cv2.fillPoly(hard,[np.round((np.array(r.coords)+HALF)*16).astype(np.int32) for r in [q.exterior,*q.interiors]],1,shift=4)
blk=(hard>0)|(cv2.dilate(bm,np.ones((3,3),np.uint8))>0);bd,bi=ni.distance_transform_edt(blk,return_indices=True);moved=drop=0
for x,z,h in P:
    x=int(x);z=int(z)
    if occ[z,x] or rm[z,x] and h<5: continue
    r=np.clip(.55+.17*h,1.,6.5);d=dist[z,x]
    if frac[z,x]<.75: r=min(r,max(d*1.25,1.))
    X,Z=x,z
    if hard[z,x] or bm[z,x]:            # crown overhangs a road: stand the trunk beside it
        if bd[z,x]>min(5,1+r): drop+=1;continue
        Z,X=int(bi[0][z,x]),int(bi[1][z,x]);moved+=1
    keep.append((X,Z,h,r));q=max(1,int(r*.8));a,b,c,e=max(z-q,0),z+q+1,max(x-q,0),x+q+1
    occ[a:b,c:e]=True
K=np.array(keep);print('trunks moved off roads',moved,'dropped',drop);print('trees',len(K),'height pct',np.percentile(K[:,2],[5,50,95]),time.time()-t0)
xi,zi=K[:,0].astype(int),K[:,1].astype(int);col=rgb[zi,xi].astype(np.uint8)
slim=K[:,2]/K[:,3]
rng=np.random.default_rng(1)
# type 0 broadleaf/oak, 1 tall eucalyptus, 2 conifer, 3 shrub
u=rng.random(len(K));ty=np.where(K[:,2]<3.2,3,np.where((K[:,2]>19)&(u<.75),1,np.where((K[:,2]>9)&(u<.18),2,0)))
rec=np.zeros(len(K),dtype=[('x','<u2'),('z','<u2'),('h','u1'),('r','u1'),('c','u1',3),('t','u1')])
rec['x']=np.round((K[:,0]+.5+rng.uniform(-.4,.4,len(K)))*9).clip(0,65535);rec['z']=np.round((K[:,1]+.5+rng.uniform(-.4,.4,len(K)))*9);rec['h']=np.clip(K[:,2]*4,1,255);rec['r']=np.clip(K[:,3]*30,1,255);rec['c']=col;rec['t']=ty
ch=(K[:,1]//432*16+K[:,0]//432).astype(int);o=np.argsort(ch,kind='stable');rec=rec[o];cnt=np.bincount(ch,minlength=256)
open('trees.bin','wb').write(cnt.astype('<u4').tobytes()+rec.tobytes());print(np.bincount(ty),'bytes',rec.nbytes/1e6,'max/chunk',cnt.max())
cv2.imwrite('chk_trees.jpg',np.dstack([np.clip(C[3100:3700,3100:3900]*10,0,255)]*3).astype(np.uint8))
np.save('bm.npy',bm)
