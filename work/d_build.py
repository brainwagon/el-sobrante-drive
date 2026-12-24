# buildings: register footprint to lidar, split into rectangles, fit a roof to each
import sys;sys.path.insert(0,'.')
from common import *
import json,numpy as np,cv2,pickle,shapely,shapely.wkb,duckdb,time,collections
from scipy import ndimage as ni
import multiprocessing as mp
N=6912;t0=time.time()
def tr(a): x,y=T.transform(a[:,0],a[:,1]);return np.c_[x-CX,CY-y]
con=duckdb.connect()
R=con.execute("select g,height,class,subtype from 'dl/ov/building.parquet'").fetchall()
C=np.load('chm.npy',mmap_mode='r');F=np.load('fmean.npy',mmap_mode='r');MU=np.load('multi.npy',mmap_mode='r');DEM=np.load('dem.npy',mmap_mode='r')
polys=[]
for g,h,c,s in R:
    g=shapely.from_wkb(bytes(g))
    for p in shapely.get_parts(g):
        p=shapely.transform(p,tr)
        if p.geom_type!='Polygon' or p.area<14 or (np.abs(np.array(p.bounds))>HALF-20).any(): continue
        polys.append((p.simplify(.35),h,c,s))
U,S,Um=pickle.load(open('polys.pkl','rb'));tree=shapely.STRtree(shapely.get_parts(Um))
def mask(p,x0,z0,w,h,ss=1.):
    m=np.zeros((h,w),np.uint8);sc=lambda r:np.round((np.array(r.coords)-[x0,z0])/ss*16-8).astype(np.int32)
    cv2.fillPoly(m,[sc(p.exterior)]+[sc(r) for r in p.interiors],1,shift=4);return m
def largest(m):
    # largest all-ones rectangle in binary mask -> r0,c0,r1,c1
    h=np.zeros(m.shape[1]+1,int);best=(0,None)
    for r in range(m.shape[0]):
        h[:-1]=np.where(m[r],h[:-1]+1,0);st=[-1]
        for c in range(len(h)):
            while st[-1]!=-1 and h[c]<h[st[-1]]:
                q=h[st.pop()];a=q*(c-st[-1]-1)
                if a>best[0]: best=(a,(r-q+1,st[-1]+1,r+1,c))
            st.append(c)
    return best
def fit(p,ang,rect):
    # rect in local rotated frame (x0,y0,x1,y1) -> sample F and fit
    x0,y0,x1,y1=rect;ca,sa=np.cos(ang),np.sin(ang);W,H=x1-x0,y1-y0
    nx=max(4,int(W/.8));ny=max(4,int(H/.8));u=(np.arange(nx)+.5)/nx;v=(np.arange(ny)+.5)/ny;UU,VV=np.meshgrid(u,v)
    X=x0+UU*W;Y=y0+VV*H;wx=X*ca-Y*sa;wz=X*sa+Y*ca
    q=[wz.ravel()+HALF-.5,wx.ravel()+HALF-.5]
    h=ni.map_coordinates(sub[0],[q[0]-sub[2],q[1]-sub[1]],order=1,mode='nearest').reshape(ny,nx)
    a=np.minimum(X-x0,x1-X);b=np.minimum(Y-y0,y1-Y);s=min(W,H)/2
    prof={0:np.zeros_like(a),1:np.minimum(b/(H/2),1),2:np.minimum(a/(W/2),1),3:np.minimum(np.minimum(a,b)/s,1)}
    ok=h>1.6
    if ok.sum()<max(6,.35*ok.size): return None
    med=np.median(h[ok]);ok&=np.abs(h-med)<3.2
    best=None
    for k,f in prof.items():
        w=ok.astype(float);fl=f.ravel();hh=h.ravel()
        for it in range(4):
            ww=w.ravel()
            if k==0: e=(ww*hh).sum()/max(ww.sum(),1e-6);s_=0.
            else:
                A=np.c_[np.ones_like(fl),fl];M=A.T@(A*ww[:,None])+1e-6*np.eye(2);e,s_=np.linalg.solve(M,A.T@(ww*hh))
            r=(hh-e-s_*fl).reshape(h.shape);w=ok/(1+(r/.35)**2)
        rm=np.sum(np.minimum(np.abs(r),1.2)*ok)/ok.sum();run={0:1e9,1:H/2,2:W/2,3:s}[k];pitch=s_/run
        if k and (s_<.35 or pitch>1.1): continue
        rm+={0:0,1:0,2:.03,3:.01}[k]
        if best is None or rm<best[0]-(0.04 if best[1]==0 else 0): best=(rm,k,e,s_)
    return best
