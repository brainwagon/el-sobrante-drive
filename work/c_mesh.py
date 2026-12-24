import sys;sys.path.insert(0,'.')
from common import *
import json,numpy as np,cv2,pickle,collections,struct,time
from scipy import ndimage as ni
import shapely
from shapely.geometry import LineString,Point,box,MultiPoint
from shapely.ops import unary_union,substring
import multiprocessing as mp;Pool=mp.get_context("fork").Pool
N=6912;CH=432;NC=16;t0=time.time()
els=json.load(open('dl/osm/all.json'))['elements']
ways=pickle.load(open('ways.pkl','rb'))
import duckdb,shapely.wkb
R=duckdb.connect().execute("select g from 'dl/ov/building.parquet'").fetchall()
def tr(a): x,y=T.transform(a[:,0],a[:,1]);return np.c_[x-CX,CY-y]
bl=[shapely.transform(shapely.from_wkb(bytes(r[0])),tr) for r in R]
bc=np.array([(b.centroid.x,b.centroid.y) for b in bl])
dens=np.zeros((N//8,N//8),np.float32);q=((bc+HALF)/8).astype(int);q=q[((q>=0)&(q<N//8)).all(1)];np.add.at(dens,(q[:,1],q[:,0]),1)
dens=ni.gaussian_filter(dens,5)*2*np.pi*25   # houses within ~40 m
def D(x,z):
    i=int((x+HALF)/8);j=int((z+HALF)/8);return dens[min(max(j,0),863),min(max(i,0),863)]
# ---- smooth lines
def spline(p,g0,g1):
    # centripetal Catmull-Rom through every surveyed node; returns points and the index of each original node
    q=np.vstack([g0 if g0 is not None else 2*p[0]-p[1],p,g1 if g1 is not None else 2*p[-1]-p[-2]]);out=[p[0]];ix=[0]
    for i in range(1,len(q)-2):
        P0,P1,P2,P3=q[i-1:i+3];d=[max(np.linalg.norm(a-b),1e-3)**.5 for a,b in((P0,P1),(P1,P2),(P2,P3))]
        L=d[1]**2;n=int(np.clip(L/4,1,60));t=np.arange(1,n+1)[:,None]/n
        m1=(P1-P0)/d[0]-(P2-P0)/(d[0]+d[1])+(P2-P1)/d[1];m2=(P2-P1)/d[1]-(P3-P1)/(d[1]+d[2])+(P3-P2)/d[2];m1=m1*d[1];m2=m2*d[1]
        # sharp corners in the survey stay corners
        for m,A,B in((0,P1-P0,P2-P1),(1,P2-P1,P3-P2)):
            c=(A@B)/(np.linalg.norm(A)*np.linalg.norm(B)+1e-9)
            if c<.35:
                if m==0: m1=(P2-P1)
                else: m2=(P2-P1)
        o=(2*t**3-3*t**2+1)*P1+(t**3-2*t**2+t)*m1+(-2*t**3+3*t**2)*P2+(t**3-t**2)*m2
        out.extend(o);ix.append(len(out)-1)
    return np.array(out),ix
deg=collections.Counter()
for w in ways:
    if w['h']=='track': continue
    for i,n in enumerate(w['nodes']): deg[n]+= 1 if i in(0,len(w['nodes'])-1) else 2
main=collections.Counter()
for w in ways:
    if w['h'] in('track','service'): continue
    for i,n in enumerate(w['nodes']): main[n]+= 1 if i in(0,len(w['nodes'])-1) else 2
npos={}
def smooth_all():
    ends=collections.defaultdict(list)
    for i,w in enumerate(ways):
        if w['h']!='service': ends[w['nodes'][0]].append((i,0));ends[w['nodes'][-1]].append((i,1))
    link={}
    for n,l in ends.items():
        c=[]
        for a in range(len(l)):
            for b in range(a+1,len(l)):
                (i,x),(j,y)=l[a],l[b]
                if i==j or (ways[i]['h']=='track')!=(ways[j]['h']=='track'): continue
                p,q=ways[i]['p'],ways[j]['p'];u=(p[0]-p[1]) if x==0 else (p[-1]-p[-2]);v=(q[1]-q[0]) if y==0 else (q[-2]-q[-1])
                k=(u@v)/(np.linalg.norm(u)*np.linalg.norm(v)+1e-9)+(.3 if ways[i]['t'].get('name')==ways[j]['t'].get('name') else 0)
                if k>.85: c.append((k,l[a],l[b]))
        for k,a,b in sorted(c,key=lambda t:-t[0]):
            if a not in link and b not in link: link[a]=b;link[b]=a
    done=set()
    for i0 in range(len(ways)):
        if i0 in done: continue
        i,sd=i0,0;seen={i0}
        while (i,sd) in link:                      # walk back to the start of the chain
            j,y=link[(i,sd)]
            if j in seen: break
            seen.add(j);i,sd=j,1-y
        ch=[];seen=set()
        while i not in seen:
            seen.add(i);ch.append((i,sd))          # sd = end we enter from
            if (i,1-sd) not in link: break
            i,sd=link[(i,1-sd)]
        P=[];mk=[]
        for i,sd in ch:
            q=ways[i]['p'] if sd==0 else ways[i]['p'][::-1];k0=len(P)-1 if P else 0
            P.extend(q if not P else q[1:]);mk.append((i,sd,k0,len(P)-1));done.add(i)
        P=np.array(P);sp,ix=spline(P,None,None);L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(sp,axis=0),axis=1))]
        n=max(2,int(L[-1]/3)+1);t=np.linspace(0,L[-1],n);q=np.c_[np.interp(t,L,sp[:,0]),np.interp(t,L,sp[:,1])]
        for _ in range(7 if ways[ch[0][0]]['h']!='service' else 2): q[1:-1]+=.5*((q[:-2]+q[2:])/2-q[1:-1])
        ni_=np.round(L[ix]/max(L[-1],1e-6)*(n-1)).astype(int)
        for i,sd,a,b in mk:
            w=ways[i];ia=ni_[a:b+1];w['q']=q[ia[0]:ia[-1]+1];w['ix']=(ia-ia[0]).tolist()
            if sd: w['q']=w['q'][::-1];w['ix']=[len(w['q'])-1-k for k in w['ix']][::-1]
