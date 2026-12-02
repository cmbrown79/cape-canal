// node scripts/verify-residential-docks.mjs [--contacts]
// Add --eureka to --contacts to restrict its extended matrix to the shipped Eureka course.
// --contacts also exercises permanent scenery, compound contacts and complete race routes.
import assert from 'node:assert/strict';
import course from '../data/eureka.json' with {type:'json'};
import mast from '../data/commercial-mast.json' with {type:'json'};
import highlander from '../data/commercial-highlander.json' with {type:'json'};
import {createRace,FIXED_STEP as dt,raceChannelAt,courseTimingStation} from '../app/race.js';
import {Matrix4,Vector3} from '../vendor/three.module.js';
import {commercialBerths,commercialBerthParts,commercialGrade,permanentWaterSolids} from '../app/wet-structures.js';
import {residentialDockSolids} from '../app/residential-docks.js';

import {hull,polygon,separation} from './hull-clearance.mjs';
const physical=course.residentialSolids.map(o=>({...o,outline:polygon(o)}));
assert.deepEqual(course.residentialSolids,residentialDockSolids,'regenerate the Eureka fixtures before testing');
function track(r) {
  const points=hull(r);
  let land=Infinity,fixture=Infinity;
  for(const p of points) {
    const b=raceChannelAt(course,p[1]);
    if(b) land=Math.min(land,p[0]-b.left,b.right-p[0]);
  }
  for(const o of physical) if(Math.abs(o.s-r.s)<o.length/2+5)
    fixture=Math.min(fixture,separation(points,o.outline));
  return {land,fixture};
}

const tickRate=Math.round(1/dt), tolerance=1e-7;
const stats={nose:0,glances:0,worstPenetration:0,maxRecovery:0,minEntrySpeed:Infinity,maxStep:0};
function approach(solid,actor,glancing=false) {
  const race=createRace(course,'cafecito'),p=race.state,r=actor==='player'?p:p.rival;
  const side=Math.sign(solid.x);
  const rivalGlance=glancing && actor==='rival';
  if(rivalGlance) while(p.time<4.22) race.step(dt,{});
  const offset=glancing?solid.width/2+(rivalGlance?1.55:1.28):solid.kind==='dock'?.57:0;
  Object.assign(r,{s:solid.s-solid.length/2-(glancing?3.7:2.7),x:solid.x-side*offset,speed:76});
  // Give the ordinary rival AI a nearby racing line toward the outer piling.
  if(rivalGlance) Object.assign(p,{s:Math.max(0,r.s-3.8),x:solid.x-side*.60,speed:76});
  const label=actor+' '+solid.id, initial=track(r);
  assert(initial.fixture>0 && initial.land>0,label+' must start on clear water');
  let hit;
  for(let i=0;i<9*tickRate;i++) {
    const index=p.events.length,prevSpeed=r.speed,oldX=r.x,oldS=r.s;
    const steer=hit?-side:glancing&&!rivalGlance?side*.72:0;
    race.step(dt,{throttle:actor==='player'||rivalGlance,steer});
    const gap=track(r);
    stats.worstPenetration=Math.max(stats.worstPenetration,-gap.fixture);
    const travel=Math.hypot(r.x-oldX,r.s-oldS);
    stats.maxStep=Math.max(stats.maxStep,travel);
    assert(travel<.45,label+' jumped '+travel+' m in one tick');
    assert(gap.fixture>=-tolerance && gap.land>=-tolerance,label+' penetrated at '+p.time);
    if(!hit) {
      hit=p.events.slice(index).find(e=>e.actor===actor&&e.objectId===solid.id);
      if(hit) {
        assert.equal(hit.obstacle,solid.kind,label);
        assert.equal(hit.kind,glancing?'glance':'head-on',label);
        assert(r.speed<prevSpeed*(glancing?.88:.67),label+' lacks impact speed loss');
        assert.equal(r.rings,glancing?3:2,label+' incorrect damage at first contact');
        stats.minEntrySpeed=Math.min(stats.minEntrySpeed,prevSpeed);
      }
    }
    if(r.s>solid.s+solid.length/2+2.1 && gap.fixture>0) {
      assert(hit,label+' passed through or missed the target');
      stats.maxRecovery=Math.max(stats.maxRecovery,p.time-hit.time);
      stats[glancing?'glances':'nose']++;
      return;
    }
  }
  assert.fail(label+' failed to regain clear water');
}

