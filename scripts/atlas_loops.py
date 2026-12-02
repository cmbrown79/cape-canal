#!/usr/bin/env python3
"""Author and verify southern saltwater circuit candidates using the archived public surveys."""
from pathlib import Path
import collections
import hashlib
import heapq
import json
import math

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'data/atlas'
EVIDENCE = ROOT / 'cook/captures/r28/loops'
CITY = ROOT / 'gis/godseye_cape_coral_canals.geojson'
RIVER = EVIDENCE / 'lee-hydro.geojson'
ROADS = EVIDENCE / 'lee-roads.geojson'
# Local WGS84 metric plane, x east / y south; output is longitude,latitude.
ORIGIN = (-81.981, 26.607)
LAT = math.radians(26.57)
E2 = .0066943799901413165
DENOM = 1 - E2 * math.sin(LAT)**2
SX = math.radians(6378137) * math.cos(LAT) / math.sqrt(DENOM)
SY = math.radians(6378137) * (1-E2) / DENOM**1.5
CELL = 3
RIVER_ID = 16887
MPH = .44704


def metric(point):
    return ((point[0]-ORIGIN[0])*SX, (ORIGIN[1]-point[1])*SY)


def wgs(point):
    return [round(ORIGIN[0]+point[0]/SX, 8), round(ORIGIN[1]-point[1]/SY, 8)]


def read(path):
    return json.loads(path.read_text())


def overlap(a, b):
    return a[0] <= b[2] and a[2] >= b[0] and a[1] <= b[3] and a[3] >= b[1]


def bounds(a):
    lo, hi = np.min(a, axis=0), np.max(a, axis=0)
    return (*lo, *hi)


def cross(a, b):
    return a[...,0]*b[...,1]-a[...,1]*b[...,0]


class Area:
    def __init__(self, key, label, water_type, rings):
        self.key, self.label, self.water_type = key, label, water_type
        self.rings = [np.asarray([metric(q) for q in r],np.float64) for r in rings]
        self.cv = [r.astype(np.float32) for r in self.rings]
        self.box = bounds(self.rings[0])
        self.edges = np.concatenate([r[:-1] for r in self.rings])
        self.delta = np.concatenate([np.diff(r,axis=0) for r in self.rings])

    def contains(self, point):
        return (cv2.pointPolygonTest(self.cv[0], point, False) >= 0 and
                not any(cv2.pointPolygonTest(r, point, False) > 0 for r in self.cv[1:]))


def load_polygons():
    result = []
    for source, features in [('city',read(CITY)['features']),('lee',read(RIVER)['features'])]:
        for f in features:
            p=f['properties']
            if source=='lee' and not (p['TYPE']=='WATER' and p['WATERTYPE']=='TIDAL'):
                continue
            g=f['geometry']
            for part in (g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]):
                if part and len(part[0])>3:
                    result.append(Area(f"{source}:{p['OBJECTID']}",p.get('NAME') or p.get('Name'),p.get('WATER_TYPE') or p.get('WATERTYPE'),part))
    return result


