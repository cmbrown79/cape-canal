"""Assemble the accepted atlas lines, surveyed banks and crossings into race metres."""
import json
import gzip
import math
import tempfile

import cv2
import numpy as np
from pathlib import Path
from atlas_grid import ROOT,metric,geographic
from atlas_controls import CRESTS,traced_crest,bankside_ends,ribbon,weir_nine_abutments

ATLAS=ROOT/'data/atlas'
OUT=ROOT/'data/rides'
EVIDENCE=ROOT/'gis/shore-surveys/atlas'
def read(path):return json.loads(path.read_text())
def coords(f):return f['geometry']['coordinates']
def line_feature(path):
    f=read(path)
    return f['features'][0] if f['type']=='FeatureCollection' else f
def uniq(line):
    line=np.array(line)
    return line[np.r_[True,np.linalg.norm(np.diff(line,axis=0),axis=1)>.05]]
def chain(line):return np.r_[0,np.cumsum(np.linalg.norm(np.diff(line,axis=0),axis=1))]
def along(line,st,m):return np.array([np.interp(m,st,line[:,k]) for k in (0,1)])
def direction(line,st,m,delta=5):
    tangent=along(line,st,min(st[-1],m+delta))-along(line,st,max(0,m-delta))
    return tangent/max(np.linalg.norm(tangent),1e-9)
def station(line,st,pt):
    leg=np.diff(line,axis=0);length=np.diff(st)
    t=np.clip(((pt-line[:-1])*leg).sum(axis=1)/length**2,0,1)
    i=np.argmin(np.linalg.norm(line[:-1]+leg*t[:,None]-pt,axis=1))
    return float(st[i]+t[i]*length[i])
def p2(pt):return [round(float(v),2) for v in pt]
def raw_parts(f):
    g=f['geometry']
    return g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]
def oid(f):return f['properties']['OBJECTID']
def near_route(lo,hi,checks,margin):
    return np.any(np.all((checks>=lo-margin)&(checks<=hi+margin),axis=1))

def gator_timing_lines(atlas, gulf):
    line=np.asarray(atlas['line'])
    st=chain(line)
    origin=metric(atlas['originWGS84'])
    def mark(name,point):
        m=station(line,st,metric(point)-origin)
        return dict(m=round(m*atlas['distanceM']/st[-1],2),name=name)
    crossings={f['properties']['name']:coords(f) for f in read(ATLAS/'gator-crossings.geojson')['features']}
    survey=read(ATLAS/'gator-atlas.json')
    marks=[mark(label,crossings[source]) for label,source in [
        ('Andalusia','Andalusia Boulevard / Weir 19'),
        ('Weir 9','Gator Slough Weir 9'),
        ('Burnt Store','Burnt Store Road / Weir 11')]]
    marks.append(mark('North Spreader',survey['junctionWGS84']))
    if gulf:
        # The Gulf extension inherits the timed finish of the compiled inland race.
        inland=uniq(metric(coords(line_feature(ATLAS/'gator-route.geojson'))))
        marks.append(dict(m=round(float(chain(inland)[-1]),2),name='Matlacha Pass'))
        bay=next(r for r in atlas['bankRuns'] if r['name']=='San Carlos Bay')
        marks.append(dict(m=bay['fromM'],name='San Carlos Bay'))
    return marks

def fit_weir_nine_gate(course, wet):
    """Keep the existing inside line and admit the outside pickup before Weir 9."""
    weir=next(c for c in course['atlas']['connectors'] if c['name']=='Gator Slough Weir 9')
    gate=max((g for g in course['circuit']['gates'] if g['routeM']<weir['stationM']),key=lambda g:g['routeM'])
    nx,ns=gate['nx'],gate['ns']
    half=gate['width']/2
    edge=half
    for obj in course['raceDressing']['objects']:
        if 'wing' not in obj:continue
        dx,ds=obj['x']-gate['x'],obj['s']-gate['s']
        if -25<dx*nx+ds*ns<0:
            # Include the pickup's width and a ski's half-beam on its outer side.
            edge=max(edge,dx*ns-ds*nx+obj['width']/2+.72)
    if edge<=half:return
    for along in (-1.6,0,1.6):
        corner=np.array([gate['x']+(edge+.72)*ns+along*nx,gate['s']-(edge+.72)*nx+along*ns])
        if not wet(corner):
            raise ValueError('Weir 9 outside gate exceeds surveyed water')
    shift=(edge-half)/2
    gate.update(x=round(gate['x']+shift*ns,4),s=round(gate['s']-shift*nx,4),width=round(half+edge,4))

