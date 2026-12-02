"""Compile two open lines and the ramp-closed Bimini block from the R28 atlas."""
from pathlib import Path
import json
import math
import cv2
import numpy as np
from build_atlas_courses import (ATLAS, ROOT, Course, along, chain, coords, direction,
    geographic, metric, oid, p2, raw_parts, read, station, uniq)

from cup_sailing_line import sailing_line
from build_atlas_mixed import clipped_rings

DEST=ROOT/'cook/captures/r34/routes'
IDS=['four-mile-edge','yacht-club','bimini-block']
def by_id(path):
    return {f['properties']['id']:f for f in read(path)['features']}

def bank_style(description):
    name=(description or '').upper()
    if 'VACANT' in name:return 'open-platted-land'
    if 'RESIDENTIAL' in name or 'MULTI-FAMILY' in name or 'CONDOMINIUM' in name:return 'residential-waterfront'
    if 'PARK' in name:return 'municipal-park'
    if 'PRESERVE' in name:return 'tidal-preserve'
    return 'open-pass'

def survey(course,city):
    source=read(ATLAS/'cup-shores'/(course.key+'.geojson'))
    parcels=[]
    for f in source['features']:
        for poly in raw_parts(f):
            if not poly or not poly[0]:continue
            rings=[course.pt(r).astype(np.float32) for r in poly if len(r)>2]
            area=cv2.contourArea(rings[0])
            parcels.append((rings[0].min(0),rings[0].max(0),rings,area,f['properties']))
    rows=[]
    for begin in np.arange(0,course.length,35):
        end=min(course.length,begin+35);m=(begin+end)*.5
        p=course.stationPoint(m);v=direction(course.line,course.st,m)
        name=course.name
        for idx,rs in course.ringIndex.get(tuple(np.floor(p/360).astype(int)),[]):
            water=course.water[idx]['id'].split(':')
            if water[0]=='city' and cv2.pointPolygonTest(rs[0],tuple(p),False)>=0:
                name=city[int(water[1])]['properties']['NAME'].title();break
        uses=[]
        for side in [-1,1]:
            axis=side*np.array([v[1],-v[0]])
            # Sample the first dry bank across the real water polygon. For
            # broad river vistas we deliberately leave the opposite edge open.
            for step in range(2,151,2):
                if not course.wet(p+axis*step):break
            else:
                uses.append((None,'open-pass'));continue
            rec=None
            for setback in (4,9,15,22,32):
                at=p+axis*(step+setback)
                if course.wet(at):break
                candidates=[(area,prop) for lo,hi,rings,area,prop in parcels if (at>=lo).all() and (at<=hi).all() and cv2.pointPolygonTest(rings[0],tuple(at),False)>=0 and all(cv2.pointPolygonTest(h,tuple(at),False)<0 for h in rings[1:]) and prop['LANDUSEDES']]
                if candidates:
                    rec=min(candidates,key=lambda it:it[0])[1];break
            uses.append((rec and rec['OBJECTID'],bank_style(rec and rec['LANDUSEDES'])))
        rows.append(dict(fromM=round(begin,2),toM=round(end,2),water=name,left=uses[0],right=uses[1]))
        left,right=[v[1] for v in uses]
        if course.banks and (course.banks[-1]['left'],course.banks[-1]['right'],course.banks[-1]['name'])==(left,right,name):
            course.banks[-1]['toM']=round(end,1)
        else:course.run(begin,end,left,right,name)
    return rows

