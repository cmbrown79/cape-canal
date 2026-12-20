"""Join a ride in the local metric frame to projected county property polygons.
Usage: python3 scripts/join-shore.py eureka-demo gis/shore-surveys/demo
Input polygons must be WGS84 GeoJSON with no personal/address fields.
"""
from pathlib import Path
from math import hypot
import sys,json,collections
from urllib.parse import parse_qs, urlsplit
from PIL import Image
from statistics import median
from math import radians,asinh,tan
from shore_survey import project,inside
ride,path=sys.argv[1],Path(sys.argv[2])
course=json.loads(Path('data/rides',ride+'.json').read_text())
line=course['atlas']['line']
tiles=[path]+sorted(f.parent for f in path.glob('*/source.json'))
controls=path/'bank-ties.json'
ties=json.loads(controls.read_text())['ties'] if controls.exists() else {}


def polygons(name):
    # A parcel crossing a tile seam is returned in full on both requests.
    # Never attach a second copy or accept conflicting survey revisions.
    seen={}
    for tile in tiles:
        data=json.loads((tile/(name+'.geojson')).read_text())
        assert not data.get('properties',{}).get('exceededTransferLimit')
        assert not data.get('exceededTransferLimit')
        for f in data['features']:
            key=f['id']
            if key in seen:
                assert seen[key]==f,(name,key,'tile mismatch')
                continue
            seen[key]=f
            geom=f['geometry']
            for poly in geom['coordinates'] if geom['type']=='MultiPolygon' else [geom['coordinates']]:
                rings=[[project(course,*pair[:2]) for pair in ring] for ring in poly]
                yield key,rings,f['properties']


def nearest(x,z):
    best=float('inf')
    offset=0
    for (a,b),(c,d) in zip(line,line[1:]):
        dx,ds=c-a,d-b
        length=hypot(dx,ds)
        if length==0:continue
        along=max(0,min(length,((x-a)*dx+(-z-b)*ds)/length))
        px,ps=a+dx*along/length,b+ds*along/length
        dist=hypot(x-px,-z-ps)
        if dist<best:
            best=dist
            result=(round(dist,2),round(offset+along,2),round(px,2),round(ps,2),round(ds/length,4),round(-dx/length,4))
        offset+=length
    return result

def middle(ring):
    return [round(sum(values)/len(values),2) for values in zip(*ring[:-1])]
def contains(p,rings):
    return inside(*p,rings[0]) and not any(inside(*p,hole) for hole in rings[1:])
def merc(a):
    return asinh(tan(radians(a)))


plates=[]
for tile in tiles:
    url=json.loads((tile/'source.json').read_text())['aerial2025']
    w,s,e,n=map(float,parse_qs(urlsplit(url).query)['bbox'][0].split(','))
    plates.append((Image.open(tile/'aerial.jpg'),w,merc(s),e,merc(n)))


def pixel(x,s):
    f=course['projection']
    def degree(axis,index):
        return course['origin'][axis]+(x*f['rightEN'][index]+s*f['forwardEN'][index])/f['metresPerDegree'+axis.title()]
    lon,y=degree('lon',0),merc(degree('lat',1))
    for aerial,w,b,e,n in plates:
        u,v=round((lon-w)/(e-w)*aerial.width),round((n-y)/(n-b)*aerial.height)
        if 0<=u<aerial.width and 0<=v<aerial.height:
            return aerial,u,v
    raise ValueError(f'No survey image covers ({x}, {s})')


def cover(x,s):
    aerial,u,v=pixel(x,s)
    # Sample the interior, avoiding water and the neighbouring street.
    dark=[sum(aerial.getpixel((i,j))[:3])<285 for i in range(u-19,u+20,3)
          for j in range(v-19,v+20,3) if 0<=i<aerial.width and 0<=j<aerial.height]
    return 'brush' if dark and sum(dark)>.13*len(dark) else 'open'

def surface(x,s):
    # A 4 m patch is a land-cover observation, not a texture. Keep just
    # four classes for placing clumps and colouring the existing mesh.
    aerial,u,v=pixel(x,s)
    samples=[sum(aerial.getpixel((i,j))[:3])/3
             for i in range(u-4,u+5,2) for j in range(v-4,v+5,2)
             if 0<=i<aerial.width and 0<=j<aerial.height]
    value=median(samples) if samples else 128
    return 'b' if value<87 else 'g' if value<121 else 't' if value<165 else 's'

