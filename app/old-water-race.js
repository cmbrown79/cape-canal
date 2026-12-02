// Each section uses chart station and the starboard normal of the surveyed route.
const finals = new Set(['kings-approach','kings-tide','kings-watercourt']);
export function oldWaterRules(course) {
  const meta=typeof course.oldWater==='object' && course.oldWater || course.atlas?.oldWater;
  return meta || (course.oldWater || finals.has(course.id) ? {} : null);
}

// Moretti's green flag still occupies the public side of the gate for this beat.
export const oldWaterGreenSeconds=.65;

export function oldWaterPresence(course,rider,raceTime){
  if(!rider || raceTime<oldWaterGreenSeconds)return 0;
  const {start,gates}=course.circuit;
  // The plane governs this reach only. Later channels can wind behind it.
  if(rider.atlasCursor?.routeM>gates[0].routeM)return 1;
  const along=(rider.x-start.x)*Math.sin(start.heading)+(rider.s-start.s)*Math.cos(start.heading);
  // Keep the trailing smoke inland too, then let it rise over five metres.
  const t=Math.max(0,Math.min(1,(along-4)/5));
  return t*t*(3-2*t);
}

export function makeTide(course, nav, rules) {
  const distance=course.atlas.distanceM;
  const alternate=course.atlas.shortcut;
  let branchScale=1;
  if(alternate){
    let length=0;
    for(let i=1;i<alternate.line.length;i++){
      const [x,s]=alternate.line[i],previous=alternate.line[i-1];
      length+=Math.hypot(x-previous[0],s-previous[1]);
    }
    branchScale=length/(alternate.rejoinM-alternate.forkM);
  }
  const reaches=rules.tideZones ?? [.31,.69].map(f=>({startM:distance*f,endM:distance*f+Math.min(95,distance*.1)}));
  const zones=reaches.map((z,i)=>{
    const start=z.startM,end=z.endM,branch=z.branch??'main',points=[];
    const bankSide=z.bankSide;
    if(!(end>start))throw Error('Old-water tide reach needs increasing stations');
    const n=Math.max(2,Math.ceil((end-start)/4));
    for(let j=0;j<=n;j++){
      const m=start+(end-start)*j/n,q=nav.sample(m,branch),nx=Math.cos(q.heading),ns=-Math.sin(q.heading);
      const clearance=sign=>{
        if(bankSide){
          if(sign!==bankSide)return null;
          // Anchor a one-sided shelf to a surveyed dry bank. Open water at the
          // end of the foreshore search contributes no shelf vertices or contact.
          const wet=w=>nav.wetAt(q.x+sign*w*nx,q.s+sign*w*ns);
          for(let w=.5;w<=17;w+=.5)if(!wet(w)){
            let lo=w-.5,hi=w;
            for(let k=0;k<7;k++){const mid=(lo+hi)/2;if(wet(mid))lo=mid;else hi=mid;}
            return lo;
          }
          return null;
        }
        let w=0;
        while(w<17 && nav.fits(q.x+sign*(w+1)*nx,q.s+sign*(w+1)*ns,q.heading))w++;
        return w;
      };
      points.push({m,x:q.x,s:q.s,nx,ns,left:clearance(-1),right:clearance(1),envelope:Math.sin(Math.PI*j/n)});
    }
    return {start,end,branch,bankSide,metresPerStation:branch==='shortcut'?branchScale:1,points,phase:i*2.4,openHalf:z.openHalfM??14,closedHalf:z.closedHalfM??5};
  });
  return {zones,period:rules.periodS??18};
}

// A receding tide exposes shallow roots at both edges. The root line and
// motor use this same width; the centre lane remains passable at low water.
export function tideWidth(tide,zone,p,side,time) {
  const shore=side<0?p.left:p.right;
  if(shore==null)return Infinity;
  const low=(1-Math.cos(time*2*Math.PI/tide.period+zone.phase))*.5;
  const width=zone.openHalf+(zone.closedHalf-zone.openHalf)*low;
  return shore-Math.max(0,shore-width)*p.envelope;
}

