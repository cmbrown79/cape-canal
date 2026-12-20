import assert from 'node:assert/strict';
import {bandAdjustment,fieldClock,fieldIds,fieldPace,fieldClasses,LIGHT_BAND} from '../app/race-field.js';
import {raceRank,frontRival,flagGap,writeRaceGap,showPosition} from '../app/race-instruments.js';
import {crossStream} from '../app/boost-lines.js';
import {createRace} from '../app/race.js';
import {rideCourses} from '../app/commercial-courses.js';
import {circuitCourse} from '../app/loop.js';
import {readFileSync} from 'node:fs';
import {roster} from '../app/roster.js';
import {demoOpponent} from '../app/eureka-encounters.js';

assert.equal(LIGHT_BAND,.05);
for(const sign of [-1,1]){
  for(const [seconds,expected] of [[0,0],[2.99,0],[3,0],[6.5,.025],[10,.05],[44,.05]]){
    assert(Math.abs(bandAdjustment(seconds*sign)+sign*expected)<1e-9);
    assert(Math.abs(bandAdjustment(seconds*sign,0))===0);
    assert(Math.abs(bandAdjustment(seconds*sign,1))<=.05);
  }
}
const [p,...bots]=[0,1,2,3].map(id=>({id,s:0,speed:70,topSpeed:70}));
const update=fieldClock([p,...bots]);
for(let i=1;i<=200;i++){
  p.s=500+3*i;
  bots.forEach((r,j)=>r.s=p.s+[195,-450,89][j]);
  update(i*12);
}
assert(Math.abs(bots[0].band+.025)<1e-9 && bots[1].band===.05 && bots[2].band===0);
assert(!('band' in p));
for(const speed of [40,0]){
  p.speed=speed;update(2401);assert(bots.every(r=>r.band===0));
}
p.speed=70;
for(let i=201;i<=208;i++)update(i*12);
assert(bots.every(r=>r.band===0),'no progress, even with high revs');
const race={rivals:bots,rival:bots[1],s:p.s,finished:false};
assert.equal(raceRank(race),3);
for(const [i,r] of bots.entries())Object.assign(r,{finishTime:[18,22,16][i],finished:true});
race.finished=true;race.finishTime=20;
assert.equal(frontRival(race),bots[2]);
assert.equal(flagGap(race),'4.00 s behind');
assert.equal(raceRank(race),3);
const node={dataset:{},setAttribute(k,v){this[k]=v;}};
showPosition(node,race);
assert.equal(node.textContent,'3rd');
assert.equal(node['aria-label'],'Position 3 of 4');
// The nearest ski is not the winner. Keep the time gap to first place.
race.finished=false;race.time=19;bots[1].finished=false;
writeRaceGap(node,race,0);
assert.equal(node.textContent,'Rival finished · +3.0 s');
const marks=[0,1,2].map(index=>({id:String(index),chain:'north',index,x:0,s:index*40,m:index*40,lane:0,heading:0}));
const ski=()=>({streamCount:0,loop:{lap:1},heading:0,x:0,s:.25,speed:70});
for(let i=0;i<4;i++){
  const r=ski(),h={streams:new Map()},event=()=>{};
  const cross=(n,t=n)=>crossStream(marks,r,h,r.x,n*40-.25,t,event);
  for(const flags of [{airborne:true},{x:2.21},{heading:Math.PI},{reverseSpeed:1},{carveHopHeight:.55}]){
    Object.assign(r,ski(),{airborne:false,reverseSpeed:0,carveHopHeight:0},flags);
    assert(!cross(0));
  }
  r.carveHopHeight=0;
  for(let j=0;j<3;j++){
    r.s=j*40+.25;
    const prior=r.streamPower??0;
    assert(cross(j));assert(!cross(j));
    assert.equal(r.streamChain,j+1);
    assert(r.streamPower>prior);
  }
  r.loop.lap++;r.s=.25;assert(cross(0,60));assert.equal(r.streamChain,1);
}
const bias={mick:.012,chains:.018,snowbird:-.018,realtor:-.01,euro:.009};
const racers=roster.filter(p=>p.role==='racer').map(p=>p.id);
for(const id of racers){
  const rivals=fieldIds(id,demoOpponent(id));
  assert.equal(new Set([id,...rivals]).size,4);
  assert(rivals.every(r=>racers.includes(r)));
  for(const [i,cc] of fieldClasses.entries())assert.equal(fieldPace(cc,id),[.9,1,1.07,1.15][i]*(1+(bias[id]??0)));
}
const load=key=>JSON.parse(readFileSync(new URL('../data/'+key+'.json',import.meta.url)));
for(const entry of rideCourses){
  const raw=load(entry.data),course=entry.layout?circuitCourse(raw,load(entry.layout)):raw;
  const grid=createRace(course,'cafecito'),s=grid.state;
  const ids=[s.id,...s.rivals.map(r=>r.id)];
  assert.equal(new Set(ids).size,4,entry.id);
  assert(s.boostMarks.length,entry.id);
  grid.step(.25,{throttle:true});
  assert([s,...s.rivals].every(r=>Number.isFinite(r.s+r.x+r.speed)),entry.id);
  grid.reset();
  assert.deepEqual([s.id,...s.rivals.map(r=>r.id)],ids);
  assert([s,...s.rivals].every(r=>!r.streamCount && !r.band && !r.finished));
  console.log(entry.id,ids.join(' '),s.boostMarks.length);
}
console.log('Class bias, gap gates, cap, spin, slow and stopped cutoffs, flag ordering, mark contact, reset and all grids passed');
