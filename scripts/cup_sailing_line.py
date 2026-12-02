"""Choose a hull-width racing line inside a measured water polygon union.

The original atlas is sampled by point. A line touching an inside corner can
pass that test while grounding the bow and stern. Move the *line*, leaving
the water edges, grid, finish, and surveyed ramp approaches in place.
"""
import cv2
import numpy as np
from build_atlas_courses import along, chain, direction

def sailing_line(course,line,crossings=()):
    origin=line.min(0)-28
    pixel=.55
    w,h=np.ceil((line.max(0)+28-origin)/pixel).astype(int)+1
    water=np.zeros((h,w),np.uint8)
    shape=np.zeros_like(water)
    for part in course.water:
        rings=[np.rint((np.asarray(r)-origin)/pixel).astype(np.int32) for r in part['rings']]
        shape.fill(0)
        cv2.fillPoly(shape,rings,1)
        np.maximum(water,shape,out=water)
    depth=cv2.distanceTransform(water,cv2.DIST_L2,cv2.DIST_MASK_PRECISE)*pixel
    st=chain(line)
    ms=np.unique(np.r_[np.arange(0,st[-1],2.5),st[-1],st])
    centres=np.array([along(line,st,m) for m in ms])
    tangents=np.array([direction(line,st,m,4) for m in ms])
    normal=np.stack([tangents[:,1],-tangents[:,0]],axis=1)
    widths=np.arange(-15,15.1,.75)
    candidates=centres[:,None,:]+normal[:,None,:]*widths[None,:,None]
    grid=np.rint((candidates-origin)/pixel).astype(int)
    clearance=depth[grid[:,:,1],grid[:,:,0]]
    cost=.25*widths**2+np.maximum(0,8-clearance)**2*4+np.maximum(0,3-clearance)**2*800
    fixed=(ms<=2)|(ms>=st[-1]-2)
    for start,end in crossings:
        fixed|=(ms>=min(start,end)-23)&(ms<=max(start,end)+23)
    cost[fixed,:]=np.where(widths==0,0.,1e8)
    change=(widths[:,None]-widths[None,:])**2
    prev=np.zeros(cost.shape,dtype=np.int16)
    totals=cost[0]
    for i in range(1,len(ms)):
        length=max(.10,ms[i]-ms[i-1])
        transitions=totals[:,None]+change*36/length
        prev[i]=transitions.argmin(0)
        totals=transitions.min(0)+cost[i]
    path=[int(totals.argmin())]
    for i in reversed(range(1,len(ms))):path.append(int(prev[i,path[-1]]))
    path=candidates[np.arange(len(ms)),path[::-1]]
    simple=cv2.approxPolyDP(path.astype(np.float32),.18,False)[:,0,:].astype(float)
    if np.linalg.norm(simple[0]-path[0])>.25:simple=np.vstack([path[0],simple])
    if np.linalg.norm(simple[-1]-path[-1])>.25:simple=np.vstack([simple,path[-1]])
    return simple