for(const solid of physical) {
  for(const actor of ['player','rival']) approach(solid,actor);
  if(solid.kind==='lift'||!physical.some(o=>o.fixtureId===solid.fixtureId && o.kind==='lift'))
    for(const actor of ['player','rival']) approach(solid,actor,true);
}

// Use only ordinary throttle and helm from the grid, including the departure
// from the racing line, the impact and steering back into the open channel.
function gridToLift() {
  const race=createRace(course,'cafecito'),p=race.state;
  const lift=physical.find(o=>o.kind==='lift');
  let hit;
  while(p.time<12) {
    const index=p.events.length,target=!hit&&p.s>=72?lift.x:0;
    const steer=Math.max(-1,Math.min(1,.16*(target-p.x)-.95*p.heading));
    race.step(dt,{throttle:true,steer});
    const gap=track(p);
    assert(gap.fixture>=-tolerance && gap.land>=-tolerance,'grid replay penetrated at '+p.time);
    hit??=p.events.slice(index).find(e=>e.actor==='player'&&e.objectId===lift.id);
    if(p.s>130) {
      assert.equal(hit?.kind,'head-on','grid replay should hit the occupied lift');
      return {hitTime:hit.time,hitStation:hit.s,clearTime:p.time,clearStation:p.s};
    }
  }
  assert.fail('grid replay stalled');
}

// A matrix of legal upstream starts across the abutting rectangles catches
// order-dependent corrections that a direct nose-on test alone would miss.
function cornersAndSeams() {
  let cases=0,landDepth=0,fixtureDepth=0;
  for(const solid of physical.filter(o=>o.kind==='dock')) {
    const side=Math.sign(solid.x),s=solid.s-solid.length/2-4.7;
    const bank=raceChannelAt(course,s)[side<0?'left':'right'];
    for(const inset of [1.1,1.7,2.2,2.8,3.7,5.1,5.6]) for(const steer of [-.7,.7]) for(const actor of ['player','rival']) {
      const race=createRace(course,'cafecito'),p=race.state,r=actor==='player'?p:p.rival;
      Object.assign(r,{x:bank-side*inset,s,speed:87});
      const initial=track(r);
      assert(initial.fixture>0 && initial.land>0,'invalid seam approach '+solid.id);
      for(let i=0;i<110;i++) {
        race.step(dt,{throttle:true,steer:side*steer});
        const gap=track(r);
        fixtureDepth=Math.max(fixtureDepth,-gap.fixture);landDepth=Math.max(landDepth,-gap.land);
        assert(gap.fixture>=-tolerance,'seam penetration '+actor+' '+solid.id+' '+gap.fixture);
        if(r.s>solid.s+solid.length/2+2) break;
      }
      cases++;
    }
  }
  return {cases,fixtureDepth,landDepth};
}
const grid=gridToLift(),seams=cornersAndSeams();
const residential={course:course.name,fixedStep:dt,solids:physical.length,...stats,grid,seams};