class Survey:
    def __init__(self, box, regions):
        self.box = box
        self.regions=[r for r in regions if overlap(r.box,box)]
        width,height=[math.ceil((box[i+2]-box[i])/CELL)+1 for i in (0,1)]
        mask=np.zeros((height,width),np.uint8)
        for region in self.regions:
            rings=[np.int32(np.round((ring-box[:2])/CELL)) for ring in region.rings]
            layer=np.zeros_like(mask)
            cv2.fillPoly(layer,rings,255)
            mask|=layer
        self.mask=mask
        self.distance=cv2.distanceTransform(mask,cv2.DIST_L2,cv2.DIST_MASK_PRECISE)*CELL
        self.labels=cv2.connectedComponents(np.uint8(self.distance>=4))[1]

    def grid(self,p):
        return tuple(round((p[i]-self.box[i])/CELL) for i in range(2))

    def metres(self,p):
        return tuple(p[i]*CELL+self.box[i] for i in range(2))

    def snap(self,p):
        x,y=self.grid(p); best=None
        for j in range(max(0,y-20),min(self.mask.shape[0],y+21)):
            for i in range(max(0,x-20),min(self.mask.shape[1],x+21)):
                clear=self.distance[j,i]
                if clear<5:continue
                cost=math.hypot(i-x,j-y)*CELL + .75*max(0,12-clear)
                if best is None or cost<best[0]:best=(cost,(i,j))
        if not best:raise ValueError(f'Control {p} outside surveyed water')
        return best[1]

    def fairway(self,start,end):
        if start==end:return [self.metres(start)]
        # In the wide river and in separately authored basin lanes, preserve a
        # straight sightline when every cell has comfortable bank clearance.
        n=math.ceil(math.dist(start,end))
        x=np.rint(np.linspace(start[0],end[0],n+1)).astype(int)
        y=np.rint(np.linspace(start[1],end[1],n+1)).astype(int)
        if np.min(self.distance[y,x])>=6:
            return [self.metres(start),self.metres(end)]
        if self.labels[start[1],start[0]]!=self.labels[end[1],end[0]]:
            raise ValueError(f'Water discontinuity {self.metres(start)} -> {self.metres(end)}')
        # A* stays in the eroded water mask. Final line segments are separately
        # clipped to all original polygon edges, including holes and part seams.
        dist=self.distance
        steps=[(1,0,1),(-1,0,1),(0,1,1),(0,-1,1),(1,1,2**.5),(1,-1,2**.5),(-1,1,2**.5),(-1,-1,2**.5)]
        queue=[(0,0,start)]; costs={start:0}; prev={}
        while queue:
            _,g,p=heapq.heappop(queue)
            if p==end:break
            if g>costs[p]:continue
            x,y=p
            for dx,dy,step in steps:
                q=(x+dx,y+dy)
                if not (0<q[0]<dist.shape[1]-1 and 0<q[1]<dist.shape[0]-1):continue
                margin=dist[q[1],q[0]]
                if margin<4:continue
                cost=g+step*(1+10/max(5,float(margin))**1.35)
                if cost<costs.get(q,math.inf):
                    costs[q]=cost;prev[q]=p
                    heapq.heappush(queue,(cost+math.dist(q,end),cost,q))
        path=[end]
        while path[-1]!=start:path.append(prev[path[-1]])
        line=np.float32([self.metres(q) for q in reversed(path)])
        return [tuple(map(float,p)) for p in cv2.approxPolyDP(line,3.1,False).reshape(-1,2)]

    def measure(self,path):
        # Partition every segment at each crossing of a polygon boundary.
        # The midpoint of each resulting interval gives exact union membership.
        spans=[];station=0.
        for a,b in zip(path,path[1:]):
            a,b=np.asarray(a),np.asarray(b);v=b-a;length=float(np.linalg.norm(v))
            if not length:continue
            nearby=[r for r in self.regions if overlap(r.box,bounds([a,b]))]
            cuts={0.,1.}
            for r in nearby:
                d=cross(v,r.delta);valid=np.abs(d)>1e-9
                offset=r.edges[valid]-a
                t=cross(offset,r.delta[valid])/d[valid];u=cross(offset,v)/d[valid]
                cuts.update(float(ti) for ti in t[(t>0)&(t<1)&(u>=0)&(u<=1)])
            ts=sorted(cuts)
            for low,high in zip(ts,ts[1:]):
                if (high-low)*length<1e-7:continue
                p=tuple(a+(high+low)*.5*v)
                ids=tuple(sorted(set(r.key for r in nearby if r.contains(p))))
                left=station+low*length;right=station+high*length
                if spans and spans[-1][2]==ids:spans[-1][1]=right
                else:spans.append([left,right,ids])
            station+=length
        return station,spans


