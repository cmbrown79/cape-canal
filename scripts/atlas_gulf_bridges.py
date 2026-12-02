"""Register two Gulf bridge decks to county roads and 2025 orthophotos. Offline rebuild."""
import hashlib
import json
import math

import numpy as np

from atlas_grid import Grid, ROOT, geographic, metric
from atlas_waterproof import gaps

EVIDENCE = ROOT / 'cook/captures/r29/gulf-bridges'
OUTPUT = ROOT / 'data/atlas/gulf-bridges.json'
COAST_PILOT = 'https://nauticalcharts.noaa.gov/publications/coast-pilot/files/cp5/CPB5_C04_WEB.pdf'
INSPECTION = 'https://www.leegov.com/tolls/Documents/Reports/2025%20Lee%20County%20General%20Inspection%20of%20Transportation%20Facilities%20Final.pdf'
# Picks are pixels (east/right, south/down) on the archived county exports. A pick
# identifies a transverse feature. Its station is projected onto the road polyline.
BRIDGES = {
    'matlacha': dict(number='124134', name='Matlacha Pass / Pine Island Road', road=76486368,
                     ends=[[317,810],[841,174]], shores=[[317,810],[841,174]],
                     fenders=[[569,552],[613,500]], span=[[558,565],[625,484]],
                     supports=[[558,565],[625,484]], supportNames=['rest pier','bascule pier'],
                     spanType='single-leaf bascule', lands=['West Island','mainland approach'],
                     coastPilotFeet=9, paragraph=309),
    'sanibel': dict(number='124116', name='Sanibel Causeway / Structure A', road=76530675,
                    ends=None, shores=[[409,641],[1548,277]],
                    fenders=[[1007,448],[1073,427]], span=[[997,452],[1081,425]],
                    # Only include support axes with identifiable cap projections along
                    # the shadowed rail. Other recorded spans remain uninstantiated.
                    supports=[[588,584],[672,557],[755,530],[839,503],[997,452],[1081,425],
                              [1325,347],[1407,321],[1491,295]],
                    supportNames=None, spanType='fixed high span',
                    lands=['Causeway Island A approach fill','Punta Rassa mainland approach fill'],
                    coastPilotFeet=70, paragraph=268),
}
# Visible fender faces, from the north side of the deck to the south. Join
# the two visible halves across the road shadow/occlusion only.
FENDER_PIXELS = {
    'matlacha': [[[487,507],[515,515],[543,531],[595,576],[622,600],[645,627],[660,654]],
                 [[556,421],[561,440],[577,466],[594,482],[648,535],[676,556],[702,568],[729,574]]],
    'sanibel': [[[977,375],[986,384],[996,405],[1007,439],[1014,470],[1017,490],[1015,506],[1008,523]],
                [[1057,352],[1056,367],[1061,390],[1070,415],[1081,449],[1088,462],[1103,478]]]
}


def load(path):
    return json.loads(path.read_text())


def wgs(xy):
    return geographic(xy).round(8).tolist()


def chain(points):
    return np.r_[0., np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]


def at(points, stations, m):
    return np.array([np.interp(m, stations, v) for v in points.T])


def station(points, stations, xy):
    legs = np.diff(points, axis=0)
    t = np.clip(np.sum((xy-points[:-1])*legs, axis=1)/np.sum(legs*legs, axis=1), 0, 1)
    i = np.argmin(np.linalg.norm(points[:-1]+t[:,None]*legs-xy, axis=1))
    return float(stations[i]+t[i]*(stations[i+1]-stations[i]))


def section(points, stations, a, b):
    return np.vstack([at(points, stations, a), points[(stations>a)&(stations<b)], at(points, stations, b)])


def plate_point(plate, pick):
    x0,y0,x1,y1 = plate['bbox']
    w,h = plate['size']
    x = x0+pick[0]/w*(x1-x0)
    y = y1-pick[1]/h*(y1-y0)
    return metric([math.degrees(x/6378137), math.degrees(math.atan(math.sinh(y/6378137)))])