export function tideContact(tide,rider,time) {
  const m=rider.atlasCursor.routeM;
  for(const z of tide.zones) {
    if((rider.atlasCursor.branch??'main')!==z.branch || m<z.start || m>z.end)continue;
    const u=(m-z.start)/(z.end-z.start)*(z.points.length-1),i=Math.min(z.points.length-2,Math.floor(u));
    const a=z.points[i],b=z.points[i+1],f=u-i;
    const x=a.x+(b.x-a.x)*f,s=a.s+(b.s-a.s)*f;
    const across=(rider.x-x)*(a.nx+(b.nx-a.nx)*f)+(rider.s-s)*(a.ns+(b.ns-a.ns)*f);
    if(z.bankSide){
      if(Math.sign(across)!==z.bankSide)continue;
      const side=z.bankSide<0?'left':'right';
      if(a[side]==null || b[side]==null || Math.abs(across)>a[side]+(b[side]-a[side])*f+.5)continue;
    }
    const wa=tideWidth(tide,z,a,Math.sign(across),time),wb=tideWidth(tide,z,b,Math.sign(across),time);
    if(Math.abs(across)>.5+wa+(wb-wa)*f)return true;
  }
  return false;
}

// A single bank gives the exposed distance from shore to the root edge.
// Contact interpolates the two edges only across adjacent surveyed samples.
function bankReadout(rider,zone,look){
  const station=rider.atlasCursor.routeM, side=zone.bankSide;
  const shore=side<0?'left':'right', name=side<0?'Port':'Starboard';
  const speed=rider.speed*.44704;
  for(let i=1;i<zone.points.length;i++){
    const a=zone.points[i-1],b=zone.points[i];
    if((a.m-station)*zone.metresPerStation>look)break;
    if(b.m<station || (b.m===station && i<zone.points.length-1))continue;
    if(a[shore]==null || b[shore]==null)continue;
    const exposure=(fraction,time)=>{
      const from=a[shore]-tideWidth(rider.tide,zone,a,side,time);
      const to=b[shore]-tideWidth(rider.tide,zone,b,side,time);
      return from+(to-from)*fraction;
    };
    if(station>=a.m){
      const depth=exposure((station-a.m)/(b.m-a.m),rider.time);
      if(depth>=.5)return name+' roots here · '+depth.toFixed(1)+' m off bank';
    }
    // Forecast at a section midpoint, inside a real contact interval.
    const distance=((a.m+b.m)/2-station)*zone.metresPerStation;
    if(speed<=0 || distance<=0 || distance>look)continue;
    const depth=exposure(.5,rider.time+distance/speed);
    if(depth>=.5)return name+' roots in '+Math.max(1,Math.round(distance))+' m · '+depth.toFixed(1)+' m off bank';
  }
  return '';
}

// Report the pinch the rider is about to reach. Use the same section widths,
// tide period and phase as the collision line and the exposed root meshes.
export function tideReadout(rider){
  const {tide,atlasCursor:cursor}=rider;
  if(!tide || !cursor || rider.rootRescue)return '';
  const speed=Math.max(2,rider.speed*.44704),look=Math.min(85,Math.max(24,speed*2.8));
  const branch=cursor.branch??'main';
  const zone=tide.zones.find(z=>z.branch===branch && cursor.routeM<=z.end && (z.start-cursor.routeM)*z.metresPerStation<=look);
  if(!zone)return '';
  if(zone.bankSide)return bankReadout(rider,zone,look);
  const count=zone.points.length-1;
  const index=Math.min(count,Math.max(Math.floor(count/2),Math.round(count*(cursor.routeM-zone.start)/(zone.end-zone.start))));
  const target=zone.points[index];
  const distance=Math.max(0,target.m-cursor.routeM)*zone.metresPerStation;
  const arrival=rider.time+distance/speed;
  const widthAt=t=>tideWidth(tide,zone,target,-1,t)+tideWidth(tide,zone,target,1,t);
  const width=widthAt(arrival),change=widthAt(arrival+.5)-widthAt(arrival-.5);
  const trend=Math.abs(change)<.25?'Tide channel':change<0?'Water narrowing':'Water opening';
  return trend+' · '+Math.round(width)+' m'+(distance>=6?' wide in '+(Math.round(distance/5)*5)+' m':' between the roots');
}
