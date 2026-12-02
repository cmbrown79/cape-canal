"""Make the city screening sheet, candidate charts and measured wet-line table."""
import json
import math
import re
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from atlas_grid import Grid, ROOT, geographic, metric

DEST=ROOT/'cook/captures/r28'
DATA=ROOT/'data/atlas'
FRESH='#3baf93'
SALT='#568fbc'
LINE='#ffbf55'
INK='#172831'
PAPER='#f1f4e9'


def font(size,bold=False):
    try: return ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial'+(' Bold' if bold else '')+'.ttf',size)
    except OSError: return ImageFont.load_default(size=size)


def metrics(g,f):
    xy=metric(f['geometry']['coordinates'])
    legs=np.diff(xy,axis=0)
    lens=np.linalg.norm(legs,axis=1)
    sums=np.r_[0,np.cumsum(lens)]
    length=sums[-1]
    along=np.arange(0,length,5)
    coords=np.column_stack([np.interp(along,sums,xy[:,i]) for i in range(2)])
    tagged=Counter(); ids=[]; widths=[]
    for i,pt in enumerate(coords):
        src=g.exact(pt)
        if src:
            a=g.props[src[0]]
            tagged[a['WATER_TYPE'] or 'untyped']+=min(5,length-along[i])
            if not ids or ids[-1]!=src[0]: ids.append(src[0])
        else: tagged['outside city layer']+=min(5,length-along[i])
        if i%5==0 and src:
            tangent=coords[min(i+2,len(coords)-1)]-coords[max(i-2,0)]
            n=np.array([-tangent[1],tangent[0]])/(np.linalg.norm(tangent) or 1)
            span=0
            for sign in (-1,1):
                for d in range(2,402,2):
                    if not g.exact(pt+sign*d*n):break
                span+=d-1
            widths.append(span)
    # Change of bearing across a 50 m baseline. Combine consecutive peaks belonging to one bend.
    station=np.arange(0,length,25)
    pts=np.column_stack([np.interp(station,sums,xy[:,i]) for i in range(2)])
    headings=np.unwrap(np.arctan2(*np.diff(pts,axis=0).T))
    bends=np.rad2deg(np.diff(headings))
    turns=[]
    for i,d in enumerate(bends):
        if abs(d)<12:continue
        if turns and i-turns[-1][0]<=2 and np.sign(d)==np.sign(turns[-1][1]):
            turns[-1]=(i,turns[-1][1]+d)
        else: turns.append((i,d))
    count=sum(abs(deg)>=28 for _,deg in turns)
    fresh=tagged.get('FRESH',0)/length
    cap=(85-7*fresh)*.44704
    # Pace assumes 83% of the normal cap, with a separate allowance per braking turn.
    seconds=length/(cap*.83)+count*1.0+2.5
    return dict(id=f['properties']['id'],name=f['properties']['name'],mode=f['properties']['mode'],meters=round(length),
        estimatedSeconds=round(seconds),turns=int(count),turnsPerKm=round(count/(length/1000),2),
        widthP10Meters=round(np.percentile(widths,10)) if widths else None,
        widthMedianMeters=round(np.median(widths)) if widths else None,waterMeters={k:round(v) for k,v in tagged.items()},
        sourceSequence=ids,ramps=0)


def chart(g,features,path,title,sub,city=False):
    allxy=[metric(f['geometry']['coordinates']) for f in features]
    if city:
        corners=np.array([g.origin,g.xy((g.ids.shape[0],g.ids.shape[1]))])
    else: corners=np.vstack(allxy)
    lo,hi=corners.min(axis=0),corners.max(axis=0)
    if city: W,H=1320,1500
    else: W,H=1360,915
    mapbox=(50,125,W-50,H-100)
    scale=min((mapbox[2]-mapbox[0])/max(400,hi[0]-lo[0]+(50 if city else 180)),(mapbox[3]-mapbox[1])/max(400,hi[1]-lo[1]+(50 if city else 180)))
    center=(lo+hi)*.5
    screen=np.array([(mapbox[2]+mapbox[0])/2,(mapbox[3]+mapbox[1])/2])
    def project(xy):
        return [tuple(r) for r in ((np.array(xy)-center)*[scale,-scale]+screen).round().astype(int).tolist()]
    image=Image.new('RGB',(W,H),PAPER); d=ImageDraw.Draw(image)
    for oid,rings in g.parts:
        poly=project(rings[0])
        if max(p[0] for p in poly)<0 or min(p[0] for p in poly)>W or max(p[1] for p in poly)<100 or min(p[1] for p in poly)>H-85: continue
        ink=FRESH if g.props[oid]['WATER_TYPE']=='FRESH' else SALT if g.props[oid]['WATER_TYPE']=='SALT' else '#adb4ad'
        d.polygon(poly,fill=ink)
        for hole in rings[1:]:d.polygon(project(hole),fill=PAPER)
    for idx,(xy,f) in enumerate(zip(allxy,features)):
        pts=project(xy)
        d.line(pts,fill=INK,width=6 if city else 8,joint='curve')
        d.line(pts,fill=LINE,width=3 if city else 4,joint='curve')
        if city:
            x,y=pts[0]
            label=str(idx+1)
            d.ellipse((x-10,y-10,x+10,y+10),fill=INK)
            d.text((x,y),label,font=font(13,True),fill='white',anchor='mm')
        else:
            for pos,tag in [(pts[0],'START'),(pts[-1],'FINISH')] if pts[0]!=pts[-1] else [(pts[0],'TIMING LINE')]:
                x,y=pos
                d.ellipse((x-7,y-7,x+7,y+7),fill='#fff6dc',outline=INK,width=2)
                xx=max(70,min(x,W-135)); yy=max(135,min(y-26,H-120))
                d.text((xx,yy),tag,font=font(15,True),fill=INK,stroke_fill=PAPER,stroke_width=2)
    d.rectangle((0,0,W,100),fill=INK); d.text((42,14),title,font=font(36,True),fill='white');d.text((44,62),sub,font=font(18),fill='#c7d9d9')
    d.rectangle((0,H-80,W,H),fill=INK)
    for i,(color,label) in enumerate([(FRESH,'FRESH'),(SALT,'SALT'),(LINE,'ROUTE')]):
        x=44+145*i;d.rectangle((x,H-51,x+22,H-34),fill=color);d.text((x+29,H-52),label,fill='white',font=font(16,True))
    dist=next((n for n in (5000,2000,1000,500,250,100,50,25) if n*scale<205),10)
    x=W-100-dist*scale;y=H-32
    d.line((x,y,W-100,y),fill='white',width=3)
    d.text((x,y-24),str(dist)+' m',font=font(16),fill='white');d.text((W-65,y-23),'N ↑',font=font(18,True),fill='white')
    image.save(path,optimize=True)


def main():
    g=Grid(); features=json.loads((DATA/'alternatives.geojson').read_text())['features']
    out=[]
    for f in features:
        m=metrics(g,f);out.append(m)
        t=m['estimatedSeconds']
        chart(g,[f],DEST/(m['id']+'.png'),m['name'],f"{m['meters']:,} m    /    {m['mode']}    /    estimated {t//60}:{t%60:02d}    /    {m['turns']} mapped bends")
    chart(g,features,DEST/'city-screen.png','Cape Coral course atlas','City canal polygons  /  960 records  /  candidate key in COURSE_ATLAS.md',True)
    (DATA/'alternative-metrics.json').write_text(json.dumps(out,indent=2)+'\n')

if __name__=='__main__':main()