def cross(a,b):
    return a[0]*b[1]-a[1]*b[0]


def intersections(deck, stations, route):
    hits = []
    for i,(a,b) in enumerate(zip(deck,deck[1:])):
        v=b-a
        for p,q in zip(route,route[1:]):
            u=q-p
            det=cross(v,u)
            if abs(det)<1e-8:
                continue
            t=cross(p-a,u)/det
            f=cross(p-a,v)/det
            if 0<=t<=1 and 0<=f<=1:
                hits.append(stations[i]+t*np.linalg.norm(v))
    return hits


def separation(a,b):
    if intersections(a,chain(a),b):
        return 0.
    def point_dist(p,line):
        v=np.diff(line,axis=0)
        t=np.clip(np.sum((p-line[:-1])*v,axis=1)/np.sum(v*v,axis=1),0,1)
        return np.min(np.linalg.norm(line[:-1]+t[:,None]*v-p,axis=1))
    return min(min(point_dist(p,a) for p in b),min(point_dist(p,b) for p in a))


def channel_run(key,plate,route,center,grid):
    faces=[np.array([plate_point(plate,p) for p in line]) for line in FENDER_PIXELS[key]]
    rs=chain(route)
    m=station(route,rs,center)
    a,b=m-90,m+90
    old=section(route,rs,a,b)
    entry=(faces[0][0]+faces[1][0])/2
    exit_point=(faces[0][-1]+faces[1][-1])/2
    def lead(p):
        direction=p-center
        return p+14*direction/np.linalg.norm(direction)
    candidate=np.array([old[0],lead(entry),entry,center,exit_point,lead(exit_point),old[-1]])
    radius=math.hypot(1.6,.72)
    def audit(path):
        distance=min(separation(path,face) for face in faces)
        return dict(minDistanceToFenderTraceM=round(float(distance),2),
                    hullDiskMarginM=round(float(distance-radius),2),
                    fenderIntersections=sum(len(intersections(face,chain(face),path)) for face in faces))
    # Check all paths of a rectangle enclosing the swept hull disk for each
    # leg, including its ends. County shoreline vector crossings are exact.
    for p,q in zip(candidate,candidate[1:]):
        u=(q-p)/np.linalg.norm(q-p)
        side=np.array([-u[1],u[0]])*radius
        p=p-radius*u
        q=q+radius*u
        corners=[p+side,q+side,q-side,p-side,p+side]
        assert not any(gaps(grid,i,j) for i,j in zip(corners,corners[1:])),key
    checked=audit(candidate)
    assert checked['hullDiskMarginM']>3,key
    return dict(fenders=[dict(lineWGS84=wgs(f)) for f in faces],
                archivedRoute=audit(old),hullBoundingRadiusM=round(radius,3),
                recommendedRouteSplice=dict(source='data/atlas/gulf-extension.geojson',
                     fromExtensionM=round(a,3),toExtensionM=round(b,3),lineWGS84=wgs(candidate),
                     countyWaterChecked=True,**checked))