sub=None
def go(i):
    global sub
    p,oh,cl,st=polys[i];b=p.bounds;pad=6
    ix,iz=int(b[0]+HALF)-pad,int(b[1]+HALF)-pad;w=int(b[2]-b[0])+2*pad+2;h=int(b[3]-b[1])+2*pad+2
    ix,iz=max(ix,0),max(iz,0);sl=np.s_[iz:iz+h,ix:ix+w]
    c=np.array(F[sl]);mu=np.array(MU[sl]).astype(np.float32);h,w=c.shape
    roof=((c>2)&(c<30)&(mu<.35)).astype(np.float32)
    m=mask(p,ix-HALF,iz-HALF,w,h).astype(np.float32)
    # shift footprint to match lidar
    best=(-1,0,0);n=m.sum()+1e-6
    for dz in range(-3,4):
        for dx in range(-3,4):
            s=(np.roll(m,(dz,dx),(0,1))*roof).sum()/n-.012*np.hypot(dx,dz)
            if s>best[0]: best=(s,dx,dz)
    if best[0]<.3:
        if p.area<60 or best[0]<.12: return None   # nothing standing there in the lidar (demolished / carport / tree)
    p=shapely.transform(p,lambda a:a+[best[1],best[2]])
    c=np.where((mu>.5)&(c>0),ni.median_filter(c,5),c);sub=(c,ix,iz)
    # dominant axis
    r=np.array(p.minimum_rotated_rectangle.exterior.coords);co=np.array(p.exterior.coords);d=np.diff(co,axis=0);L=np.hypot(*d.T);a=np.arctan2(d[:,1],d[:,0])
    ang=float(np.angle(np.sum(L*np.exp(4j*a)))/4)
    ca,sa=np.cos(ang),np.sin(ang);loc=lambda q:np.c_[q[:,0]*ca+q[:,1]*sa,-q[:,0]*sa+q[:,1]*ca]
    P=shapely.transform(p,loc);bx=P.bounds;ss=.5;W=int((bx[2]-bx[0])/ss)+2;H=int((bx[3]-bx[1])/ss)+2
    cen=p.centroid;gz=float(np.array(DEM[sl])[mask(p,ix-HALF,iz-HALF,w,h)>0].min()) if mask(p,ix-HALF,iz-HALF,w,h).any() else float(DEM[int(cen.y+HALF),int(cen.x+HALF)])
    rects=[]
    if p.area<900 and W<160 and H<160:
        M=mask(P,bx[0]-ss/2,bx[1]-ss/2,W,H,ss)
        cov=np.zeros_like(M);full=M.sum()
        for k in range(4):
            un=M&~cov&1
            if un.sum()<max(24,.07*full): break
            lab,nl=ni.label(un);sz=ni.sum(un,lab,range(1,nl+1));l=int(np.argmax(sz))+1
            if sz[l-1]<24: break
            q=largest(un)[1]
            if q is None: break
            r0,c0,r1,c1=q;q0=q
            # grow within footprint so wings run into the main body
            for _ in range(80):
                g=False
                if r0>0 and M[r0-1,c0:c1].all(): r0-=1;g=True
                if r1<H and M[r1,c0:c1].all(): r1+=1;g=True
                if c0>0 and M[r0:r1,c0-1].all(): c0-=1;g=True
                if c1<W and M[r0:r1,c1].all(): c1+=1;g=True
                if not g: break
            if min(r1-r0,c1-c0)*ss<1.8: cov[r0:r1,c0:c1]=1;continue
            cov[r0:r1,c0:c1]=1
            re=(bx[0]+c0*ss-ss/2,bx[1]+r0*ss-ss/2,bx[0]+c1*ss-ss/2,bx[1]+r1*ss-ss/2);f=fit(P,ang,re)
            if f and rects and (f[1]==0 or f[2]<rects[0][1][2]-.8):   # low or flat wing: keep it out of the main roof
                r0,c0,r1,c1=q0;re=(bx[0]+c0*ss-ss/2-.3,bx[1]+r0*ss-ss/2-.3,bx[0]+c1*ss-ss/2+.3,bx[1]+r1*ss-ss/2+.3);f=fit(P,ang,re) or f
                if min(re[2]-re[0],re[3]-re[1])<2.2 and f[1]==0: continue
            if f: rects.append((re,f))
        if (M&cov).sum()<.72*full: rects=[]
    if rects:
        out=[]
        for (x0,y0,x1,y1),(rm,k,e,s) in rects:
            # heights above ground at lidar cell -> absolute using local DEM mean
            mx,my=(x0+x1)/2,(y0+y1)/2;wx,wz=mx*ca-my*sa,mx*sa+my*ca
            g=float(np.mean(DEM[max(int(wz+HALF)-2,0):int(wz+HALF)+3,max(int(wx+HALF)-2,0):int(wx+HALF)+3]))
            e=float(np.clip(e,2.1,16));out.append([round(wx,2),round(wz,2),round(x1-x0,2),round(y1-y0,2),round(ang,3),k,round(g+e,2),round(float(np.clip(s,0,6)),2)])
        return dict(t=0,g=round(gz,2),r=out,a=round(p.area),e=round(float(np.mean([f[0] for _,f in rects])),2),c=[round(cen.x,1),round(cen.y,1)],cl=cl or st)
    mm=mask(p.buffer(-1) if p.buffer(-1).area>20 else p,ix-HALF,iz-HALF,w,h)>0;hv=c[mm&(c>1.8)]
    hh=float(np.median(hv)) if len(hv)>4 else 3.2;g=float(np.mean(np.array(DEM[sl])[mm])) if mm.any() else gz
    q=p.simplify(.5);tri=shapely.get_coordinates(shapely.get_parts(shapely.constrained_delaunay_triangles(shapely.Polygon(q.exterior)))).reshape(-1,4,2)[:,:3]
    ext=np.array(q.exterior.coords)[:-1]
    if q.exterior.is_ccw: ext=ext[::-1]
    return dict(t=1,g=round(gz,2),h=round(g+min(hh,30),2),p=np.round(ext,2).ravel().tolist(),tri=[int(np.argmin(np.hypot(*(ext-v).T))) for v in tri.reshape(-1,2)],a=round(p.area),c=[round(cen.x,1),round(cen.y,1)],cl=cl or st)