def register_bikini_water(course):
    """Name the water under each gate independently of the shoreline dressing."""
    atlas=course['atlas']
    # These two municipal records overlap the county river at the canal mouth.
    # The municipality owns the named canal and basin in that narrow overlap.
    sources={'city:2766:0':'Bikini Basin','city:2767:0':'Bikini Canal',
             'lee:13938:0':'Bikini Basin','lee:15843:0':'Bikini Canal','lee:16887:0':'Caloosahatchee River'}
    by_id={p['id']:p['rings'] for p in atlas['water']}
    water=[(name,[np.asarray(r,np.float32) for r in by_id[key]]) for key,name in sources.items()]
    line=np.asarray(atlas['line'])
    stations=chain(line)
    length=atlas['distanceM']
    def name_at(point):
        p=tuple(float(v) for v in point)
        for name,rings in water:
            if sum(cv2.pointPolygonTest(r,p,False)>=0 for r in rings)%2:return name
        raise ValueError(f'Bikini centerline leaves surveyed water at {p}')
    def reach(m):
        return name_at(along(line,stations,m*stations[-1]/length))

    for gate in course['circuit']['gates'][:-1]:
        gate['name']=name_at([gate['x'],gate['s']])

    # The inland and outbound passes share a canal. Walk in race order so both
    # visits get their own stations. Bisect each crossing against the wet rings.
    borders=[0.]
    previous=reach(0.)
    for m in np.r_[np.arange(1.,length),length]:
        current=reach(m)
        if current!=previous:
            lo,hi=m-1.,m
            for _ in range(15):
                mid=(lo+hi)/2
                if reach(mid)==previous:lo=mid
                else:hi=mid
            borders.append(round((lo+hi)/2,2))
            previous=current
    borders.append(length)
    # A change in bank treatment can occur in the middle of a named waterway.
    bank_runs=atlas['bankRuns']
    borders=sorted(set(borders+[r['fromM'] for r in bank_runs if 0<r['fromM']<length]))
    surveyed=[]
    for lo,hi in zip(borders,borders[1:]):
        mid=(lo+hi)/2
        bank=next(r for r in bank_runs if r['fromM']<=mid<=r['toM'])
        surveyed.append(dict(bank,fromM=lo,toM=hi,name=reach(mid)))
    atlas['bankRuns']=surveyed