def compile_bridge(key, spec, sources, elevations, route,grid):
    plate = sources['plates'][key]
    roads = {f['properties']['OBJECTID']:metric(f['geometry']['coordinates'])
             for f in sources['roads']['features']}
    road = roads[spec['road']]
    if road[0,0]>road[-1,0]:
        road = road[::-1]
    road_m = chain(road)

    def pick(pixel):
        return station(road, road_m, plate_point(plate,pixel))

    start,end = map(pick,spec['ends']) if spec['ends'] else (0.,road_m[-1])
    deck = section(road,road_m,start,end)
    ss = chain(deck)
    length = float(ss[-1])

    def marks(pixels):
        return [float(np.clip(pick(p)-start,0,length)) for p in pixels]

    def pos(m):
        return wgs(at(deck,ss,m))

    span = marks(spec['span'])
    fenders = marks(spec['fenders'])
    shores = marks(spec['shores'])
    support_m = marks(spec['supports'])
    row = next(f for f in sources['nbi']['features']
               if f['properties']['STRUCTURE_NUMBER_008']==spec['number'])
    nbi = row['properties']
    width = nbi['NAV_HORR_CLR_MT_040']
    center = sum(fenders)/2
    opening = [center-width/2,center+width/2]
    limit = min(nbi['NAV_VERT_CLR_MT_039'],spec['coastPilotFeet']*.3048)
    assert span[0]<opening[0]<opening[1]<span[1]
    assert all(m<opening[0] or m>opening[1] for m in support_m)
    assert abs(length-nbi['STRUCTURE_LEN_MT_049'])<3
    assert abs((span[1]-span[0])-nbi['MAX_SPAN_LEN_MT_048'])<2
    assert abs((fenders[1]-fenders[0])-width)<2.5
    hits=intersections(deck,ss,route)
    assert len(hits)==1, (key,hits)
    crossing=hits[0]
    signed_margin=min(crossing-opening[0],opening[1]-crossing)
    assert signed_margin>1.0,(key,signed_margin)
    county=elevations['county']['results']['samples']
    grounds={v['locationId']:float(v['value'])*.3048 for v in county}
    if key=='matlacha':
        bank_heights=[grounds[2],grounds[3]]
        approach_lines=[section(road,road_m,start-28,start),section(road,road_m,end,end+28)]
        approach_ids=[spec['road']]*2
    else:
        bank_heights=[float(elevations['usgsWestSanibel'][-1][1]['value']),grounds[11]]
        approach_ids=[76530672,76530678]
        before,after=(roads[k] for k in approach_ids)
        assert np.linalg.norm(before[-1]-deck[0])<.1 and np.linalg.norm(after[0]-deck[-1])<.1
        sb,sa=chain(before),chain(after)
        approach_lines=[section(before,sb,sb[-1]-45,sb[-1]),section(after,sa,0,45)]
    # Visual low-chord approximation for the game's 0.65 m slab. Only the
    # channel clearance is documented. Bare-earth measurements are landward.
    height_m=[0.,span[0],span[1],length]
    heights=[bank_heights[0]-.65,limit,limit,bank_heights[1]-.65]

    def clearance(m):
        return round(float(np.interp(m,height_m,heights)),3)

    stations=sorted(set([0.,length,*map(float,ss),*span,*shores,*support_m]))
    segments=[]
    for a,b in zip(stations,stations[1:]):
        if b-a<1e-6:
            continue
        m=(a+b)/2
        segments.append(dict(lineWGS84=[pos(a),pos(b)],fromM=round(a,3),toM=round(b,3),
                             role=spec['spanType'] if span[0]<m<span[1] else 'approach-deck',
                             below='water' if shores[0]<m<shores[1] else 'land-fill',
                             renderEndClearanceM=[clearance(a),clearance(b)]))
    supports=[]
    for i,m in enumerate(support_m):
        name=spec['supportNames'][i] if spec['supportNames'] else 'pier cap'
        supports.append(dict(kind=name,stationM=round(m,2),centerWGS84=pos(m),
                             platePixel=spec['supports'][i]))
    return dict(id=key,structureNumber=spec['number'],name=spec['name'],roadObjectId=spec['road'],
                inventoryObjectId=nbi['OBJECTID'],inventoryAnchorWGS84=row['geometry']['coordinates'],
                deckWidthM=nbi['DECK_WIDTH_MT_052'],lengthM=round(length,2),
                inventoryLengthM=nbi['STRUCTURE_LEN_MT_049'],inventorySpans={
                    'main':nbi['MAIN_UNIT_SPANS_045'],'approach':nbi['APPR_SPANS_046']},
                maxInventorySpanM=nbi['MAX_SPAN_LEN_MT_048'],segments=segments,supports=supports,
                approaches=[dict(name=name,roadObjectId=oid,lineWGS84=wgs(line),below='land-fill',
                                 sampledRoadElevationNAVD88M=round(h,3))
                            for name,oid,line,h in zip(spec['lands'],approach_ids,approach_lines,bank_heights)],
                navigation=dict(spanType=spec['spanType'],spanEndWGS84=[pos(m) for m in span],
                                fenderAxisCrossingsWGS84=[pos(m) for m in fenders],
                                clearLineWGS84=[pos(m) for m in opening],centerWGS84=pos(center),
                                clearWidthM=width,verticalClearanceM=round(limit,3),
                                inventoryVerticalM=nbi['NAV_VERT_CLR_MT_039'],
                                coastPilotClearanceFt=spec['coastPilotFeet'],coastPilotParagraph=spec['paragraph'],
                                **channel_run(key,plate,route,at(deck,ss,center),grid)),
                routeCrossing=dict(wgs84=pos(crossing),stationM=round(crossing,2),
                                   offsetFromOpeningCenterM=round(crossing-center,2),
                                   nearestOpeningEdgeAlongDeckM=round(signed_margin,2)),
                registration=dict(plate=key+'-2025.jpg',deckEndPixels=spec['ends'],
                                  endControl='shore abutments on plate' if spec['ends'] else 'county bridge road-feature endpoints',
                                  shorelinePixels=spec['shores'],spanEndPixels=spec['span'],fenderPixels=spec['fenders']))


