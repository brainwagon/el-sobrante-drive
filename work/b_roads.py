import sys;sys.path.insert(0,'.')
from common import *
import json,numpy as np,cv2,pickle,collections
from scipy import ndimage as ni
import shapely
from shapely.geometry import LineString,Polygon,Point,box
from shapely.ops import unary_union
els=json.load(open('dl/osm/all.json'))['elements']
def P(g):
    a=np.array([(p['lon'],p['lat']) for p in g]);x,y=T.transform(a[:,0],a[:,1]);return np.c_[x-CX,CY-y]   # x east, z south
CLS={'motorway':(11.5,5),'motorway_link':(6,4),'trunk':(14,5),'primary':(17,4),'primary_link':(6,4),'secondary':(12,3),'secondary_link':(6,3),'tertiary':(10,2),'tertiary_link':(6,2),'residential':(10.5,1),'unclassified':(8,1),'living_street':(7,1),'service':(5,0),'track':(3.5,-1)}
bdg=[];ways=[]
for e in els:
    t=e.get('tags') or {}
    h=t.get('highway')
    if e['type']!='way' or h not in CLS or t.get('area')=='yes' or 'geometry' not in e: continue
    p=P(e['geometry'])
    if (np.abs(p)>HALF+60).any(1).all(): continue
    ways.append(dict(id=e['id'],p=p,nodes=e['nodes'],h=h,t=t))
print(collections.Counter(w['h'] for w in ways)); print('bridges',[(w['h'],w['t'].get('name'),len(w['p'])) for w in ways if 'bridge' in w['t']],'tunnels',[(w['t'].get('name')) for w in ways if 'tunnel' in w['t']])
# imagery for width estimation, 0.6m
im=None
try:
    im=np.load('dl/img/naip2024.npy').astype(np.float32)
except Exception as e: print('no naip',e)
def width(w):
    d0=CLS[w['h']][0]
    if w['h'] in('track','service','motorway','motorway_link') : return d0,None
    t=w['t'].get('lanes')
    L=LineString(w['p']);
    if im is None or L.length<30: return d0,None
    s=np.arange(12,L.length-12,4.);c=np.array([L.interpolate(q).coords[0] for q in s]);c2=np.array([L.interpolate(q+1).coords[0] for q in s])
    if len(s)<4: return d0,None
    dv=c2-c;dv/=np.linalg.norm(dv,axis=1)[:,None]+1e-9;nv=np.c_[-dv[:,1],dv[:,0]]
    o=np.arange(-14,14.01,.4)
    X=(c[:,0,None]+nv[:,0,None]*o+HALF)/.6;Y=(c[:,1,None]+nv[:,1,None]*o+HALF)/.6
    v=np.stack([ni.map_coordinates(im[b],[Y,X],order=1,mode='nearest') for b in range(4)],-1)
    nd=(v[...,3]-v[...,0])/(v[...,3]+v[...,0]+1);br=v[...,:3].mean(-1)
    # robust median cross-section of the street
    mb=np.median(br,0);mn=np.median(nd,0);k=np.abs(o)<2.5
    b0=np.median(mb[k]);n0=np.median(mn[k]);sd=np.median(np.abs(br[:,k]-b0))+4
    ok=(np.abs(mb-b0)<max(12,1.6*sd))&(mn<n0+.09)
    i=len(o)//2;a=i
    while a>0 and ok[a-1]: a-=1
    b=i
    while b<len(o)-1 and ok[b+1]: b+=1
    W=o[b]-o[a];off=(o[a]+o[b])/2
    if .65*d0<W<1.35*d0 and W<21: return W,off
    # fallback: measure station by station and take the typical value
    R=[]
    inb=((X>2)&(X<11517)&(Y>2)&(Y<11517)).all(1)
    for r,q in zip(br[inb],nd[inb]):
        r=ni.uniform_filter1d(r,3);c0=np.median(r[k]);q0=np.median(q[k])
        if q0>.12 or c0<45: continue
        ok=(np.abs(r-c0)<17)&(q<q0+.08);a=b=i
        while a>0 and ok[a-1]: a-=1
        while b<len(o)-1 and ok[b+1]: b+=1
        w_=o[b]-o[a]
        if 4.5<w_<22: R.append(w_)
    if len(R)<6: return d0,None
    return float(np.percentile(R,55)),0.
