"""Measure the Eureka banks offline with Pillow.

python3 scripts/shore_cover.py --photos-only
python3 scripts/shore_cover.py --raster gis/shore-surveys/eureka-aerial.png \
    --metadata gis/shore-surveys/eureka-aerial.json --source lee2025 \
    --overlay gis/shore-surveys/eureka-check.svg

The metadata is the ImageServer exportImage JSON for the SAME image (use its
href to obtain the pixels). Use the returned extent and size, including any
aspect correction. Request RGB bands 0,1,2, north-up, no map labels. An SVG
overlay, if requested, references the local raster for authoring review only.
"""
import argparse
from bisect import bisect_right
import hashlib
import html
import json
import math
import os
from pathlib import Path
from statistics import mean, median, pstdev
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'data/authoring/eureka-cover.json'
SERVICES = {
    'naip2023': 'https://imagery.geoplatform.gov/iipp/rest/services/NAIP/NAIP2023_CONUS/ImageServer',
    'lee2025': 'https://gisimageserver.leegov.com/imageserver/rest/services/Aerials/Aerials2025/ImageServer',
}
# Pixel boxes [left, top, right, bottom] in the two original 1320 x 1760 photos.
# Inland crops describe the visible layer behind the fringe; its depth is occluded.
PHOTO = {
    'north': {
        'west': ('low-shrub', 'broken-crowns', (305,597,360,638), (349,476,406,519)),
        'east': ('overhang', 'broken-crowns', (1090,606,1181,655), (863,504,929,555)),
    },
    'south': {
        'east': ('reed-wall', 'low-scrub', (92,788,189,845), (130,665,233,732)),
        'west': ('shaded-scrub', 'palm-clump', (1066,755,1131,808), (1182,609,1246,707)),
    },
}
OFFSETS = {'toe': [1.5,3,4.5], 'inland': [8,12,16,20,24]}
BANDS = {'toe': [0,6], 'inland': [6,26]}
REQUEST = dict(bbox=[-9123970,3085650,-9123820,3087330], bboxSR=3857, imageSR=3857,
               size=[250,2800], bandIds=[0,1,2], format='png24', f='pjson')


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


class Pixels:
    def __init__(self, path):
        with Image.open(path) as image:
            self.w, self.h = image.size
            self.buf = image.convert('RGB').tobytes()

    def rgb(self, x, y):
        if not (0 <= x < self.w and 0 <= y < self.h):
            return None
        i = 3*(int(y)*self.w+int(x))
        return tuple(self.buf[i:i+3])


def luma(rgb):
    return (.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2])/255


def photo_checks(course):
    controls = []
    for face, sides in PHOTO.items():
        path = Path('references/ground-truth') / f'eureka-canal-{face}.jpg'
        im = Pixels(ROOT/path)
        if (im.w,im.h) != (1320,1760):
            raise ValueError('Review crop coordinates after a photo resize')
        obs = {}
        for side, (toe, inland, *boxes) in sides.items():
            obs[side] = {}
            for (band, form), (x0,y0,x1,y1) in zip([('toe',toe),('inland',inland)], boxes):
                vals = sorted(luma(im.rgb(x,y)) for x in range(x0,x1) for y in range(y0,y1))
                obs[side][band] = dict(form=form, boxPx=[x0,y0,x1,y1], pixels=len(vals),
                                       medianLuma=round(median(vals),3),
                                       p10p90=[round(vals[int((len(vals)-1)*p)],3) for p in (.1,.9)])
        edge = next(a['edgeMidpointS'] for a in course['approaches'] if a['side']==face)
        # Explicit art envelope. There are no ground control points in the obliques.
        zone = [edge, edge+106] if face=='north' else [edge-101,edge]
        controls.append(dict(view=face, path=str(path), sha256=digest(ROOT/path),
                             influenceS=[round(v,2) for v in zone], bank=obs))
    return controls


