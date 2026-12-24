import sys;sys.path.insert(0,'.')
from common import *
import requests,time,os,cv2,numpy as np
from concurrent.futures import ThreadPoolExecutor
U='https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage'
jobs=[(f'dl/img/t/{j}_{i}.jpg',X0+i*432,Y1-(j+1)*432,432,1440) for j in range(16) for i in range(16)]
F=14000
jobs+=[(f'dl/far/img{j}_{i}.jpg',CX-F+i*F/2,CY+F-(j+1)*F/2,F/2,1024) for j in range(4) for i in range(4)]
S=requests.Session();S.mount('https://',requests.adapters.HTTPAdapter(pool_maxsize=20))
t=time.time()
def go(a):
    o,x,y,s,n=a
    if os.path.exists(o): return 1
    for k in range(8):
        try:
            r=S.get(U,params=dict(bbox=f'{x},{y},{x+s},{y+s}',size=f'{n},{n}',format='jpg',compressionQuality=90,bboxSR=26910,imageSR=26910,f='image'),timeout=60)
            if r.ok and cv2.imdecode(np.frombuffer(r.content,np.uint8),1) is not None: open(o,'wb').write(r.content);return 1
        except Exception as e: pass
        time.sleep(1+k)
    print('FAIL',o);return 0
with ThreadPoolExecutor(14) as ex:
    for n,_ in enumerate(ex.map(go,jobs)):
        if n%20==0: print(n,time.time()-t,flush=True)
print('done',time.time()-t)
