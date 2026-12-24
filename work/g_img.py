import sys;sys.path.insert(0,'.')
from common import *
import numpy as np,cv2,base64,os,time
from concurrent.futures import ThreadPoolExecutor
cv2.setNumThreads(1);os.makedirs('../data/t',exist_ok=True);t0=time.time()
s=np.concatenate([cv2.imread(f'dl/img/t/{j}_{i}.jpg')[::16,::16].reshape(-1,3) for j in range(0,16,3) for i in range(0,16,3)]).astype(np.float32)
lo=np.percentile(s,.6,axis=0);hi=np.percentile(s,99.6,axis=0);print('levels',lo,hi)
def grade(a):
    f=np.clip((a.astype(np.float32)-np.float32([54,48,44]))/(np.float32([216,205,202])-np.float32([54,48,44])),0,1)
    g=f.mean(2,keepdims=True);sh=np.clip(g/.22,0,1);f=np.clip(g+(f-g)*(.55+.72*sh),0,1);return (f*255).astype(np.uint8)
def go(k):
    j,i=divmod(k,16);a=grade(cv2.imread(f'dl/img/t/{j}_{i}.jpg'));e=cv2.imencode('.webp',a,[cv2.IMWRITE_WEBP_QUALITY,74])[1]
    open(f'../data/t/{j}_{i}.js','w').write(f'TILE("{j}_{i}","{base64.b64encode(e).decode()}");');return cv2.resize(a,(512,512),interpolation=cv2.INTER_AREA)
with ThreadPoolExecutor(24) as ex: L=list(ex.map(go,range(256)))
full=np.vstack([np.hstack(L[j*16:j*16+16]) for j in range(16)])
np.save('full.npy',full);o=[]
for j in range(2):
    for i in range(2): o.append('"'+base64.b64encode(cv2.imencode('.jpg',full[j*4096:j*4096+4096,i*4096:i*4096+4096],[cv2.IMWRITE_JPEG_QUALITY,80])[1]).decode()+'"')
F=np.vstack([np.hstack([cv2.resize(cv2.imread(f'dl/far/img{j}_{i}.jpg'),(512,512),interpolation=cv2.INTER_AREA) for i in range(4)]) for j in range(4)])
o2=base64.b64encode(cv2.imencode('.jpg',grade(F),[cv2.IMWRITE_JPEG_QUALITY,82])[1]).decode()
m=cv2.resize(full,(2048,2048),interpolation=cv2.INTER_AREA);cv2.imwrite('chk_full.jpg',m)
open('../data/base.js','w').write('BASE={q:['+','.join(o)+'],far:"'+o2+'"};');print('done',time.time()-t0)