# Waypoints are neighbourhood-scale design controls, given in the metric plane
# above. No straight chord between controls becomes water without a polygon test.
BIMINI=[(1680,5200),(1880,5170),(2240,5380),(2590,5500),(2915,5540),
        (3200,5540),(3460,5540),(3560,5540),(3710,5590),(3730,5750),(3560,6100),
        (3470,6400),(3400,6820),(3340,7210),(3300,7415),(3090,7430),(2600,7170),
        (2240,6980),(1790,6840),(1450,6810),(1050,6810),(680,6980),(600,7010),
        (570,6760),(570,6430),(640,6150),(840,5800),(1060,5530),(1300,5460)]
ELDORADO=[(2915,5540),(2916,5740),(2916,5915),(2916,6025),(2916,6330),
          (2960,6377),(3225,6377),(3330,6370),(3470,6400)]
# A long, bank-defined headland and a tidal basin give the river course an
# inside and an offshore sector. The over-road line cuts the headland at its neck.
BRIDGE=[(4650,4700),(4750,4815),(4840,4840),(4910,4915),(4905,4982),
        (4800,5025),(4490,5050),(4390,5129),(4355,5145),(4290,5176),
        (4170,5180),(4120,5172),(4070,5140),(4020,5105),(3965,5104),
        (3927,5119),(3943,5170),(3960,5218),(4045,5200),(4120,5197),
        (4170,5200),(4290,5190),(4360,5164),(4450,5280),(4650,5490),
        (5100,5630),(5520,5480),(5590,5140),(5530,4730),(5310,4480),
        (4900,4390),(4610,4530)]
BRIDGE_CUT=[(4750,4815),(4809,4870),(4815,4890),(4815,4973),(4814,5010),(4800,5025)]
# Additional road-closed course follows two wholly distinct salt canals to the river.
# Savona Parkway separates the north-facing and south-facing terminal approaches.
SAVONA=[(4800,2400),(5150,2400),(5300,2400),(5400,2440),(5530,2690),
        (5470,3030),(5240,3300),(5020,3350),(4905,3290),(4600,3290),
        (4400,3290),(4400,3160),(4300,3155),(3920,3155),(3905,3030),
        (3910,2915),(3930,2765),(3940,2600),(3950,2410),(4270,2405)]

# Both variants retain the western parkway closure. Only the eastern cut skips the river sweep.
BLOCK=[(3145,5540),(3460,5540),(3570,5540),(3690,5580),(3790,5660),
       (3770,5820),(3680,6000),(3570,6180),(3500,6300),(3450,6385),
       (3420,6380),(3320,6375),(3260,6375),(3173,6382),(3144,6348),
       (3149,6300),(3162,6190),(3185,6100),(3215,6050),(3160,6050),
       (3140,6095),(3138,6190),(3136,6300),(3135,6350),(3100,6374),
       (2960,6377),(2916,6330),(2916,6025),(2916,5915),(2916,5740),(2915,5540)]
MIKADO=[(3570,5540),(3555,5660),(3510,5890),(3484,5932),(3470,5944),
        (3433,6005),(3410,6030),(3330,6150),(3270,6290),(3260,6375)]


def stitch(sections):
    line = []
    for section in sections:
        if line and line[-1] != section[0]:
            raise ValueError('Sections do not meet at the same vertex')
        line.extend(section[1:] if line else section)
    return line


def legs(survey, controls, jump=None):
    points=[survey.snap(p) for p in controls]
    return [[survey.metres(a),survey.metres(b)] if i==jump else survey.fairway(a,b)
            for i,(a,b) in enumerate(zip(points,points[1:]))]


def stations(line):
    return np.r_[0.,np.cumsum(np.linalg.norm(np.diff(line,axis=0),axis=1))]


def along(line, ss, s):
    s=min(ss[-1],max(0.,s))
    i=min(len(line)-2,max(0,np.searchsorted(ss,s,side='right')-1))
    f=(s-ss[i])/(ss[i+1]-ss[i])
    return np.add(line[i],f*np.subtract(line[i+1],line[i]))


def hits(a,b,c,d):
    a,b,c,d=map(np.asarray,(a,b,c,d))
    u,v=b-a,d-c
    z=cross(u,v)
    if abs(z)<1e-9:return None
    t,w=cross(c-a,v)/z,cross(c-a,u)/z
    if -1e-8<=t<=1+1e-8 and -1e-8<=w<=1+1e-8:return float(t)
    return None