class MapGrid:
    def __init__(self, course, image, metadata):
        self.course, self.image = course, image
        extent = metadata['extent']
        ref = extent['spatialReference']
        self.srid = ref.get('latestWkid',ref.get('wkid'))
        if self.srid not in (3857,102100,102113,4326):
            raise ValueError('Supply a north-up export in EPSG:3857 or EPSG:4326')
        if (image.w,image.h) != (metadata['width'],metadata['height']):
            raise ValueError('Returned extent/size and local raster size disagree')
        self.x0,self.y0,self.x1,self.y1 = [extent[k] for k in ('xmin','ymin','xmax','ymax')]
        if self.x1 <= self.x0 or self.y1 <= self.y0:
            raise ValueError('Reversed or empty raster extent')

    def pixel(self, x, s):
        f, o = self.course['projection'], self.course['origin']
        right, ahead = f['rightEN'], f['forwardEN']
        lon = o['lon']+(x*right[0]+s*ahead[0])/f['metresPerDegreeLon']
        lat = o['lat']+(x*right[1]+s*ahead[1])/f['metresPerDegreeLat']
        if self.srid == 4326:
            e,n = lon,lat
        else:
            e = 6378137*math.radians(lon)
            n = 6378137*math.asinh(math.tan(math.radians(lat)))
        # Edge coordinates: pixel (column,row) spans [column,column+1) etc.
        return ((e-self.x0)*self.image.w/(self.x1-self.x0),
                (self.y1-n)*self.image.h/(self.y1-self.y0))


def is_green(rgb, water_luma):
    r,g,b = rgb
    return luma(rgb)>water_luma and g>=30 and g>=.94*r and g-b>=9 and 2*g-r-b>=14


def center_water(course, grid):
    # Fit on the channel center only. Bank-adjacent water samples are held out.
    values = []
    for reach in course['approaches']:
        start,end = reach['wetRangeS']
        rows = [r for r in course['sections'] if start<=r['s']<=end and r['right']-r['left']>10]
        stations = [r['s'] for r in rows]
        for s in range(math.ceil(start+12),math.floor(end-12),12):
            i = bisect_right(stations,s)-1
            a,b = rows[i:i+2]
            t = (s-a['s'])/(b['s']-a['s'])
            x = ((1-t)*(a['left']+a['right'])+t*(b['left']+b['right']))/2
            for dx in (-2,0,2):
                rgb = grid.image.rgb(*grid.pixel(x+dx,s))
                if rgb and max(rgb)>=5:
                    values.append(luma(rgb))
    if not values:
        raise ValueError('Aerial needs visible center-channel pixels for its dark-water control')
    return sorted(values)[math.ceil(.975*len(values))-1],len(values)


def roof_index(course):
    roofs = []
    for building in course['shoreSurvey']['buildings']:
        ring = building['footprint']
        xs,zs = zip(*ring)
        roofs.append((min(xs),max(xs),min(zs),max(zs),ring))
    return roofs


def on_roof(x, s, roofs):
    for x0,x1,z0,z1,ring in roofs:
        if x0 <= x <= x1 and z0 <= -s <= z1:
            crossings = 0
            for (a,b),(c,d) in zip(ring,ring[1:]+ring[:1]):
                if (b > -s) != (d > -s) and x < a+(c-a)*(-s-b)/(d-b):
                    crossings += 1
            if crossings%2:
                return True
    return False


def shoreline_check(grid, toe, s, sign, water_luma):
    # Independent cross-bank control. Find a sustained transition from water
    # colours to green. An overhanging crown can move the visible edge offshore.
    flags = []
    for d in range(-10,11):
        px,py = grid.pixel(toe+sign*d,s)
        rgb = grid.image.rgb(px,py)
        if rgb is None or max(rgb)<5:
            return None
        flags.append(is_green(rgb, water_luma))
    choices = [i for i in range(3,len(flags)-2)
               if not any(flags[i-3:i]) and all(flags[i:i+3])]
    if len(choices)==1:
        return choices[0]-10-.5
    return None