class Course:
    def __init__(self,key,name,kind,basin,path,laps=1,origin=None):
        self.key=key; self.name=name;self.kind=kind;self.basin=basin;self.laps=laps
        flat=uniq(metric(path))
        self.origin=np.floor(flat.min(axis=0)/100)*100-500 if origin is None else origin
        self.line=flat-self.origin
        self.st=chain(self.line)
        self.length=self.st[-1]
        self.checks=np.array([along(self.line,self.st,d) for d in np.arange(0,self.length+100,100)])
        self.water=[];self.blockedRings=[];self.obstructions=[];self.ringIndex={};self.connectors=[];self.banks=[];self.structures=[]
        self.shortcuts=None;self.splits=[];self.fresh=0;self.dry=[];self.reachNames=[]
        self.objects=[];self.gates=[];self.waterIds=set()
        self.finish=None
    def pt(self,lonlat):return metric(lonlat)-self.origin
    def relative(self,line):return [p2(p) for p in self.pt(line)]
    def addWater(self,f,tag,water,margin):
        for i,poly in enumerate(raw_parts(f)):
            if not poly or not poly[0]:continue
            key=f'{tag}:{oid(f)}:{i}'
            if key in self.waterIds:continue
            rings=[self.pt(r).astype(np.float32) for r in poly if len(r)>2]
            lo,hi=rings[0].min(0),rings[0].max(0)
            if not near_route(lo,hi,self.checks,margin):continue
            # Keep surveyed bank and island topology. Finer tolerance on narrow canals.
            simplified=[cv2.approxPolyDP(r,.23 if tag=='city' else .48,True)[:,0,:] for r in rings]
            polygons=[r for r in simplified if len(r)>=3]
            if not polygons:continue
            self.waterIds.add(key)
            self.water.append(dict(id=key,type=water,rings=[np.round(r.astype(float),2).tolist() for r in polygons]))
            idx=len(self.water)-1
            # Save exact rings privately for checkpoint and pickup positioning.
            for k in range(math.floor(lo[0]/360),math.floor(hi[0]/360)+1):
                for j in range(math.floor(lo[1]/360),math.floor(hi[1]/360)+1):
                    self.ringIndex.setdefault((k,j),[]).append((idx,polygons))
    def wet(self,p):
        here=tuple(map(float,p))
        if any(cv2.pointPolygonTest(r,here,False)>=0 for r in self.blockedRings):return False
        for idx,rs in self.ringIndex.get(tuple(np.floor(p/360).astype(int)),[]):
            if cv2.pointPolygonTest(rs[0],here,False)>=0 and all(cv2.pointPolygonTest(r,here,False)<0 for r in rs[1:]):return True
        return False
    def stationPoint(self,d):return along(self.line,self.st,d)
    def run(self,a,b,left,right,name):
        self.banks.append(dict(fromM=round(float(a),1),toM=round(float(b),1),left=left,right=right,name=name))
    def descriptor(self,d):
        return next((r['name'] for r in self.banks if r['fromM']<=d<=r['toM']),self.name)
    def connector(self,key,a,b,width,required,branch,road,at=None):
        start,end=self.pt(a),self.pt(b)
        self.connectors.append(dict(id=key,**{'from':p2(start),'to':p2(end)},width=width,required=required,
            branch=branch,stationM=round(station(self.line,self.st,start) if at is None else at,2),name=road))
    def furniture(self):
        # Finite gates at direction changes and intervals shorter than a chase-camera horizon.
        general=cv2.approxPolyDP(self.line.astype(np.float32),7,False)[:,0,:]
        turns=sorted(set(round(station(self.line,self.st,p),1) for p in general[1:-1]))
        stations=[0.]
        for target in turns+[self.length]:
            limit=460 if self.kind=='endurance' and target>22750 else 210
            if target-stations[-1]<18 and target<self.length-1:continue
            while target-stations[-1]>limit*1.22:stations.append(stations[-1]+limit)
            stations.append(target)
        for idx,d in enumerate(stations[1:]):
            p=self.stationPoint(d);n=direction(self.line,self.st,d,10)
            ortho=np.array([n[1],-n[0]])
            # Crossing gates must be on water or on the authored jump.
            if any(abs(c['stationM']-d)<115 and c['required'] for c in self.connectors) and d<self.length-2:continue
            width=16
            for half in (25,18,12,8,5):
                if self.wet(p-ortho*half) and self.wet(p+ortho*half):
                    width=half*2;break
            self.gates.append(dict(x=round(p[0],2),s=round(p[1],2),nx=round(n[0],6),ns=round(n[1],6),
                width=width,name='Timing line' if d>=self.length-2 else self.descriptor(d),turn='line',routeM=round(d,2)))
        # Seed visible, physically separate triples on exits and in the long drafting sections.
        steps=520 if self.kind!='endurance' else 700
        at=list(np.arange(110,self.length-55,steps))
        if self.key=='harbour':at.extend([4975,5400])
        for j,d in enumerate(sorted(at)):
            if any(abs(c['stationM']-d)<100 for c in self.connectors):continue
            p=self.stationPoint(d);n=direction(self.line,self.st,d);right=np.array([n[1],-n[0]])
            side=1 if j%2 else -1
            offsets=(4.,7.,10.)
            if not all(self.wet(p+right*side*v) for v in offsets):side*=-1
            pts=[p+right*side*v+n*(2*abs(k-1)) for k,v in enumerate(offsets)]
            if not all(self.wet(q) for q in pts):continue
            for k,q in enumerate(pts):
                self.objects.append(dict(id=f'{self.key}-{j}-item-{k}',kind=('cafecito','stink','citrus')[(j+k)%3],
                    x=round(q[0],2),s=round(q[1],2),width=2.3,length=2.6,group=f'exit-{j}',wing=k-1))
            for k in range(4):
                q=p+n*(12+k*4)
                if self.wet(q):self.objects.append(dict(id=f'{self.key}-{j}-gold-{k}',kind='doubloon',x=round(q[0],2),s=round(q[1],2),width=.8,length=.8))
            if j%2==1 and self.wet(p+n*28):
                q=p+n*28
                self.objects.append(dict(id=f'{self.key}-{j}-glide',kind='glide',x=round(q[0],2),s=round(q[1],2),nx=round(n[0],6),ns=round(n[1],6),width=5.4,length=6))
    def compile(self):
        self.gates.clear()
        self.objects.clear()
        self.furniture()
        total=round(float(self.length),2)
        left,south=(self.line.min(axis=0)-120).tolist()
        right,north=(self.line.max(axis=0)+120).tolist()
        x,s=self.line[0];n=direction(self.line,self.st,0)
        start=dict(x=round(x,2),s=round(s,2),heading=round(math.atan2(n[0],n[1]),6))
        atlas=dict(kind=self.kind,laps=self.laps,distanceM=total,line=[p2(a) for a in self.line],
            originWGS84=geographic(self.origin).round(8).tolist(),obstructions=self.obstructions,shortcut=self.shortcuts,water=self.water,
            connectors=self.connectors,splitM=self.splits,freshUntilM=self.fresh,bankRuns=self.banks,structures=self.structures,drySpans=self.dry)
        if self.key in ('gator-endurance','gator-gulf'):
            atlas['splitM']=gator_timing_lines(atlas,self.key=='gator-gulf')
        course=dict(id=self.key,name=self.name,mode='loop',canalName=self.name,basin=self.basin,
            length=round(north+50,2),waterType='FRESH' if self.fresh else 'SALT',
            projection=dict(forwardBearingDegTrue=0),sections=[dict(s=0,left=left,right=right),dict(s=round(north+50,2),left=left,right=right)],
            circuit=dict(name=self.name,start=start,laps=self.laps,gates=self.gates,limits=[0,round(north+50,2)]),circuitSolids=[],
            atlas=atlas,raceDressing=dict(objects=self.objects))
        if self.key=='bikini':
            atlas['shoreDocks']=self.shore_docks
            register_bikini_water(course)
        if self.finish:
            # The shore survey ends at the outside bank. The two-rider timing
            # line turns down the same water from the survey's last bend.
            end=self.pt(self.finish['centreWGS84'])
            leg=end-self.line[-2]
            size=float(np.linalg.norm(leg))
            assert abs(size-np.linalg.norm(self.line[-1]-self.line[-2]))<.01
            normal=leg/size
            if 'bearingDegreesTrue' in self.finish:
                bearing=math.radians(self.finish['bearingDegreesTrue'])
                surveyed=np.array([math.sin(bearing),math.cos(bearing)])
                assert np.linalg.norm(surveyed-normal)<.001
                normal=surveyed
            side=np.array([normal[1],-normal[0]])
            width=self.finish['widthM']
            assert all(self.wet(end+side*d) for d in (-width/2,0,width/2))
            atlas['line'][-1]=p2(end)
            self.gates[-1].update(x=round(float(end[0]),2),s=round(float(end[1]),2),
                nx=round(float(normal[0]),6),ns=round(float(normal[1]),6),width=width)
        if self.key in ('gator-endurance','gator-gulf'):
            fit_weir_nine_gate(course,self.wet)
        if self.kind=='endurance':course['waterLabel']='Fresh to tidal'
        return course
    def write(self):
        course=self.compile()
        out=OUT/(self.key+'.json')
        with tempfile.NamedTemporaryFile('w',dir=OUT,prefix='.'+self.key+'-',delete=False) as tmp:
            json.dump(course,tmp,separators=(',',':'),allow_nan=False)
            tmp.write('\n')
        Path(tmp.name).replace(out)
        print(self.key,round(self.length,1),'m',len(self.water),'water parts',len(self.gates),'gates',out.stat().st_size,'bytes',flush=True)


