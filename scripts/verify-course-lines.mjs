// Wet-footprint audit for all playable races, including the tidal finals.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {courseLines} from '../app/course-lines.js';
import {rideCourses} from '../app/commercial-courses.js';
import {circuitCourse} from '../app/loop.js';
import {createAtlasNavigation,shortStackWater} from '../app/atlas-navigation.js';
import {municipalGates,gatePins} from '../app/atlas-marks.js';
import {permanentWaterSolids} from '../app/wet-structures.js';
import {createRaceObjects,raceChannelAt} from '../app/race.js';
import {advanceDemoWildlife,decorateEurekaDemo} from '../app/eureka-encounters.js';
import {sweepHull} from '../app/solid-contact.js';

const load=name=>JSON.parse(readFileSync(new URL('../data/'+name+'.json',import.meta.url)));
const failures=[];
for(const entry of rideCourses){
  const raw=load(entry.data);
  const c=entry.layout?circuitCourse(raw,load(entry.layout)):decorateEurekaDemo(raw);
  const nav=c.atlas && createAtlasNavigation(c);
  const water=nav??shortStackWater(c);
  const marks=courseLines(c,nav);
  assert.deepEqual(courseLines(c,nav),marks);
  assert.equal(new Set(marks.map(p=>p.id)).size,marks.length);
  assert(marks.some(p=>p.index>0),entry.id+' needs a chain');
  assert(marks.some((p,i)=>p.index===0 && marks[i+1]?.chain!==p.chain),entry.id+' needs a single');
  const obstacles=nav?(c.atlas.structures??[]).filter(o=>o.width && o.length)
    .map(o=>({...o,yaw:o.heading,id:o.id??o.kind})):
    [...permanentWaterSolids(c),...(c.circuitSolids??[])];
  obstacles.push(...(c.residentialSolids??[]));
  if(nav)for(const g of municipalGates(c))for(const pin of gatePins(c,g)){
    if(!pin.dry)obstacles.push({...pin,width:1.65,length:1.04});
  }
  // Atlas connectors are sometimes supplied separately from the dressing.
  for(const d of nav?.connectors??[]){
    obstacles.push({id:d.id,width:d.width,length:d.deckLength,yaw:d.heading,
      x:d.from[0]-d.ux*d.deckLength/2,s:d.from[1]-d.us*d.deckLength/2});
  }
  const fixed=obstacles.slice();
  for(const o of createRaceObjects(c)){
    if(o.kind==='finish' || o.atlasConnector)continue;
    let box=o;
    if(o.wildlife){
      // The animal moves only across the channel. Include the full swath
      // between approach and pass, even when the field is spread out.
      const a={...o},b={...o};
      advanceDemoWildlife([a],0,0);
      advanceDemoWildlife([b],o.routeM,o.routeM);
      box={...o,x:(a.x+b.x)/2,s:(a.s+b.s)/2,width:o.width+Math.hypot(a.x-b.x,a.s-b.s)};
    }else if(o.kind==='ramp'){
      const yaw=Math.atan2(o.nx??0,o.ns??1);
      box={...o,yaw,x:o.x+Math.sin(yaw)*o.length/2,s:o.s+Math.cos(yaw)*o.length/2};
    }
    obstacles.push(box);
    if(['ramp','post','gator','obstacle'].includes(o.kind))fixed.push(box);
  }
  for(const [i,p] of marks.entries()){
    const {heading:h}=p,sn=Math.sin(h),cs=Math.cos(h);
    const errors=new Set();
    assert(p.m>0 && p.m<(c.atlas?.distanceM??c.length),p.id+' outside route');
    assert([p.x,p.s,h,p.lane].every(Number.isFinite),p.id+' invalid coordinates');
    // Every royal mark and the line between its neighbours stays outside
    // the tidal shelves, regardless of how early the field arrives.
    for(const z of c.oldWater?.tideZones??[]){
      if(z.branch==='shortcut')continue;
      if(p.m+5>=z.startM && p.firstM-5<=z.endM)errors.add('tide zone');
    }
    // Four overlapping hulls across and along cover slightly more than
    // 4.4 × 10 m. fits also clips the surveyed edges inside each hull.
    for(const u of [-1.5,-.5,.5,1.5])for(const v of [-3.45,-1.15,1.15,3.45]){
      const x=p.x+cs*u+sn*v,s=p.s-sn*u+cs*v;
      const hull={x,s,heading:h};
      if(!water.fits(x,s,h))errors.add('dry');
      if(!nav){
        const channel=raceChannelAt(c,s);
        if(!channel || x-.72<channel.left || x+.72>channel.right)errors.add('outside race channel');
      }
      for(const o of obstacles)if(sweepHull(o,hull,hull))errors.add(o.id);
    }
    // A straight line through the chain must clear water and solid fixtures
    // between the marks too. Sample the full hull every metre.
    if(p.index){
      const prev=marks[i-1],dx=p.x-prev.x,ds=p.s-prev.s;
      assert.equal(prev.chain,p.chain);
      assert.equal(prev.lane,p.lane);
      const heading=Math.atan2(dx,ds),steps=Math.ceil(Math.hypot(dx,ds));
      assert(Math.cos(heading-h)>0 && Math.cos(heading-prev.heading)>0,p.id+' reversed chain');
      const to={...p,heading};
      for(const o of fixed)if(sweepHull(o,prev,to))errors.add('between marks '+o.id);
      for(let j=1;j<steps;j++){
        const x=prev.x+dx*j/steps,s=prev.s+ds*j/steps;
        if(!water.fits(x,s,heading))errors.add('dry between marks');
        if(!nav){
          const channel=raceChannelAt(c,s);
          if(!channel || x-.72<channel.left || x+.72>channel.right)errors.add('outside channel between marks');
        }
      }
    }
    if(errors.size)failures.push([entry.id,p.m,p.lane,...errors]);
  }
  console.log(entry.id,marks.length,'marks in',new Set(marks.map(p=>p.chain)).size,'lines');
}
assert.deepEqual(failures,[]);