def fringe(lot):
    # Sample a narrow landward strip separately from the lot interior.
    # A cleared yard can still have several metres of dense bank scrub.
    w,n,e,b=lot['bounds']
    px,ps,nx,ns=lot['toe']
    across=abs(nx)>.7
    bands=[]
    for i in range(12):
        t=(i+.5)/12
        points=[]
        for d in (1.2,2.7,4.2):
            x=px+nx*(lot['edge']+d) if across else w+(e-w)*t
            s=-(n+(b-n)*t) if across else ps+ns*(lot['edge']+d)
            aerial,u,v=pixel(x,s)
            points.extend(sum(aerial.getpixel((a,c))[:3])/3
                          for a in range(u-1,u+2) for c in range(v-1,v+2)
                          if 0<=a<aerial.width and 0<=c<aerial.height)
        dark=sum(p<92 for p in points)
        bands.append('3' if dark>=19 else '2' if dark>=10 else '1' if dark>=4 else '0')
    return ''.join(bands)
# Inspect the parcel boundary against actual water edges. Distance to the
# driving line cannot identify waterfront at Laurel Lake, forks or turns.
banks=collections.defaultdict(list)
for poly in course['atlas']['water']:
    for ring in poly['rings']:
        for (x,s),(u,v) in zip(ring,ring[1:]+ring[:1]):
            dx,ds=u-x,v-s
            if not dx and not ds:continue
            for i in range(int((min(x,u)-1)//32),int((max(x,u)+1)//32)+1):
                for j in range(int((min(s,v)-1)//32),int((max(s,v)+1)//32)+1):
                    banks[i,j].append((x,s,dx,ds,dx*dx+ds*ds))


def shoreline(x,s):
    for u,v,dx,ds,size in banks.get((x//32,s//32),()):
        t=max(0,min(1,((x-u)*dx+(s-v)*ds)/size))
        if hypot(x-u-t*dx,s-v-t*ds)<.6:return True
    return False


def frontage(key,ring,x,s,edges):
    # Preserve the Dec 16 survey ties even where the new rider no longer
    # follows a side arm. Only the parcel and footprint join decides occupancy.
    if str(key) in ties:return ties[str(key)]
    longest=0
    result=None
    for (a,b),(c,d) in zip(ring,ring[1:]):
        dx,ds=c-a,b-d
        length=hypot(dx,ds)
        if length<.1:continue
        px,ps=(a+c)/2,-(b+d)/2
        # Require a real shared stretch. A single corner on a mouth or
        # the far end of a road is not frontage.
        if not all(shoreline(px+t*dx,ps+t*ds) for t in (-.36,0,.36)):continue
        edges.append([a,-b,c,-d])
        if length<=max(2,longest):continue
        nx,ns=ds/length,-dx/length
        if (x-px)*nx+(s-ps)*ns<0:nx,ns=-nx,-ns
        # New control points sit on the parcel edge, so the stored offset
        # from the control to the shoreline is zero.
        result=[round(px,3),round(ps,3),round(nx,5),round(ns,5),0]
        longest=length
    return result


lots={}
for key,rings,props in polygons('parcels'):
    if 'RESIDENTIAL' not in props['LANDUSEDES']:continue
    x,z=middle(rings[0])
    r,m,px,ps,nx,ns=nearest(x,z)
    edges=[]
    pin=frontage(key,rings[0],x,-z,edges)
    # A 150 m corridor, plus the far banks of the lake and the original
    # surveyed Shangrila mouth. Use the same test for built and open land.
    lake=pin and -680<x<-330 and -1460<-z<-995
    if r>150 and not lake and str(key) not in ties:continue
    side=1 if (x-px)*nx+(-z-ps)*ns>0 else -1
    xs,zs=zip(*rings[0])
    lots[key]=dict(id=key,x=x,s=-z,m=m,edge=pin[4] if pin else r,side=side,front=bool(pin),
        toe=pin[:4] if pin else [px,ps,nx*side,ns*side],stories=props['MAXSTORIES'] or 1,
        wall=props['SEAWALL']=='Y',recordedDock=props['BOATDOCK']=='Y',
        state='vacant',rings=rings,bounds=(min(xs),min(zs),max(xs),max(zs)))
    if lots[key]['wall'] and pin and edges:lots[key]['wallEdges']=edges
assert all(int(k) in lots for k in ties)


houses=[]
for key,rings,props in polygons('footprints'):
    ring=rings[0]
    x,z=middle(ring)
    for lot in lots.values():
        w,n,e,s=lot['bounds']
        if not (w<=x<=e and n<=z<=s and contains((x,z),lot['rings'])):continue
        lot['state']='built'
        houses.append(dict(parcel=lot['id'],x=x,s=-z,footprint=ring[:-1],stories=lot['stories'],kind='residential',front=lot['front']))
        if lot['front']:
            # Quantise median brightness inside the actual roof outline.
            xs,zs=zip(*ring)
            pixels=[pixel(i,-j) for i in range(int(min(xs)),int(max(xs)))
                    for j in range(int(min(zs)),int(max(zs))) if inside(i,j,ring)]
            light=median(sum(plate.getpixel((i,j))[:3])/3 for plate,i,j in pixels)
            houses[-1]['roofTone']=0 if light<95 else 1 if light<128 else 2 if light<166 else 3
        break
# Dec 16 survey, followed by the Dec 19 review of the added county
# plates (all 2025). New measurements are approximate reach, span and
# lateral shift from the centre of the matched waterfront edge, in m.
# Across-canal fronts shift in +x, north/south fronts in +s.
decks={
    548617:(8,2.6,0),549575:(4,3,0),548693:(3,5,0),88603:(3,5,0),
    39426:(4,10,0),272954:(3,5,10),272943:(2,4,-14),
    541505:(3,4,0),541831:(2,5,0),540898:(4,5,3),5815:(3,9,23),
    175438:(2,5,-2),539868:(2,4,0),541325:(3,3,-6),
    540876:(8,6,-6),175519:(3,6,-1),541163:(2,9,-8),
    541581:(4,5,5),270928:(2,6,-1)
}
# Slabs, partial shells or roof work on actively graded sites without a
# completed building footprint. These never receive house geometry.
construction={
    548748,549382,549066,549192,                     # Dec 16 controls
    176668,548979,549047,548565,176819,              # Eureka link
    28859,549253,176769,176899,549291,               # Montezuma
    541716,88706,548958,541463                       # south
}
for lot in lots.values():
    lot.pop('rings')
    lot['cover']=cover(lot['x'],lot['s'])
    # 2025 image review. No finished house without a footprint. Pale sites
    # with visible foundations / walls stay separate from vegetated land.
    if lot['state']=='vacant' and lot['id'] in construction:
        lot['state']='construction'
    if lot['front']:
        w,n,e,b=lot['bounds']
        lot['fringe']=fringe(lot)
        lot['surface']=''.join(surface(w+(i+.5)*(e-w)/6,-n-(j+.5)*(b-n)/6)
                               for j in range(6) for i in range(6))
    # A tax record without visible planking is insufficient. No dock on
    # unbuilt lots and no inference through tree cover.
    lot['dock']=lot['front'] and lot['state']=='built' and lot['id'] in decks
    if lot['dock']:
        px,ps,nx,ns=lot['toe']
        reach,span,shift=decks[lot['id']]
        across=abs(nx)>.7
        if across:ps+=shift
        else:px+=shift
        offset=lot['edge']-reach/2
        lot['deck']=dict(id='lot-'+str(lot['id']),fixtureId='lot-'+str(lot['id']),kind='dock',
            lowDock=True,topY=.56,x=px+nx*offset,s=ps+ns*offset,
            width=reach if across else span,length=span if across else reach,yaw=0)
        if lot['id']==548617:
            # Brown transverse planking at the end of the finger. Leave
            # the unidentified bright return on its west side out.
            deck=lot['deck']
            lot['head']=dict(deck,id=deck['id']+'-head',x=deck['x']-.42,
                             s=deck['s']+3,width=5.8,length=2)
            deck.update(width=1.55,length=6,s=deck['s']-1)
front=sorted([l for l in lots.values() if l['front']],key=lambda l:l['m'])
for name,rows in [('corridor',list(lots.values())),('first',front)]:
    print(name,len(rows),collections.Counter(l['state'] for l in rows),sum(l['dock'] for l in rows),'docks',sum(l['wall'] for l in rows),'walls')
print(len(houses),'footprints')
for lot in front:
    if lot['recordedDock'] or lot['wall']:print(*(lot[k] for k in ['id','m','x','s','state','wall','dock']))
assert len({h['parcel'] for h in houses})==sum(l['state']=='built' for l in lots.values())
out=dict(buildings=houses,lots=list(lots.values()))
Path('data/authoring',ride+'-lots.json').write_text(json.dumps(out,separators=(',',':'))+'\n')