DEM=np.load('dem.npy',mmap_mode='r')
def flat(w):
    # width of the level roadbed in the lidar ground model
    L=LineString(w['p'])
    if L.length<25: return None
    s=np.arange(8,L.length-8,5.);c=np.array([L.interpolate(q).coords[0] for q in s]);c2=np.array([L.interpolate(q+1).coords[0] for q in s])
    dv=c2-c;dv/=np.linalg.norm(dv,axis=1)[:,None]+1e-9;nv=np.c_[-dv[:,1],dv[:,0]];o=np.arange(-12,12.01,.5);k=np.abs(o)<=2
    X=c[:,0,None]+nv[:,0,None]*o+HALF-.5;Y=c[:,1,None]+nv[:,1,None]*o+HALF-.5
    x0,y0=int(X.min())-3,int(Y.min())-3;x1,y1=int(X.max())+4,int(Y.max())+4
    m=((X>2)&(X<6908)&(Y>2)&(Y<6908)).all(1)
    if m.sum()<3: return None
    X,Y=X[m],Y[m];x0,y0=int(X.min())-1,int(Y.min())-1;x1,y1=int(X.max())+3,int(Y.max())+3
    h=ni.map_coordinates(np.array(DEM[max(y0,0):y1,max(x0,0):x1]),[Y-max(y0,0),X-max(x0,0)],order=1);W=[]
    for r in h:
        a,b=np.polyfit(o[k],r[k],1)
        if abs(a)>.14: continue
        ok=np.abs(r-(a*o+b))<.05+.035*np.abs(o);i=len(o)//2;l=r_=i
        while l>0 and ok[l-1]: l-=1
        while r_<len(o)-1 and ok[r_+1]: r_+=1
        W.append(o[r_]-o[l])
    return float(np.percentile(W,45)) if len(W)>2 else None
fl=collections.defaultdict(list)
for w in ways:
    w['fl']=flat(w) if w['h'] not in('track','service','motorway') else None
    if w['fl']: fl[(w['t'].get('name'),w['h'])].append((w['fl'],LineString(w['p']).length))
al=collections.defaultdict(list)
for w in ways:
    w['w'],w['off']=width(w)
    if w['off'] is not None: al[w['h']].append((w['w'],w['off']))
for k,v in al.items(): v=np.array(v);print(k,len(v),'median w',np.median(v[:,0]).round(1),'p10/90',np.percentile(v[:,0],[10,90]).round(1),'offset med',np.median(v[:,1]).round(2),'abs',np.median(np.abs(v[:,1])).round(2))
# consistent width per name
by=collections.defaultdict(list)
for w in ways:
    if w['off'] is not None and w['t'].get('name'): by[(w['t']['name'],w['h'])].append((w['w'],LineString(w['p']).length))
for w in ways:
    q=by.get((w['t'].get('name'),w['h']))
    own=w['off'] is not None and LineString(w['p']).length>150 and w['h']!='residential'
    if q and not own: q=np.array(q);w['w']=float(np.average(q[:,0],weights=q[:,1]))
    if w['h'] in('primary','secondary','tertiary'):
        w['w']=max(w['w']+.7,7.2)
        if w['t'].get('lanes','').isdigit(): w['w']=max(w['w'],int(w['t']['lanes'])*3.3+.6)
    if w['t'].get('oneway')=='yes' and w['h'] in('primary','secondary','tertiary'): w['w']=min(max(w['w'],7.2),11.5)
    f=w['fl'];L=LineString(w['p']).length;q=fl.get((w['t'].get('name'),w['h']))
    if (not f or L<80) and q: q=np.array(q);f=float(np.average(q[:,0],weights=q[:,1]))
    if f and f<w['w']: w['w']=max(f,6.4 if w['h'] in('residential','unclassified') else 7.2 if not w['t'].get('oneway')=='yes' else 4.5)
    lo,hi=(6.,13.) if w['h']=='residential' else (0,24);w['w']=round(float(np.clip(w['w'],lo,hi)),1)
pickle.dump(ways,open('ways.pkl','wb'))

for n in('Alhambra Valley Road','Castro Ranch Road','San Pablo Dam Road','Olinda Road','Valley View Road','Appian Way','May Road','Pinole Valley Road','Amend Road'):
    print(n,[(round(LineString(w['p']).length),w['w'],w['fl'] and round(w['fl'],1),w['off'] is not None) for w in ways if w['t'].get('name')==n][:7])