smooth_all()
endw=collections.defaultdict(list)
for w in ways:
    endw[w['nodes'][0]].append((w,w['p'][1],w['p'][0]));endw[w['nodes'][-1]].append((w,w['p'][-2],w['p'][-1]))
def ghost(w,n,inner,at):
    best=None
    for o,q,_ in endw[n]:
        if o is w or (o['h']=='service')!=(w['h']=='service'): continue
        a=at-inner;b=q-at;c=(a@b)/(np.linalg.norm(a)*np.linalg.norm(b)+1e-9)+(.2 if o['t'].get('name')==w['t'].get('name') else 0)
        if c>.75 and (best is None or c>best[0]): best=(c,q)
    return None if best is None else best[1]
edges=[]
for w in ways:
    ns=w['nodes'];p=w['p'];cut=[0]+[i for i in range(1,len(ns)-1) if deg[ns[i]]>2 or ns[i] in ns[:i]]+[len(ns)-1]
    sp,ix=w['q'],w['ix']
    for a,b in zip(cut[:-1],cut[1:]):
        if b<=a: continue
        q=sp[ix[a]:ix[b]+1]
        if len(q)<2: q=np.array([p[a],p[b]])
        npos[ns[a]]=q[0];npos[ns[b]]=q[-1];t=w['t']
        edges.append(dict(a=ns[a],b=ns[b],p=q,w=w['w'],h=w['h'],name=t.get('name') or '',ref=t.get('ref') or '',one=1 if t.get('oneway')=='yes' or w['h'].startswith('motorway') else (-1 if t.get('oneway')=='-1' else 0),lanes=int(t['lanes']) if t.get('lanes','').isdigit() else 0,sp=t.get('maxspeed',''),sv=t.get('service',''),br='bridge' in t))
