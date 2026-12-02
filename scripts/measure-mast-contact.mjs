// Follow the west lift at station 218 with the faster player pushing the rival
// from behind. Check the complete oriented footprint against the surveyed banks.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=process.argv[2]?pathToFileURL(resolve(process.argv[2])+'/'):new URL('../',import.meta.url);
const {createRace,raceChannelAt,FIXED_STEP:h}=await import(new URL('app/race.js',root));
const {default:mast}=await import(new URL('data/commercial-mast.json',root),{with:{type:'json'}});

const station=218,start=station-8/2-4.6,water=raceChannelAt(mast,start);
const ring=mast.polygons[0],xs=[];
for(let j=1;j<ring.length;j++){
  const a=ring[j-1],b=ring[j];
  if((a[1]>-station)!==(b[1]>-station))xs.push(a[0]+(b[0]-a[0])*(-station-a[1])/(b[1]-a[1]));
}
const {permanentWaterSolids}=await import(new URL('app/wet-structures.js',root));
const nearby=permanentWaterSolids(mast).filter(o=>Math.abs(o.s-station)<24);
function shape(o,width,length,yaw) {
  const sn=Math.sin(yaw),cs=Math.cos(yaw);
  return {x:o.x,s:o.s,axes:[[cs,-sn],[sn,cs]],half:[width/2,length/2]};
}
const fixtures=nearby.map(o=>shape(o,o.width,o.length,o.yaw??0));
function separation(a,b) {
  const radius=(o,x,s)=>o.half[0]*Math.abs(o.axes[0][0]*x+o.axes[0][1]*s)
    +o.half[1]*Math.abs(o.axes[1][0]*x+o.axes[1][1]*s);
  let gap=-Infinity;
  for(const [x,s] of [...a.axes,...b.axes])gap=Math.max(gap,
    Math.abs((a.x-b.x)*x+(a.s-b.s)*s)-radius(a,x,s)-radius(b,x,s));
  return gap;
}
function run(angle=0,inset=0,speed=42,steer=-.7,following=3.55) {
  const race=createRace(mast,'cafecito'),p=race.state,r=p.rival;
  Object.assign(r,{x:Math.max(water.left+.94,Math.min(water.right-.94,Math.min(...xs)+1.6+inset)),
    s:start,speed,heading:angle});
  Object.assign(p,{x:r.x,s:start-following,speed:85,heading:angle});
  let worst={clearance:Infinity},unsafeTicks=0,fixtureDepth=0,craftDepth=0;
  for(let tick=0;tick<160;tick++){
    race.step(h,{throttle:true,steer});
    const hulls=[r,p].map(boat=>shape(boat,1.44,3.2,boat.heading));
    craftDepth=Math.max(craftDepth,-separation(...hulls));
    for(const [i,boat] of [r,p].entries()){
      for(const fixture of fixtures)fixtureDepth=Math.max(fixtureDepth,-separation(hulls[i],fixture));
      const cs=Math.cos(boat.heading),sn=Math.sin(boat.heading);
      let min=Infinity;
      for(const a of [-1.6,1.6])for(const b of [-.72,.72]){
        const x=boat.x+a*sn+b*cs,s=boat.s+a*cs-b*sn,row=raceChannelAt(mast,s);
        if(row)min=Math.min(min,x-row.left,row.right-x);
      }
      if(min<0)unsafeTicks++;
      if(min<worst.clearance)worst={clearance:min,t:p.time,actor:boat===r?'rival':'player',x:boat.x,s:boat.s,heading:boat.heading};
    }
  }
  return {unsafeTicks,worst,fixtureDepth,craftDepth};
}
const original=run();
const sweep={cases:0,bankDepth:0,fixtureDepth:0,craftDepth:0};
for(const angle of [-.12,0,.12])for(const inset of [-.30,0,.30])for(const speed of [36,42,50])for(const steer of [-.6,-.7,-.9]){
  const trial=run(angle,inset,speed,steer,3.70);
  sweep.cases++;
  sweep.bankDepth=Math.max(sweep.bankDepth,-trial.worst.clearance);
  sweep.fixtureDepth=Math.max(sweep.fixtureDepth,trial.fixtureDepth);
  sweep.craftDepth=Math.max(sweep.craftDepth,trial.craftDepth);
}
console.log(JSON.stringify({course:mast.name,site:'west lift 218',stepsPerCase:160,original,sweep},null,2));
if(!process.argv.includes('--measure') && Math.max(-original.worst.clearance,original.fixtureDepth,original.craftDepth,
  sweep.bankDepth,sweep.fixtureDepth,sweep.craftDepth)>1e-7)process.exitCode=1;
