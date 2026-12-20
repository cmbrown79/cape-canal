import assert from 'node:assert/strict';
import raw from '../data/rides/eureka-demo.json' with {type:'json'};
import {createRace,FIXED_STEP as dt} from '../app/race.js';
import {LIGHT_BAND} from '../app/race-field.js';
import {decorateEurekaDemo} from '../app/eureka-encounters.js';
import {lineDriver} from '../app/eureka-replay.js';
const late=process.argv.includes('--late');
// Test A delays the start. Test B rides from green, matching the owner's
// deficit by pacing to 66 mph through the first 2.13 km. No state writes.
const splitM=late?2130:450,startTick=late?0:840;
const course=decorateEurekaDemo(raw),round=x=>+x.toFixed(4);
function run(strength,take){
  const race=createRace(course,'cafecito',{fieldClass:100,bandStrength:strength}),p=race.state;
  const field=[p,...p.rivals],drive=lineDriver(course,p,take?(late?2185:500):Infinity);
  if(late)race.prepareLaunch(1.8,{throttle:true},1.8);
  race.idle(3);
  const splits=new Map(),extrema=[0,0];
  let peak=0,pass,step=0;
  for(let tick=0;tick<120*270 && !p.finished;tick++){
    const x=p.x,s=p.s;
    const input=tick<startTick?{}:drive(tick);
    const pacing=late && p.atlasCursor.routeM<splitM;
    race.step(dt,pacing?{...input,throttle:input.throttle && p.speed<66,kick:p.actionReady.kick && p.time<30}:input);
    for(const r of field)if(r.atlasCursor.raceM>=splitM && !splits.has(r))splits.set(r,p.time);
    for(const r of p.rivals){
      extrema[0]=Math.min(extrema[0],r.band);
      extrema[1]=Math.max(extrema[1],r.band);
      assert(Math.abs(r.band)<=strength);
      if(tick<startTick)assert.equal(r.band,0);
    }
    peak=Math.max(peak,p.speed);
    step=Math.max(step,Math.hypot(p.x-x,p.s-s));
    if(splits.has(p) && !pass && p.atlasCursor.raceM>Math.max(...p.rivals.map(r=>r.atlasCursor.raceM)))pass=round(p.atlasCursor.routeM);
  }
  const atFlag=field.map(r=>round(r.atlasCursor.raceM));
  const launchGap=splits.get(p)-Math.min(...p.rivals.map(r=>splits.get(r)));
  race.runOutField(60);
  const visits=p.events.filter(e=>e.kind==='boost-line');
  const shared=new Set(),contested=new Set();
  for(const r of field){
    const path=visits.filter(e=>e.actorId===r.id);
    assert.equal(path.length,r.streamCount);
    assert.equal(new Set(path.map(e=>e.objectId)).size,path.length);
    // The opposed marks sharing a station cannot both be taken in one pass.
    assert.equal(new Set(path.map(e=>e.station)).size,path.length);
    if(r===p)continue;
    for(const e of path){
      const onLine=visits.find(v=>v.actor==='player' && e.objectId===v.objectId);
      if(!onLine)continue;
      shared.add(e.objectId);
      if(Math.abs(e.time-onLine.time)<1)contested.add(e.objectId);
    }
  }
  const result={late,strength,take,splitM,launchGap:round(launchGap),place:p.place,pass,peak:round(peak),step:round(step),extrema,atFlag,
    shared:shared.size,withinOneSecond:[...contested],
    field:field.map(r=>({id:r.id,flag:r.finishTime&&round(r.finishTime),marks:r.streamCount,gates:r.loop.passed})),
    gap:round(p.finishTime-Math.min(...p.rivals.map(r=>r.finishTime))),
    marks:p.events.filter(e=>e.kind==='boost-line'&&e.actor==='player').map(e=>[e.station,round(e.entryMPH),e.chain]),
    landings:p.events.filter(e=>e.kind==='landing'&&e.actor==='player').map(e=>e.result),
    hits:p.events.filter(e=>e.actor==='player'&&['head-on','glance','scrape','beached','recovery','off-course'].includes(e.kind)).map(e=>[round(e.time),e.kind,e.objectId])};
  console.log(JSON.stringify(result));
  return result;
}
const lines=run(0,true),light=run(LIGHT_BAND,true),plain=run(0,false),assisted=run(LIGHT_BAND,false);
for(const r of [lines,light,plain,assisted]){
  assert(r.field.every(a=>a.flag && a.gates===10));
  assert.equal(r.landings.filter(x=>x==='clean').length,4);
  assert.deepEqual(r.hits,[]);
  assert(Math.abs(r.launchGap-(late?7.47:7))<.6);
  assert(r.step<.65);
  assert(r.take?r.marks.length>10 && r.shared>0:!r.marks.length);
}
assert(plain.gap>0 && assisted.gap>0 && lines.gap<0 && light.gap<0);
const report={lineGain:round(plain.gap-lines.gap),lineGainAtFive:round(assisted.gap-light.gap),
  bandGainOnLines:round(lines.gap-light.gap),bandGainPlain:round(plain.gap-assisted.gap)};
assert(report.lineGain>Math.abs(report.bandGainOnLines));
console.log(JSON.stringify(report));
