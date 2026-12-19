"""Join a ride in the local metric frame to projected county property polygons.
Usage: python3 scripts/join-shore.py eureka-demo gis/shore-surveys/demo
Input polygons must be WGS84 GeoJSON with no personal/address fields.
"""
from pathlib import Path
from math import hypot
import sys,json,collections
from shore_survey import project,inside
ride,path=sys.argv[1],Path(sys.argv[2])
course=json.loads(Path('data/rides',ride+'.json').read_text())
line=course['atlas']['line']
def polygons(name):
    data=json.loads((path/(name+'.geojson')).read_text())
    assert not data.get('properties',{}).get('exceededTransferLimit')
    for f in data['features']:
        geom=f['geometry']
        for poly in geom['coordinates'] if geom['type']=='MultiPolygon' else [geom['coordinates']]:
            rings=[[project(course,*pair[:2]) for pair in ring] for ring in poly]
            yield f['id'],rings,f['properties']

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
from PIL import Image
from statistics import median
from math import radians,asinh,tan
aerial=Image.open(path/'aerial.jpg')
def pixel(x,s):
    f=course['projection']
    def degree(axis,index):
        return course['origin'][axis]+(x*f['rightEN'][index]+s*f['forwardEN'][index])/f['metresPerDegree'+axis.title()]
    def merc(a):return asinh(tan(radians(a)))
    return (round((degree('lon',0)+81.9652)/.0056*aerial.width),
        round((merc(26.7117)-merc(degree('lat',1)))/(merc(26.7117)-merc(26.6972))*aerial.height))
def cover(x,s):
    u,v=pixel(x,s)
    # Sample the interior, avoiding water and the neighbouring street.
    dark=[sum(aerial.getpixel((i,j))[:3])<285 for i in range(u-19,u+20,3)
          for j in range(v-19,v+20,3) if 0<=i<aerial.width and 0<=j<aerial.height]
    return 'brush' if dark and sum(dark)>.13*len(dark) else 'open'

def surface(x,s):
    # A 4 m patch is a land-cover observation, not a texture. Keep just
    # four classes for placing clumps and colouring the existing mesh.
    u,v=pixel(x,s)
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
            u,v=pixel(x,s)
            points.extend(sum(aerial.getpixel((a,c))[:3])/3
                          for a in range(u-1,u+2) for c in range(v-1,v+2)
                          if 0<=a<aerial.width and 0<=c<aerial.height)
        dark=sum(p<92 for p in points)
        bands.append('3' if dark>=19 else '2' if dark>=10 else '1' if dark>=4 else '0')
    return ''.join(bands)
lots={}
for key,rings,props in polygons('parcels'):
    if 'RESIDENTIAL' not in props['LANDUSEDES']:continue
    x,z=middle(rings[0])
    r,m,px,ps,nx,ns=nearest(x,z)
    if r>150:continue
    edge=min(nearest(*v)[0] for v in rings[0])
    side=1 if (x-px)*nx+(-z-ps)*ns>0 else -1
    xs,zs=zip(*rings[0])
    lots[key]=dict(id=key,x=x,s=-z,m=m,edge=edge,side=side,front=edge<26 and (m!=0 or max(xs)>=line[0][0]) and (m<nearest(line[-1][0],-line[-1][1])[1] or max(xs)>=line[-1][0]),
        toe=[px,ps,nx*side,ns*side],stories=props['MAXSTORIES'] or 1,
        wall=props['SEAWALL']=='Y',recordedDock=props['BOATDOCK']=='Y',
        state='vacant',rings=rings,bounds=(min(xs),min(zs),max(xs),max(zs)))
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
            light=median(sum(aerial.getpixel(p)[:3])/3 for p in pixels)
            houses[-1]['roofTone']=0 if light<95 else 1 if light<128 else 2 if light<166 else 3
        break
for lot in lots.values():
    lot.pop('rings')
    lot['cover']=cover(lot['x'],lot['s'])
    # 2025 image review. No finished house without a footprint. Pale sites
    # with visible foundations / walls stay separate from vegetated land.
    if lot['state']=='vacant' and lot['id'] in (548748,549382,549066,549192):
        lot['state']='construction'
    if lot['front']:
        w,n,e,b=lot['bounds']
        lot['fringe']=fringe(lot)
        lot['surface']=''.join(surface(w+(i+.5)*(e-w)/6,-n-(j+.5)*(b-n)/6)
                               for j in range(6) for i in range(6))
    # Three small decks also have parcel records. The return-arm finger
    # pier is visible in imagery alone. No inference under tree cover.
    lot['dock']=lot['front'] and lot['state']=='built' and lot['id'] in (549575,548693,88603,548617)
    if lot['dock']:
        px,ps,nx,ns=lot['toe']
        reach,span={548617:(8,2.6),549575:(4,3),548693:(3,5),88603:(3,5)}[lot['id']]
        across=abs(nx)>.7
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
for name,rows in [('150m',list(lots.values())),('first',front)]:
    print(name,len(rows),collections.Counter(l['state'] for l in rows),sum(l['dock'] for l in rows),'docks',sum(l['wall'] for l in rows),'walls')
print(len(houses),'footprints')
for lot in front:
    if lot['recordedDock'] or lot['wall']:print(*(lot[k] for k in ['id','m','x','s','state','wall','dock']))
assert len({h['parcel'] for h in houses})==sum(l['state']=='built' for l in lots.values())
out=dict(buildings=houses,lots=list(lots.values()))
Path('data/authoring',ride+'-lots.json').write_text(json.dumps(out,separators=(',',':'))+'\n')