def check_simple(line):
    closed=line[0]==line[-1]
    if len(set(line[:-1] if closed else line))!=len(line)-int(closed):
        raise ValueError('Repeated route vertex')
    for i,(a,b) in enumerate(zip(line,line[1:])):
        for j in range(i+2,len(line)-1):
            if closed and i==0 and j==len(line)-2:continue
            if hits(a,b,line[j],line[j+1]) is not None:
                raise ValueError(f'Crossed route segments {i}, {j}: {a},{b} and {line[j:j+2]}')


def road_segments():
    roads=[]
    for f in read(ROADS)['features']:
        g=f['geometry']
        for line in (g['coordinates'] if g['type']=='MultiLineString' else [g['coordinates']]):
            pts=np.asarray([metric(p) for p in line])
            roads.append((bounds(pts),pts,f['properties']))
    return roads


def crossings(line,roads):
    result=[];ss=stations(line)
    for box,pts,props in roads:
        if not overlap(bounds(line),box):continue
        for i,(a,b) in enumerate(zip(line,line[1:])):
            if not overlap(box,bounds([a,b])):continue
            for c,d in zip(pts,pts[1:]):
                f=hits(a,b,c,d)
                if f is None:continue
                at=ss[i]+f*(ss[i+1]-ss[i])
                result.append(dict(station_m=round(at,2),street=props['STREET'],
                                   object_id=props['OBJECTID'],road_id=props['ROADID'],
                                   lanes=props['LANES'],surface=props['SURFACE'],lonlat=wgs(along(line,ss,at))))
    return sorted(result,key=lambda p:p['station_m'])


def corners(line,closed):
    ss=stations(line);length=ss[-1]
    at=lambda s:along(line,ss,s%length if closed else s)
    peaks=[]
    for s in np.arange(0 if closed else 35,length if closed else length-35,10):
        u,v=at(s)-at(s-35),at(s+35)-at(s)
        ang=abs(math.degrees(math.atan2(cross(u,v),np.dot(u,v))))
        if ang>=30:peaks.append((ang,float(s)))
    turns=[]
    for ang,s in sorted(peaks,reverse=True):
        if all(min(abs(s-t),length-abs(s-t) if closed else math.inf)>=95 for t,_ in turns):
            turns.append((s,round(ang)))
    return sorted(turns)


def roof_margin(key,line):
    # Minimum distance to every exterior edge of a mapped roof in the local query.
    data=read(EVIDENCE/(key+'-footprints.geojson'))['features']
    if not data:return None
    result=math.inf
    for f in data:
        g=f['geometry']
        for poly in (g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]):
            ring=np.asarray([metric(p) for p in poly[0]])
            for a,b in zip(line,line[1:]):
                if cv2.pointPolygonTest(ring.astype(np.float32),a,False)>=0:return 0.
                a,b=np.asarray(a),np.asarray(b);ab=b-a
                r=ring[:-1];dr=ring[1:]-r
                den=cross(ab,dr);good=np.abs(den)>1e-9
                v=r[good]-a
                t=cross(v,dr[good])/den[good];u=cross(v,ab)/den[good]
                if np.any((t>=0)&(t<=1)&(u>=0)&(u<=1)):return 0.
                for p in (a,b):
                    q=np.clip(np.sum((p-r)*dr,axis=1)/np.maximum(1e-12,np.sum(dr**2,axis=1)),0,1)
                    result=min(result,np.linalg.norm(r+q[:,None]*dr-p,axis=1).min())
                q=np.clip(((ring-a)@ab)/(ab@ab),0,1)
                result=min(result,np.linalg.norm(a+q[:,None]*ab-ring,axis=1).min())
    return round(float(result),2)