if __name__=='__main__':
    print(len(polys))
    with mp.get_context('fork').Pool(22) as P: rs=P.map(go,range(len(polys)),chunksize=40)
    B=[r for r in rs if r];print('kept',len(B),'of',len(rs),time.time()-t0)
    a=[r for r in B if r['t']==0];print('fitted',len(a),'roof kinds',collections.Counter(q[5] for r in a for q in r['r']),'rects',collections.Counter(len(r['r']) for r in a),'median residual',np.median([r['e'] for r in a]))
    print('eave-ground',np.percentile([r['r'][0][6]-r['g'] for r in a],[5,25,50,75,95]))
    # buildings the map sources miss: smooth, raised, non-green surfaces in the lidar
    bm=np.zeros((N,N),np.uint8)
    for p,*_ in polys: cv2.fillPoly(bm,[np.round((np.array(p.exterior.coords)+HALF)*16).astype(np.int32)],1,shift=4)
    bm=cv2.dilate(bm,np.ones((7,7),np.uint8));im=np.load('dl/img/naip2024.npy',mmap_mode='r');nr=[cv2.resize(np.array(im[k]).astype(np.float32),(N,N),interpolation=cv2.INTER_AREA) for k in(0,3)]
    nd=(nr[1]-nr[0])/(nr[1]+nr[0]+1);c=np.array(F);md=cv2.medianBlur(c,3);rough=cv2.blur(np.abs(c-md),(5,5))
    rd=np.zeros((N,N),np.uint8)
    for q in shapely.get_parts(Um): cv2.fillPoly(rd,[np.round((np.array(r.coords)+HALF)*16).astype(np.int32) for r in [q.exterior,*q.interiors]],1,shift=4)
    m=((c>2.4)&(c<22)&(rough<.35)&(np.array(MU).astype(np.float32)<.12)&(nd<.08)&(bm==0)&(rd==0)).astype(np.uint8)
    m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((3,3),np.uint8));m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((5,5),np.uint8));n0=len(B)
    for cn in cv2.findContours(m,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)[0]:
        ar=cv2.contourArea(cn);
        if ar<55: continue
        P=shapely.Polygon(cn[:,0,:].astype(float)+.5-HALF).buffer(.5).simplify(1.1)
        if P.geom_type!='Polygon' or P.area/P.convex_hull.area<.55 or P.area/P.length**2<.018 or (np.abs(np.array(P.bounds))>HALF-20).any(): continue
        mr=P.minimum_rotated_rectangle
        if P.area/mr.area>.82: P=mr
        x0,z0,x1,z1=[int(v+HALF) for v in P.bounds];mm=mask(P,x0-HALF,z0-HALF,x1-x0+2,z1-z0+2)>0;hv=c[z0:z1+2,x0:x1+2][mm];g=np.array(DEM[z0:z1+2,x0:x1+2])[mm]
        ext=np.array(P.exterior.coords)[:-1];ext=ext[::-1] if P.exterior.is_ccw else ext;tri=shapely.get_coordinates(shapely.get_parts(shapely.constrained_delaunay_triangles(P))).reshape(-1,4,2)[:,:3];ce=P.centroid
        B.append(dict(t=1,g=round(float(g.min()),2),h=round(float(np.median(g)+np.median(hv)),2),p=np.round(ext,2).ravel().tolist(),tri=[int(np.argmin(np.hypot(*(ext-v).T))) for v in tri.reshape(-1,2)],a=round(P.area),c=[round(ce.x,1),round(ce.y,1)],cl='lidar'))
    x=[q['a'] for q in B[n0:]];print('added from lidar',len(x),'areas',np.percentile(x,[10,50,90]) if x else '',time.time()-t0)
    json.dump(B,open('build.json','w'),separators=(',',':'))
