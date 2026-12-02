// Directed course metres and the shared wake response on a controlled wet track.
// The ordinary, moving two-ski heat is captured separately by loop_reride.py.
import assert from 'node:assert/strict';
import {Group} from '../vendor/three.module.js';
import eureka from '../data/eureka.json' with {type:'json'};
import circuit from '../data/authoring/eureka-loop.json' with {type:'json'};
import {createRace,FIXED_STEP as dt} from '../app/race.js';
import {circuitCourse,newLap,raceMeters} from '../app/loop.js';
import {createDrag} from '../app/drag.js';
import {recordRaceWakes,resetRaceWakes,sampleWakeAt,wakeShoulder} from '../app/race-wake.js';
import {draftWind} from '../app/draft-wind.js';

const course=circuitCourse(eureka,circuit),gates=circuit.gates;
function station(rider,passed) {
  const index=passed%gates.length;
  rider.loop={...newLap(circuit),passed,index,next:gates[index],lastGate:gates[(index+gates.length-1)%gates.length]};
}
const lapMeters=gates.reduce((sum,g,i)=>{
  const previous=gates[(i+gates.length-1)%gates.length];
  return sum+Math.hypot(g.x-previous.x,g.s-previous.s);
},0);
const rows=[];
for(const direction of [1,-1])for(const leading of ['player','rival']) {
  const race=createRace(course,'cafecito',{rivalOnCamera:()=>false}),s=race.state;
  const lead=leading==='player'?s:s.rival,follow=leading==='player'?s.rival:s;
  const stream=createDrag(circuit),d=stream.state;
  assert.equal(s.drag,null);
  for(const rider of [lead,follow]) {
    station(rider,direction===1?0:3);
    Object.assign(rider,{x:0,s:1168-26*direction,heading:direction===1?0:Math.PI,speed:54});
  }
  resetRaceWakes(s);
  for(let i=1;i<=26;i++){
    lead.s+=direction;s.waveTime+=.075;recordRaceWakes(s);
  }
  follow.s=lead.s-direction*20;
  stream.currentWake(s);
  assert.equal(d.wake.leader,leading);
  assert.equal(d.wake.zone,'rough');
  const leg=follow.loop.next,last=follow.loop.lastGate;
  const expected=20*Math.abs(leg.s-last.s)/Math.hypot(leg.x-last.x,leg.s-last.s);
  const gapM=d.gapM;
  assert.ok(Math.abs(Math.abs(gapM)-expected)<1e-8 && (gapM<0)===(leading==='player'));
  const events=[],emit=kind=>events.push(kind);
  const gas={throttle:true,steer:0};
  assert.ok(stream.response(s,follow,gas,dt,emit).efficiency<1);
  follow.x=direction*wakeShoulder(expected);
  stream.currentWake(s);
  assert.equal(d.wake.zone,'shoulder');
  const band=draftWind(new Group());
  function opacity(charge) {
    band.update(lead,charge,1,true);
    assert.ok(band.mesh.visible && band.mesh.geometry.drawRange.count>0);
    const colors=band.mesh.geometry.getAttribute('color');
    // The impeller wash occupies the last three vertices in each row.
    return Math.max(...Array.from({length:colors.count},(_,i)=>i%9<6?colors.getW(i):0));
  }
  const idleAlpha=opacity(0);
  for(let i=0;i<180;i++) {
    stream.begin(s,emit);
    stream.response(s,follow,gas,dt,emit);
  }
  const charge=leading==='player'?d.rivalDraft:d.draft;
  assert.equal(charge,1);
  const chargedAlpha=opacity(charge);
  assert.ok(chargedAlpha>idleAlpha*2);
  follow.x+=3*direction;stream.currentWake(s);
  // The hull has crossed the outer crest on neutral bars. The pilot still
  // has a brief chance to steer away, even though the wake now reads clear.
  const availableToPlayer=leading==='rival'?1:0;
  assert.equal(d.wake.zone,'clear');
  assert.equal(d.releaseSide,availableToPlayer);
  for(let i=0;i<12;i++)stream.response(s,follow,gas,dt,emit);
  assert.equal(d.releaseSide,availableToPlayer);
  assert(d[leading==='player'?'rivalDraft':'draft']<1);
  const release=stream.response(s,follow,{throttle:true,steer:1},dt,emit);
  assert.deepEqual(events,['slingshot']);assert.equal(release.slingPower,.22);
  assert.equal(d.releaseSide,0);
  band.dispose();

  // Same hulls, near the very same historical wake. Reverse the follower.
  follow.x=0;follow.heading+=Math.PI;
  assert.ok(sampleWakeAt(lead,follow.x,follow.s));
  stream.currentWake(s);assert.equal(d.wake.zone,'clear');
  const againstTraffic=stream.response(s,follow,gas,dt,emit);
  assert.equal(againstTraffic.efficiency,1);
  // A full lap apart at the same physical positions also cannot draft.
  follow.heading=lead.heading;station(lead,lead.loop.passed+gates.length);
  stream.currentWake(s);assert.equal(d.wake.zone,'clear');
  assert.ok(Math.abs(Math.abs(d.gapM)-lapMeters-expected)<1e-8);
  // Compare the live assist tick to the directed metric gap. Deliberately
  // use unequal legs and cross the thirty-metre dead zone on the water.
  station(lead,follow.loop.passed);
  lead.s=direction===1?1190:1120;
  follow.s=lead.s-40*direction;
  const before=raceMeters(s,circuit)-raceMeters(s.rival,circuit);
  race.step(dt,{});
  const expectedAssist=Math.sign(before)*.05*Math.max(0,(Math.abs(before)-30)/65);
  assert.ok(Math.abs(expectedAssist)>.006);
  assert.ok(Math.abs(s.rival.assist-expectedAssist)<.0002);
  assert.ok(s.events.every(e=>e.kind!=='drag-launch'));
  assert.equal(s.slipstream.wake.leader,leading);
  rows.push({direction:direction===1?'north':'south',leading,gapM,charge,slingshot:release.slingPower,
    peakConeAlpha:[idleAlpha,chargedAlpha],opposingZone:'clear',offCameraAssist:s.rival.assist});
}
// Overlapping physical water near the north hairpin. One ski has rounded
// the mark; the other still owes the entry. Check even a wrong-facing bow.
const shared=createRace(course).state;
const stream=createDrag(circuit);
station(shared,0);station(shared.rival,3);
Object.assign(shared,{s:1190,x:0,speed:50,heading:0});
Object.assign(shared.rival,{s:1197,x:0,speed:50,heading:Math.PI});
resetRaceWakes(shared);
for(let i=0;i<15;i++){
  shared.rival.s--;shared.waveTime+=.08;recordRaceWakes(shared);
}
assert.ok(sampleWakeAt(shared.rival,shared.x,shared.s));
const opposed=[];
for(const heading of [0,Math.PI]){
  shared.heading=heading;stream.currentWake(shared);
  const d=stream.state;
  assert.ok(d.gapM>2.4 && d.gapM<74 && shared.rival.s<shared.s);
  assert.equal(d.wake.leader,'rival');assert.equal(d.wake.zone,'clear');
  opposed.push({heading,gapM:d.gapM,stations:[shared.s,shared.rival.s],zone:d.wake.zone});
}
// Both engines read 21 MPH when the wrong-way rider met the returning ski
// nose-to-nose on the north exit. They held the same spot for 50 seconds.
const meeting=createRace(course,'cafecito'),player=meeting.state,rival=player.rival;
station(rival,2);
Object.assign(player,{x:-5.82,s:1198.14,heading:.0825,speed:21});
Object.assign(rival,{x:-6.82,s:1201.44,heading:-3.0592,speed:21});
let clearedAt=null;
for(let tick=0;tick<240;tick++){
  const old=[player.x,player.s,rival.x,rival.s];
  const error=Math.atan2(-5-player.x,1206-player.s)-player.heading;
  meeting.step(dt,{throttle:player.speed<21.5,brake:player.speed>=21.5,steer:Math.abs(error)<.067?0:Math.sign(error)});
  assert.ok(Math.hypot(player.x-old[0],player.s-old[1])<.17 && Math.hypot(rival.x-old[2],rival.s-old[3])<.17);
  if(player.s-rival.s>3.6){clearedAt=player.time;break;}
}
assert.ok(clearedAt!==null,'opposing bows stayed pinned at the north mark');
console.log(JSON.stringify({lapMeters,rows,opposed,headOnClearanceSeconds:clearedAt},null,2));
