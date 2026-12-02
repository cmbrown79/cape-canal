// The tapered float line is finite. Clip the oriented hull edges to its
// station range so the stern clears the last float naturally at the toe.
export const guideFloatRadius = .165;
export function guidedHullX(ramp, rider, halfBeam, halfLength, x=rider.x) {
  if(!ramp?.guide || rider.airborne)return x;
  const start=ramp.guide.startS, end=ramp.s;
  if(rider.s<start-halfLength-halfBeam || rider.s>end+halfLength+halfBeam)return x;
  const cs=Math.cos(rider.heading), sn=Math.sin(rider.heading);
  const reach=halfLength*Math.abs(cs)+halfBeam*Math.abs(sn);
  if(rider.s+reach<start || rider.s-reach>end)return x;
  const slope=(ramp.width/2-ramp.guide.halfWidth)/(end-start);
  const padding=guideFloatRadius*Math.hypot(1,slope);
  let left=-Infinity,right=Infinity;
  function constrain(dx,s) {
    const width=ramp.guide.halfWidth+(s-start)*slope-padding;
    left=Math.max(left,ramp.x-width-dx);
    right=Math.min(right,ramp.x+width-dx);
  }
  function edge(dx,s,vx,vs) {
    if(s>=start && s<=end)constrain(dx,s);
    for(const cap of [start,end]){
      if((s<cap && s+vs>cap) || (s>cap && s+vs<cap))
        constrain(dx+vx*(cap-s)/vs,cap);
    }
  }
  const bowX=halfLength*sn,bowS=halfLength*cs,beamX=halfBeam*cs,beamS=-halfBeam*sn;
  for(const sign of [-1,1]) {
    edge(sign*(bowX+beamX),rider.s+sign*(bowS+beamS),-2*sign*beamX,-2*sign*beamS);
    edge(sign*(bowX-beamX),rider.s+sign*(bowS-beamS),-2*sign*bowX,-2*sign*bowS);
  }
  return Math.max(left,Math.min(right,x));
}
