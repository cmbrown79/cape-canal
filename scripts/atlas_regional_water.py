"""Make a display-scale hydrography layer from the surveys already used by the race atlas."""
import json
from pathlib import Path

import cv2
import numpy as np

from atlas_grid import geographic, metric

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / 'cook/captures'
LEE = [
    'r28/loops/lee-hydro.geojson',
    'r28/gulf/tidal-water.geojson',
    'r28/gator/sources/west-hydro.geojson',
    'r28/gator/sources/mouth-water.geojson',
    'r33/old-water/lee-hydro.geojson',
]
GULF = 'r28/gulf/outer-water.geojson'


def polygons(feature):
    g = feature['geometry']
    return g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]


def chart_ring(ring):
    points = metric(ring).astype(np.float32)
    traced = cv2.approxPolyDP(points, 1.0, True)[:, 0, :]
    if len(traced) < 3:
        traced = points
    values = geographic(traced).round(6).tolist()
    if values[0] != values[-1]:
        values.append(values[0])
    return values


def build():
    sources = {}
    for path in [*LEE, GULF]:
        for f in json.loads((ARCHIVE / path).read_text())['features']:
            p = f['properties']
            if path == GULF:
                layer, water = 'tiger', 'SALT'
            elif p['TYPE'] == 'WATER' and p['WATERTYPE'] in ('FRESH', 'TIDAL'):
                layer = 'lee'
                water = 'FRESH' if p['WATERTYPE'] == 'FRESH' else 'SALT'
            else:
                continue
            key = layer, p['OBJECTID']
            size = sum(len(r) for poly in polygons(f) for r in poly)
            if key not in sources or size > sources[key][0]:
                sources[key] = size, water, f
    features = []
    for (layer, oid), (_, water, f) in sorted(sources.items()):
        parts = [[chart_ring(r) for r in poly if len(r) >= 4] for poly in polygons(f)]
        parts = [poly for poly in parts if poly]
        if parts:
            features.append({'type': 'Feature', 'id': f'{layer}:{oid}', 'properties': {'water': water},
                             'geometry': {'type': 'MultiPolygon', 'coordinates': parts}})
    target = ROOT / 'data/atlas/regional-water.geojson'
    target.write_text(json.dumps({'type': 'FeatureCollection', 'features': features},
                                 separators=(',', ':'), allow_nan=False) + '\n')
    print(f'{len(features)} surveyed features, {target.stat().st_size:,} bytes')


if __name__ == '__main__':
    build()
