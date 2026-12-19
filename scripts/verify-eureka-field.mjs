// Production fixtures, 120 Hz motor, common 20 Hz driver, no state edits.
import assert from 'node:assert/strict';
import raw from '../data/rides/eureka-demo.json' with {type:'json'};
import {createRace,FIXED_STEP as dt} from '../app/race.js';
import {createAtlasNavigation} from '../app/atlas-navigation.js';
import {decorateEurekaDemo} from '../app/eureka-encounters.js';
import {angleDifference} from '../app/loop.js';
import {raceLead,flagGap} from '../app/race-instruments.js';
const course=decorateEurekaDemo(raw),nav=createAtlasNavigation(course);
const round=n=>+n.toFixed(3);
const clamp=n=>Math.min(1,Math.max(-1,n));
function drive(p,crash,wide) {
  const m=p.atlasCursor.routeM,look=8+p.speed*.12;
  const q=nav.sample(m+look),zone=course.demoEncounters.find(z=>m>=z.m-37 && m<z.m+6);
  const turn=course.atlas.turns.find(z=>Math.abs(z.m-m)<42);
  const lane=crash?-5.2:zone&&!turn?(wide && !zone.paired ? zone.recoveryLine : zone.line):0;
  const target=Math.atan2(q.x+Math.cos(q.heading)*lane-p.x,q.s-Math.sin(q.heading)*lane-p.s);
  const steer=clamp(3.2*angleDifference(target,p.heading));
  const brake=!!turn && Math.abs(angleDifference(nav.sample(m+look+10).heading,p.heading))>.55 && p.speed>46;
  return {throttle:!brake,brake,steer,carve:!!turn&&turn.m-m<9&&turn.m-m> -3&&steer<-.15,
    item:!crash && !!p.held && p.held!=='stink',super:!crash&&p.actionReady.super};
}
function run(cc,mode,rider='cafecito',visible=false) {
  const race=createRace(course,rider,{fieldClass:cc,rivalOnCamera:()=>visible}),p=race.state,r=p.rival;
  const parked=mode==='parked',mistake=mode==='mistake'||mode==='recovery';
  for(let n=0;n<360;n++){
    race.prepareLaunch(dt,parked?{}:{throttle:n>=144},3-n*dt);race.idle(dt);
  }
  const hold=mode==='recovery'?(cc===50?5:3):7;
  let input={},impact,before,atRest,drop,pass,peak=0,opening;
  const trace=[];
  const sample=()=>({t:round(p.time),m:round(p.atlasCursor.routeM),mph:round(p.speed),
    lead:round(raceLead(p,course.circuit)),rivalM:round(r.atlasCursor.routeM),rivalMPH:round(r.speed)});
  for(let tick=0;tick<120*125 && !p.finished && !(parked&&r.finished);tick++){
    const m=p.atlasCursor.routeM;
    if(mistake && !before && m>742)before=sample();
    if(!parked && tick%6===0){
      input=impact && p.time-impact.t<hold ? {brake:true}:drive(p,before&&!impact,mode==='recovery'&&!!impact);
    }
    race.step(dt,input);
    peak=Math.max(peak,p.speed);
    if(tick===119)opening=sample();
    if(tick%600===599)trace.push(sample());
    if(before&&!impact){
      const hit=p.events.find(e=>e.actor==='player'&&e.time>before.t&&['glance','head-on','scrape'].includes(e.kind));
      if(hit)impact={...sample(),obstacle:hit.objectId??hit.obstacle,kind:hit.kind};
    }
    if(impact&&!atRest&&p.speed===0)atRest=sample();
    if(impact&&!drop&&raceLead(p,course.circuit)<-2)drop=sample();
    if(drop&&!pass&&raceLead(p,course.circuit)>2)pass=sample();
  }
  return {cc,mode,rider,rival:r.id,top:p.topSpeed,peak:round(peak),brakeSeconds:mistake?hold:0,opening,before,impact,atRest,drop,pass,
    player:p.finished?round(p.finishTime):null,rivalTime:r.finished?round(r.finishTime):null,
    place:p.place,gates:p.loop.passed,rivalGates:r.loop.passed,flag:flagGap(p,course.circuit),
    end:sample(),trace,hits:p.events.filter(e=>e.actor==='player'&&['glance','head-on','scrape','recovery','beached'].includes(e.kind)).map(e=>[round(e.time),e.kind,e.objectId??e.obstacle])};
}

const report=row=>console.log(JSON.stringify(row));
const times=new Map();
let openingMPH;
for(const cc of [100,50,150,200]){
  const parked=run(cc,'parked'),clean=run(cc,'clean'),mistake=run(cc,'mistake');
  for(const row of [parked,clean,mistake])report(row);
  assert.ok(parked.rivalTime && parked.rivalGates===4 && parked.end.m===0 && parked.peak===0,
    'field must leave a parked player and finish');
  assert.ok(parked.opening.rivalMPH>12);
  assert.equal(parked.top,70.2);
  openingMPH??=clean.opening.mph;
  assert.equal(clean.opening.mph,openingMPH);
  assert.ok(clean.gates===4 && !clean.hits.length && clean.place===1 && clean.end.lead>25);
  assert.ok(mistake.before.lead>0 && mistake.impact.obstacle==='eureka-beat-10');
  assert.ok(mistake.atRest && mistake.drop.t>mistake.impact.t && mistake.drop.lead<0);
  assert.ok(mistake.place===2 && mistake.rivalTime<mistake.player);
  times.set(cc,parked.rivalTime);
  if(cc===100){
    assert.deepEqual(run(undefined,'parked',undefined,true),{...parked,cc:undefined},
      'same default with the rival on camera');
  }
}
assert.ok(times.get(50)>times.get(100) && times.get(100)>times.get(150) && times.get(150)>times.get(200));
// Follow the outside cups after the crash. Three seconds on the brake lets
// the 100cc rival through, but 50cc needs five. A return pass takes speed.
for(const cc of [50,100,150]){
  const recovery=run(cc,'recovery');
  report(recovery);
  assert.ok(recovery.atRest && recovery.drop && recovery.impact.obstacle==='eureka-beat-10');
  if(cc===150){
    assert.ok(!recovery.pass && recovery.place===2);
  }else{
    assert.ok(recovery.pass?.t>recovery.drop.t && recovery.pass.mph>recovery.pass.rivalMPH);
    assert.equal(recovery.place,1);
  }
}
// Check every demo rival, including the heavier Chains and the Mick motor.
for(const rider of ['gasparilla','mr-o','snowbird','realtor']){
  let last=Infinity;
  for(const cc of [50,100,150,200]){
    const row=run(cc,'parked',rider);
    report(row);
    assert.ok(row.rivalTime && row.rivalGates===4 && row.rivalTime<last,cc+' '+row.rival);
    last=row.rivalTime;
  }
}
