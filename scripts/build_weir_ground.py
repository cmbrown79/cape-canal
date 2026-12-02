"""Pack registered Lee County road crossings, the Weir 9 verge and the Garden tile offline."""
import hashlib
import io
import json
from pathlib import Path
from tempfile import NamedTemporaryFile

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
GROUND = ROOT / 'data/atlas/ground'
MANIFEST = GROUND / 'registration.json'
SURVEY = ROOT / 'gis/shore-surveys/gator-crossings'
PROOF = SURVEY / 'geometry/registration.json'
COURSES = ['weir-run', 'gator-endurance', 'gator-gulf']
R = 6378137
SIZE = 640

# Positive selections traced on the original, unmarked 640 px exports, x east, y south.
# The narrow road selections follow the photographed running surfaces, including decks.
SITES = {
    'chiquita': {
        'road': [
            '315,0 333,0 332,115 333,296 333,406 337,477 347,512 370,538 353,564 341,582 339,639 310,639 310,578 297,550 307,513 311,460 311,305 311,192',
            '0,42 298,42 316,26 322,65 303,75 282,67 0,66',
            '0,543 281,542 305,523 322,547 297,570 282,565 0,567',
            '330,464 346,455 376,489 396,490 639,372 639,401 401,521 361,550 334,539',
            '350,566 389,535 639,419 639,450 412,560 375,594 343,634',
        ],
        'ground': [
            '0,68 290,73 308,86 305,209 281,203 253,204 231,183 193,190 153,178 123,185 76,194 34,184 0,187',
            '0,0 139,0 139,38 0,38', '233,0 307,0 302,24 283,37 232,37',
            '338,0 356,0 351,104 347,177 339,248 334,275',
            '340,369 366,359 393,359 435,337 466,310 501,298 538,274 574,265 601,243 639,234 639,369 393,485 355,445 338,422',
            '0,416 38,402 78,406 78,501 135,505 139,538 0,539',
            '181,431 199,412 241,417 274,401 303,384 302,521 273,538 176,537',
            '0,571 286,572 303,594 303,639 0,639',
            '403,562 639,454 639,639 377,639',
        ],
        'exclude': ['352,558 371,557 377,574 352,577', '115,585 149,577 151,607 119,617',
                    '138,617 165,610 170,639 140,639', '29,66 68,64 74,83 49,93 32,84'],
        'deckCrop': (299, 156, 348, 485),
        'checks': [('dry southeast verge',460,388,'land'),('south road approach',322,440,'land'),
                   ('deck asphalt',319,311,'deck'),('west spillway',284,316,'none'),
                   ('east open channel',419,289,'none'),('southwest roof',125,459,'none')],
        'roadIDs': [76468246],
    },
    'burnt-store': {
        'road': [
            '257,0 281,0 287,146 287,254 286,377 286,446 282,525 277,639 253,639 252,519 257,435 257,350 256,248 251,114',
            '331,0 360,0 359,166 360,262 359,377 360,475 354,585 351,639 326,639 329,531 328,435 324,379 323,307 324,196',
            '0,532 199,528 224,521 253,506 261,525 233,551 0,552',
        ],
        'ground': [
            '89,0 218,0 224,35 220,90 216,145 214,222 192,209 155,207 123,191 99,179',
            '292,0 321,0 319,162 318,249 294,251 292,159',
            '375,8 383,8 386,132 390,175 429,173 474,180 510,174 558,173 587,178 622,185 638,180 638,190 611,200 560,187 517,188 475,195 427,188 387,199 373,216',
            '371,421 382,429 381,453 393,468 417,466 448,473 476,468 501,473 540,479 572,484 601,480 610,489 591,506 566,515 548,511 576,494 546,492 509,491 477,483 444,484 416,482 401,497 393,509 399,559 378,583 369,532',
            '404,542 437,516 472,503 490,490 501,498 478,519 451,525 413,556',
            '0,417 32,418 36,459 16,481 0,480',
            '45,423 81,424 83,490 137,500 144,524 41,525 26,503',
            '211,411 248,386 250,492 221,515 193,524 189,488 207,471',
            '0,559 224,550 227,639 0,639',
            '291,386 319,382 323,482 319,639 285,639',
        ],
        'exclude': ['263,341 281,340 281,365 262,364','338,279 354,279 357,302 339,302',
                    '336,344 354,344 356,366 336,367','240,106 264,105 267,134 241,134',
                    '258,36 281,34 282,59 260,61','262,445 281,445 281,464 262,463',
                    '0,534 17,534 22,546 0,547','36,535 56,534 60,548 35,549'],
        'deckCrop': (246, 193, 367, 451),
        'checks': [('southwest mown lot',197,583,'land'),('east bank dirt trail',524,486,'land'),
                   ('west road approach',269,185,'land'),('west deck asphalt',272,306,'deck'),
                   ('east deck asphalt',343,316,'deck'),('water between decks',304,311,'none'),
                   ('tidal receiving channel',81,316,'none'),('southwest roof',124,458,'none')],
        'roadIDs': [76466070,76474071],
    },
}


