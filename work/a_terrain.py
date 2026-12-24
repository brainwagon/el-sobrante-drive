# merge DEM, canopy/building height raster
import sys;sys.path.insert(0,'.')
from common import *
import numpy as np,rasterio
from scipy import ndimage as ni
N=6912
D=np.zeros((N,N),np.float32)
for j in range(4):
    for i in range(4):
        a=rasterio.open(f'dl/dem/{j}_{i}.tif').read(1)
        D[j*1728:(j+1)*1728,i*1728:(i+1)*1728]=a[8:-8,8:-8]
bad=~np.isfinite(D)|(D<-20)|(D>900);print('bad',bad.mean(),D[~bad].min(),D[~bad].max())
if bad.any():
    idx=ni.distance_transform_edt(bad,return_distances=False,return_indices=True);D=D[tuple(idx)]
np.save('dem.npy',D)
M=np.load('dl/lidar/max.npy');n=np.load('dl/lidar/n.npy');mu=np.load('dl/lidar/multi.npy');S=np.load('dl/lidar/sum.npy')
C=np.where(M>-90,M-D,np.nan);print('cover',np.isfinite(C).mean(),'pts/m2',n.mean(),'median height diff',np.nanmedian(C),np.nanpercentile(C,[5,25,75,90,99]))
C=np.where(np.isfinite(C),C,0).astype(np.float32);np.clip(C,0,75,C)
np.save('chm.npy',C)
FM=np.where(n>0,S/np.maximum(n,1)-D,C).astype(np.float32);np.save('fmean.npy',FM)
np.save('multi.npy',(ni.uniform_filter(mu.astype(np.float32),3)/np.maximum(ni.uniform_filter(n.astype(np.float32),3),.01)).astype(np.float16))
