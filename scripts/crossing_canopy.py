"""Offline measurements and planting constraints from the owner's original JPEGs.

python3 scripts/crossing_canopy.py [--check] [--captures cook/captures/r12]
A photo fixes an angle. Assigning that angle to one of two bank depths is an
art assumption. Heights are above game water and survive revisions to the grade.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
from statistics import median

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'data/authoring/eureka-canopy.json'
COURSE = json.loads((ROOT/'data/eureka.json').read_text())
POSES = json.loads((ROOT/'data/authoring/eureka-crossing-cameras.json').read_text())
W, H = 1320, 1760
X = np.linspace(3, W-4, 83)
# Manually digitized plant/water contact on the ORIGINAL image. Follow the
# base of the emergent stems, not their dark reflection. Interpolate across the
# tiny terminal gap. Exclude dock and wall from colour sampling on the right.
PHOTO = {
    'E1': ('R19', (639,574), [(0,819),(53,797),(130,773),(208,741),(270,714),
        (313,682),(376,656),(438,642),(494,623),(555,616),(579,593),(615,582),
        (639,577),(658,582),(711,591),(722,618),(754,621),(817,628),(906,650),
        (998,657),(1070,671),(1150,676),(1238,679),(1319,714)]),
    'E2': ('R20', (676,717), [(0,896),(70,879),(155,861),(245,844),(299,824),
        (359,811),(421,802),(461,787),(486,752),(536,744),(587,733),(632,723),
        (676,719),(718,726),(766,739),(807,761),(855,777),(906,786),(974,801),
        (1021,810),(1083,829),(1155,840),(1211,852),(1319,858)])
}
FIELDS = ['s','side','depth','radiusX','radiusS','topY','srgb','kind','photoX']
PROFILE = ['xPx','skyYPx','shoreYPx','skyAzTrue','skyElev','shoreAzTrue','shoreElev',
           'upperRGB','skirtRGB','upperP90RGB']


def projected_camera(shot):
    p = POSES[shot]
    eye = np.array([p['eyeX'],p['eyeY'],-COURSE['crossing']['gapS'][p['gapIndex']]-p['stationOffset']])
    fwd = np.array(p['lookOffset']) / np.linalg.norm(p['lookOffset'])
    right = np.cross(fwd,[0,1,0]); right /= np.linalg.norm(right)
    up = np.cross(right,fwd)
    focal = H/2/math.tan(math.radians(p['verticalFov']/2))
    def project(rel):
        return np.array([W/2+focal*np.dot(rel,right)/np.dot(rel,fwd),
                         H/2-focal*np.dot(rel,up)/np.dot(rel,fwd)])
    def ray(x,y):
        return fwd+(x-W/2)/focal*right-(y-H/2)/focal*up
    delta = project([0,0,np.sign(fwd[2])])-PHOTO[shot][1]
    return eye,project,ray,delta


def skyline(strip, floor, ceiling):
    r,g,b = strip.transpose(2,0,1)
    leaf = (g<173)&(b<154)&(b<g+8)&(r<170)
    row = leaf.mean(1)>.41
    run = np.convolve(row.astype(float),np.ones(9),'valid')
    hits = np.flatnonzero(run[floor:ceiling]>=7)
    return int(floor+hits[0]) if len(hits) else None


def hex_at(rgb, q):
    order = np.argsort(rgb @ [.2126,.7152,.0722])
    # Median of a narrow brightness band avoids choosing a single anomalous hue.
    center = round(q*(len(order)-1)); n=max(1,len(order)//20)
    swatch = np.median(rgb[order[max(0,center-n):center+n+1]],axis=0)
    return ''.join(f'{int(round(v)):02x}' for v in swatch)


def profile(shot, ray, delta):
    name,vp,trace = PHOTO[shot]
    path = ROOT/'cook/refs'/f'{name}.jpg'
    with Image.open(path) as im:
        assert im.size==(W,H)
        pix = np.asarray(im.convert('RGB'),dtype=np.int16)
    samples=[]
    for x in X.round().astype(int):
        strip=pix[:,max(0,x-6):min(W,x+7),:]
        top=skyline(strip,290,vp[1]+14)
        toe=int(round(np.interp(x,*zip(*trace))))
        if abs(x-vp[0])<28 and (top is None or toe-top<8): continue
        if top is None: raise ValueError(f'No sky break in {name} at {x}')
        def band(lo,hi,q):
            rgb=strip[round(top+(toe-top)*lo):round(top+(toe-top)*hi)+1].reshape(-1,3)
            green=rgb[(rgb[:,1]>rgb[:,2]+4)&(rgb[:,1]>rgb[:,0]*.87)]
            return hex_at(green if len(green)>=5 else rgb,q)
        def angles(y):
            dx,dy,dz=ray(*(delta+[x,y]))
            az=(math.degrees(math.atan2(dx,-dz))+COURSE['projection']['forwardBearingDegTrue'])%360
            return [round(az,2),round(math.degrees(math.atan2(dy,math.hypot(dx,dz))),2)]
        samples.append([int(x),top,toe,*angles(top),*angles(toe),band(.10,.49,.66),
                        band(.60,.92,.50),band(.09,.47,.90)])
    return samples, hashlib.sha256(path.read_bytes()).hexdigest()


def planting(shot, samples, camera):
    eye,project,ray,delta=camera
    sign=1 if shot=='E1' else -1
    rows=[r for r in COURSE['sections'] if r['left'] is not None and r['right']-r['left']>1]
    cols=np.array([r['s'] for r in rows])
    bankx={side:np.array([r[key] for r in rows]) for side,key in [(-1,'left'),(1,'right')]}
    xs,skys,toes=np.array([r[:3] for r in samples]).T
    roof_boxes=[np.array(b['footprint']) for b in COURSE['shoreSurvey']['buildings']]
    out=[]
    for side in [-1,1]:
        for layer,base_spacing in [('crown',7.8),('skirt',4.7)]:
            dist=10+side*.6
            while dist<246:
                s=-eye[2]+sign*dist
                phase=math.sin(s*.135+side*1.25)+.61*math.sin(s*.307)
                spacing=base_spacing*(1+.15*phase)
                dist+=spacing
                d=(6.6+2.35*phase) if layer=='crown' else (1.1+.52*phase)
                bx=np.interp(s,cols,bankx[side])
                x=bx+side*d
                # Solve for pixel x at the inferred top using the same camera
                # basis as the game. A tilted camera couples image x and height.
                def source_x(y):
                    return (project(np.array([x,y,-s])-eye)-delta)[0]
                u=source_x(eye[1])
                if not -44<u<W+44: continue
                for _ in range(3):
                    top=np.interp(u,xs,skys);toe=np.interp(u,xs,toes)
                    east_reeds=(shot=='E2' and side==1 and layer=='skirt' and u<335)
                    fraction=0 if layer=='crown' else (.51 if east_reeds else .29+.05*phase)
                    r=ray(*(delta+[u,top+(toe-top)*fraction]))
                    y=eye[1]+r[1]*(-s-eye[2])/r[2]
                    u=source_x(y)
                sample=min(samples,key=lambda a:abs(a[0]-u))
                # Angular width of the neighbouring same-height shoulder,
                # converted to metres in the station plane. The length along
                # the shoreline is weakly observed and overlaps the next clump.
                indices=np.flatnonzero(abs(xs-u)==min(abs(xs-u)))
                i=j=int(indices[0])
                while i>0 and abs(skys[i-1]-top)<15 and u-xs[i]<100: i-=1
                while j+1<len(xs) and abs(skys[j+1]-top)<15 and xs[j]-u<100: j+=1
                def at_station(px,py):
                    r=ray(*(delta+[px,py]))
                    return eye+r*(-s-eye[2])/r[2]
                half_span=abs(at_station(xs[j]+8,top)[0]-at_station(xs[i]-8,top)[0])/2
                # Intersect the contact ray with water. The offshore discrepancy
                # can include registration error, so constrain only a shallow
                # skirt on the wet side. The GIS edge and racing line stay fixed.
                wet_ray=ray(*(delta+[u,toe]))
                wet_x=eye[0]-eye[1]*wet_ray[0]/min(-.0001,wet_ray[1])
                reach=np.clip((bx-wet_x)*side,0,3.4)
                rx=float(np.clip(half_span,2.7,6.8)) if layer=='crown' else 2.1+.48*reach+.39*phase
                rs=spacing*(.85+.065*phase)
                dark_pinch=shot=='E2' and side<0 and u>810
                if dark_pinch and layer=='skirt': rx+=1.06; y+=.45
                if layer=='skirt' and shot=='E1' and side>0: rx+=.76
                # An assigned tree may stand closer than the image feature.
                # Cap distant implied heights and reject occupied building pads.
                y=float(np.clip(y,1.55,13.8 if layer=='crown' else 9.2))
                if any(poly[:,0].min()<x+rx and poly[:,0].max()>x-rx and
                       poly[:,1].min()<-s+rs and poly[:,1].max()>-s-rs for poly in roof_boxes): continue
                kind='reeds' if east_reeds else layer
                color=sample[7 if layer=='crown' else 8]
                if east_reeds: color=sample[9]  # sun-facing stems and dry sheaths
                out.append([round(float(v),2) for v in (s,side,d,rx,rs,y)]+[color,kind,round(float(u),1)])
                # A dense middle height is visible behind R20's bright, porous
                # rushes, and below the short glimpse of roof on R19's right.
                # Give it separate roots, leaving the measured facade in place.
                if layer=='skirt' and (east_reeds or (shot=='E1' and side==1 and u>855)):
                    d+=2.3
                    x=bx+side*d
                    u=source_x(y)
                    for _ in range(2):
                        top=np.interp(u,xs,skys);toe=np.interp(u,xs,toes)
                        ridge=top+.18*(toe-top)
                        r=ray(*(delta+[u,ridge]))
                        y=eye[1]+r[1]*(-s-eye[2])/r[2]
                        u=source_x(y)
                    sample=min(samples,key=lambda a:abs(a[0]-u))
                    if shot=='E1': y=max(y,4.95+.35*phase)
                    out.append([round(float(v),2) for v in (s,side,d,3.35,rs*1.24,y)]
                               +[sample[7],'skirt',round(float(u),1)])
    return sorted(out)


# Lobes and stands traced on the original photos. Values are the horizontal
# limits, contact column, top of this foreground plant (not the skyline), and
# a maximum plausible extension from the physical toe in metres. Gaps matter.
FRINGE = {
    'E1': [('rush', 0, 43, 116, 664, 3.1), ('rush', 155, 201, 277, 614, 4.4),
           ('bough', 106, 157, 212, 571, 6.4), ('bough', 236, 288, 344, 538, 7.9),
           ('bough', 303, 349, 397, 542, 5.4), ('bough', 371, 418, 467, 525, 7.5),
           ('bough', 454, 483, 511, 549, 3.3)],
    'E2': [('rush-bed', 0, 64, 114, 724, 1.85), ('rush-bed', 99, 142, 190, 746, 1.55),
           ('rush-bed', 173, 214, 261, 745, 2.20), ('rush-bed', 260, 284, 309, 757, 1.25),
           ('bough', 308, 363, 420, 691, 2.65),
           ('rush', 960, 998, 1050, 735, 3.4), ('bough', 1026, 1053, 1096, 701, 4.0)]
}


def fringe(shot, camera):
    eye,project,ray,delta = camera
    rows = [r for r in COURSE['sections'] if r['left'] is not None and r['right']-r['left']>1]
    stations = [r['s'] for r in rows]
    middles = [(r['left']+r['right'])/2 for r in rows]
    ramp = next(o for o in COURSE['raceDressing']['objects'] if o.get('required') and o.get('guide'))
    profile_x,profile_y = zip(*PHOTO[shot][2])
    with Image.open(ROOT/'cook/refs'/f'{PHOTO[shot][0]}.jpg') as im:
        pixels = np.asarray(im.convert('RGB'))
    result = []
    for form,left,u,right,top,extension in FRINGE[shot]:
        kind = 'rush' if form=='rush-bed' else form
        side = -1 if (shot=='E1') == (u<PHOTO[shot][1][0]) else 1
        edges = [r['left' if side<0 else 'right'] for r in rows]
        toe = np.interp(u,profile_x,profile_y)
        contact = ray(*(delta+[u,toe]))
        at_water = eye-contact*eye[1]/contact[1]
        wet = side*(np.interp(-at_water[2],stations,edges)-at_water[0])
        # A single oblique view constrains a bearing. Where a literal water
        # intersection fits, use it. Else keep the root/limb on its own bank.
        desired = float(np.clip(wet,.55 if kind=='rush' else 1.,extension))
        def fit_column(column, inset):
            # All rays through a column lie in one plane through the eye.
            # Intersect it with y=0 at this offset from the interpolated edge.
            normal = np.cross(ray(column+delta[0],0),ray(column+delta[0],H))
            station = -at_water[2]
            for _ in range(5):
                x = np.interp(station,stations,edges)-side*inset
                station = -eye[2]+(normal[0]*(x-eye[0])-normal[1]*eye[1])/normal[2]
            return station
        guide = ramp['guide']
        # Restrict the entire patch, including its ends and any breakpoint
        # inside. A rush's measured contact is inside its spreading stems.
        for inset in np.linspace(desired,.20,1+math.ceil((desired-.20)/.08)):
            station = fit_column(u,inset)
            a,b = [fit_column(q,inset) for q in (left,right)]
            half = np.clip(abs(b-a)*.50,1.1,7.1 if kind=='bough' else 3.6)
            bounds=[station-half,station+half]
            knots=bounds+[t for t in stations if bounds[0]<t<bounds[1]]
            knots += [t for t in (guide['startS'],ramp['s'],ramp['s']+ramp['length'],
                        ramp['landingStart'],ramp['landingEnd']) if bounds[0]<=t<=bounds[1]]
            radius=min(1.31,.77+.22*inset) if kind=='rush' else 0.
            front=side*np.interp(station,stations,edges)-inset-radius
            def protected(t):
                limit=10+side*np.interp(t,stations,middles)
                if guide['startS']<=t<=ramp['s']:
                    limit=max(limit,side*ramp['x']+1+np.interp(t,[guide['startS'],ramp['s']],
                                                               [guide['halfWidth'],ramp['width']/2]))
                if ramp['s']<=t<=ramp['s']+ramp['length']:
                    limit=max(limit,side*ramp['x']+1+ramp['width']/2)
                if ramp['landingStart']<=t<=ramp['landingEnd']:
                    limit=max(limit,side*ramp['x']+.5+ramp['landingWidth']/2)
                return limit
            if front>=max(map(protected,knots))+.01: break
        else:
            raise ValueError(f'{shot} {kind} at column {u} cannot clear the crossing')
        rr = ray(*(delta+[u,top]))
        height = eye[1]+rr[1]*(-station-eye[2])/rr[2]
        # Consecutive tips trace the tall, tapering bed. Isolated stands keep
        # their shorter bound where a single tip gives a weaker height fix.
        if kind=='bough':
            ceiling = 5.6 if shot=='E1' else 3.3
        else:
            ceiling = 3.5 if form=='rush-bed' else 2.1
        height = np.clip(height,.9,ceiling)
        strip = pixels[round(top+.20*(toe-top)):round(toe-.09*(toe-top)),u-4:u+5].reshape(-1,3)
        swatch = hex_at(strip,.61 if kind=='rush' else .48)
        result.append(dict(kind=kind,side=side,sourceX=[left,u,right],sourceY=[top,round(toe)],
                           s=round(station,3),inset=round(inset,3),halfLength=round(half,3),
                           height=round(height,3),srgb=swatch))
    return result


def compare_captures(folder, views):
    for shot,view in views.items():
        path=folder/(shot+'.png')
        with Image.open(path) as im:
            a=np.asarray(im.convert('RGB').resize((W,H)),dtype=np.int16)
        dx,dy=view['registrationPx']; diffs=[]
        for x,top,*rest in view['profile']:
            px=round(x+dx)
            if 8<px<W-8 and abs(x-PHOTO[shot][1][0])>110:
                found=skyline(a[:,px-6:px+7],230,PHOTO[shot][1][1]+75)
                if found is not None: diffs.append(abs(found-top-dy))
        if not diffs: raise ValueError(f'Empty profile in {path}')
        print(f'{shot} captured skyline median absolute vertical difference {median(diffs):.1f}px '
              f'({len(diffs)} registered columns at {W}x{H}, includes roofs and palms)')


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--check',action='store_true');ap.add_argument('--captures',type=Path)
    args=ap.parse_args()
    views={}
    for shot in POSES:
        cam=projected_camera(shot); samples,digest=profile(shot,cam[2],cam[3])
        plants=planting(shot,samples,cam)
        assert plants and all(math.isfinite(v) for row in plants for v in row if isinstance(v,(int,float)))
        views[shot]=dict(photo=PHOTO[shot][0],sha256=digest,vanishingPointPx=PHOTO[shot][1],
                         registrationPx=cam[3].round(2).tolist(),profile=samples,plants=plants,fringe=fringe(shot,cam))
        print(f'{shot} {len(samples)} image columns, {len(plants)} inferred clumps')
    result=dict(geometrySha256=COURSE['source']['geometrySha256'],imageSize=[W,H],
                method='Original sRGB photographs. Robust dark-to-sky boundary in 13-pixel strips; water contacts digitized at visible roots and interpolated between anchors. Register the distant water corridor to the parallel canal axis at the existing 60 degree vertical game lens. Angles are registered game rays. Heights are above game water. Single-view station, depth, crown split, species and backside are inferred. Only the visible span within 246 m is fitted. Leaf colour samples exclude blue sky and use separate crown and skirt strips.',
                profileFields=PROFILE,plantFields=FIELDS,views=views)
    result['fringeMethod']=('Source X is the original left, contact and right image columns; source Y is the '
        'foreground plant top and traced water contact. Fit the contact bearing to the surveyed bank '
        'with an inferred wet inset, bounded width, physical clump height and protected race clearance. '
        'Rush contact represents the middle of a stool. The bough contact is its leading envelope. '
        'These are sightline constraints; station, wet spread and species are inferred.')
    encoded=json.dumps(result,separators=(',',':'),allow_nan=False)+'\n'
    if args.check:
        if OUT.read_text()!=encoded: raise SystemExit('Photo constraints differ; remeasure')
    else: OUT.write_text(encoded)
    if args.captures: compare_captures(args.captures,views)


if __name__=='__main__': main()
