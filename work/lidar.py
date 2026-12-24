import sys;sys.path.insert(0,'.')
from common import *
import json,io,time,requests,numpy as np,laspy
import multiprocessing as mp;Pool=mp.get_context("fork").Pool
E='https://s3-us-west-2.amazonaws.com/usgs-lidar-public/USGS_LPC_CA_NoCAL_Wildfires_B5b_2018/'
N=HALF*2
S=None;TR=None
def init():
    global S,TR
    S=requests.Session();TR=Transformer.from_crs(3857,26910,always_xy=True)
def work(k):
    for a in range(5):
        try:
            r=S.get(E+f'ept-data/{k}.laz',timeout=60);r.raise_for_status();break
        except Exception:
            if a==4: return k,None
            time.sleep(1+a)
    nb=len(r.content)
    p=laspy.read(io.BytesIO(r.content))
    x,y=TR.transform(np.asarray(p.x),np.asarray(p.y));z=np.asarray(p.z)
    cl=np.asarray(p.classification);rn=np.asarray(p.return_number);nr=np.asarray(p.number_of_returns)
    i=np.floor(x-X0).astype(int);j=np.floor(Y1-y).astype(int)
    m=(i>=0)&(j>=0)&(i<N)&(j<N)&(cl!=7)&(cl!=18)&(z<700)&(z>-5)
    hist=np.bincount(cl,minlength=32)[:32]
    if not m.any(): return k,(nb,hist,None)
    i,j,z,rn,nr,cl=i[m],j[m],z[m].astype(np.float32),rn[m],nr[m],cl[m]
    i0,j0=i.min(),j.min();w=i.max()-i0+1;h=j.max()-j0+1
    c=(j-j0)*w+(i-i0)
    o=np.argsort(z,kind='stable')
    mx=np.full(w*h,-99,np.float32);mx[c[o]]=z[o]
    f=rn==1
    s=np.bincount(c[f],z[f],w*h).astype(np.float32);n=np.bincount(c[f],minlength=w*h).astype(np.uint16)
    mu=np.bincount(c[f&(nr>1)],minlength=w*h).astype(np.uint16)
    return k,(nb,hist,(i0,j0,w,h,mx,s,n,mu))
if __name__=='__main__':
    nodes=json.load(open('dl/lidar/nodes.json'));ks=sorted((k for k in nodes if nodes[k]>0),key=lambda k:int(k.split('-')[0]))
    MX=np.full((N,N),-99,np.float32);SU=np.zeros((N,N),np.float32);NN=np.zeros((N,N),np.uint16);MU=np.zeros((N,N),np.uint16)
    t=time.time();B=0;H=0;bad=0
    with Pool(20,init) as P:
        for q,(k,r) in enumerate(P.imap_unordered(work,ks)):
            if r is None: bad+=1;continue
            B+=r[0];H=H+r[1]
            if r[2]:
                i0,j0,w,h,mx,s,n,mu=r[2];sl=np.s_[j0:j0+h,i0:i0+w]
                np.maximum(MX[sl],mx.reshape(h,w),out=MX[sl]);SU[sl]+=s.reshape(h,w);NN[sl]+=n.reshape(h,w);MU[sl]+=mu.reshape(h,w)
            if q%500==0: print(q,len(ks),B/1e6,time.time()-t,flush=True)
    print('done bad',bad,B/1e6,time.time()-t,{i:int(v) for i,v in enumerate(H) if v})
    np.save('dl/lidar/max.npy',MX);np.save('dl/lidar/sum.npy',SU);np.save('dl/lidar/n.npy',NN);np.save('dl/lidar/multi.npy',MU);print('saved')
