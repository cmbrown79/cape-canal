// Repeat with node scripts/verify-drag.mjs. Every control below enters through
// prepareLaunch/idle/step, including a delayed human and an attacking rival.
import assert from 'node:assert/strict';
import course from '../data/eureka.json' with {type:'json'};
import {createRace,FIXED_STEP as dt,raceChannelAt} from '../app/race.js';
import {hullWake,sampleWakeAt} from '../app/race-wake.js';
import {roster} from '../app/roster.js';

const straight={length:1800,waterType:'FRESH',sections:[{s:0,left:-18,right:18},{s:1800,left:-18,right:18}]};
const drag={...straight,mode:'drag'};
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const round=v=>Math.round(v*100)/100;
function grid(race,style,hz=120) {
  const before=[race.state.s,race.state.rival.s];
  for(let i=0;i<3*hz;i++) {
    // The player can hear the engine rev while both craft remain stationary.
    race.prepareLaunch(1/hz,{throttle:style==='early'||style==='clean' && i/hz>=1.10},3-i/hz);
    race.idle(1/hz);
  }
  assert.deepEqual([race.state.s,race.state.rival.s],before);
  assert.equal(race.state.time,0);
}
function run(layout,id,options={}) {
  const {start='neutral',delay=0,line='straight',mash=false,variant}=options;
  const race=createRace(layout,id,{variant}),s=race.state,initial=structuredClone(s);
  assert.equal(s.id,id);
  assert.equal(s.modelId,variant?roster.find(entry=>entry.id===id).variants.find(v=>v.id===variant).modelId:id);
  grid(race,start);
  const d=s.drag;
  let releaseEnd=0,maxGap=0,firstLead=null,atOneSecond=0,peak=0,maxStep=0,minBank=100,rough=0,shoulder=0;
  let speedWhenSling=0,bestExit=0,lastSling=-10,readAt=0,wakeSamples=0;
  while(!s.finished && s.time<110) {
    const {wake}=d;
    let steer=0;
    if(line!=='straight') {
      // Follow the visible starboard shoulder; make room beside the leader on exit.
      const home=raceChannelAt(layout,s.s)?.center??0;
      const clear=home+7;
      let target=clear;
      if(wake.leader==='rival' && wake.shoulderM) {
        if(line==='shoulder' && d.slingReady && s.time>=releaseEnd)releaseEnd=s.time+.95;
        target=wake.trailX+(line==='wash'?0:wake.shoulderM+(releaseEnd>s.time?3.4:.10))*wake.normalX;
        if(line==='shoulder' && d.slingTime>0 && d.gapM<9)target=clear;
      }
      if(s.rival.finished && d.gapM<12)target=s.rival.x+4.5;
      if(d.gapM<0 || d.gapM>60) {
        const prize=s.objects.find(o=>o.active && ['cafecito','doubloon','glide'].includes(o.kind) && o.s>s.s && o.s-s.s<42 && Math.abs(o.x-s.x)<9);
        if(prize)target=prize.x;
      }
      const deck=s.objects.find(o=>o.kind==='ramp' && o.required && s.s>=o.s-35 && s.s<=o.lipS+2);
      if(deck)target=deck.x;
      for(const o of s.objects){
        const remaining=o.s-s.s;
        if(o.kind==='gator' && remaining<48 && remaining>-8)target=home+7.4;
        if((o.kind==='obstacle'||o.kind==='ramp'&&!o.required) && remaining<30 && remaining>-o.length-3 &&
            Math.abs(target-o.x)<o.width/2+1.9)target=o.x+(Math.sign(s.x-o.x)||1)*(o.width/2+2.9);
      }
      steer=clamp((target-s.x)*.34-Math.sin(s.velocityHeading)*s.speed*.44704*.10,-1,1);
    }
    const previous=[s.s,s.rival.s];
    race.step(dt,{throttle:s.time>=delay,steer,
      item:line!=='straight' && !!s.held && (s.held!=='stink' || d.gapM<2),
      super:line!=='straight' && s.charge>=1,
      bash:mash && Math.floor(s.time*9)%2===0,kick:mash && Math.floor(s.time*9)%2===1});
    for(const [i,r] of [s,s.rival].entries()) {
      const displacement=Math.abs(r.s-previous[i]);
      assert.ok(displacement<.55,'Unexpected station change '+displacement+' at '+r.s);
      maxStep=Math.max(maxStep,displacement);
      const b=raceChannelAt(layout,r.s);
      if(b?.width>4 && r.s>3 && r.s<layout.length-3 &&
        (!layout.crossing || Math.min(...layout.crossing.gapS.map(v=>Math.abs(r.s-v)))>2)) {
        const clearance=Math.min(r.x-b.left,b.right-r.x);
        minBank=Math.min(minBank,clearance);
        assert.ok(clearance>=.715,'Ski crossed a mapped bank');
      }
      assert.ok(Number.isFinite(r.s+r.x+r.y+r.speed));
    }
    assert.ok(Math.abs(d.gapM-(s.rival.s-s.s))<1e-10);
    if(s.time<=1.00001) atOneSecond=s.speed;
    if(d.wake.leader==='rival') {
      if(d.wake.zone==='rough') rough+=dt;
      if(d.wake.zone==='shoulder') shoulder+=dt;
    }
    if(d.wake.zone!=='clear') {
      assert.ok(Math.abs(Math.hypot(d.wake.normalX,d.wake.normalS)-1)<1e-10);
      wakeSamples++;
    }
    for(;readAt<s.events.length;readAt++) {
      const e=s.events[readAt];
      if(e.kind==='slingshot' && e.actor==='player') {speedWhenSling=s.speed;lastSling=s.time;}
    }
    if(s.time-lastSling<=1.75) bestExit=Math.max(bestExit,s.speed-speedWhenSling);
    if(d.gapM<0 && firstLead===null) firstLead=s.s;
    maxGap=Math.max(maxGap,d.gapM);peak=Math.max(peak,s.speed);
  }
  assert.ok(s.finished,`Stopped at ${s.s.toFixed(2)} m, lane ${s.x.toFixed(2)}. Last contact ${JSON.stringify(s.events.findLast(e=>e.kind==='head-on'||e.kind==='glance'))}`);
  assert.ok(hullWake(s).size>1 && hullWake(s.rival).size>1);
  const slings=actor=>s.events.filter(e=>e.kind==='slingshot' && e.actor===actor).length;
  const result={place:s.place,time:round(s.finishTime),maxDeficitM:round(maxGap),firstLeadM:firstLead===null?null:round(firstLead),
    launch:d.launch,oneSecondMPH:round(atOneSecond),peakMPH:round(peak),roughSeconds:round(rough),shoulderSeconds:round(shoulder),
    playerSlings:slings('player'),rivalSlings:slings('rival'),largestSlingAccelerationMPH:round(bestExit),
    openings:[...new Set(s.events.filter(e=>e.kind==='rival-opening').map(e=>e.action))],
    maxStationStepM:round(maxStep),minBankM:round(minBank),wakeSamples};
  race.reset();assert.deepEqual(s,initial);
  assert.equal(hullWake(s).size,1);assert.equal(sampleWakeAt(s,s.x,s.s),null);
  return result;
}
assert.equal(course.mode,'drag','The owner scenario needs the shipped drag route');
for(const mode of [undefined,'loop']) {
  const r=createRace({...straight,mode},'cafecito');grid(r,'early');
  r.step(1,{throttle:true});assert.equal(r.state.drag,null);
  assert.ok(r.state.events.every(e=>e.kind!=='drag-launch'));
}
const baseline=run(course,'cafecito');
const late=run(course,'cafecito',{delay:1.25});
const mash=run(course,'cafecito',{delay:1.25,start:'early',mash:true});
const earned=run(course,'cafecito',{delay:1.25,line:'shoulder'});
const heldShoulder=run(course,'cafecito',{delay:1.25,line:'hold'});
const wash=run(course,'cafecito',{delay:1.25,line:'wash'});
const opening=run(course,'cafecito',{start:'clean'});
assert.ok(earned.firstLeadM>0 && earned.playerSlings>0 && earned.maxDeficitM>20);
assert.equal(earned.place,1);assert.equal(mash.place,2);
assert.ok(heldShoulder.playerSlings<earned.playerSlings);
assert.ok(earned.time<late.time && earned.time<mash.time && earned.time<wash.time);
assert.ok(wash.roughSeconds>earned.roughSeconds && earned.largestSlingAccelerationMPH>1);
assert.ok(opening.rivalSlings>0 && earned.openings.includes('wide') && earned.openings.includes('showboat'));
const paces={};
for(const style of ['early','neutral','clean']) {
  const r=createRace(drag,'cafecito');grid(r,style);
  r.step(1,{throttle:true});paces[style]=round(r.state.speed);
}
assert.ok(paces.early+6<paces.neutral && paces.neutral+6<paces.clean);
const bankContacts={};
for(const sign of [-1,1]) {
  const r=createRace(drag,'cafecito');grid(r,'clean');
  for(let i=0;i<1200;i++) {
    r.step(dt,{throttle:true,steer:sign});
    assert.ok(Math.abs(r.state.x)<=18-.72+1e-9);
  }
  const hits=r.state.events.filter(e=>e.obstacle==='bank');
  assert.ok(hits.some(e=>e.side===sign));
  bankContacts[sign]=hits.map(e=>e.kind);
}
for(const hz of [30,60,120]) {
  const r=createRace(drag,'cafecito');grid(r,'clean',hz);
  for(let i=0;i<hz;i++) r.step(1/hz,{throttle:true});
  assert.equal(round(r.state.speed),paces.clean);
}
const rosterChecks={};
for(const entry of roster.filter(r=>r.role==='racer')) {
  const cap=entry.id==='springbreaker'?78*.90:entry.id==='mick'?80.5:78;
  for(const variant of entry.variants??[null]) {
    const model=variant?.modelId??entry.id;
    const actual=run(drag,entry.id,{start:'clean',variant:variant?.id});
    assert.ok(!Object.hasOwn(rosterChecks,model),'Duplicate rider '+model);
    assert.ok(actual.peakMPH<=cap+.006,model+' exceeded the unboosted cap');
    rosterChecks[model]=actual.peakMPH;
  }
}
for(const model of ['mick','chains','snowbird','gasparilla','cafecito','couple','influencer','ipadkid',
  'pickleball','realtor','charter','euro-hans','euro-greta','springbreaker','mr-o','lokolou','haji','coach-beard','king-carlos']){
  assert.ok(Object.hasOwn(rosterChecks,model),'Missing drag rider '+model);
}
assert.ok(!Object.hasOwn(rosterChecks,'moretti'));
for(const [id,multiplier] of [['cafecito',1.48],['chains',1.32],['springbreaker',1]]) {
  // Apply an actual carried cup through the item's input edge.
  const r=createRace(drag,id);r.step(5,{throttle:true});
  r.state.held='cafecito';r.step(dt,{item:true,throttle:true});
  let peak=r.state.speed;
  for(let i=0;i<360;i++) {r.step(dt,{throttle:true});peak=Math.max(peak,r.state.speed);}
  assert.ok(peak<=r.state.topSpeed*multiplier+.001);
  if(id!=='springbreaker') assert.ok(peak>r.state.topSpeed+6);
}
console.log(JSON.stringify({baseline,late,mash,earned,heldShoulder,wash,opening,launchOneSecondMPH:paces,
  unboostedRosterPeaksMPH:rosterChecks,bankContacts},null,2));
