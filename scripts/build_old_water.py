"""Build three King finals offline from the Lee County tidal polygons saved with R33."""
import argparse
import gzip
import hashlib
import heapq
import json
import math
from pathlib import Path

import cv2
import numpy as np
from atlas_grid import ROOT, metric, geographic
from build_atlas_courses import Course, along, chain, direction, p2, uniq

EVIDENCE = ROOT / 'cook/captures/r33/old-water'
ATLAS = ROOT / 'data/atlas/old-water'
CENTER = metric([-81.865, 26.422])
NW = CENTER + [-3000, 2800]
STEP = 1
SIZE = (5001, 5801)
# Survey grid bookmarks in 4 m map pixels. North is up. The pathfinder may only
# join them through measured tidal water with clearance on both sides.
FINALS = [
    ('kings-approach', 'Mound Key Approach', 'sunset',
     [(471,1064),(495,1020),(511,976),(546,920),(570,880),(593,854),(621,837),
      (642,815),(646,800),(669,786),(686,776),(704,773)], ['Southwest keys','Root passage','Closed south gate']),
    ('kings-tide', "The King’s Tide", 'dawn',
     [(1417,302),(1398,273),(1395,248),(1374,240),(1321,273),(1282,334),(1230,389),(1199,395),
      (1176,365),(1194,325),(1191,296),(1175,291),(1141,323),(1111,333),(1071,325),
      (1042,312),(1031,344),(1035,403),(1013,414),(979,432),(951,443),(932,451),(909,453),
      (892,439),(871,423),(846,429),(832,449),(831,471),(844,511),(842,524),(826,549),(813,565),(799,583),(790,595)], ['Lower Estero bends','Tidal mouths','Closed north gate']),
    ('kings-watercourt','Mound Key Watercourts','night',
     [(560,264),(569,304),(570,335),(582,347),(600,356),(617,369),(622,379),
      (607,394),(597,412),(599,437),(612,454),(632,465),(632,482),(610,514),(591,567),(598,592),
      (621,593),(649,610),(670,638),(681,651),(693,654)], ['Northwest keys','Moonlit approach','Inner watercourt']),
]
# This extension is game fiction inside the island. The county map stops at the inlet.
COURT = [(693,654),(700,654),(708,655),(714,659),(718,665),(722,674),(729,679),
         (737,681),(745,678),(750,673),(751,666),(747,659),(740,654)]


def write(path, obj):
    path.write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n')


def xy(point):
    return NW + np.array(point)*[4,-4]


def pixels(points):
    return np.rint((points-NW)/[STEP,-STEP]).astype(np.int32)


def source_water():
    src = EVIDENCE/'lee-hydro.geojson'
    shapes = json.loads(src.read_bytes())['features']
    mask = np.zeros(SIZE,np.uint8)
    ids = []
    for f in shapes:
        prop=f['properties']
        if (prop['TYPE'],prop['WATERTYPE'])!=('WATER','TIDAL'):
            continue
        g=f['geometry']
        for part in (g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]):
            rings=[pixels(metric(r)) for r in part]
            x,y,w,h=cv2.boundingRect(rings[0])
            x0,y0=max(0,x),max(0,y)
            x1,y1=min(x+w,SIZE[1]),min(y+h,SIZE[0])
            if x1<=x0 or y1<=y0: continue
            patch=np.zeros((y1-y0,x1-x0),np.uint8)
            cv2.fillPoly(patch,rings,255,offset=(-x0,-y0))
            mask[y0:y1,x0:x1]|=patch
            if patch.any():ids.append(prop['OBJECTID'])
    return mask,sorted(set(ids)),hashlib.sha256(src.read_bytes()).hexdigest()


