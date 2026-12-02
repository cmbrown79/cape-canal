"""Convert the two county corner lots at the East Cape river entrance into world metres."""
import gzip
import hashlib
import json
import math
import cv2
import numpy as np
from build_east_cape_homes import ROOT, Shores, facing_edge, metric, read, raw_parts
from build_east_cape_reaches import atomic_json

DESK = ROOT / 'cook/captures/r45/mouth'
ARCHIVE = ROOT / 'cook/captures/r39/east-cape'
LOT_IDS = {74628: 238406, 55985: 537237}
# Seeds sit within the visually distinct dark roof fields on the native image.
# Shaded hips and the dark north edge of the southern house are excluded.
FIELD_PIXELS = {
    74628: [(975,313),(959,337),(937,349)],
    55985: [(778,754),(780,792),(675,797)]
}

def roof_fields(image, note, oid, outline):
    mask=np.zeros(image.shape[:2],np.uint8)
    cv2.fillPoly(mask,[np.int32(note['visible_roof']['polygon_px'])],255)
    mask=cv2.erode(mask,np.ones((3,3),np.uint8))
    _,labels=cv2.connectedComponents(((image.max(axis=2)<165)&(mask!=0)).astype(np.uint8),connectivity=4)
    fields=[]
    for x,y in FIELD_PIXELS[oid]:
        label=labels[y,x]
        assert label>0,(oid,x,y)
        field=np.uint8(labels==label)
        contours,_=cv2.findContours(field,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
        ring=cv2.approxPolyDP(max(contours,key=cv2.contourArea),1.4,True).reshape(-1,2)
        rgb=np.median(image[field!=0,::-1],axis=0).astype(int)
        fields.append({'ring':outline(ring),'color':int(rgb[0]*65536+rgb[1]*256+rgb[2])})
    return fields

def archive(kind):
    data = json.loads(gzip.decompress((ARCHIVE / f'frontage-{kind}.geojson.gz').read_bytes()))
    return {row['properties']['OBJECTID']: row for row in data['features']}

def build():
    atlas = read(ROOT/'data/rides/east-cape-reaches.json')['atlas']
    origin = np.rint(metric(atlas['originWGS84'])/100)*100
    buildings, lots, shores = archive('footprints'), archive('parcels'), Shores(atlas)
    photo = read(DESK/'aerial.json')
    marks = {lot['oid']:lot for lot in read(DESK/'materials.json')['lots']}
    image = cv2.imread(str(DESK/'palaco-2025.jpg'))
    assert hashlib.sha256((DESK/'palaco-2025.jpg').read_bytes()).hexdigest() == photo['sha256']
    west,south,east,north = photo['bbox3857']
    width,height = photo['pixels']
    def world(pixel):
        px,py = pixel
        mx = west + px*(east-west)/width
        my = north - py*(north-south)/height
        return metric([math.degrees(mx/6378137),math.degrees(math.atan(math.sinh(my/6378137)))])-origin

    homes,trees = [],[]
    for oid,parcel in LOT_IDS.items():
        rings = [metric(points)[:-1]-origin for points in raw_parts(buildings[oid])[0]]
        ring = rings[0]; exterior = np.float32(ring)
        box = cv2.boxPoints(cv2.minAreaRect(exterior))
        centre = np.round(box.mean(axis=0).astype(float),2)
        assert all(not shores.wet(p) for p in ring)
        lot_outline = np.float32(metric(raw_parts(lots[parcel])[0][0])-origin)
        assert cv2.pointPolygonTest(lot_outline,tuple(centre),False)>=0
        u,v = box[1]-box[0],box[2]-box[1]
        if np.linalg.norm(u)>np.linalg.norm(v):u,v=v,u
        heading=round(math.atan2(v[0],v[1]),5)
        sn,cs=math.sin(heading),math.cos(heading)
        axes=np.array([[cs,-sn],[-sn,-cs]])
        local=lambda w:np.round((np.array(w)-centre)@axes,2).tolist()
        shape=[local(r) for r in rings]
        edge,water=shores.edge(centre);shore=local(edge)
        note=marks[oid]
        samples=[r for r in note['roof_samples'] if r['any_channel_255_pct']<50 and r['confidence']=='high']
        roof_tints=[]
        for r in samples:
            x0,y0,x1,y1=r['box_px']
            rgb=np.median(image[y0:y1,x0:x1,::-1],axis=(0,1))
            assert np.allclose(rgb,r['median_rgb'])
            roof_tints.append(rgb)
        rgb=np.rint(np.median(roof_tints,axis=0)).astype(int)
        color=lambda rgb:int(rgb[0]*65536+rgb[1]*256+rgb[2])
        outline=lambda pixels: local([world(p) for p in pixels])
        aerial={'roofRGB':color(rgb),'roofOutline':outline(note['visible_roof']['polygon_px'])}
        aerial['roofFields']=roof_fields(image,note,oid,outline)
        lanai=note['lanai'][0]
        if lanai['screen_confidence']=='high':
            # The northern L encloses two screen bays sharing the short inner return.
            a,b,c,d,e,f=lanai['polygon_px']
            t=(f[1]-b[1])/(c[1]-b[1])
            seam=[b[0]+t*(c[0]-b[0]),f[1]]
            aerial['screens']=[outline([a,b,seam,f]),outline([e,seam,c,d])]
        else:
            aerial['terrace']=outline(lanai['polygon_px'])
        pool=note['pool']
        if pool['confirmed_water_polygon_px']:
            aerial['pool']=outline(pool['confirmed_water_polygon_px'])
            aerial['poolColor']=color(pool['sample']['median_rgb'])
        for tree in note['crowns']:
            px,py=tree['center_px']; pos=world([px,py])
            assert not shores.wet(pos)
            diameter=np.linalg.norm(world([px+tree['diameter_px'],py])-pos)
            trees.append({'x':round(pos[0],2),'s':round(pos[1],2),'tree':'palm' if oid==74628 else 'oak',
                          'crownM':round(float(diameter),2),'oid':oid})
        homes.append({'oid':oid,'parcelOID':parcel,'parcelOutline':np.round(lot_outline.astype(float),2).tolist(),
                      'x':centre[0],'s':centre[1],'heading':heading,
                      'w':round(float(np.linalg.norm(u)),2),'d':round(float(np.linalg.norm(v)),2),
                      'variant':oid%4,'rings':shape,'waterfront':{'shore':shore,'edge':facing_edge(np.asarray(shape[0]),shore),'waterID':water},
                      'aerial':aerial})
    berths=read(DESK.parent/'berths/proposal.json')
    assert berths['source']['sha256']==photo['sha256']
    atomic_json(ROOT/'data/atlas/palaco-mouth.json',{'course':'east-cape-reaches','homes':homes,
                                                    'trees':trees,'shoreDocks':berths['shoreDocks']})
if __name__=='__main__':build()
