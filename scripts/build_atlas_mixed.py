"""Compile the R28 mixed-water sector with the R30 extended grid in the Gator frame."""
import hashlib
import json
import tempfile
from pathlib import Path

import cv2
import numpy as np

from atlas_gator import distance
from atlas_grid import geographic, metric
from build_atlas_courses import ATLAS, EVIDENCE, OUT, ROOT, Course, along, chain, coords, direction, line_feature, p2, read, station

WINDOW = EVIDENCE / 'designer/mixed-window.json'
PARENT = OUT / 'gator-endurance.json'
ROUTE = ATLAS / 'gator-route.geojson'
SHORES = ATLAS / 'gator-shores.json'
RECEIPT = ROOT / 'cook/captures/r30/geometry/weir-run.json'


def clip_half_plane(ring, axis, limit, sign):
    """Clip a simple ring, pairing crossings along the cut when it creates islands."""
    inside = (ring[:, axis]-limit)*sign >= 0
    if inside.all():
        return [ring]
    if not inside.any():
        return []
    changes = np.flatnonzero(inside != np.roll(inside, 1))
    entries = changes[inside[changes]]
    exits = changes[~inside[changes]]

    def crossing(i):
        a, b = ring[i-1], ring[i]
        return a + (b-a)*((limit-a[axis])/(b[axis]-a[axis]))

    paths = []
    ends = []
    for index, start in enumerate(entries):
        ahead = exits[exits > start]
        end = ahead[0] if len(ahead) else exits[0]
        indices = np.arange(start, end if end > start else end+len(ring)) % len(ring)
        path = np.vstack([crossing(start), ring[indices], crossing(end)])
        paths.append(path)
        ends.extend([(path[0, 1-axis], True, index), (path[-1, 1-axis], False, index)])
    # Adjacent boundary crossings bound exactly the intervals inside the original ring.
    ends.sort()
    successor = {}
    for a, b in zip(ends[::2], ends[1::2]):
        entry, leave = (a,b) if a[1] else (b,a)
        assert entry[1] and not leave[1], 'Ambiguous crop boundary'
        successor[leave[2]] = entry[2]
    pieces = []
    while successor:
        index = next(iter(successor))
        pieces_in_cycle = []
        while index in successor:
            pieces_in_cycle.append(paths[index])
            index = successor.pop(index)
        polygon = np.vstack(pieces_in_cycle)
        if abs(cv2.contourArea(polygon.astype('float32'))) > .01:
            pieces.append(polygon)
    return pieces


def clipped_rings(ring, low, high):
    result = [np.asarray(ring, dtype=float)]
    for axis in (1, 0):
        for limit, sign in ((low[axis], 1), (high[axis], -1)):
            result = [p for r in result for p in clip_half_plane(r, axis, limit, sign)]
    return result


def add_local_water(course, parent):
    # Keep the parent's corridor margins and hydro priority. Trim long features
    # geometrically so the pass and the rest of the endurance route cannot leak in.
    low, high = course.line.min(axis=0)-450, course.line.max(axis=0)+450
    for feature in parent['water']:
        rings = feature['rings']
        outer = np.asarray(rings[0], np.float32)
        if np.any(outer.min(0) > high) or np.any(outer.max(0) < low):
            continue
        margin = 310 if feature['id'].startswith('city:') else 450
        if all(cv2.pointPolygonTest(outer, tuple(p), True) < -margin for p in course.checks):
            continue
        parts = clipped_rings(rings[0], low, high)
        holes = [h for r in rings[1:] for h in clipped_rings(r, low, high)]
        for idx, part in enumerate(parts):
            outer = part.astype(np.float32)
            contained = [h for h in holes if any(cv2.pointPolygonTest(outer, tuple(p), False) >= 0 for p in h)]
            key = feature['id'] + (f'/part-{idx+1}' if len(parts)>1 else '')
            geometry = [[p2(p) for p in r] for r in [outer, *contained]]
            index = len(course.water)
            course.water.append(dict(id=key, type=feature['type'], rings=geometry))
            contours = [np.asarray(r, np.float32) for r in geometry]
            first = np.floor(outer.min(0)/360).astype(int)
            last = np.floor(outer.max(0)/360).astype(int)
            for x in range(first[0], last[0]+1):
                for y in range(first[1], last[1]+1):
                    course.ringIndex.setdefault((x,y), []).append((index, contours))
    return [p2(low), p2(high)]