def route_between(a,b,clear):
    moves=[(i,j,math.hypot(i,j)) for i in (-1,0,1) for j in (-1,0,1) if i or j]
    q=[(0.,0.,a)];cost={a:0};prev={}
    while q:
        _,g,p=heapq.heappop(q)
        if p==b:
            path=[p]
            while p!=a:
                p=prev[p];path.append(p)
            return path[::-1]
        if cost[p]!=g:continue
        for dx,dy,l in moves:
            x,y=p[0]+dx,p[1]+dy
            if not (0<=x<clear.shape[1] and 0<=y<clear.shape[0]):continue
            width=float(clear[y,x])
            if width<7.4:continue
            v=(x,y);n=g+l*(1+3.5/(width-2.8))
            if n<cost.get(v,math.inf):
                cost[v]=n;prev[v]=p
                heapq.heappush(q,(n+math.dist(v,b),n,v))
    raise ValueError(f'No wet connection {a} to {b}')


def smooth(line,n=2):
    line=np.asarray(line)
    for _ in range(n):
        a,b=line[:-1],line[1:]
        line=np.vstack([line[:1],np.stack([.75*a+.25*b,.25*a+.75*b],axis=1).reshape(-1,2),line[-1:]])
    return uniq(line)


def survey_line(anchors, clear):
    def snap(a):
        x,y=a
        pts=[(xx,yy) for yy in range(y-15,y+16) for xx in range(x-15,x+16)
             if 0<=xx<clear.shape[1] and 0<=yy<clear.shape[0] and clear[yy,xx]>=9]
        if not pts:raise ValueError(f'No safe grid near {a}')
        return min(pts,key=lambda v:math.dist(a,v))
    anchors=list(map(snap,anchors))
    path=[anchors[0]]
    for a,b in zip(anchors,anchors[1:]):
        path.extend(route_between(a,b,clear)[1:])
    line=cv2.approxPolyDP(np.asarray(path,np.float32),1,False)[:,0,:]
    return smooth(xy(line))


def add_surface(c,mask):
    # Crop well beyond the streamed ring. Surveyed islands remain holes even
    # where a clipped estuary exterior surrounds several islands.
    bounds=pixels(c.line+c.origin)
    lo=np.maximum(bounds.min(axis=0)-820,0);hi=np.minimum(bounds.max(axis=0)+821,np.array(SIZE[::-1]))
    crop=mask[lo[1]:hi[1],lo[0]:hi[0]]
    contours,h=cv2.findContours(crop,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_SIMPLE)
    def ring(i):
        v=cv2.approxPolyDP(contours[i],1.0,True)[:,0,:]+lo
        return geographic(NW+v*[1,-1]).tolist()
    for i,(_,_,child,parent) in enumerate(h[0]):
        if parent!=-1 or cv2.contourArea(contours[i])<5:continue
        rings=[ring(i)]
        while child!=-1:
            if cv2.contourArea(contours[child])>=5:rings.append(ring(child))
            child=h[0][child][0]
        c.addWater(dict(properties={'OBJECTID':i},geometry={'type':'Polygon','coordinates':rings}),'estero-tidal-clip','SALT',2000)


def add_surveyed_passage(course, data, filename):
    survey = json.loads((ATLAS / filename).read_bytes())
    cut = survey['shortcut']
    branch = np.asarray(cut['line'])
    stations = chain(branch)
    if data['atlas']['originWGS84'] != survey['originWGS84']:
        raise ValueError(f'{filename}: survey origin differs from the course origin')
    for endpoint, station in ((branch[0], cut['forkM']), (branch[-1], cut['rejoinM'])):
        if np.linalg.norm(endpoint - course.stationPoint(station)) > 0.1:
            raise ValueError(f'{filename}: passage endpoint misses main station {station}')
    if not all(course.wet(along(branch, stations, m)) for m in np.arange(0, stations[-1], 0.25)):
        raise ValueError(f'{filename}: passage leaves compiled tidal water')
    last = cut['forkM']
    for control in cut['checks']:
        m = control['routeM']
        if not last < m < cut['rejoinM'] or control['width'] <= 1.44:
            raise ValueError(f'{filename}: invalid passage control at {m}')
        d = stations[-1] * (m - cut['forkM']) / (cut['rejoinM'] - cut['forkM'])
        if np.linalg.norm(along(branch, stations, d) - [control['x'], control['s']]) > 0.1:
            raise ValueError(f'{filename}: control is off the surveyed line at {m}')
        last = m
    data['atlas']['shortcut'] = cut
    if 'tideZone' in survey:
        data['oldWater']['tideZones'].append(survey['tideZone'])