// Probe the water-side piles, occupied cradles and finish float bases at their
// rendered positions. A production hull enclosing the witness point at water
// level is sufficient to demonstrate a missing contact. Skip docks behind the grid.
function containsWitness(layout,targetX,targetS) {
  const race=createRace(layout,'cafecito'),p=race.state;
  const start=targetS-4;
  const b=raceChannelAt(layout,start);
  if(!b || start<0) return false;
  Object.assign(p,{s:start,speed:70,x:Math.max(b.left+.78,Math.min(b.right-.78,targetX))});
  for(let i=0;i<150 && p.s<targetS+2 && !p.finished;i++) {
    race.step(dt,{throttle:true});
    const dx=targetX-p.x,ds=targetS-p.s,cs=Math.cos(p.heading),sn=Math.sin(p.heading);
    if(Math.abs(cs*dx-sn*ds)<.72 && Math.abs(sn*dx+cs*ds)<1.6 && !p.airborne)return true;
  }
  return false;
}
function shoreX(layout,z,side) {
  const ring=layout.polygons[0],xs=[];
  for(let j=1;j<ring.length;j++) {
    const a=ring[j-1],b=ring[j];
    if((a[1]>z)!==(b[1]>z)) xs.push(a[0]+(b[0]-a[0])*(z-a[1])/(b[1]-a[1]));
  }
  return side<0?Math.min(...xs):Math.max(...xs);
}
function legacyFixtures(layout) {
  const results={};
  function check(group,x,s) {
    const counts=results[group]??={tested:0,overlapped:0};
    counts.tested++;if(containsWitness(layout,x,s))counts.overlapped++;
  }
  for(const [side,z,length,depth,kind] of layout.commercial?.layout.docks??[]) {
    if(-z-length/2<5 || -z+length/2>layout.length)continue;
    const shore=shoreX(layout,z,side);
    check('commercial '+kind+' piles',shore-side*(depth-(kind==='lift'?.18:.11)),-z-length/2+.24);
    if(kind==='lift') check('lifted boat',shore-side*(1.12+depth)/2,-z);
  }
  if(layout===course) {
    const porch=course.crossingS+185,night=porch-39;
    check('east landing piles',raceChannelAt(course,porch).right+.35-1.32,porch-2.12);
    check('west night landing piles',raceChannelAt(course,night).left+.35+.6,night-1.8);
  }
  const goal=layout.raceDressing.objects.find(o=>o.kind==='finish');
  for(const side of [-1,1]) check('finish supports',goal.x+side*(goal.width/2-.30),goal.s);
  return results;
}

function craftContact() {
  const race=createRace(course,'cafecito'),p=race.state,r=p.rival;
  while(p.time<6.5) race.step(dt,{});
  Object.assign(p,{x:2.1,s:300,speed:78});
  Object.assign(r,{x:2.1,s:306,speed:25});
  const cursor=p.events.length;
  let depth=0,overlapTicks=0,passed=false;
  for(let i=0;i<200;i++) {
    race.step(dt,{throttle:true});
    const gap=separation(hull(p),hull(r));
    depth=Math.max(depth,-gap);
    if(gap<0) overlapTicks++;
    passed ||= p.s>r.s;
  }
  return {passed,depth,overlapTicks,ramEvents:p.events.slice(cursor).filter(e=>e.kind==='ram').length};
}
function qualifiedSolids(layout) {
  return [...layout.residentialSolids??[],...permanentWaterSolids(layout)].map(o=>{
    const outline=polygon(o);
    return {...o,outline,minS:Math.min(...outline.map(p=>p[1])),maxS:Math.max(...outline.map(p=>p[1]))};
  });
}

// Compute attacks from the original shore rings, tuples and station data
// independently of the transforms under test.
function sites(layout) {
  const sites=[];
  for(const [side,z,length,depth,kind] of layout.commercial?.layout.docks??[]) {
    if(-z-length/2<5)continue;
    sites.push({name:kind+' '+side+' '+(-z),side,s:-z,length,x:shoreX(layout,z,side),depth});
  }
  if(layout===course) {
    for(const dock of physical.filter(o=>o.kind==='dock')) {
      const side=Math.sign(dock.x),s=dock.s;
      sites.push({name:dock.id,side,s,x:raceChannelAt(layout,s)[side>0?'right':'left'],
        length:dock.length,depth:dock.width});
    }
    for(const [name,side,s,length,depth] of [
      ['east',1,course.crossingS+185,4.72,1.22],['west',-1,course.crossingS+146,4.4,1.2],
      ['beacons',-1,course.crossingS+192,4.23,.66]]) {
      sites.push({name,side,s,length,depth,x:raceChannelAt(layout,s)[side>0?'right':'left']});
    }
  }
  const finish=layout.raceDressing.objects.find(o=>o.kind==='finish');
  for(const side of [-1,1]) sites.push({name:'finish '+side,side,s:finish.s,x:finish.x+side*finish.width/2,
    length:1.1,depth:.55});
  return sites;
}

