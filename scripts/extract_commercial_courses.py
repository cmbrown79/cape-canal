#!/usr/bin/env python3
"""Rebuild the commercial training reaches offline from the small county extracts and city water."""
import hashlib
import json
import math
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

from extract_courses import ROOT, SOURCE, Frame, exterior, sample_sections, water_slice
from shore_survey import inside

AUTH = ROOT / 'data/authoring'


def load(path):
    return json.loads(path.read_text())


def clip_approach(ring, z_limit):
    """Keep the last straight approach and its mapped terminal boundary."""
    result = []
    for a, b in zip(ring, ring[1:]):
        if a[1] <= z_limit:
            result.append(a)
        if (a[1] <= z_limit) != (b[1] <= z_limit):
            t = (z_limit-a[1]) / (b[1]-a[1])
            result.append([round(a[0]+t*(b[0]-a[0]), 5), z_limit])
    return result + [result[0]]


def point_distance(p, a, b):
    dx, dz = b[0]-a[0], b[1]-a[1]
    t = max(0, min(1, ((p[0]-a[0])*dx+(p[1]-a[1])*dz) / (dx*dx+dz*dz or 1)))
    return math.hypot(p[0]-a[0]-t*dx, p[1]-a[1]-t*dz)


def setback(a, b):
    if any(inside(*p, a) for p in b) or any(inside(*p, b) for p in a):
        return 0
    return round(min(point_distance(p, v, w) for src, dst in ((a,b), (b,a))
                     for p in src[:-1] for v, w in zip(dst, dst[1:])), 2)


def project(frame, ring):
    return [[round(n, 3) for n in frame.local(p)] for p in ring]


def display_water(ring, neighbour):
    """Splice the two city exteriors only along their exactly shared seam."""
    shared = set(map(tuple, ring[:-1])) & set(map(tuple, neighbour[:-1]))
    if len(shared) != 2:
        raise ValueError('Expected a two-point city canal boundary')
    for i, (a, b) in enumerate(zip(ring, ring[1:])):
        if {tuple(a), tuple(b)} != shared:
            continue
        path = neighbour[:-1]
        start = path.index(a)
        path = path[start:] + path[:start]
        if path[1] == b:
            path = [a] + path[:0:-1]
        if path[-1] != b:
            raise ValueError('Expected the same edge on both city exteriors')
        return ring[:i] + path + ring[i+2:]
    raise ValueError('Non-adjacent canal junction vertices')


def building_ring(frame, feature):
    # The source sometimes repeats a corner dozens of times with centimetre jitter.
    projected = project(frame, exterior(feature, 0))
    clean = []
    for point in projected[:-1]:
        if not clean or math.dist(clean[-1], point) > .045:
            clean.append(point)
    if math.dist(clean[-1], clean[0]) <= .045:
        clean.pop()
    return clean + [clean[0]]


