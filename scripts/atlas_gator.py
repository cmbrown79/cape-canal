"""Rebuild the Ride 4 Gator Slough GIS atlas from the project's archived public surveys."""
import collections
import heapq
import json
import math
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / 'cook/captures/r28/gator'
RAW = WORK / 'sources'
OUT = ROOT / 'data/atlas'
CITY = ROOT / 'gis/godseye_cape_coral_canals.geojson'
# Local WGS84 tangent-plane axes in metres, used for topology and intersections.
ORIGIN = np.array([-82., 26.69])
A = 6378137.
E2 = .0066943799901413165

def scale(lat):
    angle = np.deg2rad(lat)
    w = np.sqrt(1-E2*np.sin(angle)**2)
    return np.stack([np.cos(angle)*A/w, A*(1-E2)/w**3],axis=-1)*np.pi/180

SCALE = scale(ORIGIN[1])

def xy(ll):
    return (np.asarray(ll)[..., :2]-ORIGIN)*SCALE

def ll(p):
    return (np.asarray(p)/SCALE+ORIGIN).round(7).tolist()

def distance(p, q):
    delta = (np.asarray(q)-p)*scale((p[1]+q[1])/2)
    return float(np.linalg.norm(delta))

def features(name):
    return json.loads((RAW/(name+'.geojson')).read_text())['features']

def graph(fs):
    nodes = collections.defaultdict(list)
    for f in fs:
        g = f['geometry']
        assert g['type']=='LineString'
        pts = g['coordinates']
        a,b = tuple(pts[0]),tuple(pts[-1])
        length = sum(distance(p,q) for p,q in zip(pts,pts[1:]))
        nodes[a].append((b,length,f,False))
        nodes[b].append((a,length,f,True))
    return nodes

def nearest(nodes, pos):
    return min(nodes,key=lambda node:distance(pos,node))

def shortest(nodes, start, end):
    dist = {start:0.}
    prev = {}
    todo = [(0.,start)]
    while todo:
        cost,node=heapq.heappop(todo)
        if cost>dist[node]: continue
        if node==end: break
        for nxt,length,f,rev in nodes[node]:
            new=cost+length
            if new<dist.get(nxt,math.inf):
                prev[nxt]=(node,f,rev)
                dist[nxt]=new
                heapq.heappush(todo,(new,nxt))
    if end not in dist: return [],dist
    path=[]
    while end!=start:
        parent,f,rev=prev[end]
        path.append((f,rev))
        end=parent
    return path[::-1],dist

def marine():
    pieces={}
    for name in ['exit-channels']+['spreader-channel-'+str(i) for i in range(5)]:
        for f in features(name): pieces[f['id']]=f
    return graph(pieces.values())

def intersect(a, b, c, d):
    """Return the two segment parameters for an actual survey-line intersection."""
    ab,cd=b-a,d-c
    denom=ab[0]*cd[1]-ab[1]*cd[0]
    if abs(denom)<1e-8: return None
    delta=c-a
    t=(delta[0]*cd[1]-delta[1]*cd[0])/denom
    u=(delta[0]*ab[1]-delta[1]*ab[0])/denom
    return (t,u) if 0<=t<=1 and 0<=u<=1 else None

def survey_trace():
    nhd=graph(features('gator-flow'))
    channels=marine()
    estuary=(-82.0635898,26.6390026)
    path,_=shortest(nhd,(-81.924833,26.7403521),(-82.0567074,26.6880969))
    def edges(path,source):
        result=[]
        for f,rev in path:
            pts=f['geometry']['coordinates']
            if rev: pts=pts[::-1]
            for a,b in zip(pts,pts[1:]):
                result.append((a,b,source,f['id']))
        return result
    trunk=edges(path,'USGS NHD 6')
    # Take the south-going marine track which actually intersects the Gator flowline.
    start=nearest(channels,[-82.05644,26.68825])
    marine_path,_=shortest(channels,start,estuary)
    coast=edges(marine_path,'Lee Marine 11')
    for i,(a,b,source,oid) in enumerate(trunk):
        if a[0]>-82.055:continue
        for j,(c,d,source2,oid2) in enumerate(coast[:20]):
            hit=intersect(xy(a),xy(b),xy(c),xy(d))
            if hit:
                cross=ll(xy(a)+hit[0]*(xy(b)-xy(a)))
                return trunk[:i]+[(a,cross,source,oid),(cross,d,source2,oid2)]+coast[j+1:]
    raise ValueError('No exact Gator / marine centerline intersection')

