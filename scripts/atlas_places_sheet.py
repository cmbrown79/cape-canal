"""Plot landmark receipts against the whole city, with separate coastal insets."""
import json
from PIL import Image,ImageFont,ImageDraw
import numpy as np
from atlas_grid import Grid, ROOT, metric
from atlas_sheets import INK,PAPER,FRESH,SALT,LINE,font

def main():
    g=Grid()
    places=json.loads((ROOT/'data/atlas/places.geojson').read_text())['features']
    chart=Image.new('RGB',(1660,1310),PAPER)
    d=ImageDraw.Draw(chart)
    scale=0.048
    origin=np.array([46-g.origin[0]*scale,120+g.origin[1]*scale])
    def px(coords):
        return [tuple(a) for a in np.rint(np.asarray(coords)*[scale,-scale]+origin).astype(int).tolist()]
    for oid,rings in g.parts:
        kind=g.props[oid]['WATER_TYPE']
        d.polygon(px(rings[0]),fill=SALT if kind=='SALT' else FRESH if kind=='FRESH' else '#aeb7ad')
        for r in rings[1:]:d.polygon(px(r),fill=PAPER)
    primary=json.loads((ROOT/'data/atlas/alternatives.geojson').read_text())['features'][0]
    pts=px(metric(primary['geometry']['coordinates']))
    d.line(pts,fill=INK,width=5);d.line(pts,fill=LINE,width=3)
    offsets=[(-13,-26),(-8,19),(17,16),(-32,7),(-6,20),(-32,13),(-27,-18),(22,-20),(18,-12),(17,-16),(-17,8),(20,18)]
    d.rectangle((850,95,1659,1309),fill='#e3e9dc')
    for i,(f,(dx,dy)) in enumerate(zip(places,offsets),1):
        p=f['properties'];x,y=px([metric(f['geometry']['coordinates'])])[0]
        d.line((x,y,x+dx,y+dy),fill=INK,width=2);d.ellipse((x-3,y-3,x+3,y+3),fill=INK)
        x+=dx;y+=dy
        d.ellipse((x-12,y-12,x+12,y+12),fill=INK)
        d.text((x,y),str(i),font=font(14,True),fill='white',anchor='mm')
        y=160+(i-1)*83
        d.text((892,y),f'{i:02d}',font=font(22,True),fill='#436e68')
        d.text((947,y-1),p['name'],font=font(24,True),fill=INK)
        words=p['land_use'].split(); lines=['']
        for word in words:
            if d.textlength(lines[-1]+' '+word,font=font(17))>640:lines.append(word)
            else:lines[-1]=(lines[-1]+' '+word).strip()
        d.multiline_text((948,y+31),'\n'.join(lines),font=font(17),fill=INK,spacing=1)
    d.rectangle((0,0,1660,94),fill=INK)
    d.text((40,15),'Where the Cape recognises itself',font=font(39,True),fill='white')
    d.text((42,65),'Municipal canal geometry and independently located shoreline receipts',font=font(19),fill='#c7d9d9')
    d.text((890,120),'SHORELINE RECEIPTS',font=font(17,True),fill='#436e68')
    y=1255;d.line((52,y,52+2000*scale,y),fill=INK,width=4)
    d.text((52,y+7),'2 km     N ↑',font=font(18,True),fill=INK)
    for i,(name,color) in enumerate([('Fresh',FRESH),('Salt',SALT),('Cape Harbour race',LINE)]):
        x=200+i*130;d.rectangle((x,y-2,x+23,y+9),fill=color);d.text((x+29,y-6),name,font=font(16),fill=INK)
    chart.save(ROOT/'cook/captures/r28/cape-places.png',optimize=True)
if __name__=='__main__':main()