function poseGaps(layout,r,parts) {
  const points=hull(r);
  let fixture=Infinity,bank=Infinity,id=null;
  for(const o of parts) {
    if(r.s+2<o.minS || r.s-2>o.maxS || (r.airborne && r.y-.25>o.topY)) continue;
    const gap=separation(points,o.outline);
    if(gap<fixture){fixture=gap;id=o.id;}
  }
  for(const [x,s] of points) {
    const b=raceChannelAt(layout,s);
    if(b) bank=Math.min(bank,x-b.left,b.right-x);
  }
  return {fixture,bank,id};
}

function contactMatrix(layout) {
  const parts=qualifiedSolids(layout);
  const receipts={attempts:0,compound:0,structureHits:0,twoHullNearTicks:0,fixtureDepth:0,bankDepth:0,craftDepth:0};
  function record(metric,gap,info) {
    if(-gap<=receipts[metric])return;
    receipts[metric]=-gap;receipts[metric+'Case']=info;
  }
  for(const site of sites(layout)) {
    const {side,s,length,x,depth}=site;
    // On Mast the last starboard lift ends 8.35 m before the finish.
    const start=s-length/2-(site.name.startsWith('finish')?2.3:4.6);
    const b=raceChannelAt(layout,start);
    for(const actor of ['player','rival']) for(const setup of ['head-on','edge','inside push','following push']) {
      const race=createRace(layout,'cafecito'),p=race.state;
      const r=actor==='player'?p:p.rival,other=actor==='player'?p.rival:p;
      const edge=setup==='edge',compound=setup.endsWith('push');
      const target=x-side*(edge?depth+1.15:Math.min(1.6,depth*.7));
      Object.assign(r,{x:Math.max(b.left+.94,Math.min(b.right-.94,target)),s:start,speed:compound?42:76,heading:0});
      if(compound) {
        const beside=setup==='inside push';
        Object.assign(other,{x:r.x-side*(beside?1.63:0),s:start-(beside?.50:3.55),speed:85,heading:0});
        receipts.compound++;
      }
      const monitored=compound?[r,other]:[r],label=site.name+'/'+actor+'/'+setup;
      for(const boat of monitored) {
        const gap=poseGaps(layout,boat,parts);
        assert(gap.fixture>0 && gap.bank>=0,label+' invalid start '+JSON.stringify(gap));
      }
      if(compound)assert(separation(hull(r),hull(other))>0,label+' overlapping initial craft');
      receipts.attempts++;
      let hits=0;
      for(let i=0;i<160 && !p.finished;i++) {
        const index=p.events.length;
        race.step(dt,{throttle:true,steer:edge||compound?side*.70:0});
        const here={case:label,t:p.time};
        for(const boat of monitored) {
          const g=poseGaps(layout,boat,parts),details={...here,actor:boat===p?'player':'rival',id:g.id,x:boat.x,s:boat.s};
          record('fixtureDepth',g.fixture,details);
          record('bankDepth',g.bank,details);
        }
        if(compound && Math.abs(r.y-other.y)<.76) {
          const gap=separation(hull(r),hull(other));
          if(gap<.08)receipts.twoHullNearTicks++;
          record('craftDepth',gap,here);
        }
        hits+=p.events.slice(index).filter(e=>parts.some(o=>o.id===e.objectId)).length;
        if(monitored.every(boat=>boat.s>s+length/2+2)) break;
      }
      receipts.structureHits+=Number(hits>0);
    }
  }
  assert(receipts.twoHullNearTicks && receipts.structureHits,'no compound/solid interaction on '+layout.name);
  return receipts;
}

