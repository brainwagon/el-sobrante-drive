# Ground classes per chunk (R lawn-green, G hardness: 0 grass .5 soil 1 paved, B tree canopy), appended to the photo tiles. Run after g_img.py
import sys;sys.path.insert(0,'.')
from common import *
import numpy as np,cv2,base64,json,re,time,shapely
from concurrent.futures import ThreadPoolExecutor
t0=time.time();im=np.load('dl/img/naip2024.npy',mmap_mode='r');M=5760
rs=lambda a,i=cv2.INTER_AREA:cv2.resize(a,(M,M),interpolation=i)
b=[rs(np.array(im[k])).astype(np.float32) for k in range(4)]
nd=(b[3]-b[0])/(b[3]+b[0]+1);br=(b[0]+b[1]+b[2])/3;sat=np.maximum(np.maximum(b[0],b[1]),b[2])-np.minimum(np.minimum(b[0],b[1]),b[2])
bm=(rs(np.load('bm.npy'),cv2.INTER_NEAREST)>0).astype(np.float32);chm=rs(np.load('chm.npy'))
can=((chm>2.2)&(bm==0)).astype(np.float32)
ok=np.clip((br-60)/35,.02,1)*(1-bm)*(1-.93*can)                 # trust sunlit open ground, fill the rest from around it
def fill(a,s): return cv2.GaussianBlur(a*ok,(0,0),s)/(cv2.GaussianBlur(ok,(0,0),s)+1e-6)
w=np.clip(ok*1.6,0,1);n1=fill(nd,.8)*w+fill(nd,5)*(1-w);s1=fill(sat/(br+30),1.2);B1=fill(br,1.2)
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
town=ss(.01,.07,cv2.GaussianBlur(bm,(0,0),16))                  # near buildings, non-green pale ground is paving
green=ss(.13,.33,n1)*(1-town)+ss(.045,.19,n1)*town;soil=1-ss(-.07,.03,n1)
pav=(1-ss(-.02,.075,n1))*(1-ss(.11,.24,s1))
hard=np.maximum(soil*.5*(1-town*.3),pav*town);hard=np.maximum(hard,(1-ss(-.02,.06,n1))*town*.5)
els=json.load(open('dl/osm/all.json'))['elements'];k=M/(2*HALF)
def ring(g): x,y=T.transform([q['lon'] for q in g],[q['lat'] for q in g]);return np.int32(np.c_[(np.array(x)-CX+HALF)*k,(CY-np.array(y)+HALF)*k])
lot=np.zeros((M,M),np.uint8)
for e in els:
    if (e.get('tags') or {}).get('amenity')=='parking' and e['type']=='way' and e.get('geometry'): cv2.fillPoly(lot,[ring(e['geometry'])],1)
hard=np.where((lot>0)&(green<.6),1,hard)
can=cv2.GaussianBlur(can,(0,0),2.2);rgb=np.dstack([can,hard,green]).clip(0,1);rgb=(cv2.GaussianBlur(rgb,(0,0),.7)*255).astype(np.uint8)
np.save('ground.npy',rgb);cv2.imwrite('chk_ground.jpg',rgb[::4,::4]);print('classes',time.time()-t0,'lawn',(green>.5).mean(),'paved',(hard>.75).mean(),'soil',((hard>.35)&(hard<=.75)).mean(),'canopy',(can>.5).mean())
S=M//16;P=np.pad(rgb,((0,1),(0,1),(0,0)),mode='edge')
def go(q):
    j,i=divmod(q,16);a=P[j*S:j*S+S,i*S:i*S+S];e=cv2.imencode('.webp',a,[cv2.IMWRITE_WEBP_QUALITY,62])[1];f=f'../data/t/{j}_{i}.js';s=open(f).read()
    m=re.match(r'TILE\("(\w+)","([^"]+)"',s);open(f,'w').write(f'TILE("{m[1]}","{m[2]}","{base64.b64encode(e).decode()}");');return len(e)
with ThreadPoolExecutor(16) as ex: L=list(ex.map(go,range(256)))
print('done',time.time()-t0,sum(L)/1e6,'MB')