def main():
    OUT.mkdir(exist_ok=True)
    city=read(ROOT/'gis/godseye_cape_coral_canals.geojson')['features']
    loops={f['properties']['id']:f for f in read(ATLAS/'loops.geojson')['features']}
    harbourPath=ATLAS/'harbour-fairway.geojson'
    fairway_survey=line_feature(harbourPath)
    harbour=Course('harbour','Cape Harbour to the South Spreader','point','South Spreader',coords(fairway_survey))
    harbour.finish=fairway_survey['properties']['raceFinish']
    bikini_path=coords(line_feature(ATLAS/'bikini-fairway.geojson'))
    bridge=Course('bikini','Bikini Basin Bridge Circuit','circuit','Caloosahatchee',bikini_path,2)
    bridge.shore_docks=read(ATLAS/'bikini-berths.json')['shoreDocks']
    bridge.blockedRings.extend(np.array(d['outline'],np.float32) for d in bridge.shore_docks)
    gatorPath=coords(line_feature(ATLAS/'gator-route.geojson'))
    outer=coords(line_feature(ATLAS/'gulf-extension.geojson'))
    tidal_bridges=read(ATLAS/'gulf-bridges.json')['bridges']
    outer=metric(outer)
    # Replace short approaches from seaward to landward so each pair of
    # surveyed anchors retains its place on the original extension.
    for crossing in reversed(tidal_bridges):
        splice=metric(crossing['navigation']['recommendedRouteSplice']['lineWGS84'])
        cum=chain(outer);lo=station(outer,cum,splice[0]);hi=station(outer,cum,splice[-1])
        assert hi>lo and max(np.linalg.norm(along(outer,cum,m)-p) for m,p in [(lo,splice[0]),(hi,splice[-1])])<.25
        outer=uniq(np.vstack([outer[cum<lo-.05],splice,outer[cum>hi+.05]]))
    outer=geographic(outer).tolist()
    assert np.linalg.norm(metric(gatorPath[-1])-metric(outer[0]))<.2
    gator=Course('gator-endurance','Gator Slough to Matlacha Pass','endurance','Gator Slough · North Spreader',gatorPath)
    gulf=Course('gator-gulf','Gator Slough to the Gulf','endurance','Matlacha Pass · San Carlos Bay',gatorPath+outer[1:])
    for c in [harbour,bridge,gator,gulf]:
        for f in city:c.addWater(f,'city',f['properties']['WATER_TYPE'] or 'SALT',310)
    for f in read(EVIDENCE/'loops/lee-hydro.geojson')['features']:
        if oid(f) in (13938,15843,16887):bridge.addWater(f,'lee','SALT',450)
    sourceDir=EVIDENCE/'gator/sources'
    county={}
    for name in ('mouth-water','west-hydro','trunk-water','hydro-gap'):
        for f in read(sourceDir/(name+'.geojson'))['features']:
            if f['properties']['TYPE']=='WATER':county[oid(f)]=f
    for c in (gulf,gator):
        for f in county.values():c.addWater(f,'lee','FRESH' if f['properties']['WATERTYPE']=='FRESH' else 'SALT',450)
    for name in ('tidal-water','outer-county'):
        for f in read(EVIDENCE/('gulf/'+name+'.geojson'))['features']:gulf.addWater(f,'lee','SALT',2000)
    fairway=read(EVIDENCE/'harbour-fairway/survey.json')['transfer']['sharedAnchors']
    old=[0]+[a['oldM'] for a in fairway]
    new=[0]+[a['newM'] for a in fairway]
    for r in read(ATLAS/'harbour-shores.json')['reachIntervals']:
        startM=np.interp(r['fromM'],old,new)
        endM=np.interp(r['toM'],old,new)
        harbour.run(startM,endM,r['leftBank'],r['rightBank'],r['name'])
    landmarks=read(ATLAS/'harbour-landmarks.geojson')['features']
    for f in read(ATLAS/'harbour-berths.geojson')['features']+landmarks:
        p=f['properties'];ring=harbour.pt(coords(f)[0]).astype(np.float32)
        if p.get('kind','berth')!='berth':
            centre=ring[:-1].mean(axis=0)
            harbour.structures.append(dict(kind='marinaBuilding',name=p['name'],x=round(float(centre[0]),2),s=round(float(centre[1]),2),
                heightM=p['heightM'],outline=[p2(v) for v in ring],roofType=p['roofType'],
                buildingClass=p['buildingClass'],heightStatus=p['heightStatus']))
            continue
        harbour.blockedRings.append(ring)
        rectangle=cv2.minAreaRect(ring)
        x,y=rectangle[0]
        for idx,rings in harbour.ringIndex[math.floor(x/360),math.floor(y/360)]:
            if cv2.pointPolygonTest(rings[0],(x,y),False)>=0:
                rings.append(ring)
                harbour.water[idx]['rings'].append([p2(v) for v in ring])
        harbour.structures.append(dict(kind='berth',name=p['name'],x=round(x,2),s=round(y,2),
            heading=round(math.radians(p['axisBearingTrueDeg']),6),width=p['widthM'],length=p['lengthM'],outline=[p2(v) for v in ring]))
    harbour.write()
    branch=uniq(bridge.pt(coords(loops['bikini-bridge-cut'])))
    bridge.shortcuts=dict(line=[p2(p) for p in branch],forkM=round(station(bridge.line,bridge.st,branch[0]),2),rejoinM=round(station(bridge.line,bridge.st,branch[-1]),2))
    jump=loops['causeway']['properties']['bank_to_bank_lonlat']
    axis=metric(jump[1])-metric(jump[0]);axis/=np.linalg.norm(axis)
    bridge.connector('causeway-cut',geographic(metric(jump[0])-axis*3),geographic(metric(jump[1])+axis*3),14,False,'shortcut','Cape Coral Bridge Road')
    cut=bridge.shortcuts
    cut_st=chain(branch)
    launch=bridge.connectors[0]
    along_cut=station(branch,cut_st,np.array(launch['from']))
    launch['stationM']=round(cut['forkM']+(cut['rejoinM']-cut['forkM'])*along_cut/cut_st[-1],2)
    bridge.run(0,1080,'Residential canal banks, homes and private docks','Sheltered basin, docks and seawalls','Bikini Basin')
    bridge.run(1080,bridge.length-500,'River water beyond the bridge approach','Open Caloosahatchee river and waterfront','Caloosahatchee')
    bridge.run(bridge.length-500,bridge.length,'Residential seawalls','Basin approach, docks and seawalls','Basin return')
    # The two road deck centre lines are distinct in the county street inventory.
    roadSource=read(EVIDENCE/'loops/lee-roads.geojson')['features']
    spans={f['properties']['StructureNumber'].strip():f for f in read(ATLAS/'bridges.geojson')['features']}
    approach_ids={76505929:(76530657,'124044 L'),76497939:(76530659,'124065 R')}
    for record in loops['causeway']['properties']['road_crossings']:
        road_id=record['object_id']
        approach_id,span=approach_ids[road_id]
        for part_id in (approach_id,road_id):
            item=next(f for f in roadSource if oid(f)==part_id)
            shape=coords(item)
            lr=uniq(bridge.pt(shape[0] if item['geometry']['type']=='MultiLineString' else shape))
            if lr[-1,0]<lr[0,0]:lr=lr[::-1]
            ss=chain(lr)
            channel=station(lr,ss,bridge.pt(coords(spans[span])))
            def deck_height(at):
                if part_id==approach_id:return 1.85
                # The official navigation span is 55 ft at its centre. The ramps
                # between that control and the two abutments are interpolated.
                return float(np.interp(at,[0,28,max(30,channel-22),min(ss[-1]-2,channel+22),ss[-1]],[1.85,1.85,16.764,16.764,2.2]))
            breaks=np.unique(np.r_[ss,np.linspace(0,ss[-1],math.ceil(ss[-1]/35)+1)])
            for a,b in zip(breaks[:-1],breaks[1:]):
                if b-a<.15:continue
                left,right=along(lr,ss,a),along(lr,ss,b)
                mid=(left+right)/2
                bridge.structures.append(dict(kind='causeway' if part_id==approach_id or b<30 else 'bridge',
                    name=record['street'],x=round(mid[0],2),s=round(mid[1],2),
                    heading=round(math.atan2(*(right-left)),6),width=9.7,length=round(float(np.linalg.norm(right-left)),3),
                    clearanceM=round(deck_height((a+b)/2),3),endClearanceM=[round(deck_height(a),3),round(deck_height(b),3)],
                    sourceId=part_id,line=[p2(left),p2(right)]))
    bridge.write()
    survey=read(ATLAS/'gator-atlas.json');crossings=read(ATLAS/'gator-crossings.geojson')['features']
    with gzip.open(ATLAS/'road-centerlines.geojson.gz','rt') as fp:
        roads={oid(f):f for f in json.load(fp)['features']}
    for c in (gator,gulf):
        # Both compilations share the same WGS84 controls; each has its own local origin.
        c.fresh=round(survey['freshToTidalAtM']*gator.length/survey['lengthM'],2)
        for k,f in enumerate(crossings):
            p=f['properties'];a=p['ramp']
            if a:c.connector('gator-crossing-'+str(k),a['takeoff'],a['landing'],16,True,'main',p['name'])
        for f in crossings:
            p=f['properties'];pt=c.pt(coords(f));u=direction(c.line,c.st,station(c.line,c.st,pt))
            if not p['ramp'] and 'bridge' in p['className']:
                c.structures.append(dict(kind='bridge',name=p['name'],x=round(pt[0],2),s=round(pt[1],2),heading=round(math.atan2(u[1],-u[0]),6),width=9,length=65))
        for f in read(ATLAS/'gator-dry-spans.geojson')['features']:
            p=f['properties']
            c.dry.append(dict(name=p['name'],surface=p['surface'],line=c.relative(coords(f)),fromM=p['fromM'],toM=p['toM'],road=p['isDryRoadDeck']))
        # Open bridge underpasses stay water. A covered boulevard and a
        # photographed weir crest occupy the whole physical cross-section.
        for f in crossings:
            prop=f['properties'];name=prop['name']
            if 'covered road' not in prop['className']:continue
            roadside=[]
            for ref in prop['roads']:
                feature=roads[ref['oid']]
                geometry=coords(feature)
                pts=uniq(c.pt(geometry[0] if feature['geometry']['type']=='MultiLineString' else geometry))
                sta=chain(pts);mark=station(pts,sta,c.pt(ref['wgs84']))
                for lo,hi in [(max(0,mark-72),mark),(mark,min(sta[-1],mark+72))]:
                    u,v=along(pts,sta,lo),along(pts,sta,hi)
                    mid=(u+v)/2;axis=v-u
                    c.structures.append(dict(kind='boulevard',name=name,x=round(mid[0],2),s=round(mid[1],2),
                        heading=round(math.atan2(*axis),6),length=round(np.linalg.norm(axis),2),width=7.2,
                        line=[p2(u),p2(v)],sourceId=ref['oid']))
                local=np.array([along(pts,sta,max(0,mark-50)),along(pts,sta,min(sta[-1],mark+50))])
                roadside.extend(ribbon(local,3.6))
            envelope=cv2.convexHull(np.array(roadside,np.float32))[:,0,:]
            c.obstructions.append(dict(id='covered-'+str(prop['roads'][0]['oid']),name=name,rings=[[p2(q) for q in envelope]]))
        for gap in c.dry:
            name=gap['name']
            if gap['surface']=='physical crest trace':crest=np.array(gap['line'])
            elif 'crest' in gap['surface'] and name in CRESTS:crest=traced_crest(c,ROOT/'gis/shore-surveys/gator-crossings',name)
            else:continue
            crest=bankside_ends(c,crest)
            gap['crestLine']=[p2(q) for q in crest]
            c.obstructions.append(dict(id='crest-'+str(gap['fromM']),name=name,
                rings=[[p2(q) for q in ribbon(crest,.64)]]))
        for i,land in enumerate(weir_nine_abutments(c,ROOT/'gis/shore-surveys/gator-crossings')):
            c.obstructions.append(dict(id=f'weir9-bank-{i}',name='Weir 9 vegetated abutment',rings=[[p2(q) for q in land]]))
        c.blockedRings.extend(np.asarray(area['rings'][0],np.float32) for area in c.obstructions)
        shores=read(ATLAS/'gator-shores.json')
        factor=gator.length/shores['lengthM']
        for r in shores['reachIntervals']:
            c.run(r['fromM']*factor,r['toM']*factor,r['leftClass']+'. '+r['leftBank'],r['rightClass']+'. '+r['rightBank'],r['name'])
        if c is gulf:
            for crossing in tidal_bridges:
                name=crossing['name'];width=crossing['deckWidthM'];spans=crossing['segments']
                for sp in spans:
                    u,v=c.pt(sp['lineWGS84']);mid=(u+v)/2;axis=v-u
                    c.structures.append(dict(kind='bridge',name=name,x=round(mid[0],2),s=round(mid[1],2),
                        heading=round(math.atan2(*axis),6),length=round(float(np.linalg.norm(axis)),3),width=width,
                        pierMode='surveyed',sourceId=crossing['roadObjectId'],line=[p2(u),p2(v)],
                        clearanceM=round(np.mean(sp['renderEndClearanceM']),3),endClearanceM=sp['renderEndClearanceM']))
                for i,pier in enumerate(crossing['supports']):
                    m=pier['stationM']
                    sp=min(spans,key=lambda sp:max(0,sp['fromM']-m,m-sp['toM']))
                    u,v=c.pt(sp['lineWGS84']);axis=v-u;axis/=np.linalg.norm(axis)
                    across=np.array([axis[1],-axis[0]])
                    pt=c.pt(pier['centerWGS84'])
                    height=np.interp(m,[sp['fromM'],sp['toM']],sp['renderEndClearanceM'])
                    c.structures.append(dict(kind='bridgePier',name=name,x=round(pt[0],2),s=round(pt[1],2),
                        heading=round(math.atan2(*axis),6),width=width-.8,length=1.3,heightM=round(height,3)))
                    outline=[p2(pt+side*(width-.8)/2*across+end*.65*axis) for side,end in ((1,1),(-1,1),(-1,-1),(1,-1))]
                    c.obstructions.append(dict(id=crossing['id']+'-pier-'+str(i),name=name+' pier',rings=[outline]))
                for i,fender in enumerate(crossing['navigation']['fenders']):
                    line=c.pt(fender['lineWGS84'])
                    mid=line.mean(axis=0)
                    c.structures.append(dict(kind='fender',name=name+' channel fender',x=round(mid[0],2),s=round(mid[1],2),
                        line=[p2(p) for p in line],width=.7))
                    c.obstructions.append(dict(id=crossing['id']+'-fender-'+str(i),name=name+' channel fender',
                        rings=[[p2(q) for q in ribbon(line,.35)]]))
            c.run(gator.length,gator.length+15239,'Tidal islands and mangroves','Tidal pass and islands','Matlacha Pass')
            c.run(gator.length+15239,gator.length+25327,'Open bay','Causeway islands and open bay','San Carlos Bay')
            c.run(gator.length+25327,c.length,'Open Gulf','Sanibel shore then open Gulf','Gulf approach')
        c.write()

if __name__=='__main__':main()
