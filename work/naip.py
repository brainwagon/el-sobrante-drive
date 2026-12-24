import sys;sys.path.insert(0,'.')
from common import *
import rasterio,requests,time,os,numpy as np
from rasterio.vrt import WarpedVRT
from rasterio.windows import from_bounds
from concurrent.futures import ThreadPoolExecutor
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',GDAL_HTTP_MULTIPLEX='YES',GDAL_HTTP_MAX_RETRY='4')
tok=requests.get('https://planetarycomputer.microsoft.com/api/sas/v1/token/naip').json()['token']
its=requests.post('https://planetarycomputer.microsoft.com/api/stac/v1/search',json=dict(collections=['naip'],bbox=[-122.30,37.93,-122.21,38.0],limit=100,datetime='2022-01-01/2024-12-31')).json()['features']
yr=sys.argv[1]
its=[f for f in its if f['id'].endswith(yr)]
print([f['id'] for f in its])
n=int(HALF*2/0.6)
out=np.zeros((4,n,n),np.uint8)
t=time.time()
def go(f):
    with rasterio.open(f['assets']['image']['href']+'?'+tok) as d:
        b=d.bounds;l,r=max(b.left,X0),min(b.right,X1);bo,to=max(b.bottom,Y0),min(b.top,Y1)
        if l>=r or bo>=to: return
        c0,c1=int((l-X0)/.6)+1,int((r-X0)/.6)-1;r0,r1=int((Y1-to)/.6)+1,int((Y1-bo)/.6)-1
        w=from_bounds(X0+c0*.6,Y1-r1*.6,X0+c1*.6,Y1-r0*.6,d.transform)
        a=d.read(window=w,out_shape=(4,r1-r0,c1-c0),resampling=rasterio.enums.Resampling.bilinear)
        return f['id'],r0,r1,c0,c1,a
with ThreadPoolExecutor(6) as ex:
    for q in ex.map(go,its):
        if q:
            i,r0,r1,c0,c1,a=q;s=out[:,r0:r1,c0:c1];m=(a.max(0)>0)&(s.max(0)==0);s[:,m]=a[:,m];print(i,time.time()-t)
np.save('dl/img/naip%s.npy'%yr[:4],out);print((out.max(0)==0).mean())