def ortho_ll(name, pixel):
    box=json.loads((RAW/('aerial-'+name+'.json')).read_text())['bbox3857']
    x=box[0]+(pixel[0]+.5)/640*(box[2]-box[0])
    y=box[3]-(pixel[1]+.5)/640*(box[3]-box[1])
    return [math.degrees(x/A), math.degrees(2*math.atan(math.exp(y/A))-math.pi/2)]

def project_station(edges, st, coord):
    a=xy([e[0] for e in edges]);b=xy([e[1] for e in edges]);d=b-a
    frac=np.clip(((xy(coord)-a)*d).sum(1)/(d*d).sum(1),0,1)
    error=np.linalg.norm(a+frac[:,None]*d-xy(coord),axis=1)
    i=int(error.argmin())
    return float(st[i]+frac[i]*(st[i+1]-st[i])),float(error[i])

def trace():
    original=survey_trace();st=station_table(original)
    # The generalized NHD axis grazes the southern end of the Andalusia crest.
    # Put its local axis through the midpoint of the crest visible in the ortho.
    observed=ortho_ll('andalusia',(384,242))
    center,_=project_station(original,st,observed)
    offset=xy(observed)-xy(locate(original,st,center))
    knots=sorted(set([12.,*st[st>12.],center,*np.arange(center-135,center+136,10)]))
    def shifted(s):
        w=.5*(1+math.cos(math.pi*(s-center)/135)) if abs(s-center)<135 else 0
        return ll(xy(locate(original,st,s))+w*offset)
    edges=[]
    for a,b in zip(knots,knots[1:]):
        i=np.searchsorted(st,(a+b)/2)-1
        source=original[i][2]
        if abs((a+b)/2-center)<135:source+=' + Lee 2025 crest registration'
        edges.append((shifted(a),shifted(b),source,original[i][3]))
    return edges

def geom_parts(g):
    return g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]

class Water:
    def __init__(self,tag,f,part):
        g=f['geometry'];coords=geom_parts(g)[part]
        self.rings=[xy(np.array(r)[:,:2]).astype('float32') for r in coords]
        self.low,self.high=self.rings[0].min(0),self.rings[0].max(0)
        self.oid=f['properties']['OBJECTID']
        self.part=part
        self.name=f['properties'].get('NAME') or f['properties'].get('Name')
        self.tag=tag
        self.key=(tag,self.oid,part)
    def test(self,coords):
        near=np.flatnonzero(((coords>=self.low)&(coords<=self.high)).all(1))
        return [i for i in near if cv2.pointPolygonTest(self.rings[0],tuple(coords[i]),False)>=0 and
                all(cv2.pointPolygonTest(h,tuple(coords[i]),False)<0 for h in self.rings[1:])]

def water_sources():
    out=[]
    city=json.loads(CITY.read_text())['features']
    for f in city:
        if f['properties']['OBJECTID'] in (5612,2756,2685,2587,2637,2419,2683,2682,2747):
            out.extend(Water('city',f,i) for i in range(len(geom_parts(f['geometry']))))
    county={}
    for name in ['mouth-water','west-hydro','trunk-water','hydro-gap']:
        for f in features(name):
            if f['properties']['TYPE']=='WATER':
                county[f['id']]=f
    for f in county.values():
        out.extend(Water('county',f,i) for i in range(len(geom_parts(f['geometry']))))
    return out

def station_table(edges):
    lens=[distance(a,b) for a,b,_,_ in edges]
    return np.r_[0.,np.cumsum(lens)]

def locate(edges,stations,s):
    idx=np.clip(np.searchsorted(stations,s,side='right')-1,0,len(edges)-1)
    a,b,_,_=edges[idx]
    return (np.array(a)+(np.array(b)-a)*((s-stations[idx])/(stations[idx+1]-stations[idx]))).round(7).tolist()

def shore_classes(edges,st):
    # Midpoint sections of at most 1 m identify coverage intervals. Position uncertainty 1 m.
    sample=np.linspace(0,st[-1],math.ceil(st[-1])+1)
    points=np.asarray([edges[0][0]]+[e[1] for e in edges])
    mid=(sample[:-1]+sample[1:])*.5
    coords=xy(np.column_stack([np.interp(mid,st,points[:,k]) for k in range(2)]))
    water=water_sources();keys=[None]*len(mid)
    for w in water:
        for i in w.test(coords):
            if keys[i] is None:keys[i]=w.key
    spans=[]
    for i,k in enumerate(keys):
        if i==0 or k!=keys[i-1]:spans.append([sample[i],sample[i+1],k])
        else:spans[-1][1]=sample[i+1]
    return spans,{w.key:w for w in water}

