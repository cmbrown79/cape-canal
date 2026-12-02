"""Compile three point races from the accepted R28 alternatives and registered bank land use."""
import json
import math
import gzip
from collections import defaultdict
from tempfile import NamedTemporaryFile
from pathlib import Path

import cv2
import numpy as np
from build_atlas_courses import ATLAS, ROOT, Course, coords, direction, geographic, metric, p2, raw_parts, read, station

OUT = ROOT/'cook/captures/r34/routes'
IDS = ('shamrock-chain','north-spreader','tarpon-approach')
ALTS = {f['properties']['id']:f for f in read(ATLAS/'alternatives.geojson')['features']}
def write(name,data):
    (OUT/name).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')

def make(id,city):
    f=ALTS[id]
    path=coords(f)
    origin=None
    if id=='tarpon-approach':
        # The R28 desk grid clipped an occupied finger. Share the proven
        # harbour grid and fairway to the last common WGS84 control.
        fairway=coords(read(ATLAS/'harbour-fairway.geojson'))
        pivot=next(i for i,p in enumerate(path) if p in fairway)
        path=fairway[:fairway.index(path[pivot])+1]+path[pivot+1:]
        harbour=read(ROOT/'data/rides/harbour.json')
        origin=np.rint(metric(harbour['atlas']['originWGS84'])/100)*100
    basin={'shamrock-chain':'Shamrock Lake · Killarney Lake','north-spreader':'North Spreader Waterway','tarpon-approach':'Cape Harbour · Tarpon Point approach'}[id]
    c=Course(id,f['properties']['name'],'point',basin,path,origin=origin)
    for water in city:c.addWater(water,'city',water['properties']['WATER_TYPE'] or 'SALT',560)
    if id=='shamrock-chain':c.fresh=c.length+1
    if id=='tarpon-approach':
        a=harbour['atlas']
        assert np.max(np.abs(c.pt(a['originWGS84'])))<.01
        c.structures=[s for s in a['structures'] if s['kind'] in ('berth','marinaBuilding')]
        for st in c.structures:
            if st['kind']!='berth':continue
            ring=np.float32(st['outline'])
            c.blockedRings.append(ring)
            for idx,rings in c.ringIndex.get((math.floor(st['x']/360),math.floor(st['s']/360)),[]):
                if cv2.pointPolygonTest(rings[0],(st['x'],st['s']),False)>=0:
                    rings.append(ring);c.water[idx]['rings'].append(st['outline'])
    return c

def probes(c):
    records=[]
    for value in np.r_[np.arange(15,c.length-20,38),c.length-8]:
        center=c.stationPoint(value);t=direction(c.line,c.st,value,8)
        for side,sign in [('left',-1),('right',1)]:
            n=np.array([t[1],-t[0]])*sign
            ds=next((d for d in np.arange(2,420,2) if all(not c.wet(center+n*(d+k)) for k in [0,3,6])),None)
            if ds is None:continue
            mouth=center+n*ds
            for depth in (14,32):
                target=mouth+n*depth
                if c.wet(target):continue
                records.append(dict(m=round(float(value),1),side=side,inlandM=depth,
                    shoreOffsetM=int(ds),wgs=geographic(c.origin+target).round(7).tolist()))
    return records

def prepare():
    city=read(ROOT/'gis/godseye_cape_coral_canals.geojson')['features']
    for id in IDS:
        c=make(id,city);write(id+'-probes.json',probes(c))

def land_use(samples):
    for sample in sorted(samples,key=lambda r:r['inlandM']):
        matches=sample.get('land',[])
        if any(p.get('MANAME') for p in matches):return 'tidal-preserve',False
        for p in matches:
            use=p.get('LANDUSEDES') or ''
            if not use:continue
            dock=p.get('BOATDOCK')=='Y'
            if 'VACANT' in use:return 'open-platted-land',False
            if use.startswith('SINGLE FAMILY'):return 'residential-waterfront',dock
            if 'WETLAND' in use:return 'tidal-preserve',False
            if use=='MARINA':return 'marina promenade',dock
            return 'surveyed-developed',False
    return 'unsurveyed-bank',False

def bank_runs(c,city):
    rows=read(OUT/(c.key+'-banks.json'))['probes']
    groups=defaultdict(lambda:defaultdict(list))
    for p in rows:groups[p['m']][p['side']].append(p)
    stations=sorted(groups)
    for i,m in enumerate(stations):
        a=0 if i==0 else (stations[i-1]+m)/2
        b=c.length if i==len(stations)-1 else (stations[i+1]+m)/2
        p=c.stationPoint(m);name=c.name
        for idx,rings in c.ringIndex.get(tuple(np.floor(p/360).astype(int)),[]):
            if cv2.pointPolygonTest(rings[0],tuple(p),False)>=0:
                name=city[int(c.water[idx]['id'].split(':')[1])]['properties']['NAME'].title()
                break
        left,ld=land_use(groups[m]['left']);right,rd=land_use(groups[m]['right'])
        flags=[ld,rd]
        if c.banks and (left,right,name,flags)==tuple(c.banks[-1][k] for k in ('left','right','name','dock')):
            c.banks[-1]['toM']=round(float(b),1)
        else:
            c.run(a,b,left,right,name);c.banks[-1]['dock']=flags

