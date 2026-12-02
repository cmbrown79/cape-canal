"""Verify a continuous rider line from the tidal pass split to an open Gulf finish."""
import json,math
import numpy as np
from atlas_grid import Grid,ROOT,metric,geographic
from atlas_waterproof import gaps
from atlas_sheets import chart
D=ROOT/'cook/captures/r28/gulf'
OUT=ROOT/'data/atlas'

def read(name):return json.loads((D/name).read_text())
def main():
    fs=read('tidal-water.geojson')['features']+read('outer-county.geojson')['features']
    for f in fs:
        a=f['properties'];a['WATER_TYPE']='SALT';a['NAME']=a['Name'] or 'Open Gulf'
    g=Grid(18,fs)
    start=json.loads((OUT/'gator-atlas.json').read_text())['finish']
    # Race waypoints are deliberately guarded by the surveyed water, including all islands.
    controls=[
        ('Matlacha Pass split',start),
        ('Pine Island Road main bridge',[-82.067861111,26.632555556]),
        ('Lower Matlacha Pass',[-82.0645,26.6164]),
        ('Matlacha Pass islands',[-82.0715,26.584]),
        ('South pass',[-82.079,26.551]),
        ('San Carlos Bay entrance',[-82.079,26.519]),
        ('San Carlos Bay',[-82.058,26.505]),
        ('Causeway approach',[-82.030,26.496]),
        ('Sanibel Causeway main opening',[-82.0147000,26.4828720]),
        ('Bay exit',[-82.008,26.465]),
        ('East of Sanibel',[-82.0018,26.449]),
        ('Sanibel east tip offshore',[-82.0035,26.436]),
        ('Gulf finish',[-82.025,26.405])]
    line=[];stations=[];count=0.
    for label,pt in controls:
        snapped=g.nearest(pt,1100)
        if snapped is None:raise ValueError('No surveyed water near '+label)
        exact=metric(pt)
        if not g.exact(exact):exact=g.xy(snapped)
        if line:
            a=line[-1]
            if not gaps(g,a,exact):
                leg=[a,exact]
            else:
                last=g.nearest(geographic(a),200)
                nodes=g.path(last,snapped,refinements=20)
                leg=np.vstack([a,nodes,exact])
            for x,y in zip(leg,leg[1:]):
                failures=gaps(g,x,y)
                if any(hi-lo>.5 for lo,hi in failures):raise ValueError((label,'dry arc',failures))
            for q in leg[1:]:
                dist=np.linalg.norm(q-line[-1])
                if dist>.03:count+=dist;line.append(q)
        else:line.append(exact)
        stations.append(dict(name=label,alongM=round(count,1),wgs84=geographic(exact).round(7).tolist(),anchorShiftM=round(np.linalg.norm(metric(pt)-exact),1)))
        print(label,round(count),stations[-1]['anchorShiftM'],flush=True)
    coords=np.round(geographic(line),7).tolist()
    feat=dict(type='Feature',properties=dict(id='matlacha-gulf',name='Matlacha Pass to the Gulf',mode='endurance continuation'),geometry=dict(type='LineString',coordinates=coords))
    (OUT/'gulf-extension.geojson').write_text(json.dumps(feat,separators=(',',':'))+'\n')
    intervals=[]
    for a,b in zip(line,line[1:]):intervals.extend(gaps(g,a,b))
    doc=dict(meters=round(count,1),shorelineGapsM=intervals,sourceIDs=[f['properties']['OBJECTID'] for f in fs],outerFederalWater=read('outer-water.geojson')['features'][0]['properties'],checkpoints=stations)
    (D/'verification.json').write_text(json.dumps(doc,indent=2)+'\n')
    chart(g,[feat],D/'gulf-course.png','Matlacha Pass to the Gulf',f'{count/1000:.2f} km offshore continuation  /  Lee County shorelines  /  Florida and federal bridge inventories')
if __name__=='__main__':main()