def atomic_write(path, value, *, pretty=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile('w', dir=path.parent, prefix='.'+path.stem+'-', delete=False) as f:
        json.dump(value, f, separators=None if pretty else (',', ':'), indent=2 if pretty else None, allow_nan=False)
        f.write('\n')
    Path(f.name).replace(path)


def main():
    window = read(WINDOW)
    parent = read(PARENT)['atlas']
    route = np.asarray(coords(line_feature(ROUTE)))
    # Origin is on the parent compiler's 100 m grid, before WGS84 serialization.
    origin = np.rint(metric(parent['originWGS84']))
    assert geographic(origin).round(8).tolist() == parent['originWGS84']
    line = metric(route)-origin
    parent_st = chain(line)
    survey_st = np.r_[0, np.cumsum([distance(a,b) for a,b in zip(route, route[1:])])]
    old_grid, end_grid = np.asarray([window['startWGS84'], window['endWGS84']])
    previous_start, finish = [station(line, parent_st, p) for p in metric([old_grid, end_grid])-origin]
    old_survey, survey_finish = np.interp([previous_start, finish], parent_st, survey_st)
    assert max(abs(np.array([old_survey,survey_finish])-window['parentWindowM'])) < .05
    # Follow the surveyed polyline upstream. The archived first grid was
    # rounded in WGS84, so measure from its actual projection on the line.
    extra_runup = 200.0
    survey_a = float(old_survey - extra_runup)
    survey_b = window['parentWindowM'][1]
    new_grid = along(route, survey_st, survey_a)
    start = float(np.interp(survey_a, survey_st, parent_st))
    path = np.vstack([new_grid, route[(parent_st>start+.05)&(parent_st<finish-.05)], end_grid])
    course = Course('weir-run', 'Weir Run', 'point', 'Gator Slough', path, origin=origin)

    def from_survey(s):
        parent_m = np.interp(s, survey_st, parent_st)
        return float(np.clip(parent_m-start, 0, course.length))

    box = add_local_water(course, parent)
    sites = {c['name'] for c in window['crossings']}
    course.connectors = [dict(c,stationM=round(station(course.line,course.st,c['from']),2))
                         for c in parent['connectors'] if c['name'] in sites]
    course.structures = [s for s in parent['structures'] if s['name'] in sites]
    course.obstructions = [s for s in parent['obstructions'] if s['name'] in sites]
    course.blockedRings = [np.asarray(o['rings'][0],np.float32) for o in course.obstructions]
    course.dry = [dict(s,fromM=round(from_survey(s['fromM']),2),toM=round(from_survey(s['toM']),2))
                  for s in parent['drySpans'] if s['name'] in sites]
    # Bank boundary stationing is surveyed. A single whole-course scale would
    # add two metres of the southbound Spreader shore on the finish line.
    for row in read(SHORES)['reachIntervals']:
        a, b = max(row['fromM'], survey_a), min(row['toM'], survey_b)
        if b > a:
            course.run(from_survey(a), from_survey(b), row['leftClass']+'. '+row['leftBank'],
                       row['rightClass']+'. '+row['rightBank'], row['name'])
    course.fresh = round(float(np.clip(parent['freshUntilM']-start, 0, course.length)),2)
    assert len(course.connectors)==2 and all(c['required'] for c in course.connectors)
    assert {s['name'] for s in course.structures} == sites-{c['name'] for c in course.connectors}
    assert {s['name'] for s in course.obstructions} == {c['name'] for c in course.connectors}
    assert len(course.dry)==8 and course.banks and course.water

    ride = course.compile()
    ride['waterLabel'] = 'Fresh to tidal'
    atlas = ride['atlas']
    atlas['bankRuns'][0]['fromM'] = 0
    atlas['bankRuns'][-1]['toM'] = atlas['distanceM']
    gates = ride['circuit']['gates']
    # A timing gate needs wet posts as well as a wet center. The generated
    # El Dorado approach gate straddles the narrow surveyed bridge seam.
    adjustments = []
    for g in gates:
        center = np.array([g['x'],g['s']])
        cross = np.array([g['ns'],-g['nx']])
        offsets = np.linspace(-g['width']/2, g['width']/2, 101)
        if all(course.wet(center + d*cross) for d in offsets):
            continue
        bridge_spans = [span for span in course.dry if span['road']
                        and span['name'] in {s['name'] for s in course.structures}
                        and span['fromM']-5 <= g['routeM'] <= span['toM']+5]
        assert bridge_spans, f"Gate has dry posts outside a measured bridge at {g['routeM']} m"
        bridge = bridge_spans[0]['name']
        after = max(span['toM'] for span in course.dry if span['name']==bridge) + 16
        center = course.stationPoint(after)
        normal = direction(course.line, course.st, after, 10)
        cross = np.array([normal[1],-normal[0]])
        assert all(course.wet(center+d*cross) for d in offsets)
        adjustments.append(dict(bridge=bridge,fromM=g['routeM'],toM=round(after,2),widthM=g['width']))
        g.update(x=p2(center)[0],s=p2(center)[1],nx=round(normal[0],6),ns=round(normal[1],6),
                 name=course.descriptor(after),routeM=round(after,2))
    assert p2([ride['circuit']['start'][k] for k in ('x','s')]) == atlas['line'][0]
    assert [gates[-1]['x'],gates[-1]['s']] == atlas['line'][-1] and gates[-1]['routeM']==atlas['distanceM']
    assert all(a['routeM']<b['routeM'] for a,b in zip(gates,gates[1:]))
    assert all(course.wet(np.array([v['x'],v['s']])) for v in [ride['circuit']['start'],*gates,*ride['raceDressing']['objects']])
    assert all(a['toM']==b['fromM'] for a,b in zip(atlas['bankRuns'],atlas['bankRuns'][1:]))
    assert 'North Spreader residential shore' not in [r['name'] for r in atlas['bankRuns']]

    target = OUT/'weir-run.json'
    atomic_write(target, ride)
    def wgs(p):
        return geographic(np.asarray(p)+origin).round(9).tolist()
    def gate_record(g):
        normal = np.array([g['nx'],g['ns']])
        cross = np.array([normal[1],-normal[0]])*g['width']*.5
        center = np.array([g['x'],g['s']])
        return dict(**g, centerWGS84=wgs(center), edgesWGS84=[wgs(center-cross), wgs(center+cross)])
    source_files = [WINDOW, PARENT, ROUTE, ROOT/window['source'], SHORES, ATLAS/'gator-crossings.geojson',
                    ATLAS/'gator-dry-spans.geojson', ATLAS/'gator-atlas.json', ROOT/'scripts/atlas_gator.py',
                    ROOT/'scripts/atlas_grid.py', ROOT/'scripts/build_atlas_courses.py', Path(__file__).resolve()]
    receipt = dict(sourceSHA256={str(p.relative_to(ROOT)): hashlib.sha256(p.read_bytes()).hexdigest() for p in source_files},
        rideSHA256=hashlib.sha256(target.read_bytes()).hexdigest(), originWGS84=atlas['originWGS84'],
        deskBaseline=dict(source=str(WINDOW.relative_to(ROOT)),surveyWindowM=window['parentWindowM'],
                          startWGS84=window['startWGS84'],finishWGS84=window['endWGS84'],
                          surveyDistanceM=window['windowMeters'],raceDistanceM=round(finish-previous_start,2),
                          freshSurveyM=window['freshM'],tidalSurveyM=window['tidalM'],
                          earnedFinishSeconds=179.112,earnedFinishSource='Owner-reported first earned run'),
        gridChange=dict(reason='200 m of additional upstream run-up to Chiquita on the accepted Gator line',
                        addedSurveyM=extra_runup,addedRaceM=round(previous_start-start,4),
                        oldGridProjectedSurveyM=round(old_survey,4),newGridSurveyM=round(survey_a,4)),
        surveyWindowM=[round(survey_a,4),round(survey_finish,4)],parentRaceWindowM=[round(start,3),round(finish,3)],
        surveyDistanceM=round(survey_finish-survey_a,4),raceDistanceM=atlas['distanceM'],
        sourceStartWGS84=new_grid.round(10).tolist(),sourceFinishWGS84=window['endWGS84'],
        grid=dict(**ride['circuit']['start'],wgs84=wgs(atlas['line'][0])),
        gateRelocations=adjustments, finishGate=gate_record(gates[-1]), gates=[gate_record(g) for g in gates],
        freshRaceM=course.fresh, tidalRaceM=round(course.length-course.fresh,2), surveyFreshM=round(float(read(ATLAS/'gator-atlas.json')['freshToTidalAtM'])-survey_a,2),
        sourceHydraulicCrestWGS84=next(coords(f) for f in read(ATLAS/'gator-crossings.geojson')['features']
                                       if f['properties']['name']=='Burnt Store Road / Weir 11'),
        freshBasis='Rebased parent atmosphere boundary. Dry spans use the survey-to-compiler station map and connector entries use their measured water anchors.',
        connectors=course.connectors, bridges=course.structures, obstructions=[o['id'] for o in course.obstructions],
        drySpans=[{k:v[k] for k in ('name','surface','fromM','toM')} for v in course.dry],
        waterBoundsXY=box, waterParts=len(atlas['water']), bankRanges=len(atlas['bankRuns']),
        distanceAt26MpsSeconds=round(course.length/26,2), pickups=len(ride['raceDressing']['objects']),
        sourceMethod='Scored finish and upstream-extended grid with every intervening surveyed vertex. Parent cell origin, connector and bridge geometry, and blocker footprints retained. Parent water priority and holes preserved inside the bounded crop.')
    atomic_write(RECEIPT, receipt, pretty=True)


if __name__ == '__main__':
    main()
