// R200 class and addendum 34 regression on the production 120 Hz motor.
// No state edits or saved progress. The same 20 Hz pilot runs all classes.
import assert from 'node:assert/strict';
import raw from '../data/rides/eureka-demo.json' with {type:'json'};
import {createRace,FIXED_STEP as dt} from '../app/race.js';
import {fieldPace,fieldClasses,LIGHT_BAND} from '../app/race-field.js';
import {decorateEurekaDemo} from '../app/eureka-encounters.js';
import {lineDriver} from '../app/eureka-replay.js';
import {recordFieldWin,resolveFieldClass} from '../app/cups.js';
import {raceRank,flagGap} from '../app/race-instruments.js';
const course=decorateEurekaDemo(raw),round=x=>+x.toFixed(4);
function run(cc,parked){
  const race=createRace(course,'cafecito',{fieldClass:cc});
  const p=race.state,field=[p,...p.rivals],drive=lineDriver(course,p);
  const ids=field.map(r=>r.id);
  assert.equal(new Set(ids).size,4);
  for(const r of p.rivals)assert.equal(r.paceFactor,fieldPace(cc,r.id));
  if(!parked)race.prepareLaunch(1.8,{throttle:true},1.8);
  race.idle(3);
  const ranks=new Set(),bands=[0,0];
  let maxStep=0,maxContactStep=0,opening;
  for(let tick=0;tick<120*270 && !p.finished && !(parked && p.rivals.every(r=>r.finished));tick++){
    const x=p.x,s=p.s;
    const controls=parked?{}:{...drive(tick),item:!!p.held && p.held!=='stink',super:p.actionReady.super};
    race.step(dt,controls);
    // At one second the pilot is already leaning into the left grid slot.
    if(tick===59)opening=round(p.speed);
    const delta=Math.hypot(p.x-x,p.s-s);
    // A shoulder correction moves the hull sideways as well as forward.
    // Keep the open-water bound and record close contacts separately.
    if(p.rivals.some(r=>Math.hypot(r.x-p.x,r.s-p.s)<3.6))maxContactStep=Math.max(maxContactStep,delta);
    else maxStep=Math.max(maxStep,delta);
    ranks.add(raceRank(p,course.circuit));
    for(const r of p.rivals){
      assert(Math.abs(r.band)<=LIGHT_BAND);
      bands[0]=Math.min(bands[0],r.band);
      bands[1]=Math.max(bands[1],r.band);
    }
  }
  const margin=flagGap(p,course.circuit);
  if(!parked)race.runOutField(60);
  const flags=field.map(r=>({id:r.id,pace:r.paceFactor,time:r.finishTime&&round(r.finishTime),gates:r.loop.passed,
    landings:r.atlasCursor.clearedConnectors.length,streams:r.streamCount,metres:round(r.atlasCursor.routeM)}));
  const saved=new Map(),book={getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)};
  assert.equal(resolveFieldClass(200,book),100);
  recordFieldWin(p,book);
  const unlock=resolveFieldClass(200,book);
  console.log(JSON.stringify({cc,parked,opening,flags,bands,place:p.place,ranks:[...ranks],margin,unlock,maxStep:round(maxStep),maxContactStep:round(maxContactStep)}));
  assert.equal(unlock,cc===150 && p.place===1?200:100);
  for(const r of flags.slice(parked?1:0))assert(r.time && r.gates===10 && r.landings===4,cc+' '+r.id);
  assert(maxStep<.65 && maxContactStep<.8);
  if(parked){
    assert(!p.finished && !p.speed && !p.atlasCursor.raceM && !maxStep && !maxContactStep);
    assert.deepEqual(bands,[0,0]);
  }else{
    assert.equal(p.place,1+p.rivals.filter(r=>r.finishTime<p.finishTime).length);
    assert(p.streamCount>0);
    if(cc===150)assert.equal(p.place,1);
  }
  race.reset();
  assert.deepEqual([p,...p.rivals].map(r=>r.id),ids);
  assert(p.rivals.every(r=>!r.finished && !r.streamCount && !r.band && r.loop.passed===0));
  return {flags,opening};
}
let prior,opening;
for(const cc of fieldClasses){
  const {flags}=run(cc,true);
  if(prior)for(let i=1;i<4;i++)assert(flags[i].time<prior[i].time,'class ordering '+cc+' '+flags[i].id);
  prior=flags;
  const result=run(cc,false);
  opening??=result.opening;
  assert.equal(result.opening,opening);
}