def homes(c):
    with gzip.open(OUT/(c.key+'-footprints.geojson.gz'),'rt') as data:
        features=json.load(data)['features']
    registered=[]
    harbour_roofs=[np.float32(s['outline']) for s in c.structures if s['kind']=='marinaBuilding']
    for f in sorted(features,key=lambda f:f['properties']['OBJECTID']):
        if f['properties']['BasemapClass']!='Residential':continue
        for poly in raw_parts(f):
            outline=np.float32(c.pt(poly[0]))
            box=cv2.boxPoints(cv2.minAreaRect(outline)).astype(float)
            center=np.mean(box,axis=0);m=station(c.line,c.st,center)
            if np.linalg.norm(center-c.stationPoint(m))>340:continue
            if any(cv2.pointPolygonTest(r,tuple(center),True)>-3 for r in harbour_roofs):continue
            u,v=box[1]-box[0],box[2]-box[1]
            if np.linalg.norm(u)>np.linalg.norm(v):u,v=v,u
            w,d=np.linalg.norm(u),np.linalg.norm(v)
            # Keep ordinary house-sized envelopes. Omit sheds, condos, very
            # elongated enclosures, overlapping water and ambiguous large roofs.
            if not (7<=w<=27 and d<=39 and d/w<3.2):continue
            if cv2.contourArea(outline)<.54*w*d or any(c.wet(pt) for pt in [center,*box]):continue
            oid=f['properties']['OBJECTID']
            registered.append(dict(oid=oid,x=round(center[0],2),s=round(center[1],2),
                w=round(w,2),d=round(d,2),heading=round(math.atan2(v[0],v[1]),5),variant=oid%4))
    return registered

# These two separately digitized boundaries run *across* a connected reach.
# Both registered ortho crops and the county road intersection check are in R34.
# Dissolve the internal seam on a 10 cm grid. Erode outside by two cells so
# the patch cannot move a real facing bank outwards.
JOINS={'shamrock-chain':(1489,(2216,2452)),'north-spreader':(515,(2226,2747))}
def dissolved_seam(c,city):
    m,ids=JOINS[c.key];cell=.10
    center=c.stationPoint(m);lo=center-55
    wet=np.zeros((1101,1101),np.uint8)
    for oid in ids:
        for part in raw_parts(city[oid]):
            if not part or not part[0]:continue
            rings=[np.rint((c.pt(r)-lo)/cell).astype(np.int32) for r in part if len(r)>2]
            area=np.zeros_like(wet)
            cv2.fillPoly(area,rings,1)
            wet|=area
    inside=cv2.erode(wet,np.ones((5,5),np.uint8),borderType=cv2.BORDER_CONSTANT,borderValue=0)
    contours,tree=cv2.findContours(inside,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_SIMPLE)
    chosen=next(i for i,r in enumerate(contours) if tree[0,i,3]<0 and cv2.pointPolygonTest(r,(550.,550.),False)>=0)
    rings=[]
    for i,r in enumerate(contours):
        if i!=chosen and tree[0,i,3]!=chosen:continue
        points=cv2.approxPolyDP(r,1.,True)[:,0,:]*cell+lo
        if len(points)>=3:rings.append((i,[p2(p) for p in points]))
    rings.sort(key=lambda ir:ir[0]!=chosen)
    return dict(id='city-union:'+','.join(map(str,ids)),type=city[ids[0]]['properties']['WATER_TYPE'],
                rings=[ring for _,ring in rings])

def build():
    city=read(ROOT/'gis/godseye_cape_coral_canals.geojson')['features']
    city_by_id={f['properties']['OBJECTID']:f for f in city}
    for id in IDS:
        c=make(id,city)
        bank_runs(c,city_by_id)
        course=c.compile()
        if id in JOINS:course['atlas']['water'].append(dissolved_seam(c,city_by_id))
        course['atlas']['shoreHomes']=homes(c)
        if id=='tarpon-approach':course['atlas']['groundCourse']='harbour'
        target=ROOT/'data/rides'/(id+'.json')
        with NamedTemporaryFile('w',dir=target.parent,prefix='.'+id+'-',delete=False) as tmp:
            json.dump(course,tmp,separators=(',',':'),allow_nan=False);tmp.write('\n')
        Path(tmp.name).replace(target)
        print(id,round(c.length,2),len(c.gates),'gates',len(course['atlas']['shoreHomes']),'roofs',flush=True)

if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--probes',action='store_true',help='write the coordinates used by the parcel survey')
    if parser.parse_args().probes:
        prepare()
    else:
        build()