def road_crossings(edges,st,road_features):
    rows=[];ep=xy([e[0] for e in edges]);eq=xy([e[1] for e in edges])
    for f in road_features:
        g=f['geometry'];lines=g['coordinates'] if g['type']=='MultiLineString' else [g['coordinates']]
        for line in lines:
            pts=xy(line)
            if np.any(pts.max(0)<np.minimum(ep,eq).min(0)) or np.any(pts.min(0)>np.maximum(ep,eq).max(0)):continue
            for c,d in zip(pts,pts[1:]):
                mask=np.all(np.maximum(ep,eq)>=np.minimum(c,d),axis=1)&np.all(np.minimum(ep,eq)<=np.maximum(c,d),axis=1)
                for i in np.flatnonzero(mask):
                    hit=intersect(ep[i],eq[i],c,d)
                    if hit:
                        s=st[i]+hit[0]*(st[i+1]-st[i])
                        rows.append((round(s,2),f['properties']['STREET'],f['id'],locate(edges,st,s)))
    return sorted(rows)


def feature(geometry, coordinates, **properties):
    return dict(type='Feature',properties=properties,geometry=dict(type=geometry,coordinates=coordinates))

def put(name, value):
    (OUT/name).write_text(json.dumps(value,indent=2,allow_nan=False)+'\n')

def section(edges,st,a,b):
    pts=[locate(edges,st,a)]
    pts.extend(edges[i][0] for i in np.flatnonzero((st[:-1]>a+.002)&(st[:-1]<b-.002)))
    pts.append(locate(edges,st,b))
    return pts

# Original 2025 imagery read in a route-aligned strip, resolution approximately 1–2 m.
# Intervals describe visible dry deck/median or the crest at water level, not either abutment span.
SITES=[
 ('garden','Garden Boulevard','GARDEN BLVD','covered road, portal clearance unverified',[(276,299,'road surface and median')]),
 ('east-gator','East Gator Circle','EAST GATOR CIR','covered road, portal clearance unverified',[(1187,1210,'road surface and median')]),
 ('west-gator','West Gator Circle','WEST GATOR CIR','covered road, portal clearance unverified',[(2844,2867,'road surface and median')]),
 ('andalusia','Andalusia Boulevard / Weir 19','ANDALUSIA BLVD','weir and fixed bridge',[(3584,3586,'control crest'),(3599,3609,'bridge deck')]),
 ('chiquita','Chiquita Boulevard / Weir 4','CHIQUITA BLVD N','fixed bridge and labyrinth weir',[(9146,9157,'bridge deck'),(9159,9165,'control crest envelope')]),
 ('el-dorado','El Dorado Boulevard','EL DORADO BLVD N','fixed bridge, underpass clearance unverified',[(11122,11143,'bridge deck and median')]),
 ('burnt-store','Burnt Store Road / Weir 11','BURNT STORE RD N','weir upstream of two highway bridges',[(12958,12960,'control crest'),(12965,12985,'east bridge deck'),(12997,13009,'west bridge deck')]),
 ('old-burnt','Old Burnt Store Road','OLD BURNT STORE RD N','two fixed bridges, underpass clearance unverified',[(14820,14831,'east bridge deck'),(14834,14845,'west bridge deck')])
]

def width_at(w,p,normal):
    crossings=[]
    for ring in w.rings:
        q=ring[:-1].astype(float)-p;v=ring[1:].astype(float)-ring[:-1]
        den=normal[0]*v[:,1]-normal[1]*v[:,0]
        ok=abs(den)>1e-8
        q,v,den=q[ok],v[ok],den[ok]
        t=(q[:,0]*v[:,1]-q[:,1]*v[:,0])/den
        u=(q[:,0]*normal[1]-q[:,1]*normal[0])/den
        crossings.extend(t[(u>=0)&(u<1)])
    left=[v for v in crossings if v<0];right=[v for v in crossings if v>0]
    return min(right)-max(left) if left and right else None

