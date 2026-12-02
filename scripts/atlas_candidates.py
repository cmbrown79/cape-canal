"""Build open-water alternatives on connected city polygons before authoring any race."""
import json
import math
import numpy as np
from atlas_grid import Grid, ROOT, samples, geographic, metric

OUT=ROOT/'data/atlas'
STARTS=[
    ('harbour-spreader','Cape Harbour to the South Spreader',(-82.00842,26.54551),(-82.036,26.58)),
    ('harbour-basin','Harbour to Round Table Lake',(-82.00842,26.54551),(-82.01288,26.54703)),
    ('bimini-bay','Bimini Basin to Bay Shore',(-81.96444,26.56024),(-81.97353,26.54692)),
    ('rubican-riverhead','Rubican to Riverhead',(-81.96130,26.56853),(-81.94708,26.59799)),
    ('palaco-grande','Palaco Grande to Las Palmas',(-81.94130,26.58488),(-81.92985,26.58472)),
    ('shamrock-chain','Shamrock to Killarney',(-81.95431,26.64911),(-81.94226,26.65046)),
    ('north-spreader','Laguna to Meadowview',(-82.06235,26.70153),(-82.05994,26.72184)),
]


def feature(key,title,line,mode):
    return dict(type='Feature',properties=dict(id=key,name=title,mode=mode),geometry=dict(type='LineString',coordinates=np.round(geographic(line),7).tolist()))


def circuit(g,oid,key,title):
    yy,xx=np.nonzero(g.ids==oid)
    import cv2
    xlo,xhi,ylo,yhi=min(xx),max(xx),min(yy),max(yy)
    local=np.pad((g.ids[ylo:yhi+1,xlo:xhi+1]==oid).astype(np.uint8),1)
    local_dist=cv2.distanceTransform(local,cv2.DIST_L2,5)
    clearance=local_dist[yy-ylo+1,xx-xlo+1]
    idx=np.argmax(clearance)
    centre=g.xy((yy[idx],xx[idx]))
    radius=(clearance[idx]-1)*g.step
    # Find the longest closed stadium-shaped line that stays inside the named basin.
    best=None
    t=np.linspace(0,math.tau,65)
    for ang in np.arange(0,math.pi,math.pi/12):
        rotate=np.array([[math.cos(ang),math.sin(ang)],[-math.sin(ang),math.cos(ang)]])
        for stretch in (2.2,1.8,1.5,1.2,1):
            path=centre+np.stack([np.cos(t)*radius*.8*stretch,np.sin(t)*radius*.65],axis=1)@rotate
            if best is not None and stretch<=best[0]: continue
            if all(oid in g.exact(pt) for pt in samples(path,2)):
                best=stretch,path
    return feature(key,title,best[1],'basin circuit')


def main():
    g=Grid()
    routes=[]
    for key,title,start,end in STARTS:
        try:
            a=g.nearest(start)
            b=g.nearest(end,900,component=g.components[a])
            if b is None: raise ValueError("endpoint has no same-component water within search radius")
            line=g.path(a,b)
            routes.append(feature(key,title,line,'point-to-point'))
            print(key,round(np.linalg.norm(np.diff(line,axis=0),axis=1).sum()),flush=True)
        except ValueError as error:
            print(key,error,flush=True)
    for oid,key,title in [(1926,'bimini-basin','Bimini Basin marks'),(2533,'shamrock-basin','Shamrock Lake marks'),(1988,'castle-basin','Castle Basin marks')]:
        routes.append(circuit(g,oid,key,title))
    for key,title,start,end in [
        ('yacht-club','Yacht Club · Anchorage to Flamingo',(-81.951482,26.543456),(-81.949553,26.541452)),
        ('four-mile-edge','Four Mile Cove · east spreader approach',(-81.93665,26.61683),(-81.928826,26.609685)),
        ('gold-coast','Gold Coast · Everest Canal',(-81.931,26.60745),(-81.923102,26.60741)),
        ('tarpon-approach','Cape Harbour toward Tarpon Point',(-82.00842,26.54551),(-82.00330,26.540911))]:
        try:
            a=g.nearest(start)
            b=g.nearest(end,550,component=g.components[a])
            if b is None: raise ValueError('unconnected end')
            line=g.path(a,b)
            routes.append(feature(key,title,line,'point-to-point'))
            print(key,round(np.linalg.norm(np.diff(line,axis=0),axis=1).sum()),flush=True)
        except ValueError as error: print(key,error,flush=True)
    (OUT/'alternatives.geojson').write_text(json.dumps(dict(type='FeatureCollection',features=routes),separators=(',',':'))+'\n')
    from collections import Counter
    census=dict(records=len(g.features),uniqueIds=len(g.props),nonemptyParts=len(g.parts),emptyGeometry=g.empty,
        waterTypes=dict(Counter(f['properties']['WATER_TYPE'] or 'UNCLASSIFIED' for f in g.features)),
        basins=dict(Counter(f['properties']['Basin'] or 'UNCLASSIFIED' for f in g.features)),
        gridMeters=g.step,screeningComponents=g.n-1)
    (OUT/'census.json').write_text(json.dumps(census,indent=2)+'\n')

if __name__=='__main__': main()