// Transform the corners of each rendered box and octagonal vertical piling
// with Three's object matrix, then compare to the shipped station-space OBBs.
// Run this on all berths, including positions behind the standing-start grid.
function commercialGeometry(layout) {
  const solids=permanentWaterSolids(layout),berths=commercialBerths(layout);
  const report={berths:berths.length,lifts:0,vertices:0,overheadArms:0,maxOutsideM:0};
  for(const berth of berths) {
    const {frame}=berth,parts=solids.filter(o=>o.fixtureId===berth.id);
    if(berth.style==='lift')report.lifts++;
    const matrix=new Matrix4().makeRotationY(frame.yaw).setPosition(frame.x,commercialGrade,frame.z);
    function vertex(x,y,z) {
      const p=new Vector3(x,y,z).applyMatrix4(matrix);
      let outside=Infinity;
      for(const o of parts) {
        const dx=p.x-o.x,ds=-p.z-o.s,cs=Math.cos(o.yaw),sn=Math.sin(o.yaw);
        outside=Math.min(outside,Math.max(Math.abs(dx*cs-ds*sn)-o.width/2,
          Math.abs(dx*sn+ds*cs)-o.length/2,p.y-o.topY));
      }
      report.maxOutsideM=Math.max(report.maxOutsideM,outside);
      assert(outside<tolerance,berth.id+' uncovered render vertex '+outside);
      report.vertices++;
    }
    commercialBerthParts(berth,{
      box(f,x,y,z,w,h,d) {
        for(const i of [-.5,.5])for(const j of [-.5,.5])for(const k of [-.5,.5])vertex(x+i*w,y+j*h,z+k*d);
      },
      pipe(f,a,b,r) {
        if(a[0]!==b[0] || a[2]!==b[2]) {report.overheadArms++;return;}
        for(const [x,y,z] of [a,b])for(let k=0;k<8;k++)vertex(x+r*Math.cos(k*Math.PI/4),y,z+r*Math.sin(k*Math.PI/4));
      }
    });
  }
  assert.equal(berths.length,layout.commercial.layout.docks.length);
  return report;
}

function finishRuns(layout) {
  const runs={};
  for(const rider of ['euro','charter']) {
    const race=createRace(layout,rider,{variant:rider==='euro'?'greta':undefined}),p=race.state;
    while(!p.finished && p.time<100) {
      const hint=p.shortcutHint;
      if(hint) {
        const b=raceChannelAt(layout,hint.landingS);
        assert(hint.distance>0 && hint.distance<=100 && b && b.left<hint.landingX && b.right>hint.landingX);
      }
      race.step(dt,{throttle:true,steer:hint?Math.max(-.5,Math.min(.5,(hint.x-p.x)*.12)):0});
    }
    assert(p.finished && !p.shortcutHint,rider+' failed '+layout.name);
    assert.equal(p.s,courseTimingStation(layout),rider+' finish station on '+layout.name);
    const hints=p.events.filter(e=>e.kind==='shortcut-hint').map(e=>e.objectId);
    if(rider==='charter') {
      assert.deepEqual(hints,p.objects.filter(o=>o.kind==='ramp').map(o=>o.id));
      assert.deepEqual(hints,p.events.filter(e=>e.kind==='landing'&&e.clean&&e.actor==='player').map(e=>e.objectId));
    }
    runs[rider]={time:p.finishTime,hints};
  }
  return runs;
}
if(process.argv.includes('--contacts')) {
  const results={};
  for(const layout of process.argv.includes('--eureka')?[course]:[course,mast,highlander]) {
    const scenery=legacyFixtures(layout);
    for(const [group,count] of Object.entries(scenery)) assert.equal(count.overlapped,0,layout.name+' '+group);
    results[layout.name]={structures:permanentWaterSolids(layout).length,geometry:layout.commercial?commercialGeometry(layout):undefined,scenery,finishes:finishRuns(layout),contacts:contactMatrix(layout)};
  }
  const craft=craftContact();
  assert.equal(craft.overlapTicks,0,'rear-end overlap');
  for(const [name,r] of Object.entries(results)) for(const metric of ['fixtureDepth','bankDepth','craftDepth']) {
    assert(r.contacts[metric]<=tolerance,name+' '+metric+' '+r.contacts[metric]+' m '+JSON.stringify(r.contacts[metric+'Case']));
  }
  console.log(JSON.stringify({residential,courses:results,craft},null,2));
} else console.log(JSON.stringify(residential,null,2));