def add_closed_arrival(data):
    """Keep the timing markers and stationary timber on their individual footprints."""
    if data['oldWater']['entry'] == 'inside':
        return
    gate = data['circuit']['gates'][-1]
    nx, ns = gate['nx'], gate['ns']

    def point(along, across):
        return [gate['x'] + along * nx + across * ns,
                gate['s'] + along * ns - across * nx]

    def member(a, b, width, top):
        x, s = point(*a)
        xx, ss = point(*b)
        return dict(x=(x+xx)/2, s=(s+ss)/2, yaw=math.atan2(xx-x, ss-s),
                    width=width, length=math.hypot(xx-x, ss-s), topY=top)

    def shaft(along, across, bottom_r, top_r, bottom, top, lean, sides):
        # Horizontal section of the visible tapered shaft at hull height.
        f = (.4-bottom)/(top-bottom)
        radius = bottom_r + (top_r-bottom_r)*f
        across += lean*f
        ring = [(along+radius*math.cos(i*math.tau/sides),
                 across-radius*math.sin(i*math.tau/sides)) for i in range(sides)]
        return [member(a, ring[(i+1) % sides], .004, top) for i, a in enumerate(ring)]

    def assembly(name, along, across, width, length, top, parts):
        x, s = point(along, across)
        return dict(id=name, kind='arrival-timber', fixtureId=name, x=x, s=s,
                    yaw=math.atan2(nx, ns), width=width, length=length, topY=top, parts=parts)

    panels = []
    for side in (-1, 1):
        panels.append(member((15, side*.28), (15, side*10.8), .21, 2.58))
        for i in range(9):
            f = i/8
            x = side*(.28+(10.8-.28)*f)
            top = 2.65+f*.55+.23*math.cos(i*.91)
            panels.extend(shaft(15, x, .14, .095, -.5, top, .07, 5))
        for x in (10.8, 13.2):
            panels.extend(shaft(15, side*x, .28, .21, -.6, 4.3, side*.16, 6))

    solids = data.setdefault('circuitSolids', [])
    solids.append(assembly('arrival-timber', 15, 0, 27.3, .57, 4.3, panels))
    # Tide's accepted timing-station pair clears the swept 3.2 x 1.44 m ski
    # across the entire scoreable span. Approach keeps the lamps at its arches.
    timed = data['id'] == 'kings-tide'
    station = 0 if timed else 15
    offset = gate['width']/2 + 1.57 if timed else 12
    if timed:
        data['oldWater']['arrivalBeacons'] = [point(station, side*offset) for side in (-1, 1)]
    for i, side in enumerate((-1, 1)):
        across = side*offset
        solids.append(assembly(f'arrival-beacon-{i}', station, across, .4, .4, 2.65,
                               shaft(station, across, .20, .16, -.6, 2.35, 0, 5)))