def navigation_metrics(e,st,sp,water):
    positions=np.arange(0,st[-1],25.);pts=xy([locate(e,st,s) for s in positions])
    bearings=np.arctan2(np.diff(pts[:,0]),np.diff(pts[:,1]))
    yaw=abs(np.degrees(np.angle(np.exp(1j*(bearings[2:]-bearings[:-2])))))
    accepted=[]
    for i in np.argsort(-yaw):
        if yaw[i]<30:break
        s=positions[i+1]+12.5
        if all(abs(s-p)>100 for p in accepted):accepted.append(float(s))
    widths=[]
    for s in np.arange(50,st[-1]-50,50):
        k=next(k for a,b,k in sp if a<=s<b)
        if k is None:continue
        direction=xy(locate(e,st,s+5))-xy(locate(e,st,s-5))
        normal=np.array([-direction[1],direction[0]])/np.linalg.norm(direction)
        w=width_at(water[k],xy(locate(e,st,s)),normal)
        if w:widths.append(w)
    return dict(turns30deg=int(len(accepted)),turnsPerKm=round(len(accepted)/(st[-1]/1000),2),
                turnStationsM=sorted(accepted),crossSectionSamples=len(widths),
                polygonWidthP10P50P90M=np.percentile(widths,[10,50,90]).round(1).tolist(),
                method='25 m course sampling. A 30-degree heading change over 50 m counts once within 100 m. Widths cut the containing mapped footprint every 50 m, including named polygon seams. They measure shore-to-shore water, not unobstructed racing width.')

