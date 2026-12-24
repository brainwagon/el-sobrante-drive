import sys;sys.path.insert(0,'.')
from common import *
import requests,time,os
from concurrent.futures import ThreadPoolExecutor
U='https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage'
V='https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage'
jobs=[]
for j in range(8):
  for i in range(8):
    x=X0+i*864;y=Y1-(j+1)*864
    jobs.append((U,f'dl/img/hi/{j}_{i}.jpg',dict(bbox=f'{x},{y},{x+864},{y+864}',size='2880,2880',format='jpg',compressionQuality=92)))
for j in range(4):
  for i in range(4):
    x=X0+i*1728;y=Y1-(j+1)*1728
    jobs.append((V,f'dl/dem/{j}_{i}.tif',dict(bbox=f'{x-8},{y-8},{x+1736},{y+1736}',size='1744,1744',format='tiff',pixelType='F32',interpolation='RSP_BilinearInterpolation')))
F=14000
jobs.append((V,'dl/far/dem.tif',dict(bbox=f'{CX-F},{CY-F},{CX+F},{CY+F}',size='1400,1400',format='tiff',pixelType='F32')))
for j in range(2):
  for i in range(2):
    x=CX-F+i*F;y=CY+F-(j+1)*F
    jobs.append((U,f'dl/far/img{j}_{i}.jpg',dict(bbox=f'{x},{y},{x+F},{y+F}',size='2048,2048',format='jpg')))
def go(a):
    u,o,p=a
    if os.path.exists(o) and os.path.getsize(o)>5000: return 1
    p=dict(p,bboxSR=26910,imageSR=26910,f='image')
    for k in range(5):
        try:
            r=requests.get(u,params=p,timeout=70)
            if r.ok and 'image' in r.headers.get('content-type',''):
                open(o,'wb').write(r.content);return 1
        except Exception as e: pass
        time.sleep(1+k)
    print('FAIL',o);return 0
t=time.time()
with ThreadPoolExecutor(12) as ex: print(sum(ex.map(go,jobs)),len(jobs),time.time()-t)
