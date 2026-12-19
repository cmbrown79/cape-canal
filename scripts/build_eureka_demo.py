"""Build the demo from the same city-water extraction used by Eureka's scenery."""
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
base = json.loads((ROOT / "data/eureka.json").read_text())
mouths = {m["sourceId"]: m for m in base["landmarks"] if m["kind"] == "canal junction"}
a, b = (mouths[fid]["s"] for fid in (2534, 2735))
line = []


def point(x, s):
    line.append([round(x, 4), round(s, 4)])


def arc(cx, cs, radius, start, end):
    # Only the riding line curves. Every vertex of each water polygon stays fixed.
    for i in range(17):
        theta = math.radians(start + (end-start)*i/16)
        point(cx + radius*math.cos(theta), cs + radius*math.sin(theta))


point(-204, a-3.7)
arc(-32, a+32, 32, -90, 0)
point(0, 615.8)
point(0, 640.4)
arc(-32, b-32, 32, 0, 90)
point(-186, b-2.7)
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
for idx, fid, name in [(9, 2534, 'Eureka'), (28, 2735, 'Montezuma')]:
    turn = dict(m=round(stations[idx], 3), direction='left', name=name,
                mouth=mouths[fid]['mouth'], cityIds=[2113, fid],
                beacon=[19.6, round(a, 4)] if fid == 2534 else [-4.5, round(b+19.8, 4)])
    if fid == 2534:
        turn['unusedBranch'] = [[0, round(a-20, 4)], [0, round(a-80, 4)]]
    turn.update(sample(turn['m']))
    turns.append(turn)
launch_m = stations[line.index([0, 615.8])]
water = []
for fid, part, ring in [(2113, p, r) for p, r in zip((0, 2), base['polygons'])] + [
        (j['sourceId'], j['sourcePart'], j['bankPath']) for j in base['scenery']['junctions']]:
    water.append(dict(id=f'city:{fid}:{part}', type='FRESH', rings=[[[x, -z] for x, z in ring]]))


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


gates = [bank_to_bank_gate(m, name) for m, name in [
    (turns[0]['m']+36, 'Eureka'), (launch_m+80, 'Street landing'),
    (turns[1]['m']+35, 'Montezuma'), (distance, 'Montezuma finish')]]
ramp = next(o.copy() for o in base['raceDressing']['objects'] if o.get('required'))
ramp['atlasConnector'] = 'eureka-street'
ramp['lipS'] = round(ramp['s']+ramp['length'], 3)
connector = dict(id=ramp['atlasConnector'], branch='main', required=True,
                 name='Eureka street jump', width=ramp['width'], height=ramp['height'],
                 deckLength=ramp['length'], stationM=round(launch_m, 3),
                 **{'from': [0, ramp['lipS']], 'to': [0, 640.4]})
# A tighter racing line within the existing Montezuma mouth. Only the
# doubloons mark this bet: the broad illuminated route stays the safe line.
apex = turns[1]['m']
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
              waterType='FRESH', source=base['source'], origin=base['origin'], projection=base['projection'], length=base['length'],
              sections=base['sections'], residentialSolids=base['residentialSolids'],
              circuit=dict(name='Eureka Run', laps=1, limits=[0, base['length']],
                           start=dict(x=start['x'], s=start['s'], heading=math.atan2(start['nx'], start['ns'])),
                           gates=gates),
              atlas=dict(kind='point', laps=1, line=line, distanceM=distance,
                         originWGS84=[base['origin']['lon'], base['origin']['lat']], water=water, turns=turns, insideLine=inside_line,
                         freshUntilM=distance+1, connectors=[connector], bankRuns=[], structures=[],
                         splitM=[], drySpans=[]),
              raceDressing=dict(objects=[ramp, *coins]))
out = ROOT / 'data/rides/eureka-demo.json'
out.write_text(json.dumps(course, separators=(',', ':'))+'\n')
print(f"{distance:.1f} m. Turns at {turns[0]['m']:.1f} and {turns[1]['m']:.1f} m; street lip {launch_m:.1f} m.")