def read(path):
    return json.loads(path.read_bytes())


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write_if_changed(path, data):
    if path.exists() and path.read_bytes() == data:
        return
    with NamedTemporaryFile(dir=path.parent, delete=False) as out:
        out.write(data)
    tmp = Path(out.name)
    tmp.chmod(0o644)
    tmp.replace(path)


def lonlat(xy):
    x, y = np.moveaxis(np.asarray(xy), -1, 0)
    return np.stack((np.degrees(x/R), np.degrees(np.arctan(np.sinh(y/R)))), axis=-1)


class Frame:
    def __init__(self, extent):
        left, bottom, right, top = extent
        self.nw = np.array([left, top])
        self.step = np.array([right-left, bottom-top])/SIZE

    def wgs(self, pixels):
        return lonlat(self.nw + np.asarray(pixels)*self.step)

    def pixel(self, coords):
        lon, lat = np.moveaxis(np.radians(coords), -1, 0)
        xy = R*np.stack((lon, np.arcsinh(np.tan(lat))), axis=-1)
        return (xy-self.nw)/self.step

    def bbox(self, crop):
        x0,y0,x1,y1 = crop
        return self.wgs([[x0,y1],[x1,y0]]).ravel().round(11).tolist()


def polygons(rows):
    mask = np.zeros((SIZE,SIZE), np.uint8)
    for row in rows:
        points = np.asarray([p.split(',') for p in row.split()], np.int32)
        cv2.fillPoly(mask, [points], 1)
    return mask


def metric_mask(frame, rings, atlas, scale):
    result = np.zeros((SIZE,SIZE), np.uint8)
    for polygon in rings:
        parts = [frame.pixel(np.asarray(r)/scale + atlas['originWGS84']) for r in polygon]
        outer = parts[0]
        if np.any(outer.max(axis=0)<0) or np.any(outer.min(axis=0)>SIZE):
            continue
        cv2.fillPoly(result,[np.rint((p-.5)*16).astype(np.int32) for p in parts],1,shift=4)
    return result


def decks(atlas, name):
    # Replicate the existing dry-span pavement top (atlas-furniture.js, crossing/groundFace).
    for gap in atlas['drySpans']:
        if not gap['road'] or gap['name'] != name:
            continue
        a,b = np.array(gap['line'])[[0,-1]]
        center = (a+b)/2
        side = (b-a)/np.linalg.norm(b-a)
        half_width = (np.linalg.norm(b-a)-.32)/2
        half_length = np.array([-side[1],side[0]])*38
        yield [[center+i*half_width*side+j*half_length for i,j in ((1,1),(-1,1),(-1,-1),(1,-1))]]


def alpha(mask, sample_m):
    # Soften the hand-selected boundaries inward. Fade new photo chips over the last 5 m.
    inward = cv2.distanceTransform(mask,cv2.DIST_L2,5)*sample_m
    y,x = np.indices(mask.shape)
    edge = np.minimum.reduce([x+.5,y+.5,SIZE-x-.5,SIZE-y-.5])*sample_m
    return np.rint(255*np.minimum(np.clip(inward/1.05,0,1),np.clip(edge/5,0,1))).astype('uint8')


