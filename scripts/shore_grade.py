"""Rebuild Eureka dry-bank profiles from the local county GeoTIFF. See gis/shore-surveys/eureka-grade.md."""
from bisect import bisect_right
from collections import Counter
from functools import lru_cache
import json
import math
from pathlib import Path
from statistics import median

from PIL import Image
from shore_cover import MapGrid, digest
from shore_survey import features, inside

ROOT = Path(__file__).resolve().parents[1]
SURVEY = ROOT / 'gis/shore-surveys'
OUTPUT = ROOT / 'data/authoring/eureka-grade.json'
FT = 1200 / 3937  # US survey foot
DEPTHS = [2, 4, 6, 10, 16, 26, 36]
SPACING = 8
SERVICE = 'https://gisimageserver.leegov.com/imageserver/rest/services/LiDAR/DEM2018_1M_feet/ImageServer'


def polygons(ring_sets):
    indexed = []
    for rings in ring_sets:
        closed = [r if r[0] == r[-1] else r + [r[0]] for r in rings]
        xs, zs = zip(*closed[0])
        indexed.append((min(xs), max(xs), min(zs), max(zs), closed))
    return indexed


def contains(polys, x, s, include_holes=False):
    z = -s
    for w, e, n, b, rings in polys:
        if w <= x <= e and n <= z <= b and inside(x, z, rings[0]):
            if include_holes or not any(inside(x, z, h) for h in rings[1:]):
                return True
    return False


def summary(nums):
    if not nums:
        return dict(n=0)
    vals = sorted(nums)
    return dict(n=len(vals), median=round(median(vals), 4),
                p10=round(vals[int((len(vals)-1)*.1)], 4), p90=round(vals[int((len(vals)-1)*.9)], 4))


class Elevation:
    def __init__(self, course, service, cover):
        self.course = course
        path = SURVEY/'eureka-dem-2018.tif'
        im = self.im = Image.open(path)
        self.w, self.h = im.size
        tags = im.tag_v2
        keys = tags[34735][4:]
        codes = {keys[i]: keys[i+3] for i in range(0, len(keys), 4) if keys[i+1] == 0}
        assert (im.mode, im.n_frames, codes[3072], codes[1025]) == ('F', 1, 3857, 1)
        assert tags[33922][:3] == (0, 0, 0) and 34264 not in tags
        x0, y1 = tags[33922][3:5]
        dx, dy = tags[33550][:2]
        self.bbox = [x0, y1-self.h*dy, x0+self.w*dx, y1]
        assert self.bbox == cover['importRequest']['bbox'] and dx == dy == 1
        extent = dict(zip(('xmin', 'ymin', 'xmax', 'ymax'), self.bbox))
        extent['spatialReference'] = dict(wkid=3857)
        self.grid = MapGrid(course, self, dict(width=self.w, height=self.h, extent=extent))
        self.ft_range = [service['minValues'][0], service['maxValues'][0]]
        self.no_data = float(tags[42113]) if 42113 in tags else None

    def cell(self, x, s):
        return tuple(map(math.floor, self.grid.pixel(x, s)))

    def feet(self, i, j):
        if not (0 <= i < self.w and 0 <= j < self.h):
            return None
        v = self.im.getpixel((i, j))
        if math.isfinite(v) and v != self.no_data and self.ft_range[0] <= v <= self.ft_range[1]:
            return v

    def at(self, x, s):
        return self.feet(*self.cell(x, s))

    def local(self, i, j):
        # Invert the export transform: masks apply at the actual pixel centre.
        lon = math.degrees((self.bbox[0]+i+.5)/6378137)
        lat = math.degrees(math.atan(math.sinh((self.bbox[3]-j-.5)/6378137)))
        p, o = self.course['projection'], self.course['origin']
        e = (lon-o['lon'])*p['metresPerDegreeLon']
        n = (lat-o['lat'])*p['metresPerDegreeLat']
        return tuple(e*v[0]+n*v[1] for v in (p['rightEN'], p['forwardEN']))


