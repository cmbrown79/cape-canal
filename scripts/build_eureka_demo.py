"""Rebuild the single Eureka Run in Eureka's existing metric frame.

The owner's red trace chooses the reaches. Only the racing line is authored.
The city polygons define both the motor's water and the rendered banks.
"""
import json
import math
from pathlib import Path
from shore_survey import project

ROOT = Path(__file__).resolve().parents[1]
base = json.loads((ROOT / "data/eureka.json").read_text())
source = json.loads((ROOT / base['source']['file']).read_text())
features = {f['id']: f for f in source['features']}
water = []


def city_part(fid, part=0):
    feature = features[fid]
    geom = feature['geometry']
    poly = geom['coordinates']
    if geom['type'] == 'MultiPolygon':
        poly = poly[part]
    assert len(poly) == 1 and poly[0][0] == poly[0][-1]
    ring = []
    for lon, lat in poly[0][:-1]:
        x, z = project(base, lon, lat, precision=5)
        ring.append([x, -z])
    water.append(dict(id=f'city:{fid}:{part}', name=feature['properties']['NAME'],
                      type=feature['properties']['WATER_TYPE'], rings=[ring]))


# Include the unused arms at the Tacoma, Shangrila and Wright junctions.
for key in [(2135, 0), (2203, 0), (2235, 0), (2138, 0), (2580, 0), (2580, 1),
            (2142, 3), (2142, 1), (2113, 1), (2113, 2), (2534, 0),
            (2113, 0), (2735, 1), (2735, 0), (2664, 0)]:
    city_part(*key)

line, bends, crossings = [], [], []


def point(x, s):
    line.append([round(x, 4), round(s, 4)])


def arc(cx, cs, start, end, name, ids, radius=32):
    bends.append((len(line)+8, name, ids, 'left' if end > start else 'right'))
    for i in range(17):
        theta = math.radians(start + (end-start)*i/16)
        point(cx + radius*math.cos(theta), cs + radius*math.sin(theta))


def jump(key, name, lip, landing, width=20.8, height=3.65):
    # A wet approach and receiving water on opposite sides of a real road.
    crossings.append((len(line), key, name, width, height))
    point(*lip)
    point(*landing)


point(0, -1410)
arc(-32, -1264, 0, 90, 'Jasper', [2135, 2203])
point(-372, -1238)
# Stay below the projecting eastern bank of Laurel Lake before angling
# across its open basin to the offset mouth of Forest Canal.
point(-438, -1237)
point(-507, -1227)
point(-587, -1208)
point(-650, -1209)
arc(-955, -1182, -90, -180, 'Tacoma', [2138, 2580])
arc(-957, -895, 180, 90, 'Frontier', [2580, 2142])
point(-725, -865)
jump('frontier-street', 'Frontier crossing', (-662, -872), (-636, -872), 18)
point(-554, -863)
arc(-34, -822, -90, 0, 'Eureka', [2142, 2113])
jump('south-eureka-street', 'South Eureka crossing', (0, -72), (0, -35), height=4.4)
point(0, 197.7136)
jump('eureka-street', 'Eureka street jump', (0, 615.8), (0, 640.4))
arc(-32, 1439.36478, 0, 90, 'Montezuma', [2113, 2735])
point(-178, 1469)
jump('montezuma-street', 'Montezuma crossing', (-236, 1466), (-262, 1466), 18)
point(-382, 1468)
point(-927, 1457)
stations = [0.]
for p, q in zip(line, line[1:]):
    stations.append(stations[-1] + math.dist(p, q))
distance = round(stations[-1], 3)


def sample(m):
    i = next((i for i in range(1, len(line)) if stations[i] >= m), len(line)-1)
    x, s = line[i-1]
    dx, ds = line[i][0]-x, line[i][1]-s
    n = math.hypot(dx, ds)
    t = (m-stations[i-1])/n
    return dict(x=round(x+t*dx, 4), s=round(s+t*ds, 4),
                nx=round(dx/n, 6), ns=round(ds/n, 6))


turns = []
for idx, name, ids, direction in bends:
    m = round(stations[idx], 3)
    turns.append(dict(m=m, direction=direction, name=name, cityIds=ids, **sample(m)))

