"""R42 survey sidecar. Recover the county polygons in the issued home's own frame."""
from pathlib import Path
import gzip
import hashlib
import json
import math
import cv2
import numpy as np
from build_atlas_courses import ROOT, metric, geographic, raw_parts
from build_east_cape_reaches import atomic_json

D=ROOT/'cook/captures/r42/survey'
R39=ROOT/'cook/captures/r39/east-cape'
BASE_SHA='b51b3d77b5dcfccacfcea028764d3f500288a2ba3318e407dcaf8c4ea0b474d4'
def read(path):return json.loads(path.read_bytes())
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def round2(p):return np.round(p,2).tolist()


def project(p,a,b):
    d=b-a
    t=np.clip(np.sum((p-a)*d,axis=-1)/np.maximum(np.sum(d*d,axis=-1),1e-12),0,1)
    return a+t[...,None]*d


class Shores:
    def __init__(self,atlas):
        self.parts=[]
        self.a,self.b,self.ids=[],[],[]
        for feature in atlas['water']:
            rings=[np.float32(r) for r in feature['rings']]
            self.parts.append((rings[0].min(0),rings[0].max(0),rings))
            for ring in rings:
                p=np.asarray(ring,float)
                a,b=p,np.roll(p,-1,axis=0)
                keep=np.linalg.norm(b-a,axis=1)>.02
                self.a.extend(a[keep]);self.b.extend(b[keep]);self.ids.extend([feature['id']]*int(keep.sum()))
        self.a,self.b=np.array(self.a),np.array(self.b)

    def wet(self,p):
        return any(np.all(p>=lo) and np.all(p<=hi) and cv2.pointPolygonTest(rings[0],tuple(p),False)>=0 and
            all(cv2.pointPolygonTest(h,tuple(p),False)<0 for h in rings[1:]) for lo,hi,rings in self.parts)

    def edge(self,center):
        q=project(center,self.a,self.b)
        for idx in np.argsort(np.linalg.norm(q-center,axis=1),kind='stable'):
            point=q[idx];v=point-center;v/=np.linalg.norm(v)
            if not self.wet(point-v*.18) and self.wet(point+v*.18):
                return point,self.ids[idx]
        raise ValueError('No dry/wet shore boundary')


def facing_edge(ring,shore):
    # The outward normal depends on ring winding. Prefer a substantial wall
    # with a clear line of sight to the selected shoreline over tiny eave steps.
    contour=np.float32(ring)
    winding=1 if cv2.contourArea(contour,oriented=True)>0 else -1
    simplified=cv2.approxPolyDP(contour,.13,True)[:,0,:]
    indices=[int(np.argmin(np.linalg.norm(ring-q,axis=1))) for q in simplified]
    choices=[]
    for i,j in zip(indices,indices[1:]+indices[:1]):
        a,b=ring[i],ring[j];delta=b-a;length=np.linalg.norm(delta)
        if length<.2:continue
        mid=(a+b)/2;ray=shore-mid;dist=np.linalg.norm(ray);u=ray/dist
        normal=winding*np.array([delta[1],-delta[0]])/length
        facing=normal@u
        if facing<=.15:continue
        if any(cv2.pointPolygonTest(contour,tuple(mid+u*d),False)>0 for d in np.arange(.35,dist,.45)):
            continue
        score=facing*min(length,12)/(dist+4)
        choices.append((score,i,j))
    if not choices:raise ValueError('No shoreline-facing exterior wall')
    _,i,j=max(choices)
    return [i,j]


def photo_evidence(oid,center,axes,origin,polys,marks,images,orthos):
    for chip,records in marks.items():
        if not isinstance(records,dict) or str(oid) not in records:continue
        m=records[str(oid)];reg=orthos[chip]
        west,south,east,north=reg['bbox3857']
        def local(pixels):
            uv=np.array(pixels,float)/reg['pixels']
            x=west+uv[:,0]*(east-west);y=north-uv[:,1]*(north-south)
            wgs=np.degrees(np.column_stack([x/6378137,np.arctan(np.sinh(y/6378137))]))
            return (metric(wgs)-origin-center)@axes
        x0,y0,x1,y1=m['roof']
        sample_ring=local([[x0,y0],[x1,y0],[x1,y1],[x0,y1]])
        for pt in sample_ring:
            assert cv2.pointPolygonTest(np.float32(polys[0]),tuple(pt),True)>=-.3,(oid,pt)
        block=images[chip][y0:y1,x0:x1,::-1].reshape(-1,3)
        rgb=np.median(block,axis=0).round().astype(int)
        data=dict(chip=chip,roofRGB='#%02x%02x%02x'%tuple(rgb))
        for key in ('screens','nonRoof'):
            if key not in m:continue
            data[key]=[round2(local(p)) for p in m[key]]
            for r in data[key]:
                for pt in r:
                    assert cv2.pointPolygonTest(np.float32(polys[0]),tuple(pt),True)>=-.3,(oid,pt)
        stats=dict(sampleRGB=rgb.tolist(),pixelCount=len(block),perChannelP10=np.percentile(block,10,axis=0).round().astype(int).tolist(),
                   perChannelP90=np.percentile(block,90,axis=0).round().astype(int).tolist())
        return data,stats
    return None,None