def build():
    OUT.mkdir(parents=True,exist_ok=True)
    e=trace();st=station_table(e);length=float(st[-1]);sp,water=shore_classes(e,st)
    hits=road_crossings(e,st,features('all-road-hits'));nbi=features('national-bridges')
    trunk=st[next(i for i,v in enumerate(e) if v[2]=='Lee Marine 11')]
    route=feature('LineString',[e[0][0]]+[v[1] for v in e],routeId='gator-endurance',name='Gator Slough to Matlacha Pass',direction='east to west, then south down North Spreader',
        lengthM=round(length,2),startWGS84=e[0][0],endWGS84=e[-1][1],endWaterbody='Matlacha Pass',endHydroPolyOID=16998,lastLeeMarineOID=e[-1][3],outgoingLeeMarineOID=31118004,
        status='atlas candidate; known structures and unresolved clearances in gator-crossings.geojson')
    put('gator-route.geojson',route)
    groups=[];i=0
    while i<len(e):
        a=i;src,oid=e[i][2:]
        while i<len(e) and e[i][2:]==(src,oid):i+=1
        groups.append(feature('LineString',[e[a][0]]+[v[1] for v in e[a:i]],source=src,objectId=oid,fromM=round(st[a],3),toM=round(st[i],3)))
    put('gator-survey.geojson',dict(type='FeatureCollection',features=groups))
    properties={f['properties']['OBJECTID']:f['properties'] for f in json.loads(CITY.read_text())['features']}
    reaches=[];bridge_gaps=[]
    for a,b,k in sp:
        w=water.get(k);props=properties.get(w.oid,{}) if w and w.tag=='city' else {}
        if not w:bridge_gaps.append([round(a,1),round(b,1)])
        name=w.name if w else 'Covered road crossing'
        if not name:name='Unnamed tidal south-opening channel'
        contributing=sorted({int(ed[3]) for i,ed in enumerate(e) if st[i]<b and st[i+1]>a})
        reaches.append(feature('LineString',section(e,st,a,b),name=name,polygonSource=w.tag if w else None,polygonOID=w.oid if w else None,
            polygonPart=w.part if w else None,cityBasin=props.get('Basin'),cityNavigationSystem=props.get('NAV_SYST'),cityWaterType=props.get('WATER_TYPE'),sourceLineOIDs=contributing,
            fromM=round(a,2),toM=round(b,2),basis='1 m mapped-footprint classification, city first, county water second; road survey independent'))
    put('gator-reaches.geojson',dict(type='FeatureCollection',features=reaches))
    controls=[];spans=[]
    for key,name,street,kind,intervals in SITES:
        a,b=intervals[0][0],intervals[-1][1];s=(a+b)/2
        roads=[dict(oid=int(oid),stationM=float(at),wgs84=pt) for at,n,oid,pt in hits if n==street]
        bridges=[]
        for f in nbi:
            at,offset=project_station(e,st,f['geometry']['coordinates'])
            if abs(at-s)<65 and offset<65:
                p=f['properties'];bridges.append(dict(oid=f['id'],structure=p['STRUCTURE_NUMBER_008'],facility=p['FACILITY_CARRIED_007'],feature=p['FEATURES_DESC_006A']))
        siting=('required control bypass' if 'weir' in kind else 'conditional covered-road connector' if kind.startswith('covered') else 'underpass study; no ramp proposed')
        limits=None
        if not siting.startswith('underpass'):
            limits=dict(takeoffM=a-8,landingM=b+8,takeoff=locate(e,st,a-8),landing=locate(e,st,b+8),
                baselineSeparationM=b-a+16,basis='Illustrative water anchors 8 m outside the complete obstacle envelope; flight and headroom untested.')
            assert all(any(lo<=at<hi and k for lo,hi,k in sp) for at in [a-8,b+8])
        crests=[(lo,hi) for lo,hi,what in intervals if 'crest' in what]
        structure_station=(sum(crests[0])/2 if crests else s)
        controls.append(feature('Point',locate(e,st,structure_station),name=name,className=kind,fromM=a,toM=b,stationM=structure_station,pointRepresents='control crest on route' if crests else 'road envelope midpoint',roads=roads,
            bridgeInventory=bridges,disposition=siting,ramp=limits,evidence='cook/captures/r28/gator/sources/aerial-'+key+'.jpg'))
        for lo,hi,what in intervals:
            spans.append(feature('LineString',section(e,st,lo,hi),name=name,surface=what,fromM=lo,toM=hi,lengthM=hi-lo,
                isDryRoadDeck='crest' not in what,uncertaintyM=2,roadOIDs=[r['oid'] for r in roads],
                basis='Lee 2025 orthophoto registered to alignment. Decks can have water below. Crest exposure varies by stage.'))
    # Stepped crest visible against both banks at three different water stages.
    pixels=[(184,386),(201,377),(212,370),(227,361),(242,350),(253,341),
            (268,331),(279,321),(292,311),(302,302),(311,295)]
    crest=[ortho_ll('weir9-2020',p) for p in pixels]
    intersections=[]
    for c,d in zip(crest,crest[1:]):
        for i,(a,b,_,_) in enumerate(e):
            if 7000<st[i]<7500:
                hit=intersect(xy(a),xy(b),xy(c),xy(d))
                if hit:intersections.append(st[i]+hit[0]*(st[i+1]-st[i]))
    assert len(intersections)==1
    center=intersections[0]
    lo,hi=sorted([project_station(e,st,c)[0] for c in [crest[0],crest[-1]]])
    limits=dict(takeoffM=round(lo-8,1),landingM=round(hi+8,1),takeoff=locate(e,st,lo-8),
                landing=locate(e,st,hi+8),baselineSeparationM=round(hi-lo+16,1),
                basis='Conservative whole-crest envelope in the direction of travel. A narrower funnel needs a separate lateral clearance and flight check.')
    controls.append(feature('Point',locate(e,st,center),name='Gator Slough Weir 9',stationM=round(center,1),fromM=round(lo,1),toM=round(hi,1),
        className='diagonal stepped weir without a road',disposition='required control bypass',ramp=limits,
        evidence='Lee 2015, 2020 and 2026 orthophotos and CHNEP task 5d figure 1; crest vertices read on the 2020 frame',crestDigitizedPixels=pixels))
    spans.append(feature('LineString',np.array(crest).round(7).tolist(),name='Gator Slough Weir 9',surface='physical crest trace',
        fromM=round(lo,1),toM=round(hi,1),lengthM=round(sum(distance(a,b) for a,b in zip(crest,crest[1:])),1),
        routeIntersectionM=round(center,1),isDryRoadDeck=False,uncertaintyM=3,roadOIDs=[],
        basis='Actual transverse crest traced in 2020 orthophoto. Station interval is its along-course projection. Exposure varies with water level.'))
    for site in controls:
        p=site['properties'];lo,hi=p['fromM'],p['toM']
        p['surveyLineOIDs']=sorted({int(v[3]) for i,v in enumerate(e) if st[i]<hi and st[i+1]>lo})
        p['nearbyWaterFootprints']=[dict(layer=k[0],oid=k[1],part=k[2]) for k in sorted(
            {k for a,b,k in sp if k and a<hi+12 and b>lo-12})]
        p['navigationType']='water-control weir' if 'weir' in p['className'] else 'road'
    controls.sort(key=lambda f:f['properties']['stationM'])
    put('gator-crossings.geojson',dict(type='FeatureCollection',features=controls))
    put('gator-dry-spans.geojson',dict(type='FeatureCollection',features=spans))
    switch=project_station(e,st,ortho_ll('burnt-store',(383,315)))[0]
    metrics=navigation_metrics(e,st,sp,water)
    course=json.loads((ROOT/'data/gator.json').read_text())
    named_city=sum(b-a for a,b,k in sp if k and k[0]=='city' and k[1] in [5612,2756,2683,2682])
    named_county=sum(b-a for a,b,k in sp if k and k[0]=='county' and water[k].name=='Gator Slough Canal')
    audit=dict(cityGatorFootprintM=round(named_city,1),additionalCountyGatorFootprintM=round(named_county,1),
        namedGatorFootprintTotalM=round(named_city+named_county,1),routeId='gator-endurance',lengthM=round(length,2),gatorJunctionM=round(trunk,2),junctionWGS84=locate(e,st,trunk),
        northSpreaderAndPassM=round(length-trunk,2),target12_8kmWGS84=locate(e,st,12800),target12_8kmLocation='fresh FW-6, east of Weir 11',
        freshToTidalAtM=round(switch,1),freshApproxPct=round(100*switch/length,1),tidalApproxPct=round(100*(length-switch)/length,1),
        cityNamedGatorOIDs=[5612,2756,2683,2682],linkWaterOIDs=[2685,2587,2637,2419],spreaderOID=2747,countyExitWaterOIDs=[14929,13208,16998],
        inheritedSaltPreview=dict(cityOID=course['source']['objectId'],axialLengthM=course['length'],measure='previous game axis station; distinct from this curving route distance'),
        start=route['properties']['startWGS84'],finish=route['properties']['endWGS84'],lastChannelOID=31118016,nextChannelOID=31118004,
        mappedFootprintGapsM=bridge_gaps,mappedFootprintGapTotalM=round(sum(b-a for a,b in bridge_gaps),1),
        approximateContinuousWaterClassification='Archived 1 m cross-check excludes county HIDDEN polygons. Road surfaces and weirs are checked independently even where GIS depicts continuous water.',
        fullThrottleReferenceMinutes=round((switch/(78*.44704)+(length-switch)/(85*.44704))/60,2),
        estimatedMinutesAt55to70mph=[round(length/(v*.44704*60),1) for v in (70,55)],
        fullThrottleBasis='Fresh/salt unboosted 78/85 mph base caps in app/race.js. Elapsed race time remains untested.',
        requiredWeirBypasses=4,positionedWeirBypasses=4,conditionalCoveredRoads=3,bridgeOnlySites=2,
        designerAssessment=dict(recognition='High. Gator Slough, the Burnt Store weir, North Spreader and Matlacha Pass.',
            dressingCost='High. Long freshwater flood-control corridor, residential bends, salt transition, mangrove outer edge and tidal opening.',
            rhythm='Straight freshwater opening, two orthogonal interior turns, late southbound technical run. Most measured turns occur after North Spreader.',
            overtaking='Broad tidewater supports passing. Narrow freshwater reaches, protected structures and shoreline pinch points constrain safe race lines.',
            shortcut='No surveyed full-loop shortcut. Shallow mangrove breaches have no demonstrated continuous racing corridor.',
            buildDisposition='Advance to level-design review. At the two fixed-bridge-only sites survey headroom. Validate all selected landings and the long Burnt Store and Weir 9 bypass envelopes in the motor before construction.'),
        currentBoatLocksVerified=0,formerLift='Former Ceitus lift site on the tidal leg; 2025 image shows an open cut.',
        shorelineMetrics=metrics)
    put('gator-atlas.json',audit)
    assert len(hits)==14 and route['geometry']['coordinates'][-1]==[-82.0635898,26.6390026]
    assert {k[1] for _,_,k in sp if k and k[0]=='city'}=={5612,2756,2685,2587,2637,2419,2683,2682,2747}
    assert len(bridge_gaps)==2 and sum(b-a for a,b in bridge_gaps)<60
    assert all(a[1]==b[0] for a,b in zip(e,e[1:]))
    print(json.dumps({k:audit[k] for k in ('lengthM','gatorJunctionM','northSpreaderAndPassM','freshToTidalAtM','estimatedMinutesAt55to70mph','shorelineMetrics')},indent=2))

if __name__=='__main__':build()