connectors, ramps = [], []
for i, key, name, width, height in crossings:
    lip, landing = line[i:i+2]
    length = 18
    q = sample(stations[i]+.1)
    connectors.append(dict(id=key, branch='main', required=True, name=name, width=width,
                           height=height, deckLength=length, stationM=round(stations[i], 3),
                           **{'from': lip, 'to': landing}))
    ramps.append(dict(id='ramp-'+key, kind='ramp', required=True, atlasConnector=key,
                      x=lip[0]-length*q['nx'], s=lip[1]-length*q['ns'],
                      nx=q['nx'], ns=q['ns'], width=width, length=length, height=height))
def bank_to_bank_gate(m, name):
    """Clip the timing line to the two actual water edges around the route."""
    q = sample(m)
    x, s, nx, ns = (q[k] for k in ('x', 's', 'nx', 'ns'))
    crossings = []
    for polygon in water:
        for ring in polygon['rings']:
            for (ax, az), (bx, bz) in zip(ring, ring[1:]+ring[:1]):
                a = (ax-x)*nx + (az-s)*ns
                b = (bx-x)*nx + (bz-s)*ns
                if (a > 0) == (b > 0):
                    continue
                t = a/(a-b)
                crossings.append((ax+t*(bx-ax)-x)*ns - (az+t*(bz-az)-s)*nx)
    left = max(v for v in crossings if v < 0)
    right = min(v for v in crossings if v > 0)
    middle = (left+right)/2
    q.update(x=round(x+middle*ns, 4), s=round(s-middle*nx, 4),
             width=round(right-left, 4), routeM=round(m, 3), name=name, turn='line')
    return q


controls = [(t['m']+55, t['name']) for t in turns]
controls += [(c['stationM']+88, c['name']+' landing') for c in connectors]
controls += [(distance, 'Montezuma finish')]
gates = [bank_to_bank_gate(m, name) for m, name in sorted(controls)]
# A tighter racing line within the existing Montezuma mouth. Only the
# doubloons mark this bet: the broad illuminated route stays the safe line.
apex = turns[-1]['m']
half_span = 56
inside = []
coins = []
for step in range(-half_span, half_span+1, 2):
    station = apex+step
    p, before, after = sample(station), sample(station-2), sample(station+2)
    heading = math.atan2(after['x']-before['x'], after['s']-before['s'])
    offset = -9 * math.cos(math.pi*step/(2*half_span))**2
    x = round(p['x'] + offset*math.cos(heading), 4)
    s = round(p['s'] - offset*math.sin(heading), 4)
    inside.append([x, s])
    if step in (-36, -24, -12, 0, 12, 24, 36):
        coins.append(dict(id=f'montezuma-inside-{len(coins)+1}', kind='doubloon',
                          x=x, s=s, routeM=station, width=.8, length=.8))
inside_line = dict(name='Montezuma inside line', fromM=apex-half_span,
                   toM=apex+half_span, line=inside)
start = sample(0)
course = dict(id='eureka-demo', name='Eureka Run', mode='loop', basin=base['basin'],
              waterType='FRESH', source=dict(file=base['source']['file'], url=source['metadata']['source_url'], fetchedAt=source['metadata']['fetched_at'], objectId=2113, parts=[p['id'] for p in water]), origin=base['origin'], projection=base['projection'], length=base['length'],
              sections=base['sections'], residentialSolids=base['residentialSolids'],
              circuit=dict(name='Eureka Run', laps=1, limits=[-1474, 1490],
                           start=dict(x=start['x'], s=start['s'], heading=math.atan2(start['nx'], start['ns'])),
                           gates=gates),
              atlas=dict(kind='point', laps=1, line=line, distanceM=distance,
                         originWGS84=[base['origin']['lon'], base['origin']['lat']], water=water, turns=turns, insideLine=inside_line,
                         freshUntilM=distance+1, connectors=connectors, bankRuns=[], structures=[],
                         splitM=[], drySpans=[]),
              raceDressing=dict(objects=[*ramps, *coins]))
out = ROOT / 'data/rides/eureka-demo.json'
out.write_text(json.dumps(course, separators=(',', ':'))+'\n')
print(f'{distance:.1f} m, {len(gates)} gates')
for mark in sorted(turns+connectors, key=lambda t: t.get('m', t.get('stationM'))):
    print(mark['name'], mark.get('m', mark.get('stationM')))
