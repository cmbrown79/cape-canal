// Sweep two oriented rectangles in the X/station plane. The rider's full hull
// participates, including its overhang while turning across a dock or a log.
export function sweepHull(solid,from,rider) {
  const parts=solid.parts??solid.gatorMotion?.parts;
  if(!parts)return sweepRectangle(solid,from,rider);
  // One contact response for all members of a fixed timber assembly.
  const reach=solid.parts?Math.hypot(solid.length,solid.width)/2+1.76:7;
  if((solid.parts?solid.active===false:!solid.active) || Math.abs(rider.s-solid.s)>reach+Math.abs(rider.s-from.s) ||
    Math.abs(rider.x-solid.x)>reach+Math.abs(rider.x-from.x)) return null;
  let first=null;
  for(const part of parts){
    if(solid.parts && rider.airborne && rider.y-.25>part.topY)continue;
    const hit=sweepRectangle(part,from,rider);
    if(hit && (!first || hit.fraction<first.fraction ||
        (hit.fraction===first.fraction && hit.separation>first.separation))){
      first=hit;first.tailTip=part.tailTip;
    }
  }
  return first;
}

function sweepRectangle(solid,from,rider) {
  const dx=rider.x-from.x, ds=rider.s-from.s;
  const x=from.x-solid.x, s=from.s-solid.s;
  if(Math.abs(s)>solid.length/2+solid.width/2+2.6+Math.abs(ds) ||
    Math.abs(x)>solid.width/2+solid.length/2+2.6+Math.abs(dx)) return null;
  const bearing=solid.yaw||0, ux=Math.cos(bearing),us=-Math.sin(bearing);
  const rx=Math.cos(rider.heading),rs=-Math.sin(rider.heading);
  const axes=[[ux,us],[-us,ux],[rx,rs],[-rs,rx]];
  let enter=0, exit=1, hitNormal, closest, penetration=Infinity;
  for(const [ax,as] of axes) {
    const extent=solid.width/2*Math.abs(ax*ux+as*us)+solid.length/2*Math.abs(-ax*us+as*ux)
      +.72*Math.abs(ax*rx+as*rs)+1.6*Math.abs(-ax*rs+as*rx);
    const start=x*ax+s*as, travel=dx*ax+ds*as;
    const overlap=extent-Math.abs(start);
    if(overlap<penetration) {
      const sign=Math.sign(start)||-Math.sign(travel)||1;
      penetration=overlap; closest=[sign*ax,sign*as];
    }
    if(Math.abs(travel)<1e-9) {
      if(overlap<0)return null;
      continue;
    }
    const a=(-extent-start)/travel,b=(extent-start)/travel;
    const near=Math.min(a,b);
    if(near>enter) {enter=near;hitNormal=[-Math.sign(travel)*ax,-Math.sign(travel)*as];}
    exit=Math.min(exit,Math.max(a,b));
    if(enter>exit) return null;
  }
  const [nx,ns]=hitNormal||closest;
  const inward=Math.min(0,dx*nx+ds*ns), depth=enter===0?Math.max(0,penetration):0;
  // Apply the remaining tangential travel after contact. The separation epsilon
  // also handles a rotating hull that starts a tick touching on a different axis.
  const correction=depth+.002-(1-enter)*inward;
  return {x:rider.x+nx*correction,s:rider.s+ns*correction,nx,ns,fraction:enter,separation:correction,
    incidence:-inward/(Math.hypot(dx,ds)||1)};
}