def main():
    sources=load(EVIDENCE/'sources.json')
    elevations=load(EVIDENCE/'approach-ground.json')
    route_file=ROOT/'data/atlas/gulf-extension.geojson'
    route=metric(load(route_file)['geometry']['coordinates'])
    gulf=ROOT/'cook/captures/r28/gulf'
    grid=Grid(20,load(gulf/'tidal-water.geojson')['features']+load(gulf/'outer-county.geojson')['features'])
    bridges=[compile_bridge(k,v,sources,elevations,route,grid) for k,v in BRIDGES.items()]
    doc=dict(schemaVersion=1,crs='WGS84 longitude, latitude (EPSG:4326)',stationOrigin='West deck end; metres along county road',
             sources=dict(countyRoads=sources['roads']['url'],federalInventory=sources['nbi']['url'],
                          floridaInventory=(ROOT/'cook/captures/r28/gulf/structures-source.txt').read_text().strip(),
                          countyInspection=INSPECTION+'#page=78',coastPilot=COAST_PILOT,
                          plates={k:v['url'] for k,v in sources['plates'].items()},
                          localEvidence='cook/captures/r29/gulf-bridges/',
                          extensionSha256=hashlib.sha256(route_file.read_bytes()).hexdigest()),
             renderNotes=[
                 'Each segment is a deck chord. Transform both endpoints using the course projection. Build supports only at explicit centerWGS84 rows; omitted bearings and individual piles are unlocated.',
                 'The clear line runs along the deck, between limits of the navigation opening. Keep supports and their footprints outside it. Render the closed bascule above the Matlacha opening.',
                 'Fender lines follow the visible plate edges, joined across the deck occlusion. Splice both navigation.recommendedRouteSplice lines into the identified original Gulf extension from higher to lower station before generating gates. The hull margin subtracts the circumscribed radius of the 3.2 by 1.44 m hull.',
                 'renderEndClearanceM is a visual low-chord interpolation. The channel uses the lower of the NBI clearance and charted high-water clearance. At the land ends the visual datum approximates NAVD88 zero and the mesh slab is 0.65 m thick. Landward DEM points predate storm repairs. These are not as-built deck grades.',
                 'The fill under the east and west ends of Sanibel A is visible in the 2025 plate. It is distinct from the abutments. Approach lines are short road continuations on land.'
             ],bridges=bridges)
    OUTPUT.write_text(json.dumps(doc,indent=2,allow_nan=False)+'\n')
    for b in bridges:
        print(b['name'],b['lengthM'],'m;',len(b['segments']),'deck chords;',b['routeCrossing'])


if __name__=='__main__':
    main()