def lateral_width(survey,line):
    ss=stations(line);samples=[]
    for at in np.arange(6.,ss[-1],12.):
        p=along(line,ss,at)
        direction=along(line,ss,at+4)-along(line,ss,at-4)
        normal=np.array([-direction[1],direction[0]])/np.linalg.norm(direction)
        width=0.
        for sign in (-1,1):
            for reach in range(0,121,3):
                x,y=survey.grid(p+normal*(reach*sign))
                if not (0<=y<survey.mask.shape[0] and 0<=x<survey.mask.shape[1] and survey.mask[y,x]):
                    break
                width+=3
        if width>0:samples.append(min(width-3,240))
    return dict(wet_samples=len(samples),p10_m=round(float(np.percentile(samples,10)),1),
                median_m=round(float(np.median(samples)),1),cap_m=240)


def stock_flight(span):
    wedge=next(o for o in read(ROOT/'data/eureka.json')['raceDressing']['objects'] if o['id']=='ramp-0')
    def flight(mph):
        speed=mph*MPH
        vy=speed*wedge['height']/wedge['length']*1.02
        return speed*(vy+math.sqrt(vy**2+24*wedge['height']))/12
    def required(distance):
        lo,hi=0.,160.
        for _ in range(45):
            mid=(lo+hi)/2
            if flight(mid)<distance:lo=mid
            else:hi=mid
        return round(hi,1)
    return dict(wedge_id=wedge['id'],height_m=wedge['height'],length_m=wedge['length'],
                bank_to_bank_min_mph=required(span),min_mph_with_3m_each_side=required(span+6),
                flat_water_range_m={mph:round(flight(mph),1) for mph in (60,65,70,75,80,85)})


def clearance_profile(source,span,lip_height,face_length):
    ground=read(EVIDENCE/(source+'-ground.json'))
    samples=[(s,y) for s,y in zip(ground['stationFromFirstBankM'],ground['relativeGroundM']) if 0<=s<=span+.02]
    # Lip 3 m inside the launch bank, 3 m clear of the far bank at water contact.
    # Bare earth supplies the grade. Guardrails, overhead wires and structures need a separate survey.
    def attainable(speed_mph,reverse):
        v=speed_mph*MPH
        slope=1.02*lip_height/face_length
        def height(x):return lip_height+slope*x-6*(x/v)**2
        return height(span+6)>=0 and all(height(3+(span-s if reverse else s))>=y+.45 for s,y in samples)
    speeds=[]
    for reverse in [False,True]:
        lo,hi=1.,180.
        for _ in range(40):
            mid=(lo+hi)/2
            if attainable(mid,reverse):hi=mid
            else:lo=mid
        speeds.append(round(hi,1))
    return dict(lip_height_m=lip_height,face_length_m=face_length,minimum_mph_forward_reverse=speeds,
                max_ground_above_local_water_m=round(ground['peakGroundAboveWetM'],2),
                terrain_source=f'cook/captures/r28/loops/{source}-ground.json',
                deck_clearance_verified=False)


def feature(key,label,role,line,**fields):
    return dict(type='Feature',id=key,properties=dict(id=key,name=label,role=role,**fields),
                geometry=dict(type='LineString',coordinates=[wgs(p) for p in line]))