def add_court_boat(data):
    """Fictional berth behind the south finish. Model and collision share this fitting."""
    gate = data['circuit']['gates'][-1]
    x = gate['x'] + 30 * gate['nx'] - 27.5 * gate['ns']
    s = gate['s'] + 30 * gate['ns'] + 27.5 * gate['nx']
    heading = math.radians(63)
    sn, cs = math.sin(heading), math.cos(heading)
    sections = [
        [-5.8,.035,.82,.57], [-5.04,.25,.64,.02], [-3.65,.48,.46,-.24],
        [-1.9,.55,.39,-.34], [1.6,.55,.40,-.34], [3.8,.43,.47,-.22],
        [5,.23,.59,0], [5.64,.055,.67,.32],
    ]
    boat = dict(x=x, s=s, heading=heading, sections=sections, centers=[-1.06,1.06],
                beams=[-1.65,0,1.65], boardCount=11, boardPitch=.264, boardWidth=.253,
                boardLength=3.83, beamHalfSpan=1.67)
    data['oldWater']['courtBoat'] = boat

    def solid(a, b, width, top):
        ax, az = a
        bx, bz = b
        dx, dz = bx-ax, bz-az
        ux, uz = (ax+bx)/2, (az+bz)/2
        data['circuitSolids'].append(dict(id='court-boat', kind='moored-canoe',
            x=x+ux*cs-uz*sn, s=s-ux*sn-uz*cs, yaw=math.atan2(dx*cs-dz*sn, -dx*sn-dz*cs),
            width=width, length=math.hypot(dx,dz), topY=top))

    # Sweep thin rectangles along the gunwales. Each outer edge follows the
    # actual taper. All members share a contact ID for damage hysteresis.
    for center in boat['centers']:
        for (az, aw, ah, _), (bz, bw, bh, _) in zip(sections,sections[1:]):
            for side in (-1,1):
                dx, dz = side*(bw-aw), bz-az
                thick = min(.07,.18*min(aw,bw))
                inset = .5*thick*side/math.hypot(dx,dz)
                solid((center+side*aw-dz*inset, az+dx*inset),
                      (center+side*bw-dz*inset, bz+dx*inset), thick, max(ah,bh)+.012)
        for i, inset in [(0,.005),(-1,-.005)]:
            z, w, rim, _ = sections[i]
            solid((center-w,z+inset),(center+w,z+inset),.01,rim+.012)
    half = boat['boardLength']/2
    width = (boat['boardCount']-1)*boat['boardPitch'] + boat['boardWidth']
    solid((0,-half),(0,half),width,.636)
    for z in boat['beams']:
        solid((-boat['beamHalfSpan'],z),(boat['beamHalfSpan'],z),.198,.565)


