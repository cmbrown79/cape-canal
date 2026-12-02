"""Split chart legs at source ring intersections to catch even sub-grid dry seams."""
import json
import math
import numpy as np
from atlas_grid import Grid, ROOT, metric

def gaps(grid, a, b):
    direction=b-a
    length=np.linalg.norm(direction)
    if length<1.e-6:return []
    cuts=[0.,1.]
    parts=set()
    for t in np.linspace(0,1, math.ceil(length/95)+1):
        x,y=np.floor((a+t*direction)/200).astype(int)
        for i in (x-1,x,x+1):
            for j in (y-1,y,y+1):
                parts.update(grid.buckets.get((i,j),()))
    for part in parts:
        for ring in grid.parts[part][1]:
            start=ring[:-1].astype(float)
            edge=ring[1:]-start
            dx,dy=direction
            det=dx*edge[:,1]-dy*edge[:,0]
            good=np.abs(det)>1.e-8
            delta=start[good]-a
            e=edge[good]
            t=(delta[:,0]*e[:,1]-delta[:,1]*e[:,0])/det[good]
            u=(delta[:,0]*dy-delta[:,1]*dx)/det[good]
            cuts.extend(t[(t>0)&(t<1)&(u>=0)&(u<=1)])
    cuts=sorted(set(cuts))
    return [(lo*length,hi*length) for lo,hi in zip(cuts,cuts[1:])
            if (hi-lo)*length>.002 and not grid.exact(a+direction*((lo+hi)/2))]

def main():
    grid=Grid()
    fs=json.loads((ROOT/'data/atlas/alternatives.geojson').read_text())['features']
    results={}
    for f in fs:
        line=metric(f['geometry']['coordinates'])
        spans=[]
        along=0
        for a,b in zip(line,line[1:]):
            spans.extend([[round(float(along+lo),3),round(float(along+hi),3)] for lo,hi in gaps(grid,a,b)])
            along+=np.linalg.norm(b-a)
        results[f['properties']['id']]=dict(legs=len(line)-1,dryIntervalsMeters=spans)
    (ROOT/'cook/captures/r28/wet-verification.json').write_text(json.dumps(results,indent=2)+'\n')
    print({k:v['dryIntervalsMeters'] for k,v in results.items()})
if __name__=='__main__':main()
