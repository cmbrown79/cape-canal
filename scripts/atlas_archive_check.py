"""Audit the two historical route sketches against the complete municipal polygons."""
import json
import numpy as np
from PIL import Image,ImageDraw
from atlas_grid import Grid,ROOT,metric,geographic
from atlas_waterproof import gaps
from atlas_sheets import font,INK,PAPER,SALT

def main():
    g=Grid()
    report=[]
    image=Image.new('RGB',(1400,770),PAPER);d=ImageDraw.Draw(image)
    d.rectangle((0,0,1400,95),fill=INK)
    d.text((35,20),'Can the archived race lines go straight into the game?',font=font(32,True),fill='white')
    colors=['#40866e','#c44230']
    for idx,(fn,field) in enumerate([('clean-loop','pts_lng_lat'),('gauntlet-loop','pts')]):
        j=json.loads((ROOT/'source'/(fn+'.json')).read_text())
        xy=metric(j[field])
        if not np.array_equal(xy[0],xy[-1]):xy=np.vstack([xy,xy[0]])
        lo,hi=xy.min(axis=0),xy.max(axis=0)
        scale=min(570/max(hi[0]-lo[0],1),455/max(hi[1]-lo[1],1))
        ctr=np.array([350+700*idx,390]);mid=(lo+hi)/2
        def px(p):return [tuple(q) for q in np.rint((np.array(p)-mid)*[scale,-scale]+ctr).astype(int).tolist()]
        panel=Image.new('RGB',(700,480),PAPER)
        pen=ImageDraw.Draw(panel)
        def local(p):return [(x-idx*700,y-150) for x,y in px(p)]
        for oid,rings in g.parts:
            if np.any(rings[0].min(axis=0)>hi+300) or np.any(rings[0].max(axis=0)<lo-300):continue
            pen.polygon(local(rings[0]),fill=SALT)
            for r in rings[1:]:pen.polygon(local(r),fill=PAPER)
        along=0; dry=[]
        for a,b in zip(xy,xy[1:]):
            length=np.linalg.norm(b-a)
            if length<.001:continue
            pen.line(local([a,b]),fill=colors[0],width=4)
            for start,end in gaps(g,a,b):
                dry.append((along+start,along+end))
                pen.line(local([a+(b-a)*start/length,a+(b-a)*end/length]),fill=colors[1],width=5)
            along+=length
        image.paste(panel,(idx*700,150))
        total=sum(b-a for a,b in dry)
        report.append(dict(source=fn,closedMeters=round(along,1),dryMeters=round(total,1),
            longestDryMeters=round(max((b-a for a,b in dry),default=0),2),
            dryIntervalsByLeg=[[round(a,2),round(b,2)] for a,b in dry]))
        d.text((35+idx*700,108),fn,font=font(25,True),fill=INK)
        d.text((35+idx*700,656),f'{along:,.0f} m around   /   {total:,.0f} m outside city water',font=font(22,True),fill=INK)
    d.rectangle((0,717,1400,770),fill=INK)
    d.text((36,732),'Green = mapped water   /   red = outside source polygons   /   blue = city water footprint',font=font(19),fill='white')
    out=ROOT/'cook/captures/r28'
    (out/'archive-check.json').write_text(json.dumps(report,indent=2)+'\n')
    image.save(out/'archive-check.png')
    for r in report:print(r['source'],r['closedMeters'],r['dryMeters'],r['longestDryMeters'])
if __name__=='__main__':main()