def main():
    OUT.mkdir(parents=True,exist_ok=True)
    survey=Survey((200,1800,5900,7700),load_polygons())
    roads=road_segments();results=[];audit={};paths={};jumps={}
    metadata=dict(city='gis/godseye_cape_coral_canals.geojson',county_hydro=str(RIVER.relative_to(ROOT)),
                  county_roads=str(ROADS.relative_to(ROOT)),units='metres',estimate_speed_mps=26.0,
                  timing='Flying lap, 26 m/s observed short-sprint proxy. Bounds at 22 and 32 m/s. No turns, jump or contact simulated.',
                  turn_rule='Heading difference of at least 30 degrees over two 35 m chords; peaks at least 95 m apart.',
                  projection=dict(origin_lonlat=ORIGIN,latitude=26.57,east_metres_per_degree=SX,north_metres_per_degree=SY),
                  source_sha256={str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest() for p in (CITY,RIVER,ROADS)})
    def add(key,title,role,line,connectors=(),**properties):
        # Audit the exact WGS84 vertices that will be read by the integration.
        line=[metric(wgs(p)) for p in line]
        check_simple(line)
        closed=line[0]==line[-1];length,spans=survey.measure(line)
        dry=[(a,b) for a,b,ids in spans if not ids]
        major=[(a,b) for a,b in dry if b-a>.05]
        assert len(major)==len(connectors),(key,major,connectors)
        ss=stations(line)
        for a,b in major:
            mid=along(line,ss,(a+b)/2)
            assert any(math.dist(mid,jumps[k])<3 for k in connectors),(key,mid)
        turn=corners(line,closed)
        names={r.key:r.label for r in survey.regions}
        ids=sorted({k for a,b,keys in spans for k in keys})
        assert all(r.water_type in ('SALT','TIDAL') for r in survey.regions if r.key in ids)
        city=sum(b-a for a,b,keys in spans if any(k.startswith('city:') for k in keys))
        supplemental=sum(b-a for a,b,keys in spans if keys and not any(k.startswith('city:') for k in keys))
        dry_m=sum(b-a for a,b in dry);small=sum(b-a for a,b in dry if b-a<=.05)
        features=dict(closed=closed,length_m=round(length,2),city_canal_m=round(city,2),
            county_only_water_m=round(supplemental,2),dry_m=round(dry_m,4),seam_m=round(small,5),
            water_mix_m=dict(salt_tidal=round(city+supplemental,2),fresh=0),source_ids=ids,
            connector_ids=list(connectors),ramp_count=len(connectors),turns=len(turn),
            turns_per_km=round(len(turn)*1000/length,2),estimated_s=round(length/26,1),
            estimated_range_s=[round(length/32,1),round(length/22,1)])
        features['channel_width']=lateral_width(survey,line)
        rc=crossings(line,roads)
        audit[key]=dict(coverage_intervals_m=[[round(a,5),round(b,5),list(keys)] for a,b,keys in spans],
                        road_crossings=rc,turns_station_m_degrees=turn,source_names={k:names[k] for k in ids},
                        max_unassigned_gap_m=round(max([b-a for a,b in dry if b-a<=.05] or [0]),5))
        if closed:
            assert length>1000 and np.linalg.norm(np.diff(line,axis=0),axis=1).min()>.05
            audit[key]['enclosed_area_m2']=round(abs(sum(cross(np.array(a),np.array(b)) for a,b in zip(line,line[1:])))/2)
        results.append(feature(key,title,role,line,**features,**properties));paths[key]=line
        return length
    def connector(key,title,source,street,leg):
        length,spans=survey.measure(leg);ss=stations(leg)
        dry=[(a,b) for a,b,k in spans if not k and b-a>.05];assert len(dry)==1
        a,b=dry[0];clip=[tuple(along(leg,ss,t)) for t in (a,b)]
        road=crossings(leg,roads)
        assert road and all(r['street']==street for r in road),(key,road)
        jumps[key]=tuple(along(leg,ss,(a+b)/2))
        margin=roof_margin(source,leg)
        flight=stock_flight(b-a)
        flight['ground_profile']=clearance_profile(source,b-a,flight['height_m'],flight['length_m'])
        flight['alternate_face_study']=clearance_profile(source,b-a,5,16)
        results.append(feature(key,title,'ramp_connector',leg,street=street,closed=False,length_m=round(length,2),
            dry_m=round(b-a,2),bank_to_bank_lonlat=[wgs(q) for q in clip],road_crossings=road,
            roof_clearance_m=margin,stock_flight=flight,aerial_file=f'cook/captures/r28/loops/{source}-aerial.jpg',
            footprint_file=f'cook/captures/r28/loops/{source}-footprints.geojson',**dict(source_ids=sorted({k for _,_,keys in spans for k in keys}))))
        audit[key]=dict(length_m=round(length,2),dry_m=round(b-a,2),point=wgs(jumps[key]),dry_interval_m=[a,b],
                        roads=road,footprint_clearance_m=margin,bank_points=[wgs(q) for q in clip],stock_flight=flight)
        paths[key]=leg
    def choice(group,title,controls,main_jump,branch,cut_jump,fork,rejoin,required,optional,annotations):
        mainlegs=legs(survey,controls+[controls[0]],main_jump)
        cutlegs=legs(survey,branch,cut_jump)
        slow=stitch(mainlegs[fork:rejoin]);cut=stitch(cutlegs)
        assert slow[0]==cut[0] and slow[-1]==cut[-1]
        base=stitch(mainlegs);fast=stitch(mainlegs[:fork]+cutlegs+mainlegs[rejoin:])
        if required:
            key,label,source,street=required
            if key not in jumps:connector(key,label,source,street,mainlegs[main_jump])
        key,label,source,street=optional
        if key not in jumps:connector(key,label,source,street,cutlegs[cut_jump])
        required_ids=[required[0]] if required else []
        base_len=add(group,title,'main_lap',base,required_ids,group=group,**annotations)
        fast_len=add(group+'-fast',title+' · ramp line','shortcut_lap',fast,required_ids+[key],group=group,**annotations)
        delta=base_len-fast_len;assert delta>0
        branch_info=dict(group=group,fork_lonlat=wgs(cut[0]),rejoin_lonlat=wgs(cut[-1]),
                         full_lap_saving_m=round(delta,2),gross_saving_s_at_26_mps=round(delta/26,2))
        add(group+'-outside',title+' · outside branch','outside_branch',slow,**branch_info)
        add(group+'-cut',title+' · shortcut branch','shortcut_branch',cut,[key],**branch_info)
        audit[group]['branch_comparison']=branch_info
    west=('el-dorado','El Dorado Parkway E · Waikiki to Malaluka','el-dorado','EL DORADO PKWY E')
    east=('mikado','El Dorado Court · Normandy to Mikado','mikado','EL DORADO CT')
    bridge=('causeway','Cape Coral Bridge Road · west abutment','causeway','CAPE CORAL BRIDGE RD')
    choice('bimini-block','Bimini–Malibu street block',BLOCK,27,MIKADO,4,2,12,west,east,
           dict(mode='street-block circuit',recommendation='Preferred street-block alignment for an atlas prototype',
                recognition='High · Bimini entrance, Malibu Basin and Yacht Club waterfront',dressing_cost='High · residential seawalls, docks, median, trees and river edge'))
    choice('bikini-bridge','Bikini Basin–Cape Coral Bridge',BRIDGE,None,BRIDGE_CUT,2,1,5,None,bridge,
           dict(mode='tidal basin and river circuit',recommendation='Independently wet lap with optional causeway crossing',
                recognition='High · Bikini Basin and west bridge approach',dressing_cost='High · twin bridge decks, piers and marina frontage'))
    choice('bimini-district','Bimini Basin–Yacht Club perimeter',BIMINI,None,ELDORADO,2,4,11,None,west,
           dict(mode='district perimeter circuit',recommendation='Long-format reserve',
                recognition='High · Bimini Basin, Yacht Club peninsula and both river mouths',dressing_cost='Very high · longest residential and estuary frontage'))
    reserve=legs(survey,SAVONA+[SAVONA[0]],15)
    connector('savona','Savona Parkway · Rainbow to Glen Cove','savona','SAVONA PKWY',reserve[15])
    add('palaco-plato','Palaco Grande–Plato','ramp_closed_lap',stitch(reserve),['savona'],group='palaco-plato',
        mode='street-block circuit',recommendation='Screened out for the demo jump',recognition='High · Palaco Grande river entrance and Savona Parkway',
        dressing_cost='High · residential gardens, median and commercial corner')
    collection=dict(type='FeatureCollection',name='Southern Cape Coral circuit atlas',metadata=metadata,features=results)
    (OUT/'loops.geojson').write_text(json.dumps(collection,indent=2)+'\n')
    (EVIDENCE/'verification.json').write_text(json.dumps(audit,indent=2)+'\n')
    for f in results:
        p=f['properties'];print(p['id'],p['length_m'],p.get('dry_m'))


if __name__=='__main__':
    main()