def main(output_root=None, southern_point=True):
    output = ROOT if output_root is None else Path(output_root)
    rides = output / 'data/rides'
    atlas_output = output / 'data/atlas/old-water'
    evidence_output = output / 'cook/captures/r33/old-water'
    for directory in (rides, atlas_output, evidence_output):
        directory.mkdir(parents=True, exist_ok=True)
    passages = {'kings-approach': 'outer-islet.json'}
    if southern_point:
        passages['kings-tide'] = 'southern-point.json'
    wet,ids,digest=source_water()
    distance=cv2.distanceTransform(wet,cv2.DIST_L2,5)
    overview=cv2.cvtColor(cv2.resize(wet,None,fx=.25,fy=.25,interpolation=cv2.INTER_NEAREST),cv2.COLOR_GRAY2BGR)
    overview[overview[:,:,0]==0]=[53,84,58];overview[overview[:,:,0]==255]=[141,103,60]
    lines=[];audit=[]
    for idx,(key,name,light,anchors,reaches) in enumerate(FINALS):
        line=survey_line(anchors,distance[::4,::4])
        natural_length=chain(line)[-1];mask=wet;courts=[]
        if key=='kings-watercourt':
            court=smooth(np.vstack([line[-1],xy(COURT[1:])]))
            mask=wet.copy()
            # Fictional excavated entry and inner basin, separated by a spit.
            # No other final receives this mask.
            cv2.polylines(mask,[pixels(court)],False,255,28,cv2.LINE_8)
            for court_name,mark,axes in [('Receiving court',(717,665),(42,31)),('Inner court',(740,668),(49,38))]:
                center=xy(mark)
                cv2.ellipse(mask,tuple(pixels(center)),axes,-24,0,360,255,-1)
                courts.append((court_name,center,axes))
            line=uniq(np.vstack([line,court[1:]]))
        c=Course(key,name,'point','Mound Key · Estero Bay',geographic(line))
        add_surface(c,mask)
        for j,title in enumerate(reaches):
            c.run(c.length*j/3,c.length*(j+1)/3,'Mangrove islands','Mangrove islands',title)
        data=c.compile()
        # Gates define game lines in the bay, independent of the physical land mask.
        gates=data['circuit']['gates']
        for g in gates:g['width']=min(g['width'],22 if idx==0 else 19)
        gates[-1]['name']=reaches[-1]
        data['raceDressing']['objects']=[]
        data['oldWater']=dict(light=light,entry='inside' if idx==2 else 'outside',
            tideZones=[dict(startM=round(c.length*f,1),endM=round(c.length*f+min(c.length*.055,85),1),
                            openHalfM=13,closedHalfM=5.5) for f in [.26,.62]],
            geographicEndM=round(natural_length,2),moundCenter=p2(CENTER-c.origin),
            courts=[dict(name=label,center=p2(point-c.origin),radii=list(axes),angleDeg=24,
                         source='Fictional race structure') for label,point,axes in courts])
        if key in passages:
            add_surveyed_passage(c, data, passages[key])
        if key == 'kings-approach':
            add_court_boat(data)
        add_closed_arrival(data)
        write(rides/f'{key}.json',data)
        stations=np.arange(0,c.length,1.0)
        samples=np.array([along(c.line,c.st,m)+c.origin for m in stations])
        image=pixels(samples);original=distance[image[:,1],image[:,0]]
        natural=original[:int(natural_length)]
        assert natural.min()>3 and all(c.wet(s-c.origin) for s in samples), (key,natural.min())
        sections=[(0,natural_length,'Lee County mapped tidal surface')]
        if idx==2:sections.append((natural_length,c.length,'Fictional watercourt excavation'))
        for begin,end,source in sections:
            m=np.r_[begin,c.st[(c.st>begin)&(c.st<end)],end]
            coords=geographic(np.array([c.stationPoint(v)+c.origin for v in m]))
            lines.append(dict(type='Feature',properties=dict(course=key,source=source,fromM=round(begin,2),toM=round(end,2)),geometry=dict(type='LineString',coordinates=coords.round(7).tolist())))
        audit.append(dict(id=key,lengthM=round(c.length,2),surveyedM=round(natural_length,2),
            gates=len(gates),minNaturalBankM=round(float(natural.min()),1),medianNaturalBankM=round(float(np.median(natural)),1),
            start=geographic(line[0]).round(7).tolist(),finish=geographic(line[-1]).round(7).tolist()))
        cv2.polylines(overview,[np.int32(np.rint(pixels(line)/4))],False,[(68,218,254),(95,221,137),(238,166,221)][idx],2,cv2.LINE_AA)
        print(audit[-1],flush=True)
    write(atlas_output/'routes.geojson',dict(type='FeatureCollection',features=lines))
    write(evidence_output/'survey.json',dict(source='Lee County GIS Hydrography/MapServer/0',sha256=digest,
        envelopeWGS84=[-81.895,26.400,-81.837,26.451],featureCount=237,tidalWaterOIDs=ids,
        resolutionM=1,contourToleranceM=1,compilerToleranceM=.48,races=audit))
    cv2.imwrite(str(evidence_output/'route-survey.jpg'),overview)

if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output-root', type=Path, help='write generated files under this root')
    route = parser.add_mutually_exclusive_group()
    route.add_argument('--baseline', dest='southern_point', action='store_false',
                       help='rebuild the pre-Southern Point Tide in an isolated output root')
    route.add_argument('--southern-point', dest='southern_point', action='store_true',
                       help='include the issued Southern Point passage (default)')
    parser.set_defaults(southern_point=True)
    args = parser.parse_args()
    if not args.southern_point and (args.output_root or ROOT).resolve() == ROOT.resolve():
        parser.error('--baseline requires a separate --output-root')
    main(args.output_root, southern_point=args.southern_point)
