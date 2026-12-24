import sys;sys.path.insert(0,'.')
from common import *
import requests,json,math
from concurrent.futures import ThreadPoolExecutor
E='https://s3-us-west-2.amazonaws.com/usgs-lidar-public/USGS_LPC_CA_NoCAL_Wildfires_B5b_2018/'
W=json.load(open('dl/lidar/ept.json'))['bounds'];w=W[3]-W[0]
t=Transformer.from_crs(26910,3857,always_xy=True)
c=[t.transform(x,y) for x in(X0,X1) for y in (Y0,Y1)]
bx0,bx1=min(p[0] for p in c),max(p[0] for p in c);by0,by1=min(p[1] for p in c),max(p[1] for p in c)
S=requests.Session()
S.mount('https://',requests.adapters.HTTPAdapter(pool_maxsize=40))
def hit(k):
    d,x,y,z=map(int,k.split('-'));s=w/2**d
    return W[0]+x*s<bx1 and W[0]+(x+1)*s>bx0 and W[1]+y*s<by1 and W[1]+(y+1)*s>by0
nodes={};todo=['0-0-0-0'];seen=set(todo)
with ThreadPoolExecutor(32) as ex:
  while todo:
    nx=[]
    for h in ex.map(lambda k:S.get(E+f'ept-hierarchy/{k}.json',timeout=40).json(),todo):
      for k,n in h.items():
        if not hit(k): continue
        if n==-1:
          if k not in seen: seen.add(k);nx.append(k)
        else: nodes[k]=n
    todo=nx
import collections
a=collections.Counter();b=collections.Counter()
for k,n in nodes.items(): a[int(k.split('-')[0])]+=n;b[int(k.split('-')[0])]+=1
for d in sorted(a): print(d,b[d],a[d]/1e6)
json.dump(nodes,open('dl/lidar/nodes.json','w'))
