"""Project the two public Lee County extracts into the Eureka course coordinate system."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PARCEL_LAYER = 'https://gismapserver.leegov.com/gisserver910/rest/services/Layers/ParcelAddress/MapServer/0'
BUILDING_LAYER = 'https://gismapserver.leegov.com/gisserver910/rest/services/DataExplorer/LandRecords/MapServer/8'


def project(course, lon, lat, precision=2):
    frame, origin = course['projection'], course['origin']
    east = (lon-origin['lon'])*frame['metresPerDegreeLon']
    north = (lat-origin['lat'])*frame['metresPerDegreeLat']
    fx, fy = frame['forwardEN']
    rx, ry = frame['rightEN']
    return [round(east*rx+north*ry, precision), round(-east*fx-north*fy, precision)]


def features(course, filename):
    data = json.loads((ROOT/'gis/shore-surveys'/filename).read_text())
    for feature in data['features']:
        geom = feature['geometry']
        polygons = geom['coordinates'] if geom['type'] == 'MultiPolygon' else [geom['coordinates']]
        for polygon in polygons:
            rings = [[project(course, *point[:2]) for point in ring] for ring in polygon]
            yield rings, feature['properties']


def inside(x, z, ring):
    odd = False
    for (ax, az), (bx, bz) in zip(ring, ring[1:]):
        if (az > z) != (bz > z) and x < (bx-ax)*(z-az)/(bz-az)+ax:
            odd = not odd
    return odd


def survey(course):
    parcels = []
    for rings, props in features(course, 'eureka-parcels.geojson'):
        xs, zs = zip(*rings[0])
        parcels.append(((min(xs), min(zs), max(xs), max(zs)), rings, props))

    def parcel_at(x, z):
        for (x0,z0,x1,z1), rings, props in parcels:
            if x0 <= x <= x1 and z0 <= z <= z1 and inside(x,z,rings[0]) and not any(inside(x,z,h) for h in rings[1:]):
                return props
        return {}

    buildings = []
    for rings, props in features(course, 'eureka-footprints.geojson'):
        ring = rings[0][:-1]
        if len(ring) < 3:
            continue
        x, z = [round(sum(c)/len(c), 2) for c in zip(*ring)]
        buildings.append(dict(x=x, s=-z, footprint=ring, stories=parcel_at(x,z).get('MAXSTORIES'),
                              kind=props['BasemapClass'].lower()))

    def bank_use(row, bank, direction):
        if row[bank] is None:
            return 'unclassified'
        for offset in [12, 22, 32]:
            label = parcel_at(row[bank]+direction*offset,-row['s']).get('LANDUSEDES','')
            if label.startswith('VACANT RESIDENTIAL'):
                return 'vacant'
            if label.startswith('SINGLE FAMILY'):
                return 'residential'
        return 'unclassified'

    samples = [dict(s=row['s'],left=bank_use(row,'left',-1),right=bank_use(row,'right',1)) for row in course['sections']]
    return dict(sources=[dict(layer=PARCEL_LAYER, file='gis/shore-surveys/eureka-parcels.geojson',
                              fields=['DORCODE','LANDUSECOD','LANDUSEDES','MAXSTORIES']),
                         dict(layer=BUILDING_LAYER, file='gis/shore-surveys/eureka-footprints.geojson',
                              fields=['BasemapClass','BldgDataSource'])],
                collected='2026-11-17', method='Lee County polygons inside the course envelope plus approximately 55 m on each side. Buildings follow mapped exteriors. Parcel story count is contextual. Roof materials and vegetation are art direction. Samples test 12, 22, then 32 m inland of the water.',
                bankSamples=samples, buildings=buildings)


if __name__ == '__main__':
    result=survey(json.loads((ROOT/'data/eureka.json').read_text()))
    (ROOT/'data/authoring/eureka-survey.json').write_text(json.dumps(result, separators=(',',':'))+'\n')
    print(len(result['buildings']),'footprints;',len(result['bankSamples']),'bank transects')