def weir_nine_verge(rides, scale):
    path = SURVEY / 'aerial-weir9-2026.jpg'
    receipt = read(path.with_suffix('.json'))
    assert sha(path) == receipt['sha256']
    frame = Frame(receipt['bbox3857'])
    bbox = frame.bbox((0,0,SIZE,SIZE))
    meters = (bbox[2]-bbox[0])*scale[0]/SIZE
    # The southeast upland opens onto the road. Leave its house, screened cage,
    # planted fringe and the long strip of actual weir water out of the sample.
    survey = read(ROOT/'data/atlas/weir-nine-crowns.json')
    field = np.zeros((SIZE,SIZE),np.uint8)
    cv2.fillPoly(field,[np.asarray(survey['southeastVerge'],np.int32)],1)
    field *= 1-polygons(['140,605 177,583 207,581 211,630 197,639 140,639',
                         '89,609 111,602 117,616 101,626 85,622'])
    ids = ['gator-endurance','gator-gulf']
    wet = np.zeros_like(field)
    for course_id in ids:
        atlas = rides[course_id]
        wet |= metric_mask(frame,(p['rings'] for p in atlas['water']),atlas,scale)
    clearance = cv2.distanceTransform(1-wet,cv2.DIST_L2,5)*meters
    # Keep a whole downsample footprint beyond the water inset.
    opacity = alpha(field*(clearance>2.1),meters)
    photo = Image.open(path).convert('RGBA')
    photo.putalpha(Image.fromarray(opacity))
    chip = photo.resize((320,320),Image.Resampling.BOX)
    actual = np.asarray(chip)[:,:,3]
    assert np.all(actual[wet.reshape(320,2,320,2).max((1,3))>0] == 0)
    controls = [('mown bank',347,380,True),('paved lane',372,458,True),
                ('water through weir',260,341,False),('screen enclosure',618,214,False),
                ('north canopy',330,113,False)]
    for _,u,v,covered in controls:
        assert bool(actual[v//2,u//2]) == covered
    info = dict(courses=ids,bboxWGS84=bbox,size=list(chip.size),source=str(path.relative_to(ROOT)),
                sourceSHA256=receipt['sha256'],sourceReceipt=str(path.with_suffix('.json').relative_to(ROOT)),
                overlay=False,sampleM=round(2*meters,4),wetGroundAlphaPixels=0,
                selectedGroundPct=round(100*float(np.mean(actual>0)),2),
                controls=[dict(label=n,sourcePixel=[u,v],alpha=int(actual[v//2,u//2])) for n,u,v,_ in controls])
    return chip,info


def main():
    manifest = read(MANIFEST)
    proof = read(PROOF)
    scale = np.asarray(manifest['metresPerDegree'])
    rides = {c:read(ROOT/f'data/rides/{c}.json')['atlas'] for c in COURSES}
    garden = manifest['tiles']['garden-boulevard']
    garden_image = Image.open(GROUND/garden['texture']).convert('RGBA')
    sheet = Image.new('RGBA',(1744,1744))
    layers = []

    def add(image, tile, box, xy, surface):
        x,y = xy
        assert 6 <= x <= sheet.width-image.width-6 and 6 <= y <= sheet.height-image.height-6
        # Pad the page as a clamped standalone tile for ordinary mip/filter reads.
        padded = np.pad(np.asarray(image),((6,6),(6,6),(0,0)),mode='edge')
        sheet.paste(Image.fromarray(padded),(x-6,y-6))
        layers.append(dict(tile=tile,rect=[x,y,*image.size],bboxWGS84=box,surface=surface))

    add(garden_image,'garden-boulevard',garden['bboxWGS84'],(8,8),'all')
    for index,(site,detail) in enumerate(SITES.items()):
        item = proof['controls'][index]
        path = SURVEY/Path(item['source']).name
        assert path.stem == 'aerial-'+site and sha(path) == item['image']['sha256']
        photo = Image.open(path).convert('RGBA')
        frame = Frame(item['image']['bbox3857'])
        meters = item['centreLatitudeGroundWidthM']/SIZE
        road = polygons(detail['road'])
        select = polygons(detail['ground']) | road
        exclude = polygons(detail['exclude'])
        wet = np.zeros_like(road)
        for atlas in rides.values():
            wet |= metric_mask(frame,(poly['rings'] for poly in atlas['water']),atlas,scale)
        clear = cv2.distanceTransform(1-wet,cv2.DIST_L2,5)*meters > 1.25
        land = alpha(select*(1-exclude)*clear,meters)
        # Only the photographed pavement that overlaps a physical deck can cover the water below.
        deck = np.ones_like(road)
        for atlas in rides.values():
            deck &= metric_mask(frame,decks(atlas,item['name']),atlas,scale)
        paved = alpha(road*deck*(1-exclude),meters)
        assert not np.any(land[wet!=0])
        crop = detail['deckCrop']
        retained = np.zeros_like(paved)
        x0,y0,x1,y1 = crop
        retained[y0:y1,x0:x1] = paved[y0:y1,x0:x1]
        assert np.array_equal(retained,paved), 'Increase the crop to contain the full deck'
        name = site+'-weir'
        full = (0,0,SIZE,SIZE)
        bbox = frame.bbox(full)
        photo.putalpha(Image.fromarray(land))
        add(photo,name,bbox,(8+index*652,1096),'land')
        photo.putalpha(Image.fromarray(paved))
        add(photo.crop(crop),name,frame.bbox(crop),(1312,1096+index*345),'deck')
        checks = []
        for label,x,y,want in detail['checks']:
            a,b = int(land[y,x]),int(paved[y,x])
            assert {'none':a==b==0,'land':a>0,'deck':b>0 and a==0}[want], (label,a,b)
            checks.append(dict(label=label,pixel=[x,y],wgs84=frame.wgs([x+.5,y+.5]).round(9).tolist(),
                               groundAlpha=a,deckAlpha=b,sourceRGB=list(photo.getpixel((x,y))[:3])))
        probe = np.stack(np.meshgrid(np.linspace(0,SIZE,17),np.linspace(0,SIZE,17)),axis=-1)
        positions = frame.wgs(probe)
        lo,hi = np.array(bbox).reshape(2,2)
        errors = {}
        for c,atlas in rides.items():
            origin = atlas['originWGS84']
            world = ((positions-origin)*scale).astype('float32')
            uv = (world-((lo-origin)*scale).astype('float32'))*(1/((hi-lo)*scale)).astype('float32')
            px = np.stack((uv[...,0],1-uv[...,1]),axis=-1)*SIZE
            errors[c] = round(float(np.linalg.norm(px-probe,axis=-1).max()),4)
        assert max(errors.values()) < .12
        discrepancies = [np.linalg.norm(frame.pixel(point)-pixel)
                         for pixel,point in zip(item['takeoffLandingPixels'],item['takeoffLandingWGS84'])]
        # The registration publishes lon/lat to seven decimals, east/north to centimetres.
        assert max(discrepancies) < .04
        replays = []
        snapshots = ['day/weir-run-main-16.1'] if index==0 else ['night/weir-run-main-129.8','day/weir-run-main-135.55']
        for shot in snapshots:
            proof_path = SURVEY/f'{shot}.json'
            race = read(proof_path)['state']['race']
            p = race['player']['lastWet']
            pos = np.array([p['x'],p['s']])/scale + rides['weir-run']['originWGS84']
            pixel = frame.pixel(pos)
            assert np.all((pixel>=0) & (pixel<SIZE))
            col,row = np.floor(pixel).astype(int)
            assert land[row,col] == paved[row,col] == 0
            replays.append(dict(proof=str(proof_path.relative_to(ROOT)),seconds=race['time'],
                                stationM=round(race['player']['raceM'],2),lastWetWGS84=pos.round(9).tolist(),
                                sourcePixel=pixel.round(2).tolist(),groundAlpha=0,deckAlpha=0,
                                westEdgeM=round(pixel[0]*meters,2)))
        manifest['tiles'][name] = dict(courses=COURSES,bboxWGS84=bbox,size=[SIZE,SIZE],
            sampleM=round(meters,4),source=str(path.relative_to(ROOT)),sourceSHA256=sha(path),overlay=False,
            survey='Lee County 2025 orthophoto, EPSG:3857 export. Export ground sampling interval only.',
            roadOIDs=detail['roadIDs'],waterInsetM=1.25,wetPixels=int(wet.sum()),wetGroundAlphaPixels=0,
            selectedGroundPct=round(100*np.mean(land>0),2),selectedDeckPct=round(100*np.mean(paved>0),2),
            photoCoverageOfDeckPct=round(100*np.sum(paved>0)/deck.sum(),1),
            maxFrameErrorPx=errors,maxSourceAnchorErrorPx=round(float(max(discrepancies)),4),
            controls=checks,existingReplaySamples=replays)
    verge,info = weir_nine_verge(rides,scale)
    manifest['tiles']['weir-nine-verge'] = info
    add(verge,'weir-nine-verge',info['bboxWGS84'],(1418,8),'land')
    path = GROUND/'gator-crossings.webp'
    encoded = io.BytesIO()
    sheet.save(encoded,format='WEBP',lossless=True,method=6)
    # Check the encoded Garden tile against its existing alpha and every visible colour.
    decoded = Image.open(io.BytesIO(encoded.getvalue())).convert('RGBA')
    garden_pixels = np.asarray(garden_image)
    packed = np.asarray(decoded.crop((8,8,8+garden_image.width,8+garden_image.height)))
    assert np.array_equal(garden_pixels[:,:,3],packed[:,:,3])
    visible = garden_pixels[:,:,3]>0
    assert np.array_equal(garden_pixels[visible],packed[visible])
    write_if_changed(path,encoded.getvalue())
    manifest['version'] = 2
    manifest['gatorSheet'] = dict(texture=path.name,size=list(sheet.size),bytes=path.stat().st_size,
        sha256=sha(path),layers=layers,sourceRegistration=str(PROOF.relative_to(ROOT)),
        maskBasis='Land includes surveyed low ground, approaches and verges at least 1.25 m from compiled water. Decks use the overlap between photographed pavement and the modeled deck tops. Roofs, spillways, open water and marked vehicle exclusions receive no photo. World height separates the decks at 1.905 m from terrain at or below 0.74 m. The last 5 m of each new chip fade to the terrain.',
        registration='Pixel-edge coordinates from north-west. Controls sample pixel centres. One sRGB texture sampler per ride.',
        rendererProof=dict(uploadMark='atlas-ground-photo-upload',programMark='atlas-ground-program',
                           replays=[f'cook/captures/r30/registered-day/weir-run-main-{t}.json' for t in ('16.1','129.8','135.55')]))
    write_if_changed(MANIFEST,(json.dumps(manifest,indent=2)+'\n').encode())


if __name__ == '__main__':
    main()