def bank(course, reach):
    lo, hi = reach['wetRangeS']
    rows = [r for r in course['sections'] if lo <= r['s'] <= hi and r['right']-r['left'] > 1]
    stations = [r['s'] for r in rows]

    def at(s, side):
        i = min(len(rows)-2, max(0, bisect_right(stations, s)-1))
        k = 'left' if side < 0 else 'right'
        t = min(1, max(0, (s-stations[i])/(stations[i+1]-stations[i])))
        return rows[i][k] + t*(rows[i+1][k]-rows[i][k])
    return at


def build():
    course = json.loads((ROOT/'data/eureka.json').read_text())
    cover = json.loads((ROOT/'data/authoring/eureka-cover.json').read_text())
    service = json.loads((SURVEY/'eureka-dem-service.json').read_text())
    assert course['source']['geometrySha256'] == cover['geometrySha256'] and service['pixelType'] == 'F32'
    dem = Elevation(course, service, cover)
    junctions = course['scenery']['junctions']
    main = polygons([[r] for r in course['polygons']])
    water = main + polygons([[j['bankPath']] for j in junctions])
    lots = polygons(rings for rings, props in features(course, 'eureka-parcels.geojson')
                    if 'RESIDENTIAL' in props['LANDUSEDES'])
    roofs = polygons(rings for rings, _ in features(course, 'eureka-footprints.geojson'))
    gap = course['crossing']['gapS']
    arms = [(r, bank(course, r)) for r in course['approaches']]

    water_stats, refs = {}, []
    for r, at in arms:
        lo, hi = r['wetRangeS']
        cells = set()
        for s in range(math.ceil(lo+12), math.floor(hi-12), 12):
            center = (at(s, -1)+at(s, 1))/2
            for offset in (-4, 0, 4):
                ij = dem.cell(center+offset, s)
                if contains(main, *dem.local(*ij)):
                    cells.add(ij)
        vals = [v for ij in sorted(cells) if (v := dem.feet(*ij)) is not None]
        water_stats[r['side']] = summary(vals)
        water_stats[r['side']]['missingCells'] = len(cells)-len(vals)
        if len(vals) < 30 or water_stats[r['side']]['p90']-water_stats[r['side']]['p10'] > .25:
            raise ValueError('Insufficient stable in-channel reference for '+r['side'])
        refs.append(median(vals))
    if abs(refs[0]-refs[1]) > .25:
        raise ValueError('Hydro surfaces differ between approaches')
    reference = median(refs)

    @lru_cache(None)
    def land_cell(i, j):
        v = dem.feet(i, j)
        if v is None:
            return 'noDataOrOutside', None
        x, s = dem.local(i, j)
        if gap[0]-2 <= s <= gap[1]+2:
            return 'crossing', None
        if contains(water, x, s, include_holes=True) or (v-reference)*FT < .15:
            return 'waterOrFlatMargin', None
        if not contains(lots, x, s):
            return 'outsideLotOrHole', None
        if contains(roofs, x, s, include_holes=True):
            return 'building', None
        return 'land', (v-reference)*FT

    registration = []
    controls = json.loads((SURVEY/'eureka-dem-controls.json').read_text())['samples']
    assert len(controls) == 6
    for p in controls:
        loc = p['location']
        i, j = math.floor(loc['x']-dem.bbox[0]), math.floor(dem.bbox[3]-loc['y'])
        x, s = dem.local(i, j)
        err = abs(float(p['value'])-dem.feet(i, j))
        assert err < .00001 and dem.cell(x, s) == (i, j)
        registration.append(dict(id=p['locationId'], x=round(x, 3), s=round(s, 3), errorFt=round(err, 10)))
    assert all(abs(float(p['value'])-reference) < .01 for p in controls[:4])
    assert all(float(p['value'])-reference > 10 for p in controls[4:])

    # Two off-centre cuts avoid mistaking the open channel under the bridge for its deck.
    landmarks = []
    for x, s0, road in [(-11, course['crossingS'], True), (7, course['crossingS'], True)] + [
            (j['x']-13, j['s'], False) for j in course['landmarks'] if 'mouth' in j]:
        stations = [s0+i*.25 for i in range(-100, 101)]
        if road:
            predicted = [s for s in stations if not contains(main, x, s)]
        else:
            predicted = [s for s in stations if contains(water, x, s)]
        observed = []
        for s in stations:
            ft = dem.at(x, s)
            if ft is not None and ((ft-reference)*FT > 3 if road else abs(ft-reference)*FT < .05):
                observed.append(s)
        assert predicted and observed
        center_err = (observed[0]+observed[-1]-predicted[0]-predicted[-1])/2
        assert abs(center_err) < 5
        landmarks.append(dict(kind='crossing' if road else 'side canal', x=round(x, 3),
                              gisRangeS=[round(predicted[0], 2), round(predicted[-1], 2)],
                              demRangeS=[round(observed[0], 2), round(observed[-1], 2)],
                              midpointErrorM=round(center_err, 3)))

    runs, counts, grades = [], Counter(), {-1: [], 1: []}
    training_cells, held_out = set(), []
    for reach, edge in arms:
        lo, hi = reach['wetRangeS']
        for side in (-1, 1):
            gaps = [sorted(-z for _, z in m['mouth']) for m in course['landmarks']
                    if m.get('mouth') and (m['x']-(edge(m['s'], -1)+edge(m['s'], 1))/2)*side > 0]
            cuts = sorted({lo, hi} | {s for ends in gaps for s in ends if lo < s < hi})
            for start, end in zip(cuts, cuts[1:]):
                if any(a < (start+end)/2 < b for a, b in gaps):
                    continue
                n = math.ceil((end-start)/SPACING)
                step = (end-start)/n
                rows = []
                for i in range(n):
                    s = start+(i+.5)*step
                    heights = []
                    cuts_s = [s+k*step/6 for k in (-2, -1, 0, 1, 2)]
                    for d in DEPTHS:
                        cells = {dem.cell(edge(t, side)+side*d, t) for t in cuts_s}
                        training_cells.update(cells)
                        vals = []
                        for ij in cells:
                            reason, h = land_cell(*ij)
                            counts[reason] += 1
                            if h is not None:
                                vals.append(h)
                        heights.append(round(median(vals), 3) if len(vals) >= 3 else None)
                    rows.append(heights)
                    if heights[0] is not None and heights[3] is not None:
                        grades[side].append((heights[3]-heights[0])/8)
                for i in range(1, len(rows)):
                    s = start+i*step
                    for k, d in enumerate(DEPTHS):
                        a, b = rows[i-1][k], rows[i][k]
                        if a is not None and b is not None:
                            held_out.append((dem.cell(edge(s, side)+side*d, s), (a+b)/2))
                runs.append(dict(side=side, start=start, end=end, rows=rows))
    residuals = []
    for cell, pred in held_out:
        _, observed = land_cell(*cell)
        if cell not in training_cells and observed is not None:
            residuals.append(abs(pred-observed))
    assert len(residuals) > 1000
    outer_land = [row[-1] for run in runs for row in run['rows'] if row[-1] is not None]
    meta = dict(outerLand36m=summary(outer_land), service=SERVICE, year=2018, verticalUnits='US survey feet', metresPerFoot=FT,
                export=dict(bbox3857=dem.bbox, size=[dem.w, dem.h], pixelType='F32',
                            interpolation='RSP_NearestNeighbor', rasterFunction='None', format='tiff'),
                sourceSha256={f:digest(SURVEY/f) for f in ['eureka-dem-2018.tif', 'eureka-dem-service.json',
                    'eureka-dem-controls.json', 'eureka-footprints.geojson', 'eureka-parcels.geojson']},
                waterControlsFt=water_stats, waterReferenceFt=reference, noDataTag=dem.no_data,
                pointControls=registration, landmarkChecks=landmarks, pixelObservations=dict(sorted(counts.items())),
                dryGrade2to10={k:summary(grades[v]) for k,v in [('west', -1), ('east', 1)]},
                heldOutAbsoluteErrorM=summary(residuals))
    return dict(courseId=course['source']['objectId'], geometrySha256=course['source']['geometrySha256'],
                origin=course['origin'], projection=course['projection'], length=course['length'],
                depths=DEPTHS, provenance=meta, runs=runs)


if __name__ == '__main__':
    result = build()
    OUTPUT.write_text(json.dumps(result, separators=(',', ':'), allow_nan=False)+'\n')
    print(json.dumps(result['provenance'], indent=2))
