import sys;sys.path.insert(0,'.')
from common import *
import json,gzip,base64,numpy as np,cv2,os,duckdb,shapely,pickle,rasterio,time
from concurrent.futures import ThreadPoolExecutor
OUT='..';os.makedirs(OUT+'/data/t',exist_ok=True);t0=time.time()
def b(x): return base64.b64encode(gzip.compress(x,6)).decode()
def tr(a): x,y=T.transform(a[:,0],a[:,1]);return np.c_[x-CX,CY-y]
W={}
full=np.load('full.npy',mmap_mode='r');Bd=json.load(open('build.json'))
def med(P):
    ij=((P+HALF)/(2*HALF)*8192).astype(int).clip(0,8191);v=np.array(full[ij[:,1],ij[:,0]]).astype(float);g=v.sum(1);v=v[(g>=np.percentile(g,35))];return [int(q) for q in np.median(v,0)[::-1]]
gu=np.stack(np.meshgrid(np.linspace(-.42,.42,7),np.linspace(-.42,.42,7)),-1).reshape(-1,2)
for q in Bd:
    if q['t']==0: x,z,w,h,a=max(q['r'],key=lambda r:r[2]*r[3])[:5];u=gu*[w,h];q['k']=med(np.c_[x+u[:,0]*np.cos(a)-u[:,1]*np.sin(a),z+u[:,0]*np.sin(a)+u[:,1]*np.cos(a)])
G=np.load('grid.npy');g=np.round(G*50).astype(np.int32)              # 2 cm steps
p=g.copy();p[:,1:]-=g[:,:-1];p[1:,1:]-=g[:-1,1:]-g[:-1,:-1];p[1:,0]-=g[:-1,0]   # planar predictor
q=p.astype('<i2');a=q.view(np.uint8).reshape(-1,2);W['grid']=b(a[:,0].tobytes()+a[:,1].tobytes())
assert abs(p).max()<32767
im=np.load('dl/img/naip2024.npy').astype(np.float32);nd=(im[3]-im[0])/(im[3]+im[0]+1);nd=cv2.resize(nd,(3456,3456),interpolation=cv2.INTER_AREA);br=cv2.resize(im[:3].mean(0),(3456,3456),interpolation=cv2.INTER_AREA)
ch=cv2.resize(np.load('chm.npy'),(3456,3456),interpolation=cv2.INTER_AREA);bm=cv2.resize(np.load('bm.npy').astype(np.float32),(3456,3456),interpolation=cv2.INTER_AREA)
far_=cv2.blur((bm>0).astype(np.float32),(21,21))<.02;pad=lambda a:np.pad(a,((0,1),(0,1)),mode='edge')
cv=np.load('carve.npy');free=pad((bm==0)&(ch<2.5))&(cv==0);gc=cv2.resize(np.load('ground.npy'),(3456,3456),interpolation=cv2.INTER_AREA).astype(np.float32)/255;gg=(gc[...,2]>.5)&(gc[...,1]<.6)&(gc[...,0]<.6);gr=pad(gg)&free;dry=pad(((gc[...,2]<=.5)&(gc[...,1]<.3)&(gc[...,0]<.6)|gg)&far_)&free  # 1 lawn, 2 dry grass, 3 green meadow

cv=cv|(gr.astype(np.uint8)<<2)|(dry.astype(np.uint8)<<3);print('grass',gr.mean(),'dry',dry.mean());W['carve']=b(cv.tobytes())
W['roads']=b(open('roads.bin','rb').read());W['trees']=b(open('trees.bin','rb').read())
W['graph']=b(open('graph.json','rb').read());W['props']=b(open('props.json','rb').read());W['build']=b(json.dumps(Bd,separators=(',',':')).encode())
con=duckdb.connect();ad=con.execute("select number,street,x,y from 'dl/ov/address.parquet'").fetchall()
xy=tr(np.array([(r[2],r[3]) for r in ad]));st={};A=[]
for r,(x,z) in zip(ad,xy):
    if abs(x)<HALF and abs(z)<HALF and r[0] and r[1]: A.append([r[0],st.setdefault(r[1],len(st)),round(float(x),1),round(float(z),1)])
els=json.load(open('dl/osm/all.json'))['elements'];dem=np.load('dem.npy');water=[];places=[];seen=set()
def ring(gm): return tr(np.array([(q['lon'],q['lat']) for q in gm]))
clip=shapely.box(-9000,-9000,9000,9000)
for e in els:
    t=e.get('tags') or {}
    if t.get('natural')=='water':
        try:
            if e['type']=='way': P=shapely.Polygon(ring(e['geometry']))
            elif e['type']=='relation':
                L=[shapely.LineString(ring([q for q in m['geometry'] if q])) for m in e['members'] if m.get('geometry') and m['role']!='inner'];P=shapely.union_all(list(shapely.get_parts(shapely.polygonize(L))))
            else: continue
            P=P.buffer(0).intersection(clip)
        except Exception as x: print('water',e['id'],x);continue
        for q in shapely.get_parts(P):
            if q.geom_type!='Polygon' or q.area<60 or not q.intersects(shapely.box(-HALF,-HALF,HALF,HALF)): continue
            q=q.simplify(.6);m=np.zeros(dem.shape,np.uint8);cv2.fillPoly(m,[np.int32(np.array(q.exterior.coords)+HALF)],1);h=dem[m>0]
            if len(h)<10: continue
            tr_=shapely.get_coordinates(shapely.get_parts(shapely.constrained_delaunay_triangles(q))).reshape(-1,4,2)[:,:3]
            water.append([round(float(np.percentile(h,30))+.12,2),np.round(tr_,1).ravel().tolist()]);print('water',t.get('name'),round(q.area),round(float(np.percentile(h,30)),1),'spread',round(float(np.percentile(h,95)-np.percentile(h,5)),1))
    n=t.get('name');k=t.get('amenity') or t.get('shop') or t.get('leisure') or (t.get('natural') if t.get('natural') in('peak','water') else None)
    if n and k and n not in seen:
        if 'lat' in e: x,z=tr(np.array([[e['lon'],e['lat']]]))[0]
        elif 'geometry' in e: x,z=ring(e['geometry']).mean(0)
        elif 'bounds' in e: bb=e['bounds'];x,z=tr(np.array([[(bb['minlon']+bb['maxlon'])/2,(bb['minlat']+bb['maxlat'])/2]]))[0]
        else: continue
        if abs(x)<HALF and abs(z)<HALF: seen.add(n);places.append([n,k,round(float(x),1),round(float(z),1)])
far=cv2.resize(rasterio.open('dl/far/dem.tif').read(1),(351,351),interpolation=cv2.INTER_AREA);far=np.where(np.isfinite(far)&(far>-50),far,0)
W['far']=b(np.round(far*10).astype('<i2').tobytes())
W['meta']=dict(lots=json.load(open('lots.json')),half=HALF,start=[-1503.0, 1173.0],addr=A,streets=list(st),water=water,places=places,farHalf=14000,farN=351,cx=CX,cy=CY)
open(OUT+'/data/world.js','w').write('WORLD='+json.dumps(W,separators=(',',':'))+';');print({k:round(len(v)/1e6,2) for k,v in W.items() if isinstance(v,str)},len(A),len(places),time.time()-t0)