def bimini(course,loops,roads):
    cut=uniq(course.pt(coords(loops['bimini-block-cut'])))
    banks=[course.pt(q) for q in loops['mikado']['properties']['bank_to_bank_lonlat']]
    cut=sailing_line(course,cut,[(station(cut,chain(cut),p) for p in banks)])
    a,b=[station(course.line,course.st,p) for p in (cut[0],cut[-1])]
    assert b>a
    course.shortcuts=dict(line=[p2(v) for v in cut],forkM=round(a,2),rejoinM=round(b,2))
    for key,required,path in [('el-dorado',True,course.line),('mikado',False,cut)]:
        prop=loops[key]['properties']
        start,end=[metric(q) for q in prop['bank_to_bank_lonlat']]
        st=chain(path)
        if station(path,st,start-course.origin)>station(path,st,end-course.origin):start,end=end,start
        axis=(end-start)/np.linalg.norm(end-start);lip=start-axis*4;landing=end+axis*4
        route_m=station(path,st,lip-course.origin)
        if not required:route_m=a+(b-a)*route_m/st[-1]
        course.connector(key,geographic(lip),geographic(landing),19 if required else 15,required,'main' if required else 'shortcut',prop['street'].title(),at=route_m)
        for record in prop['road_crossings']:
            f=roads[record['object_id']];raw=coords(f)
            line=uniq(course.pt(raw[0] if f['geometry']['type']=='MultiLineString' else raw))
            stations=chain(line);pt=course.pt(record['lonlat']);cross=station(line,stations,pt)
            for d in np.arange(max(0,cross-60),min(stations[-1],cross+60),8):
                p=along(line,stations,d);q=along(line,stations,min(stations[-1],d+8))
                if np.linalg.norm(q-p)<.2:continue
                x,s=(p+q)/2;dx,ds=q-p
                course.structures.append(dict(kind='boulevard',name=prop['street'].title(),sourceId=oid(f),
                    x=round(x,2),s=round(s,2),heading=round(math.atan2(dx,ds),6),length=round(np.linalg.norm(q-p),2),width=3.4*record['lanes']))

def main(course_ids=IDS):
    city={oid(f):f for f in read(ROOT/'gis/godseye_cape_coral_canals.geojson')['features']}
    candidates=by_id(ATLAS/'alternatives.geojson');loops=by_id(ATLAS/'loops.geojson')
    DEST.mkdir(parents=True,exist_ok=True)
    for key in course_ids:
        circuit=key=='bimini-block';f=(loops if circuit else candidates)[key]
        title={'four-mile-edge':'Four Mile Cove Approach','yacht-club':'Anchorage to Flamingo','bimini-block':'Bimini–Malibu Street Circuit'}[key]
        c=Course(key,title,'circuit' if circuit else 'point',{'four-mile-edge':'East Spreader','yacht-club':'Yacht Club district','bimini-block':'Bimini Basin'}[key],coords(f),2 if circuit else 1)
        c.finish=f['properties'].get('raceFinish')
        for feat in city.values():c.addWater(feat,'city',feat['properties']['WATER_TYPE'] or 'SALT',220)
        hydro=read(ATLAS/'cup-shores'/(key+'-hydro.geojson'))
        for water in hydro['features']:
            if water['properties'].get('WATERTYPE') in ('TIDAL','SALT','SALTWATER','BRACKISH'):
                c.addWater(water,'lee','SALT',240)
        if circuit:
            county=read(ROOT/'cook/captures/r28/loops/lee-hydro.geojson')['features']
            used={n for line in [f,loops['bimini-block-cut']] for n in line['properties']['source_ids']}
            for feat in county:
                if 'lee:'+str(oid(feat)) in used:c.addWater(feat,'lee','SALT',260)
        if circuit:
            # Two independent USGS surface areas document the open mouth at
            # the county tile seam. Use only the local 16 x 20 m intersection.
            seam=read(ATLAS/'cup-shores/bimini-river-seam.geojson')
            lo=np.array([973.,562.]);hi=np.array([989.,582.])
            for patch in seam['features']:
                local=c.pt(coords(patch)[0])
                for ring in clipped_rings(local,lo,hi):
                    wgs=geographic(ring+c.origin).round(8).tolist()
                    part=dict(type='Feature',properties=patch['properties'],geometry=dict(type='Polygon',coordinates=[[*wgs,wgs[0]]]))
                    c.addWater(part,'usgs','SALT',80)
        exclusions=[]
        if circuit:
            jump=loops['el-dorado']['properties']['bank_to_bank_lonlat']
            exclusions.append([station(c.line,c.st,c.pt(q)) for q in jump])
        c.line=sailing_line(c,c.line,exclusions);c.st=chain(c.line);c.length=c.st[-1]
        if circuit:
            roads={oid(f):f for f in read(ROOT/'cook/captures/r28/loops/lee-roads.geojson')['features']}
            bimini(c,loops,roads)
        report=survey(c,city)
        c.write()
        (DEST/(key+'-banks.json')).write_text(json.dumps(report,separators=(',',':'))+'\n')
if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--course',choices=IDS,action='append',help='Compile a selected race (repeatable).')
    args=parser.parse_args()
    main(list(dict.fromkeys(args.course)) if args.course else IDS)