def registration_checks(course, grid):
    """Locate the pale road and compare both side-channel interiors with their banks."""
    crossing = course['crossing']
    runs = []
    for i in range(-80,81):
        s = crossing['s']+i*.25
        pixels = [grid.image.rgb(*grid.pixel(crossing['x']+x,s)) for x in range(-6,7,2)]
        paved = all(p and luma(p)>.52 and max(p)-min(p)<50 for p in pixels)
        if paved:
            if not runs or s-runs[-1][-1]>.26:
                runs.append([])
            runs[-1].append(s)
    run = max(runs,key=len,default=[])
    road = dict(gisMidS=crossing['s'], scanMetres=.25)
    if run:
        road.update(paleRoadRangeS=[round(run[0],2),round(run[-1],2)],
                    centerDifferenceM=round((run[0]+run[-1])/2-crossing['s'],2))

    def patch(x,s):
        pixels = [grid.image.rgb(*grid.pixel(x+dx,s+ds)) for dx in (-2,0,2) for ds in (-2,0,2)]
        return round(median(luma(p) for p in pixels),3) if all(pixels) else None

    mouths = []
    for mark in course['landmarks']:
        if 'mouth' not in mark:
            continue
        s = mark['s']
        bank = min((r for r in course['sections'] if r['left'] is not None),
                   key=lambda r:abs(r['s']-s))
        center = (bank['left']+bank['right'])/2
        sign = -1 if mark['x']<center else 1
        x = mark['x']+sign*13
        lo,hi = sorted(-z for _,z in mark['mouth'])
        mouths.append(dict(sourceId=mark['sourceId'],s=s,mouthLuma=patch(x,s),
                           channelLuma=patch(center,s),oppositeBankLuma=patch(center-30*sign,s),
                           beforeAfterLuma=[patch(x,lo-10),patch(x,hi+10)]))
    return dict(road=road,mouths=mouths,
        method='Independent of the green rule. Longest contiguous bright, low-chroma roadway across seven samples spanning the central 12 m. At each opening, compare median luma of 3 x 3 samples 13 m into the side channel with the main channel, opposite bank and both flanks. Null means the strip ends before the whole patch.')


