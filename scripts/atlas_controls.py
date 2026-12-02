"""Race surfaces traced on the registered 2025 county crossing orthophotos."""
import json
import math
import numpy as np

# Points on the 306 × 306 north-up previews in r29/visual-panel/crest-plates.jpg.
# Chiquita has a return-fold crest. Its total concrete length exceeds channel width.
CRESTS = {
    'Andalusia Boulevard / Weir 19': ('andalusia', [(184,88),(183,139)]),
    'Chiquita Boulevard / Weir 4': ('chiquita', [(141,126),(141,133),(132,133),(132,141),(140,141),(140,146),(134,146),(134,150),(140,150),(140,155),(134,155),(134,161),(140,161),(140,166),(134,166),(134,176),(141,176),(141,181)]),
    'Burnt Store Road / Weir 11': ('burnt-store', [(182,106),(183,151),(184,197)])
}

def traced_points(course,source_dir,tag,scale,points):
    xmin,ymin,xmax,ymax=json.loads((source_dir/f'aerial-{tag}.json').read_text())['bbox3857']
    def wgs(x,y):
        e=xmin+x/scale*(xmax-xmin)
        n=ymax-y/scale*(ymax-ymin)
        return [math.degrees(e/6378137),math.degrees(math.atan(math.sinh(n/6378137)))]
    return course.pt([wgs(x,y) for x,y in points])

def traced_crest(course,source_dir,name):
    tag,points=CRESTS[name]
    return traced_points(course,source_dir,tag,306,points)

def weir_nine_abutments(course,source_dir):
    # Local hydro includes vegetated ground at both ends of the diagonal.
    # These two small polygons tie the photographed wall to its actual banks.
    shores=[[(129,309),(144,302),(162,297),(177,326),(141,347)],
            [(226,238),(243.5,231),(258,215),(242,185),(208,209)]]
    return [traced_points(course,source_dir,'weir9-2026',500,pts) for pts in shores]

def bankside_ends(course,line):
    """Continue the outer vertices to solid bank where the hydro and image differ."""
    line=np.array(line,dtype=float)
    for i,j in [(0,1),(-1,-2)]:
        direction=line[i]-line[j]
        direction/=np.linalg.norm(direction)
        for distance in np.arange(0,26,.25):
            p=line[i]+distance*direction
            if not course.wet(p):
                line[i]=p+direction*.75
                break
    return line

def ribbon(line,half_width):
    # Rounded source coordinates are snapped once when writing the ride.
    direction=np.diff(line,axis=0)
    direction/=np.linalg.norm(direction,axis=1)[:,None]
    normal=np.column_stack([direction[:,1],-direction[:,0]])
    middle=normal[:-1]+normal[1:]
    if len(middle):
        middle/=np.maximum((middle*normal[:-1]).sum(axis=1)[:,None],.3)
    sides=np.vstack([normal[0],middle,normal[-1]])*half_width
    return np.vstack([line+sides,(line-sides)[::-1]])