print('edges',len(edges),time.time()-t0)
tc=[];stops=[];cross=[];sig=[]
for e in els:
    if e['type']!='node': continue
    h=(e.get('tags') or {}).get('highway')
    if h in('turning_circle','stop','crossing','traffic_signals'):
        x,z=tr(np.array([[e['lon'],e['lat']]]))[0]
        {'turning_circle':tc,'stop':stops,'crossing':cross,'traffic_signals':sig}[h].append((e['id'],x,z))
paved=[e for e in edges if e['h']!='track']
isM=lambda e:e['h'] not in('service','track')
Um=unary_union([LineString(e['p']).buffer(e['w']/2,quad_segs=6) for e in paved if isM(e)]+[Point(x,z).buffer(9.5) for _,x,z in tc])
Um=Um.buffer(3.5,quad_segs=4).buffer(-3.5,quad_segs=4)
Us=unary_union([LineString(e['p']).buffer(e['w']/2,quad_segs=3,cap_style='flat') for e in paved if not isM(e)])
U=unary_union([Um,Us]);clip=box(-HALF+4,-HALF+4,HALF-4,HALF-4);U=U.intersection(clip).simplify(.04)
sw=[e for e in paved if e['h'] in('residential','tertiary','secondary','primary') and D(*e['p'][len(e['p'])//2])>1.7]
S=unary_union([LineString(e['p']).buffer(e['w']/2+3.5) for e in sw]+[Point(x,z).buffer(12) for _,x,z in tc if D(x,z)>1.7])
S=Um.buffer(1.6,quad_segs=4).difference(U).intersection(S).intersection(clip).buffer(-.2).buffer(.2).simplify(.05)
S=unary_union([g for g in shapely.get_parts(S) if g.geom_type=='Polygon' and g.area>3])
# raised concrete medians between opposite one-way carriageways (as in the aerial photos), open at crossings and side streets
ow=[e for e in paved if isM(e) and e['one'] and not e['h'].startswith('motorway')]
ob=unary_union([LineString(e['p']).buffer(e['w']/2) for e in ow]);oth=unary_union([LineString(e['p']).buffer(e['w']/2+1.5) for e in paved if not(isM(e) and e['one'])]+[Point(x,z).buffer(2.6) for _,x,z in cross+sig])
Md=ob.buffer(5).buffer(-5).difference(unary_union([LineString(e['p']).buffer(e['w']/2+.12) for e in ow])).difference(oth).intersection(clip).buffer(-.45).buffer(.4).simplify(.05)
def twoway(g): # needs carriageways running both ways alongside
    c=g.representative_point();d=[]
    for e in ow:
        L=LineString(e['p'])
        if L.distance(c)<9: q=L.project(c);u=np.array(L.interpolate(min(L.length,q+2)).coords[0])-np.array(L.interpolate(max(0,q-2)).coords[0]);d.append(u/(np.hypot(*u)+1e-9))
    return any(np.dot(a,b)<-.8 for a in d for b in d)
Md=[g for g in shapely.get_parts(Md) if g.geom_type=='Polygon' and g.area>12 and twoway(g)]
print('medians',len(Md),'area',round(sum(g.area for g in Md)));Md=unary_union(Md)
U=U.difference(Md.buffer(.02));S=unary_union([S.difference(Md.buffer(.3)),Md])
TR=unary_union([LineString(e['p']).buffer(1.75,quad_segs=4) for e in edges if e['h']=='track']).buffer(1,quad_segs=3).buffer(-1,quad_segs=3).difference(unary_union([U,S])).intersection(clip).simplify(.05)
TR=unary_union([g for g in shapely.get_parts(TR) if g.geom_type=='Polygon' and g.area>6])
print('dirt km2',TR.area/1e6,'road km2',U.area/1e6,'sidewalk',S.area/1e6,time.time()-t0)
# ---- smoothed height grid
dem=np.load('dem.npy')
def rast(g,scale=1,off=0):
    m=np.zeros((N,N),np.uint8)
    for q in shapely.get_parts(g):
        if q.geom_type!='Polygon': continue
        rr=[np.round((np.array(r.coords)+HALF-.5)*16).astype(np.int32) for r in [q.exterior,*q.interiors]]
        cv2.fillPoly(m,rr,1,shift=4)
    return m
ru=rast(U);rs_=rast(S)|rast(TR);mask=cv2.dilate(ru|rs_,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(5,5)))
bridgeE=[e for e in edges if e['br'] and e['h']!='track']
for e in bridgeE:
    p=e['p'];L=LineString(p);s=np.arange(0,L.length+.5,.5);c=np.array([L.interpolate(q).coords[0] for q in s])
    if (np.abs(c)>HALF-12).any(): continue
    ext=[c[0]-(c[1]-c[0])/np.linalg.norm(c[1]-c[0])*4,c[-1]+(c[-1]-c[-2])/np.linalg.norm(c[-1]-c[-2])*4]
    h=[dem[int(q[1]+HALF),int(q[0]+HALF)] for q in ext]
    m=rast(L.buffer(e['w']/2+1.5,cap_style='flat'));jj,ii=np.nonzero(m)
    d=c[-1]-c[0];u=np.clip(((ii-HALF+.5-c[0][0])*d[0]+(jj-HALF+.5-c[0][1])*d[1])/(d@d),0,1)
    dem[jj,ii]=h[0]*(1-u)+h[1]*u
cl=np.ones((N,N),np.uint8)
for e in edges: cv2.polylines(cl,[np.round((e['p']+HALF-.5)*16).astype(np.int32)],False,0,1,shift=4)
dist,lab=cv2.distanceTransformWithLabels(cl,cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL)
zz,xx=np.nonzero(cl==0);lut=np.zeros(lab.max()+1,np.float32);c0=(cl==0).astype(np.float32);sm=cv2.GaussianBlur(dem*c0,(0,0),2.5)/np.maximum(cv2.GaussianBlur(c0,(0,0),2.5),1e-6);lut[lab[zz,xx]]=sm[zz,xx]
hc=lut[lab];lim=.02+.05*dist;m_=mask>0;dem=np.where(m_,hc+np.clip(dem-hc,-lim,lim),dem).astype(np.float32)
mf=mask.astype(np.float32)
a=cv2.GaussianBlur(dem*mf,(0,0),2.5);b=cv2.GaussianBlur(mf,(0,0),2.5);R=np.where(b>.02,a/np.maximum(b,.02),dem)
al=cv2.GaussianBlur(mf,(0,0),1.0);H=np.where(mask>0,R,dem*(1-al)+R*al)
# sample at 2 m posts (posts lie on cell corners)
g=np.pad(H,1,mode='edge');G=(g[:-1,:-1]+g[1:,:-1]+g[:-1,1:]+g[1:,1:])/4;G=G[::2,::2];print('grid',G.shape,G.min(),G.max())
np.save('grid.npy',G.astype(np.float32))
cm=ru|rs_;g=np.pad(cm,1,mode='edge');car=((g[:-1,:-1]+g[1:,:-1]+g[:-1,1:]+g[1:,1:])>=1)[::2,::2]
surf=np.pad(ru,1,mode='edge')[1::2,1::2][:3457,:3457]
np.save('carve.npy',(car.astype(np.uint8)|(surf<<1)));print('raster',time.time()-t0)
# ---- markings
nodeW=collections.defaultdict(list)
for i,e in enumerate(edges):
    if isM(e): nodeW[e['a']].append((e['w'],i));nodeW[e['b']].append((e['w'],i))
J=[]
for n,l in nodeW.items():
    if len(l)>=3:
        for w,i in l:pass
        J.append(Point(npos[n]).buffer(max(w for w,_ in l)/2+2.5))
JU=unary_union(J);shapely.prepare(JU)
marks=[] # (color, x0,z0,x1,z1 quad corners)
def ribbon(L,off,wd,col,dash=None):
    if L.length<3: return
    for l in shapely.get_parts(L):
        if l.length<2: continue
        o=l.offset_curve(off) if abs(off)>.01 else l
        for o in shapely.get_parts(o):
            if o.is_empty or o.length<1: continue
            segs=[o] if not dash else [substring(o,s,s+dash[0]) for s in np.arange(0,o.length-dash[0],dash[1])]
            for s in segs:
                c=np.array(s.segmentize(5).coords)
                if len(c)<2: continue
                d=np.gradient(c,axis=0);d/=np.linalg.norm(d,axis=1)[:,None]+1e-9;n=np.c_[-d[:,1],d[:,0]]*wd/2
                A=c+n;B=c-n
                for k in range(len(c)-1): marks.append((col,A[k],B[k],B[k+1],A[k+1]))
for e in edges:
    h=e['h']
    if h not in('primary','secondary','tertiary','motorway','motorway_link','primary_link','secondary_link'): continue
    L=LineString(e['p']).difference(JU)
    if L.is_empty: continue
    w=e['w'];rural=D(*e['p'][len(e['p'])//2])<1.2
    if e['one']:
        n=e['lanes'] or max(1,int(w//3.6))
        for k in range(1,n): ribbon(L,-w/2+k*w/n,.12,0,(3,12))
        ribbon(L,w/2-.35,.12,0);ribbon(L,-w/2+.35,.12,1)
    else:
        ribbon(L,.13,.1,1);ribbon(L,-.13,.1,1)
        n=e['lanes'] or (4 if w>15.5 else 2)
        if n>=4:
            for k in (1,-1): ribbon(L,k*min(3.4,w/4),.12,0,(3,12))
        if rural or h=='primary': ribbon(L,w/2-.4,.1,0);ribbon(L,-w/2+.4,.1,0)
        elif w>11: ribbon(L,w/2-2.3,.1,0);ribbon(L,-w/2+2.3,.1,0)
mainE=[e for e in edges if isM(e)];tree=shapely.STRtree([LineString(e['p']) for e in mainE])
def near(x,z):
    i=tree.nearest(Point(x,z));e=mainE[i];L=LineString(e['p']);s=L.project(Point(x,z));a=np.array(L.interpolate(max(0,s-1)).coords[0]);b=np.array(L.interpolate(min(L.length,s+1)).coords[0]);d=(b-a)/(np.linalg.norm(b-a)+1e-9)
    return e,L,s,d,np.array(L.interpolate(s).coords[0])
xw=[];xskip=0
for _,x,z in cross:
    e,L,s,d,c=near(x,z)
    if np.hypot(*(c-[x,z]))>3: continue
    n=np.array([-d[1],d[0]]);w=e['w']/2-.4
    zb=LineString([c-n*w,c+n*w]).buffer(1.5,cap_style='flat')
    if any(zb.intersection(q).area>.12*min(zb.area,q.area) for q in xw): xskip+=1;continue
    xw.append(zb)
    for o in np.arange(-w+.3,w,1.2): 
        q=c+n*o;marks.append((0,q-d*1.5-n*.3,q-d*1.5+n*.3,q+d*1.5+n*.3,q+d*1.5-n*.3))
print('crosswalks',len(xw),'overlapping skipped',xskip)
props=[]  # type,x,z,heading,extra
def jdist(L,s):
    # which end of the edge is the junction the sign controls
    return 1 if L.length-s<s else -1
for _,x,z in stops:
    e,L,s,d,c=near(x,z)
    if np.hypot(*(c-[x,z]))>4: continue
    k=jdist(L,s)*d;n=np.array([-k[1],k[0]]) # right-hand side when travelling k (x east,z south)
    w=e['w']/2;q=c+n*w/2
    marks.append((0,q-n*(w/2-.2)-k*.2,q-n*(w/2-.2)+k*.2,q+n*(w/2-.3)+k*.2,q+n*(w/2-.3)-k*.2))
    p=c+n*(w+.7);props.append(('stop',p,np.arctan2(k[0],k[1])))
for _,x,z in sig:
    e,L,s,d,c=near(x,z)
    if np.hypot(*(c-[x,z]))>4: continue
    # signal heads for each approach of the nearest junction node
    n0=min(nodeW,key=lambda n:np.hypot(*(npos[n]-c)))
    done=set()
    for w,i in nodeW[n0]:
        ee=edges[i];p=ee['p'];rev=ee['b']==n0
        if ee['one']==1 and not rev: continue
        if len(p)<2: continue
        LL=LineString(p);m=min(LL.length,12);q=np.array(LL.interpolate(LL.length-m if rev else m).coords[0]);k=npos[n0]-q;k/=np.linalg.norm(k)+1e-9
        key=(round(float(npos[n0][0])),round(float(npos[n0][1])),round(np.arctan2(*k)*3));
        if key in done: continue
        done.add(key);n=np.array([-k[1],k[0]]);far=max(x[0] for x in nodeW[n0])/2+1.5
        props.append(('signal',npos[n0]+k*far+n*(w/2+.9),np.arctan2(k[0],k[1])))
# street-name signs at junctions of differently named roads
for n,l in nodeW.items():
    nm={}
    for w,i in l:
        e=edges[i]
        if e['name']: 
            p=e['p'] if e['a']==n else e['p'][::-1]
            LL=LineString(p);d=np.array(LL.interpolate(min(15,LL.length)).coords[0])-p[0];nm.setdefault(e['name'],(d/(np.linalg.norm(d)+1e-9),w))
    if len(nm)>=2:
        (a,(d1,w1)),(b,(d2,w2))=list(nm.items())[:2]
        c=d1*(w2/2+1.0)+d2*(w1/2+1.0)
        if abs(d1@d2)>.95: c=np.array([-d1[1],d1[0]])*(max(w1,w2)/2+1)
        props.append(('name',npos[n]+c,float(np.arctan2(d1[0],d1[1])),a,b,float(np.arctan2(d2[0],d2[1]))))
# ---- parking lots: mapped ones, plus large paved areas beside big buildings (not schools)
import os # first pass of a rebuild: these come from later steps, so only a second pass lays out parking lots
FULL=all(os.path.exists(f) for f in('ground.npy','bm.npy','build.json'))
gcl=np.load('ground.npy') if FULL else np.zeros((1152,1152,3),np.uint8);gk=gcl.shape[0]/(2*HALF);bmr=np.load('bm.npy') if FULL else np.zeros((6912,6912),np.uint8);polys=[];school=[]
def wring(g): return tr(np.array([(q['lon'],q['lat']) for q in g]))
for e in els:
    t=e.get('tags') or {}
    if e['type']!='way' or not e.get('geometry') or len(e['geometry'])<4: continue
    if t.get('amenity')=='parking': polys.append(shapely.Polygon(wring(e['geometry'])).buffer(0))
    if t.get('amenity')=='school' or t.get('leisure') in('pitch','playground','track'): school.append(shapely.Polygon(wring(e['geometry'])).buffer(0))
school=unary_union(school);mapped=len(polys)
big=[];
for q in json.load(open('build.json')) if FULL else []:
    if q['t']==1:
        g=shapely.Polygon(np.array(q['p']).reshape(-1,2)).buffer(0)
        if g.area>450: big.append(g)
big=unary_union(big).buffer(45) if big else shapely.Polygon()
hm=((gcl[...,1]>200)&(gcl[...,0]<140)).astype(np.uint8);k9=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(17,17));hm=cv2.morphologyEx(hm,cv2.MORPH_OPEN,k9)
for cc in cv2.findContours(hm,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)[0]:
    if len(cc)<4 or cv2.contourArea(cc)/gk**2<600: continue
    g=shapely.Polygon(cc[:,0]/gk-HALF).buffer(0).intersection(big).difference(school)
    polys+=[q for q in shapely.get_parts(g) if q.geom_type=='Polygon' and q.area>500]
lots=[];n0=len(marks);Ub=U.buffer(.6);rl=np.random.default_rng(4);used=[]
for P in polys:
    P=P.difference(Ub).intersection(clip)
    if used: P=P.difference(unary_union(used))
    for P in shapely.get_parts(P):
        if P.geom_type!='Polygon' or P.area<250: continue
        used.append(P);R=np.array(P.minimum_rotated_rectangle.exterior.coords)[:4];a_,b_=R[1]-R[0],R[3]-R[0]
        if np.hypot(*a_)<np.hypot(*b_): a_,b_=b_,a_
        LU,LV=np.hypot(*a_),np.hypot(*b_);u=a_/LU;v=b_/LV;o=R[0];Pi=P.buffer(-.3);shapely.prepare(Pi);off=0 if LV>17 else max(0,(LV-12)/2)
        v0=off
        while v0+5.2<=LV:
            prev=False
            for iu in range(int(LU/2.7)):
                c0=o+u*(iu*2.7+.2)+v*v0;Q=np.array([c0,c0+u*2.7,c0+u*2.7+v*5.2,c0+v*5.2]);cc=Q.mean(0)
                ij=((np.vstack([Q,cc])+HALF)).astype(int).clip(0,6911);ok=Pi.contains(shapely.Polygon(Q)) and not bmr[ij[:,1],ij[:,0]].any()
                for w0 in ([0,2.7] if ok and not prev else [2.7] if ok else []):
                    m0=c0+u*w0;marks.append((0,m0-u*.05,m0+u*.05,m0+u*.05+v*5,m0-u*.05+v*5))
                if ok and rl.random()<.42:
                    s_=1 if rl.random()<.7 else -1;lots.append([round(float(cc[0]),2),round(float(cc[1]),2),round(float(v[0]*s_),3),round(float(v[1]*s_),3)])
                prev=ok
            v0+=12 if int(round((v0-off)/17.2*2))%2==0 else 5.2
json.dump(lots,open('lots.json','w'));print('lots',len(used),'mapped',mapped,'bay lines',len(marks)-n0,'cars',len(lots))
print('marks',len(marks),'props',collections.Counter(p[0] for p in props),time.time()-t0)
from shapely.ops import nearest_points
UB=U.boundary;shapely.prepare(U);seen=set();pp=[];moved=0
for p in props:
    q=Point(p[1])
    if U.contains(q) or U.distance(q)<.45:
        b=nearest_points(UB,q)[0];v=np.array([b.x-q.x,b.y-q.y]);d=np.hypot(*v)
        if d>11: p[1][:]=1e6;continue
        v=v/d if d>1e-6 else np.array([1.,0.])
        for sg in(1,-1):
            c=np.array([b.x,b.y])+v*sg*.75
            if not U.contains(Point(c)): break
        else: c=np.array([1e6,1e6])
        p[1][:]=c;moved+=1
print('signs and signals moved off the road',moved)
for p in props:
    k=(p[0],round(p[1][0]/6),round(p[1][1]/6),round(p[2])) if p[0]!='name' else (p[0],round(p[1][0]/3),round(p[1][1]/3))
    if k in seen or (np.abs(p[1])>HALF-5).any(): continue
    seen.add(k);pp.append([p[0],round(float(p[1][0]),2),round(float(p[1][1]),2),round(float(p[2]),3),*p[3:]])
json.dump(pp,open('props.json','w'))
# street lights + utility poles along streets
# ---- per-chunk triangulation
def tri(poly,cell):
    if poly.is_empty: return np.zeros((0,3,2))
    x0,z0,x1,z1=poly.bounds;xs=np.arange(np.floor(x0/cell),np.ceil(x1/cell))*cell;zs=np.arange(np.floor(z0/cell),np.ceil(z1/cell))*cell
    X,Z=np.meshgrid(xs,zs);X=X.ravel();Z=Z.ravel();c=shapely.box(X,Z,X+cell,Z+cell);shapely.prepare(poly)
    m=shapely.intersects(poly,c);X,Z,c=X[m],Z[m],c[m];f=shapely.contains_properly(poly,c)
    out=[]
    a,b=X[f],Z[f];q=lambda i,j:np.c_[a+i*cell,b+j*cell]
    out.append(np.stack([q(0,0),q(0,1),q(1,1)],1));out.append(np.stack([q(0,0),q(1,1),q(1,0)],1))
    g=shapely.get_parts(shapely.intersection(poly,c[~f]));g=g[shapely.get_type_id(g)==3];g=g[shapely.area(g)>.002]
    if len(g):
        t=shapely.get_parts(shapely.get_parts(shapely.constrained_delaunay_triangles(g)))
        if len(t): out.append(shapely.get_coordinates(t).reshape(-1,4,2)[:,:3])
    r=np.concatenate(out)
    cr=(r[:,1,0]-r[:,0,0])*(r[:,2,1]-r[:,0,1])-(r[:,1,1]-r[:,0,1])*(r[:,2,0]-r[:,0,0]);r[cr>0]=r[cr>0][:,::-1]   # CCW seen from above (y up, z south)
    return r[np.abs(cr)>1e-4]
def chunk(k):
    j,i=divmod(k,NC);x0=-HALF+i*CH;z0=-HALF+j*CH;b=box(x0,z0,x0+CH,z0+CH);cx,cz=x0+CH/2,z0+CH/2
    res=[]
    u=U.intersection(b);s=S.intersection(b)
    for g,c in((u,6),(s,6),(TR.intersection(b),4)):
        t=tri(g,c).reshape(-1,2)
        v=np.round((t-[cx,cz])*100).astype(np.int16);v,ix=np.unique(v,axis=0,return_inverse=True) if len(v) else (v,np.zeros(0,int))
        res.append((v.reshape(-1,2),ix.astype(np.uint16).ravel()))
        assert len(v)<65536
    cl=[]
    if not s.is_empty:
        ln=S.boundary.intersection(b).segmentize(5)
        for l in shapely.get_parts(ln):
            c=np.round((shapely.get_coordinates(l)-[cx,cz])*100).astype(np.int16)
            if len(c)>1: cl.append(np.stack([c[:-1],c[1:]],1))
    curb=np.concatenate(cl).reshape(-1,4) if cl else np.zeros((0,4),np.int16)
    el=[]
    if not u.is_empty:
        for l in shapely.get_parts(U.boundary.intersection(b).segmentize(6)):
            c=np.round((shapely.get_coordinates(l)-[cx,cz])*100).astype(np.int16)
            if len(c)>1: el.append(np.stack([c[:-1],c[1:]],1))
    edge=np.concatenate(el).reshape(-1,4) if el else np.zeros((0,4),np.int16)
    m=[(c,np.round((np.stack(q)-[cx,cz])*100).astype(np.int16)) for c,*q in MK[k]]
    mk=np.stack([q for _,q in m]).reshape(-1,8) if m else np.zeros((0,8),np.int16);mc=np.array([c for c,_ in m],np.uint16)
    return res[0],res[1],curb,mk,mc,edge,res[2]
MK=collections.defaultdict(list)
for m in marks:
    c=(m[1]+m[3])/2;i,j=((c+HALF)//CH).astype(int)
    if 0<=i<NC and 0<=j<NC: MK[j*NC+i].append(m)
if __name__=='__main__':
    with Pool(20) as P: rs=P.map(chunk,range(NC*NC),chunksize=2)
    # binary: header of counts then arrays, all 16-bit
    head=[];body=[]
    for (rv,ri),(sv,si),cu,mk,mc,ed,(dv,di) in rs:
        head.append([len(rv),len(ri),len(sv),len(si),len(cu),len(mk),len(ed),len(dv),len(di)])
        for a in(rv,ri,sv,si,cu,mk,mc,ed,dv,di): body.append(a.astype('<i2' if a.dtype==np.int16 else '<u2').tobytes())
    open('roads.bin','wb').write(np.array(head,'<u4').tobytes()+b''.join(body))
    print('tris',sum(h[1] for h in head)//3,sum(h[3] for h in head)//3,'bytes',sum(map(len,body))/1e6)
    names=sorted({e['name'] for e in edges});ni_={n:i for i,n in enumerate(names)};nid={}
    G=dict(names=names,cls=list(__import__('collections').OrderedDict.fromkeys(e['h'] for e in edges)),edges=[]) 
    for e in edges:
        p=np.array(LineString(e['p']).simplify(.06).coords)
        if (np.abs(p)>HALF-6).all(1).all(): continue
        a=nid.setdefault(e['a'],len(nid));b=nid.setdefault(e['b'],len(nid))
        sp=''.join(c for c in e['sp'] if c.isdigit())
        G['edges'].append([a,b,G['cls'].index(e['h']),ni_[e['name']],e['one'],e['w'],int(sp or 0),e['lanes'],round(float(D(*p[len(p)//2])),1),np.round(p,1).ravel().tolist()])
    json.dump(G,open('graph.json','w'),separators=(',',':'));print('done',time.time()-t0)
    pickle.dump((U,S,Um),open('polys.pkl','wb'))
