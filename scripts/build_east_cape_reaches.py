"""Promote the independently ridden eastbound fixture and register surveyed frontage."""
import argparse
import gzip
import hashlib
import json
import math
import tempfile
from collections import defaultdict, Counter
from pathlib import Path

import cv2
import numpy as np
from build_atlas_courses import ROOT, along, chain, direction, geographic, metric, p2, raw_parts, station

EVIDENCE = ROOT / 'gis/shore-surveys/atlas/east-cape/records/surveys/r39/east-cape'
NAME = 'east-cape-reaches.json'
GRADED_SHA = '9b0f26a7a231c4cfb628de8b488201910474fb42d4f22f0ac655b223a382ace7'
CELL = .5


def atomic_json(path, data):
    with tempfile.NamedTemporaryFile('w', dir=path.parent, prefix='.' + path.stem + '-', delete=False) as f:
        json.dump(data, f, separators=(',', ':'), allow_nan=False)
        f.write('\n')
    Path(f.name).replace(path)


def read_source(name):
    with gzip.open(EVIDENCE / ('frontage-' + name + '.geojson.gz')) as f:
        return json.load(f)


class Frontage:
    def __init__(self, atlas):
        self.origin = np.rint(metric(atlas['originWGS84']) / 100) * 100
        self.line = np.array(atlas['line'])
        self.st = chain(self.line)
        self.names = atlas['bankRuns']
        self.base = self.line.min(0) - 200
        shape = np.ceil((self.line.max(0) + 200 - self.base) / CELL).astype(int)[::-1]
        self.water = np.zeros(tuple(shape), np.uint8)
        for feature in atlas['water']:
            # Union the water parts individually so a redundant source cannot erase a bank.
            tile = np.zeros_like(self.water)
            contours = [self.pixel(r) for r in feature['rings']]
            cv2.fillPoly(tile, contours, 1)
            self.water |= tile
        self.setback = cv2.distanceTransform(1-self.water, cv2.DIST_L2, cv2.DIST_MASK_PRECISE) * CELL
        self.parcels = defaultdict(list)
        self.parcel_source = read_source('parcels')
        for f in self.parcel_source['features']:
            for poly in raw_parts(f):
                rings = [np.float32(metric(r)-self.origin) for r in poly if len(r) >= 3]
                if not rings:
                    continue
                lo, hi = np.floor(rings[0].min(0)/50).astype(int), np.floor(rings[0].max(0)/50).astype(int)
                record = (cv2.contourArea(rings[0]), rings, f['properties'])
                for x in range(lo[0], hi[0]+1):
                    for s in range(lo[1], hi[1]+1):
                        self.parcels[x,s].append(record)

    def pixel(self, p):
        return np.rint((np.asarray(p)-self.base)/CELL).astype(np.int32)

    def depth(self, p):
        x, s = self.pixel(p)
        return float(self.setback[s,x])

    def parcel(self, p):
        candidates = []
        for area, rings, props in self.parcels[tuple(np.floor(p/50).astype(int))]:
            if cv2.pointPolygonTest(rings[0],tuple(p),False)>=0 and all(
                    cv2.pointPolygonTest(h,tuple(p),False)<0 for h in rings[1:]):
                candidates.append((not bool(props['LANDUSEDES']),area,props['OBJECTID'],props))
        return min(candidates)[-1] if candidates else {}

    def side(self, p, axis):
        for d in range(2,141,2):
            if all(self.depth(p+axis*(d+k))>0 for k in (0,2,4)):
                break
        else:
            return dict(style='open-pass')
        rec = {}
        for k in (4,8,13,20,28):
            q = p+axis*(d+k)
            if self.depth(q)<=0:
                break
            candidate = self.parcel(q)
            if candidate and (not rec or candidate['LANDUSEDES']):
                rec = candidate
            if rec.get('LANDUSEDES'):
                break
        use = rec.get('LANDUSEDES') or ''
        # A surveyed vacant lot stays open. The generic lotsOpen art includes an
        # unregistered house variant and therefore cannot represent this survey.
        style = 'residential-waterfront' if 'RESIDENTIAL' in use and 'VACANT' not in use else 'unsurveyed-bank'
        if 'VACANT' in use:
            style = 'surveyed-developed.vacant residential lot'
        return dict(style=style, shoreOffsetM=d, parcelOID=rec.get('OBJECTID'), landUse=use or None,
                    dockReported=rec.get('BOATDOCK')=='Y', seawallReported=rec.get('SEAWALL')=='Y')

    def banks(self):
        rows, runs = [], []
        for reach in self.names:
            edges = np.linspace(reach['fromM'],reach['toM'],1+math.ceil((reach['toM']-reach['fromM'])/20))
            for a,b in zip(edges,edges[1:]):
                m=(a+b)/2
                p=along(self.line,self.st,m)
                ux,us=direction(self.line,self.st,m)
                right=np.array([us,-ux])
                left,right=self.side(p,-right),self.side(p,right)
                row=dict(fromM=round(a,2),toM=round(b,2),name=reach['name'],left=left,right=right)
                rows.append(row)
                run=dict(fromM=row['fromM'],toM=row['toM'],name=reach['name'],
                         left=left['style'],right=right['style'],dock=[False,False])
                if runs and all(run[k]==runs[-1][k] for k in ('name','left','right')):
                    runs[-1]['toM']=run['toM']
                else:
                    runs.append(run)
        return runs,rows

    def reach(self,m):
        return next(r['name'] for r in self.names if m <= r['toM']+.10)

    def homes(self, rows):
        records, omissions = [], Counter()
        surveyed = {row[side].get('parcelOID') for row in rows for side in ('left','right')
                    if row[side]['style']=='residential-waterfront'}
        for f in sorted(read_source('footprints')['features'],key=lambda f:f['properties']['OBJECTID']):
            if f['properties']['BasemapClass']!='Residential':
                omissions['nonresidential']+=1
                continue
            for poly in raw_parts(f):
                outline=np.float32(metric(poly[0])-self.origin)
                box=cv2.boxPoints(cv2.minAreaRect(outline)).astype(float)
                center=box.mean(0)
                rec=self.parcel(center)
                if rec.get('OBJECTID') not in surveyed:
                    omissions['off_verified_frontage']+=1
                    continue
                m=station(self.line,self.st,center)
                if np.linalg.norm(center-along(self.line,self.st,m))>145:
                    omissions['beyond_145m']+=1
                    continue
                u,v=box[1]-box[0],box[2]-box[1]
                if np.linalg.norm(u)>np.linalg.norm(v):
                    u,v=v,u
                w,d=np.linalg.norm(u),np.linalg.norm(v)
                if not (7<=w<=27 and d<=39 and d/w<3.2 and cv2.contourArea(outline)>.54*w*d):
                    omissions['ambiguous_envelope']+=1
                    continue
                # Evaluate the entire rendered envelope, not just its corners.
                pix=self.pixel(box)
                x,s,nx,ns=cv2.boundingRect(pix)
                mask=np.zeros((ns,nx),np.uint8)
                cv2.fillPoly(mask,[pix-[x,s]],1)
                margin=self.setback[s:s+ns,x:x+nx][mask!=0].min()
                if margin<1.5:
                    omissions['touches_water_margin']+=1
                    continue
                oid=f['properties']['OBJECTID']
                home=dict(oid=oid,x=round(center[0],2),s=round(center[1],2),w=round(w,2),d=round(d,2),
                          heading=round(math.atan2(v[0],v[1]),5),variant=oid%4)
                records.append(dict(home=home,parcelOID=rec['OBJECTID'],reach=self.reach(m),stationM=round(m,2),
                    envelopeSetbackM=round(float(margin),2),centerSetbackM=round(self.depth(center),2)))
        return records,dict(omissions)

    def docks(self):
        orthos=json.loads((EVIDENCE/'dock-orthos.json').read_bytes())
        traces=json.loads((EVIDENCE/'dock-traces.json').read_bytes())['docks']
        outputs,receipts=[],[]
        samples=np.array([along(self.line,self.st,m) for m in np.arange(0,self.st[-1],.25)])
        for t in traces:
            reg=orthos[t['chip']]
            src=EVIDENCE/(t['chip']+'-2025.jpg')
            assert hashlib.sha256(src.read_bytes()).hexdigest()==reg['sha256']
            west,south,east,north=reg['bbox3857']
            def point(pixel):
                u,v=np.array(pixel)/reg['pixels']
                lon=math.degrees((west+u*(east-west))/6378137)
                lat=math.degrees(math.atan(math.sinh((north-v*(north-south))/6378137)))
                return metric([lon,lat])-self.origin
            outline=np.array([point(pixel) for pixel in t['pixels']])
            center=outline.mean(0)
            prop=self.parcel(point(t['inland']))
            oid=prop.get('OBJECTID')
            assert oid,(t['id'],'unregistered bank parcel')
            bounded=samples[np.linalg.norm(samples-center,axis=1)<65]
            assert len(bounded),t['id']
            distance=min(-cv2.pointPolygonTest(np.float32(outline),tuple(p),True) for p in bounded)
            xy=[p2(p) for p in outline]
            outputs.append(dict(id=t['id'],x=round(center[0],2),s=round(center[1],2),parcelOID=oid,outline=xy))
            receipts.append(dict(id=t['id'],parcelOID=oid,dockReported=prop.get('BOATDOCK')=='Y',
                    reach=self.reach(station(self.line,self.st,center)),chip=src.name,
                    centroidWGS84=geographic(self.origin+center).round(8).tolist(),
                    minToGradedLineM=round(distance,2),issued=True))
        return outputs,receipts


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--trial',action='store_true',help='write an isolated fixture for full-hull verification')
    trial=parser.parse_args().trial
    original=(EVIDENCE/NAME).read_bytes()
    assert hashlib.sha256(original).hexdigest()==GRADED_SHA
    course=json.loads(original)
    chart=Frontage(course['atlas'])
    runs,rows=chart.banks()
    homes,omissions=chart.homes(rows)
    docks,dock_receipts=chart.docks()
    course['circuit']['opposedLanes']=True
    course['atlas'].update(bankRuns=runs,shoreHomes=[h['home'] for h in homes],shoreDocks=docks)
    # All other fields must remain equal to the exact independently graded input.
    original_course=json.loads(original)
    assert {k:v for k,v in course['circuit'].items() if k!='opposedLanes'}==original_course['circuit']
    assert [r['name'] for i,r in enumerate(runs) if i==0 or r['name']!=runs[i-1]['name']]==[r['name'] for r in original_course['atlas']['bankRuns']]
    dest=EVIDENCE/'primrose-trial.json' if trial else ROOT/'data/rides'/NAME
    atomic_json(dest,course)
    atomic_json(EVIDENCE/('trial-frontage.json' if trial else 'frontage-audit.json'),dict(gradedSHA256=GRADED_SHA,
        productionSHA256=hashlib.sha256(dest.read_bytes()).hexdigest(),dryCellM=CELL,
        bankRayMaxM=140,bankStations=rows,houses=homes,excludedFootprints=omissions,docks=dock_receipts))
    print(dest, len(runs),'bank runs,',len(homes),'surveyed homes,',len(docks),'traced decks',
          hashlib.sha256(dest.read_bytes()).hexdigest())


if __name__=='__main__':
    main()
