// Stations point north. The photo-survey supplies each face of the road. All
// dimensions match the concrete shoulders and pipes built in crossing.js.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi));
export function crossingStructure(course) {
  const gap=course.crossing?.gapS;
  if(!gap) return null;
  const originX=course.crossing.x??0, mid=(gap[0]+gap[1])/2, half=(gap[1]-gap[0])/2;
  const edges=['south','north'].map(side=>course.approaches?.find(a=>a.side===side)?.crossingEdge);
  function face(x,side) {
    const edge=edges[side];
    if(!edge) return gap[side];
    const [a,b]=edge;
    const f=clamp((x-a[0])/(b[0]-a[0]||1),0,1);
    const station=-(a[1]+(b[1]-a[1])*f);
    return side?Math.max(mid+half,station):Math.min(mid-half,station);
  }
  function top(x,s) {
    const local=x-originX, d=Math.abs(local), south=face(x,0), north=face(x,1);
    const turf=1.82*clamp((local-4)/.38,0,1)*clamp((8.42-local)/3.68,0,1);
    if(s<south-.42 || s>north+turf+.42) return -Infinity;
    const shoulder=1.34*clamp((d-4)/.19,0,1)*clamp((23-d)/6,0,1);
    const lane=Math.min(7.3,half*1.3)/2;
    const rim=(s<mid?mid-south:north+turf-mid)+.12;
    const h=Math.max(.71,.637+shoulder*clamp((Math.abs(mid-s)-lane)/((rim-lane)*.72),0,1));
    const atSouth=Math.abs(s-south)<=.18, atNorth=Math.abs(s-north)<=.18;
    const start=local<0?4.9:atNorth?7.50:4.052;
    return (atSouth||atNorth) && d>=start-.05 && d<=16.50?Math.max(h,3.16):h;
  }
  function hullTop(rider) {
    if(rider.s<gap[0]-3 || rider.s>gap[1]+5) return -Infinity;
    let height=-Infinity;
    const dx=Math.sin(rider.heading), ds=Math.cos(rider.heading);
    for(const ahead of [-1.6,-.8,0,.8,1.6]) for(const side of [-.72,0,.72]) {
      const x=rider.x+ahead*dx+side*ds, s=rider.s+ahead*ds-side*dx;
      height=Math.max(height,top(x,s)-ahead*Math.sin(rider.pitch));
    }
    return height;
  }
  return {hullTop,near:gap[0]-80,far:gap[1]+6};
}

export function approachHalfWidth(ramp,station) {
  if(!ramp?.guide || station<ramp.guide.startS || station>ramp.s) return null;
  const t=(station-ramp.guide.startS)/(ramp.s-ramp.guide.startS);
  return ramp.guide.halfWidth+(ramp.width/2-ramp.guide.halfWidth)*t;
}