def build(spec, canals, metadata, parcels):
    canal = canals[spec['objectId']]
    frame = Frame(spec['origin'], spec['aim'])
    ring = clip_approach([frame.local(p) for p in exterior(canal, spec['part'])], 100)
    length = spec['length']
    sections = sample_sections([ring], length, [], None)
    assert min(row['right']-row['left'] for row in sections) >= 18
    parcel, = [f for f in parcels if f['properties']['SITEADDR'] == spec['address']]
    use = parcel['properties']
    assert use['LANDUSECOD'] == spec['code']
    lot = project(frame, exterior(parcel, 0))
    buildings = []
    expected = {'storage': 4, 'carwash': 1}
    for feature in load(AUTH / ('commercial-'+spec['id']+'-footprints.json'))['features']:
        footprint = building_ring(frame, feature)
        x, z = [sum(coords)/len(coords) for coords in zip(*footprint[:-1])]
        kind = feature['properties']['BasemapClass'].lower()
        if kind == 'commercial' and inside(x, z, lot):
            if not all(inside(px, pz, lot) for px, pz in footprint[:-1]):
                raise ValueError('Building extends outside selected parcel')
            kind = spec['kind']
        buildings.append(dict(kind=kind, s=round(-z, 2), footprint=footprint))
    models = [b for b in buildings if b['kind'] == spec['kind']]
    assert len(models) == expected[spec['kind']]

    objects = []
    for i, placement in enumerate(spec['objects']+[dict(kind='finish', s=length, offset=0)]):
        p = dict(placement)
        s, kind = p['s'], p['kind']
        (left, right), = water_slice(ring, s)
        x = (left+right)/2+p.pop('offset')
        p.update(id=f"{spec['id']}-{kind}-{i}", x=round(x, 3))
        p.setdefault('width', round(right-left-1, 2) if kind=='finish' else .9 if kind=='buoy' else 2)
        p.setdefault('length', 0 if kind=='finish' else .9 if kind=='buoy' else 2)
        assert left <= x-p['width']/2 and x+p['width']/2 <= right
        objects.append(p)
    layout = load(AUTH / spec['siteMeasurements'])
    visible = ring
    adjoining = spec.get('adjoiningWater')
    if adjoining:
        reach = exterior(canals[adjoining['objectId']], adjoining['part'])
        visible = display_water(ring, [frame.local(p) for p in reach])
    props = canal['properties']
    return dict(id=spec['id'], name=spec['name'], canalName=props['NAME'].title(),
                basin=props['Basin'] if props['WATER_TYPE']=='FRESH' else props['NAV_SYST'],
                waterType=props['WATER_TYPE'], length=length, polygon=ring, sections=sections,
                polygons=[visible], crossing=None, crossingS=None, approaches=[], landmarks=[],
                origin=dict(lon=frame.lon, lat=frame.lat), projection=frame.metadata(),
                source=dict(url=metadata['source_url'], fetchedAt=metadata['fetched_at'],
                            objectId=canal['id'], partIndices=[spec['part']], file=str(SOURCE),
                            geometrySha256=hashlib.sha256(json.dumps(canal['geometry'],separators=(',',':')).encode()).hexdigest(),
                            coverage='Surveyed race approach, clipped 100 m behind the grid. Display shoreline includes the adjoining mapped water where identified.'),
                commercial=dict(kind=spec['kind'], parcel=lot, useCode=use['LANDUSECOD'], useDescription=use['LANDUSEDES'],
                                parcelSetbackM=setback(lot, ring), buildingSetbackM=min(setback(b['footprint'], ring) for b in models),
                                buildings=buildings, layout=layout, adjoiningWater=adjoining,
                                capture=spec['capture'], provenance='data/authoring/commercial-stops.json'),
                raceDressing=dict(objects=objects))


def main():
    auth = load(AUTH / 'commercial-stops.json')
    city = load(ROOT / SOURCE)
    canals = {f['id']: f for f in city['features']}
    parcels = load(AUTH / 'commercial-parcels.json')['features']
    for spec in auth['stops']:
        course = build(spec, canals, city['metadata'], parcels)
        path = ROOT / 'data' / ('commercial-'+spec['id']+'.json')
        data = json.dumps(course, separators=(',', ':'), allow_nan=False)+'\n'
        if not path.exists() or path.read_text() != data:
            # A local browser may be fetching this file during a rebuild.
            with NamedTemporaryFile(mode='w', dir=path.parent, delete=False) as output:
                pending = Path(output.name)
                try:
                    output.write(data)
                    output.flush()
                    os.chmod(pending, path.stat().st_mode & 0o777 if path.exists() else 0o644)
                    os.replace(pending, path)
                finally:
                    pending.unlink(missing_ok=True)
        site = course['commercial']
        print(f"{course['name']}: {course['length']} m, building setback {site['buildingSetbackM']} m, parcel setback {site['parcelSetbackM']} m")


if __name__ == '__main__':
    main()