def measure(course, grid):
    segments, markers, checks, edge_controls = [], [], [], []
    water_luma,training_n = center_water(course, grid)
    unfiltered_water = []
    roofs = roof_index(course)
    mouths = [m for m in course['landmarks'] if m.get('mouth')]
    for reach in course['approaches']:
        start,end = reach['wetRangeS']
        rows = [r for r in course['sections'] if start<=r['s']<=end and r['right']-r['left']>1]
        stations = [r['s'] for r in rows]
        def bank_at(s, key):
            i = min(len(rows)-2,max(0,bisect_right(stations,s)-1))
            a,b = rows[i], rows[i+1]
            return a[key]+(b[key]-a[key])*(s-a['s'])/(b['s']-a['s'])

        for side,sign,key in [('west',-1,'left'),('east',1,'right')]:
            gaps = []
            for mouth in mouths:
                middle = (bank_at(mouth['s'],'left')+bank_at(mouth['s'],'right'))/2
                if (mouth['x']-middle)*sign > 0:
                    gaps.append(sorted(-z for _,z in mouth['mouth']))
            # Split on GIS lips and wet limits; omit both mouth and dry cells.
            cuts = {stations[0],stations[-1]}
            cuts.update(range(math.ceil(stations[0]/16)*16,math.ceil(stations[-1]/16)*16,16))
            cuts.update(v for gap in gaps for v in gap if stations[0]<v<stations[-1])
            cuts = sorted(cuts)
            for lo,hi in zip(cuts,cuts[1:]):
                if any(a<(lo+hi)/2<b for a,b in gaps):
                    continue
                rec = dict(bank=side, startS=round(lo,5), endS=round(hi,5))
                for band,offsets in OFFSETS.items():
                    eligible, observed, greens, rough, values = 0,0,0,0,[]
                    strips = max(1,math.ceil((hi-lo)/2))
                    for j in range(strips):
                        s = lo+(hi-lo)*(j+.5)/strips
                        toe = bank_at(s,key)
                        for d in offsets:
                            x = toe+sign*d
                            if on_roof(x,s,roofs):
                                continue
                            eligible += 1
                            px,py = grid.pixel(x,s)
                            rgb = grid.image.rgb(px,py)
                            if rgb is None or max(rgb)<5:
                                continue
                            observed += 1
                            green = is_green(rgb,water_luma)
                            if green:
                                greens += 1
                                # Physical +/-1 m contrast stencil. Clip away roofs,
                                # water and adjacent unsupported reach ends.
                                samples = []
                                for dx,ds in ((0,0),(-1,0),(1,0),(0,-1),(0,1)):
                                    if not lo<=s+ds<=hi or (x+dx-bank_at(s+ds,key))*sign<.25 or on_roof(x+dx,s+ds,roofs):
                                        continue
                                    p = grid.image.rgb(*grid.pixel(x+dx,s+ds))
                                    if p is not None and max(p)>=5:
                                        samples.append(luma(p))
                                if len(samples)>=3:
                                    contrast = pstdev(samples)/(mean(samples)+.045)
                                    rough += contrast >= .14
                                    values.append(luma(rgb))
                            if j==strips//2:
                                markers.append((px,py,'#f4b542' if band=='toe' else '#ed47dc'))
                    if observed and observed>=eligible*.75:
                        rec[band] = dict(n=observed, green=round(greens/observed,3),
                                         rough=round(rough/observed,3),
                                         smooth=round((len(values)-rough)/observed,3),
                                         roughN=rough, smoothN=len(values)-rough,
                                         luma=round(median(values),3) if values else None)
                if 'toe' in rec or 'inland' in rec:
                    segments.append(rec)
                s = (lo+hi)/2
                water = grid.image.rgb(*grid.pixel(bank_at(s,key)-sign*8,s))
                if water and max(water)>=5:
                    checks.append(is_green(water,water_luma))
                    unfiltered_water.append(is_green(water,0))
                offset = shoreline_check(grid,bank_at(s,key),s,sign,water_luma)
                if offset is not None:
                    edge_controls.append(dict(s=round(s,2),bank=side,greenEdgeOffsetM=offset))
    if not any(row.get(band,{}).get('green',0) for row in segments for band in OFFSETS):
        raise ValueError('No usable vegetation samples. Check extent, projection, bands and coverage.')
    return segments, markers, dict(waterControlN=len(checks),
        waterTrainingN=training_n, waterP975Luma=round(water_luma,5),
        waterFlaggedGreenBeforeLumaN=sum(unfiltered_water), waterFlaggedGreenN=sum(checks),
        waterFlaggedGreenFraction=round(mean(checks),3) if checks else None,
        edgeControls=edge_controls,
        medianAbsGreenEdgeOffsetM=median(abs(p['greenEdgeOffsetM']) for p in edge_controls) if edge_controls else None,
        controlMethod='At each segment midpoint compare the GIS toe with one unambiguous transition from three non-green pixels sampled at 1 m spacing to three green samples. Positive offset means landward. Reeds, water stage and overhanging crowns also move this edge. This discrepancy includes real vegetation setback and cannot isolate survey registration error.')


def overlay(path, raster, course, grid, markers):
    link = html.escape(os.path.relpath(raster,path.parent),quote=True)
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {grid.image.w} {grid.image.h}">',
             f'<image href="{link}" width="{grid.image.w}" height="{grid.image.h}"/>']
    for polygon in course['polygons']:
        pts = ' '.join('%.2f,%.2f'%grid.pixel(x,-z) for x,z in polygon)
        parts.append(f'<polygon points="{pts}" fill="none" stroke="cyan" stroke-width=".8"/>')
    for b in course['shoreSurvey']['buildings']:
        pts = ' '.join('%.2f,%.2f'%grid.pixel(x,-z) for x,z in b['footprint'])
        parts.append(f'<polygon points="{pts}" fill="none" stroke="white" stroke-width=".65"/>')
    for x,y,col in markers:
        parts.append(f'<circle cx="{x:.2f}" cy="{y:.2f}" r=".85" fill="{col}"/>')
    path.write_text('\n'.join(parts+['</svg>']))