def build():
    source=R39/'primrose-trial.json'
    assert sha(source)==BASE_SHA
    a=read(source)['atlas'];origin=np.rint(metric(a['originWGS84'])/100)*100
    shores=Shores(a)
    footprint_path=R39/'frontage-footprints.geojson.gz'
    with gzip.open(footprint_path) as f:footprints=json.load(f)
    features={f['properties']['OBJECTID']:f for f in footprints['features']}
    pins={r['home']['oid']:r for r in read(R39/'frontage-audit.json')['houses']}
    marks=read(D/'material-pixels.json')
    orthos=read(R39/'dock-orthos.json')
    images={}
    for chip,reg in orthos.items():
        img=R39/(chip+'-2025.jpg')
        assert sha(img)==reg['sha256']
        images[chip]=cv2.imread(str(img))
    homes,stats=[],[]
    for h in a['shoreHomes']:
        oid=h['oid'];center=np.array([h['x'],h['s']]);sn,cs=math.sin(h['heading']),math.cos(h['heading'])
        # Columns are local +X and +Z expressed in route (east,north).
        axes=np.array([[cs,-sn],[-sn,-cs]])
        polygons=raw_parts(features[oid])
        assert len(polygons)==1
        rings=[]
        for src in polygons[0]:
            xy=metric(src)-origin
            if np.array_equal(xy[0],xy[-1]):xy=xy[:-1]
            rings.append((xy-center)@axes)
        source_rings=rings
        exact=source_rings[0];rings=[np.array(round2(r)) for r in source_rings]
        # Remove zero-length edges introduced by centimetre encoding.
        max_error=float(np.linalg.norm(exact-rings[0],axis=1).max())
        assert max_error<.0072
        rings=[r[np.any(r!=np.roll(r,1,axis=0),axis=1)] for r in rings]
        shore,water_id=shores.edge(center);shore_local=(shore-center)@axes
        face=facing_edge(rings[0],shore_local)
        envelope=h['w']*h['d']
        area=sum((1 if i==0 else -1)*cv2.contourArea(np.float32(r)) for i,r in enumerate(source_rings))
        # Area inertia gives an aspect that responds to cutouts inside the old box.
        moments=[cv2.moments(np.float32(r)) for r in source_rings]
        def moment(name):
            return moments[0][name]-sum(m[name] for m in moments[1:])
        mx,my=moment('m10')/area,moment('m01')/area
        covariance=np.array([[moment('m20'),moment('m11')],[moment('m11'),moment('m02')]])/area-np.outer([mx,my],[mx,my])
        eig=np.linalg.eigvalsh(covariance)
        mass_aspect=math.sqrt(eig[1]/eig[0])
        mrect=cv2.minAreaRect(np.float32(exact))
        extents=sorted(mrect[1])
        rgb,pixel_stats=photo_evidence(oid,center,axes,origin,rings,marks,images,orthos)
        # The old envelope setback is retained in R39. Compute the outline to
        # water setback using disjoint segment distances in both directions.
        physical=rings[0]@axes.T+center
        near=np.all(np.maximum(shores.a,shores.b)>=physical.min(0)-65,axis=1)&np.all(np.minimum(shores.a,shores.b)<=physical.max(0)+65,axis=1)
        b0,b1=shores.a[near],shores.b[near]
        a0,a1=physical,np.roll(physical,-1,axis=0)
        setback=min(float(np.linalg.norm(a0[:,None]-project(a0[:,None],b0,b1),axis=-1).min()),
                    float(np.linalg.norm(b0[:,None]-project(b0[:,None],a0,a1),axis=-1).min()),
                    float(np.linalg.norm(b1[:,None]-project(b1[:,None],a0,a1),axis=-1).min()))
        home=dict(oid=oid,parcelOID=pins[oid]['parcelOID'],rings=[r.tolist() for r in rings],
                  waterfront=dict(shore=round2(shore_local),edge=face,waterID=water_id,setbackM=round(setback,2)))
        if rgb:home['aerial']=rgb
        homes.append(home)
        stats.append(dict(oid=oid,reach=pins[oid]['reach'],sourceAreaM2=round(area,3),boxAreaM2=round(envelope,3),
             excessPct=round(100*(envelope/area-1),3),boxAspect=round(h['d']/h['w'],5),
             extentAspect=round(extents[1]/extents[0],5),areaMomentAspect=round(mass_aspect,5),
             convexFill=round(area/cv2.contourArea(cv2.convexHull(np.float32(rings[0]))),5),
             vertices=len(rings[0]),holes=len(rings)-1,roundtripMaxM=max_error,photo=pixel_stats))
    out=ROOT/'data/atlas/east-cape-homes.json'
    atomic_json(out,dict(version=1,course='east-cape-reaches',baseSHA256=BASE_SHA,
        buildingSource=footprints['source'],parcelSource='https://gismapserver.leegov.com/gisserver910/rest/services/Layers/ParcelAddress/MapServer/0',homes=homes))
    atomic_json(D/'measurements.json',dict(sidecarSHA256=sha(out),buildingArchiveSHA256=sha(footprint_path),
        parcelArchiveSHA256=sha(R39/'frontage-parcels.geojson.gz'),homes=stats))
    print(len(homes),'homes',sum(bool(h.get('aerial')) for h in homes),'sampled',sha(out))

if __name__=='__main__':build()
