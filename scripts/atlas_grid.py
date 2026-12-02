"""Metric search grid for the city's canal polygons; WGS84 is the interchange format."""
import collections
import heapq
import json
import math
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'gis/godseye_cape_coral_canals.geojson'
# Local WGS84 radii of curvature at 26.63 degrees north.
LON0, LAT0 = -82.0, 26.63
PHI = math.radians(LAT0)
DEN = 1 - 0.00669437999014 * math.sin(PHI)**2
MX = math.radians(1) * 6378137 * math.cos(PHI) / math.sqrt(DEN)
MY = math.radians(1) * 6378137 * (1 - 0.00669437999014) / DEN**1.5


def metric(coords):
    return (np.asarray(coords) - [LON0, LAT0]) * [MX, MY]


def geographic(coords):
    return np.asarray(coords) / [MX, MY] + [LON0, LAT0]


class Grid:
    def __init__(self, step=6, features=None):
        self.step = step
        self.features = features if features is not None else json.loads(SOURCE.read_text())['features']
        self.parts = []
        self.empty = []
        self.props = {}
        bounds = []
        self.buckets = collections.defaultdict(list)
        for feat in self.features:
            a = feat['properties']
            oid = a['OBJECTID']
            self.props[oid] = a
            geom = feat['geometry']
            for polygon in geom['coordinates'] if geom['type']=='MultiPolygon' else [geom['coordinates']]:
                rings = [metric(r).astype(np.float32) for r in polygon if len(r)>=3]
                if not rings:
                    self.empty.append(oid)
                    continue
                lo, hi = rings[0].min(axis=0), rings[0].max(axis=0)
                idx = len(self.parts)
                self.parts.append((oid,rings))
                bounds.extend([lo,hi])
                for i in range(math.floor(lo[0]/200),math.floor(hi[0]/200)+1):
                    for j in range(math.floor(lo[1]/200),math.floor(hi[1]/200)+1):
                        self.buckets[i,j].append(idx)
        bounds = np.asarray(bounds)
        self.origin = np.array([bounds[:,0].min()-step*3,bounds[:,1].max()+step*3])
        self.scale = np.array([step,-step])
        size = np.ceil(np.ptp(bounds,axis=0)/step).astype(int)+8
        self.ids = np.zeros(tuple(size[::-1]),np.uint16)
        for oid,rings in self.parts:
            contours = [np.rint((r-self.origin)/self.scale).astype(np.int32) for r in rings]
            x,y,w,h = cv2.boundingRect(contours[0])
            mask = np.zeros((h,w),np.uint8)
            cv2.fillPoly(mask,contours,1,offset=(-x,-y))
            self.ids[y:y+h,x:x+w][mask!=0] = oid
        self.clearance = cv2.distanceTransform((self.ids!=0).astype(np.uint8),cv2.DIST_L2,5)
        self.n,self.components,self.stats,_=cv2.connectedComponentsWithStats((self.clearance>=1.9).astype(np.uint8),8)

    def exact(self, xy):
        x,y = map(float,xy)
        out=[]
        for idx in self.buckets[math.floor(x/200),math.floor(y/200)]:
            oid,rings=self.parts[idx]
            if cv2.pointPolygonTest(rings[0],(x,y),False)>=0 and all(cv2.pointPolygonTest(r,(x,y),False)<0 for r in rings[1:]):
                out.append(oid)
        return out

    def xy(self,node):
        y,x=node
        return self.origin+self.scale*[x,y]

    def node(self,lonlat):
        x,y=np.rint((metric(lonlat)-self.origin)/self.scale).astype(int)
        return int(y),int(x)

    def nearest(self,lonlat,radius=300,component=None):
        y,x=self.node(lonlat)
        r=math.ceil(radius/self.step)
        h,w=self.ids.shape
        y0,x0=max(0,y-r),max(0,x-r)
        labels=self.components[y0:min(y+r+1,h),x0:min(x+r+1,w)]
        wet=labels==component if component is not None else labels>0
        yy,xx=np.nonzero(wet)
        if not len(yy): return None
        yy+=y0
        xx+=x0
        i=np.argmin((yy-y)**2+(xx-x)**2-0.12*np.minimum(self.clearance[yy,xx],8))
        return int(yy[i]),int(xx[i])

    def path(self,start,end,refinements=0):
        if self.components[start]!=self.components[end]: raise ValueError('different wet components')
        ey,ex=end
        neighbors=[(dy,dx,math.hypot(dy,dx)) for dy in (-1,0,1) for dx in (-1,0,1) if dy or dx]
        queue=[(0,0,start)]
        parent={start:None}
        costs={start:0}
        while queue:
            _,cost,node=heapq.heappop(queue)
            if cost!=costs[node]: continue
            if node==end: break
            y,x=node
            for dy,dx,len_step in neighbors:
                nxt=y+dy,x+dx
                bank=self.clearance[nxt]
                if bank<1.9: continue
                new=cost+len_step*(1+1.25/float(bank)**2)
                if new>=costs.get(nxt,math.inf): continue
                costs[nxt]=new
                parent[nxt]=node
                heapq.heappush(queue,(new+math.hypot(nxt[0]-ey,nxt[1]-ex),new,nxt))
        if end not in parent: raise ValueError("no wet path after vector check")
        points=[]
        node=end
        while node is not None:
            points.append(self.xy(node))
            node=parent[node]
        points=np.asarray(points[::-1],np.float32)
        approx=cv2.approxPolyDP(points, self.step*.85, False)[:,0,:]
        # Simplified chords still have to stay inside original vector polygons.
        if any(not self.exact(pt) for pt in samples(approx,1.5)):
            approx=points
        dry=next((pt for pt in samples(approx,1.5) if not self.exact(pt)),None)
        if dry is not None:
            node=self.node(geographic(dry))
            if refinements<=0 or node in (start,end): raise ValueError('unverified wet chord')
            # Narrow shoreline holes can fall between cells. Exclude the offending
            # cell and solve against the original geometry again.
            old=self.clearance[node]
            self.clearance[node]=0
            try: return self.path(start,end,refinements-1)
            finally: self.clearance[node]=old
        return approx


def samples(line,step):
    for a,b in zip(line,line[1:]):
        n=max(1,math.ceil(np.linalg.norm(b-a)/step))
        for t in range(n):
            yield a+(b-a)*(t/n)
    yield line[-1]


if __name__=='__main__':
    g=Grid()
    print('parts',len(g.parts),'size',g.ids.shape,'components',g.n-1)
    for c in g.stats[1:,-1].argsort()[-16:][::-1]+1:
        ids,counts=np.unique(g.ids[g.components==c],return_counts=True)
        print(c,int(g.stats[c,-1]),[(g.props[int(ids[k])]['NAME'],int(ids[k])) for k in counts.argsort()[-5:][::-1]])
    for name,pt in [('Bimini',[-81.9642,26.5604]),('Cape Harbour',[-82.0083,26.545]),('Tarpon',[-81.998,26.538]),('Yacht',[-81.9514,26.542]),('Four Mile',[-81.916,26.612]),('Palaco',[-81.9347,26.5853]),('Spreader',[-82.037,26.58])]:
        n=g.nearest(pt,450)
        print(name,n,(int(g.components[n]),g.props[int(g.ids[n])]['NAME']) if n else None)