def main():
    parser = argparse.ArgumentParser(description=__doc__,formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--photos-only',action='store_true')
    parser.add_argument('--raster',type=Path)
    parser.add_argument('--metadata',type=Path)
    parser.add_argument('--source',choices=SERVICES)
    parser.add_argument('--overlay',type=Path)
    parser.add_argument('--check',action='store_true',help='Compare against the existing authoring file without writing')
    args = parser.parse_args()
    if args.photos_only:
        if any((args.raster,args.metadata,args.source,args.overlay)):
            parser.error('Use either --photos-only or a matched local aerial export')
    elif not all((args.raster,args.metadata,args.source)):
        parser.error('Supply --raster, --metadata and --source for aerial measurement')
    course = json.loads((ROOT/'data/eureka.json').read_text())
    result = dict(version=1, courseId=course['source']['objectId'],
                  geometrySha256=course['source']['geometrySha256'], bandsMetres=BANDS,
                  origin=course['origin'], projection=course['projection'], length=course['length'],
                  frame='s = -z along the course axis. Positive x is rider right (east). Depth is lateral metres landward from each interpolated GIS bank.',
                  photoChecks=photo_checks(course),
                  photoMethod='Manual form readings and median Rec.709 luma of sRGB crop values. Compare east and west within one exposure. Toe and upper-layer crops are visible in oblique perspective. influenceS and lateral form depth are art direction; individual roots cannot be geolocated from these photos.',
                  confidence='High for photo orientation and visible contrasting forms, moderate for within-photo brightness comparison, low for exact station and inland depth inferred from perspective. Local captures can establish image agreement. Camera range and individual stems are uncalibrated.',
                  aerialCandidates=SERVICES, importRequest=REQUEST, aerial=None, segments=[])
    if args.raster:
        metadata = json.loads(args.metadata.read_text())
        grid = MapGrid(course,Pixels(args.raster),metadata)
        segments,markers,checks = measure(course,grid)
        probe = grid.pixel(0,course['crossingS'])
        def metres_per_pixel(dx,ds):
            return round(1/math.dist(probe,grid.pixel(dx,course['crossingS']+ds)),3)
        result.update(segments=segments, aerial=dict(
            service=SERVICES[args.source], source=args.source, extent=metadata['extent'],
            rasterSha256=digest(args.raster), metadataSha256=digest(args.metadata), size=[grid.image.w,grid.image.h],
            approxGroundMetresPerPixelXS=[metres_per_pixel(1,0),metres_per_pixel(0,1)],
            method='Course inverse local WGS84 frame, then returned image CRS and north-up extent. Two-metre along-bank samples at listed depth offsets, 16 m summaries, mouths and county roofs masked. RGB green-excess must exceed the 97.5th percentile luma of center-channel samples. The held-out water controls sit 8 m channelward of each bank. Normalized luma contrast >= 0.14 over a +/-1 m stencil assigns rough texture. All observed samples enter each fraction, including dark, brown and ambiguous ground; these remain unclassified. luma is null when no confident vegetation texture was observed.',
            offsetsMetres=OFFSETS, registrationControls=registration_checks(course,grid), **checks,
            uncertainty='Moderate for supported vegetated texture. Smooth green includes turf and other low-texture vegetation. Shadows, dry grass, mixed pixels, mowing, date mismatch and GIS/aerial shoreline shift confound both classes. Tree height and species require independent evidence. Pixel size measures sampling resolution, not positional accuracy.',
            overlayKey='Cyan city water outline, white county roofs, gold toe samples, magenta inland samples.'))
        if args.overlay:
            overlay(args.overlay,args.raster,course,grid,markers)
    if args.photos_only and OUTPUT.exists() and json.loads(OUTPUT.read_text()).get('aerial'):
        parser.error('Existing file contains aerial measurements; retain its matching input files')
    encoded = json.dumps(result,indent=2,allow_nan=False)+'\n'
    if args.check:
        if OUTPUT.read_text()!=encoded:
            raise SystemExit('Cover data differs from local evidence')
    else:
        OUTPUT.write_text(encoded)
    print(f"{len(result['photoChecks'])} owner photos, {len(result['segments'])} aerial bank segments")


if __name__=='__main__':
    main()
