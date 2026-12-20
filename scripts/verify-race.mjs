// Repeatable input checks on the shipped course and physics. This never drives the browser game.
import {isolateRace} from './race-fixture.mjs';
import {verifyPickupDrive} from './pickup-drive.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createRace, FIXED_STEP, raceChannelAt} from '../app/race.js';
import {roster} from '../app/roster.js';
import {waveHeight} from '../app/waves.js';
import {circuitCourse} from '../app/loop.js';
import {sweepHull} from '../app/solid-contact.js';

const course=JSON.parse(readFileSync(new URL('../data/eureka.json',import.meta.url)));
assert.equal(raceChannelAt(course,course.crossingS),null);

function idleLaunch(start) {
 const race=createRace(course,'mick',{start}), s=race.state, grid=structuredClone(s);
 const coast=createRace(course,'mick',{start});
 // A stationary comparison needs still traffic now that a moving hull displaces water.
 isolateRace(coast,0);
 if(start==='crossing'){
  const [edge,end]=course.approaches.find(a=>a.side==='north').wetRangeS;
  assert.ok(s.s>edge && s.rival.s<end && Math.cos(s.heading)>.99);
  for(const station of [s.s-1.6,s.s,s.s+1.6]){
   const water=raceChannelAt(course,station);
   assert.ok(water && s.x-.72>water.left && s.x+.72<water.right);
  }
 }else assert.equal(s.s,0);

 const heights=[s.y], pitches=[s.pitch], crests=[];
 let maxSurfaceError=0;
 for(let i=1;i<=20/FIXED_STEP;i++){
  race.idle(FIXED_STEP);
  coast.step(FIXED_STEP); // Reference: the racing hull at rest in this same wave field.
  assert.equal(s.y,coast.state.y);assert.equal(s.pitch,coast.state.pitch);
  heights.push(s.y);pitches.push(s.pitch);
  if(i>1 && heights[i-1]>heights[i-2] && heights[i-1]>=s.y)crests.push((i-1)*FIXED_STEP);
  maxSurfaceError=Math.max(maxSurfaceError,Math.abs(s.y-waveHeight(s.x,-s.s,s.waveTime)));
 }
 const span=a=>Math.max(...a)-Math.min(...a);
 const period=span(crests)/(crests.length-1);
 assert.ok(period>=0.8 && period<=1.4);
 assert.ok(span(heights)>.30 && span(pitches)>.01 && crests.length>=3 && maxSurfaceError<.1);
 assert.equal(s.waveTime,20);
 // Only wave time and each hull's heave/pitch may differ from the fresh grid.
 const rivals=grid.rivals.map((r,i)=>({...r,y:s.rivals[i].y,pitch:s.rivals[i].pitch}));
 assert.deepEqual(s,{...grid,waveTime:20,y:s.y,pitch:s.pitch,rivals,rival:rivals[0]});
 for(const hz of [30,60,144]){
  const other=createRace(course,'mick',{start});
  for(let i=0;i<20*hz;i++)other.idle(1/hz);
  assert.deepEqual(other.state,s);
 }

 const launch={throttle:true};
 race.step(0,launch);
 assert.equal(s.y,heights.at(-1));assert.equal(s.pitch,pitches.at(-1));
 race.step(FIXED_STEP,launch);coast.step(FIXED_STEP,launch);
 assert.equal(s.time,FIXED_STEP);assert.equal(s.waveTime,20+FIXED_STEP);
 assert.equal(s.y,coast.state.y);assert.equal(s.pitch,coast.state.pitch);
 assert.ok(s.speed>0 && s.s>grid.s && s.rival.s>grid.rival.s);
 const firstTickDeltaY=s.y-heights.at(-1);
 let first70;
 while(!s.finished && s.time<100){
  race.step(FIXED_STEP,launch);
  if(first70===undefined && s.speed>=70)first70=s.time;
 }
 assert.ok(s.finished && first70>0 && s.s===s.finishS && s.progress===1);
 const finish=s.time;
 race.reset();assert.deepEqual(s,grid);
 race.idle(.75*FIXED_STEP);race.step(.5*FIXED_STEP,launch);
 assert.equal(s.time,0);race.step(.5*FIXED_STEP,launch);assert.equal(s.time,FIXED_STEP);
 return {startS:grid.s,idleSeconds:20,heavePeakToPeak:span(heights),pitchPeakToPeakDeg:span(pitches)*180/Math.PI,
  meanCrestSeconds:span(crests)/(crests.length-1),maxSurfaceError,firstTickDeltaY,first70,finish};
}
const idle={full:idleLaunch(),crossing:idleLaunch('crossing')};

function straight(rate,stagger=0){
 const race=createRace(course,'mick'),s=race.state;
 if(stagger){
  isolateRace(race);
  s.rival.s+=stagger;
  s.rival.x=raceChannelAt(course,s.rival.s).center+2.2;
 }
 const launchX=s.x;
 let first70=null, peak=0,offset=0,samplesAtSpeed=0;
 while(!s.finished && s.time<100){
  race.step(1/rate,{throttle:true});
  if(first70===null && s.speed>=70)first70=s.time;
  peak=Math.max(peak,s.speed);
  if(s.s<=1000 && s.speed>=70){offset=Math.max(offset,Math.abs(s.x-launchX));samplesAtSpeed++}
 }
 assert.ok(s.finished && first70!==null && peak>=70 && samplesAtSpeed>100);
 const struck=s.events.some(e=>e.hit && e.target==='player' && e.s<1000);
 // Keep the launch-line limit on the staggered run and any unstruck run.
 // A landed attack on the ordinary grid deliberately deflects the victim.
 if(stagger || !struck)assert.ok(offset<=6.5,'straight-line offset '+offset);
 if(stagger)assert.equal(struck,false,'straight-line control received an attack');
 const landed=s.events.filter(e=>e.kind==='landing'&&e.clean&&e.actor==='player').length;
 assert.ok(landed>0);
 const result={seconds:s.time,first70,peak,maxOffsetFromLaunchLine:offset,cleanLandings:landed,score:s.score};
 race.reset();assert.equal(s.s,0);assert.equal(s.events.length,0);
 return result;
}
const cleanLine=straight(120,80);
const baseline=straight(120);
for(const hz of [30,60,144])assert.equal(straight(hz).seconds,baseline.seconds);

const race=createRace(course,'mick'),s=race.state,impacts=[];
let nextPunch=0,readAt=0;
for(let i=0;s.s<1000 && i<15000;i++){
 const gap=s.rival.s-s.s,target=s.rival.speed+Math.min(20,gap*3);
 const punch=s.actionReady.strike && i>nextPunch && s.speed>30 && Math.abs(s.rival.x-s.x)<2.8;
 if(punch)nextPunch=i+77;
 const before=s.speed;
 race.step(1/120,{throttle:gap>0||s.speed<target,brake:gap<0&&s.speed>target,
  steer:Math.max(-.60,Math.min(.60,(s.rival.x-1.6-s.x)*.21)),bash:punch,item:!!s.held&&gap>5,super:s.charge===1&&gap>8});
 for(;readAt<s.events.length;readAt++){const e=s.events[readAt];if(e.actor==='player'&&e.kind==='bash'&&e.hit)impacts.push({station:e.s,entryMPH:before})}
}
assert.ok(s.s>=1000 && impacts.length>=3);
const {used,pickupDrive}=verifyPickupDrive(createRace(course,'chains'),FIXED_STEP);
const secondRival=createRace(course,'gasparilla').state.rival.id;
assert.notEqual(secondRival,'gasparilla');

// A long, level channel isolates throttle, release and impulse from banks,
// course pickups and the street crossing. No alternate physics run here.
const flume = {length:2000,waterType:'FRESH',sections:[{s:0,left:-100,right:100},{s:2000,left:-100,right:100}]};
const H = FIXED_STEP;
const racers = roster.filter(person => person.role === 'racer');
assert.equal(new Set(racers.map(r=>r.id)).size,racers.length);
for(const icon of ['mr-o','lokolou','haji','coach-beard','king-carlos'])assert.ok(racers.some(r=>r.id===icon));
assert.ok(!racers.some(r=>r.id==='moretti'));
function solo(id, layout = flume) {
  const race = isolateRace(createRace(layout,id));
  race.state.rival.s = 1200;
  return race;
}
function runTicks(race, ticks, input) {
  for (let i=0;i<ticks;i++) race.step(H,input);
}
function near(actual, expected, error=1e-8) {
  assert.ok(Math.abs(actual-expected)<=error, `expected ${actual} within ${error} of ${expected}`);
}
function launchSample(id) {
  const race = solo(id), s = race.state;
  assert.equal(s.id,id);
  runTicks(race,120,{throttle:true});
  const firstSecond = s.speed;
  // The rental now tops out below 70 mph. Compare launch times at 60
  // for the entire roster, keeping Mick's original 70 mph timing check.
  while(s.time<12 && s.speed<60) race.step(H,{throttle:true});
  assert.ok(s.speed>=60);
  const first60=s.time;
  while(s.time<12 && s.topSpeed>=70 && s.speed<70) race.step(H,{throttle:true});
  const first70=s.speed>=70?s.time:null;
  runTicks(race,720,{throttle:true});
  near(s.speed,s.topSpeed);
  return { firstSecond, first60, first70, cruise:s.speed };
}
function cannon(id) {
  const race = solo(id), s = race.state;
  s.speed=60; s.held='cafecito';
  let peak=60, previousHeat=1, duration;
  const samples=[];
  for (let tick=0;tick<=480;tick++) {
    race.step(H,{throttle:true,item:tick===0});
    if (!tick) { duration=s.cafeTime; assert.equal(s.cafeHeat,1); }
    assert.ok(s.cafeHeat>=0 && s.cafeHeat<=previousHeat);
    near(s.cafeHeat,s.cafeTime/duration);
    previousHeat=s.cafeHeat;
    peak=Math.max(peak,s.speed);
    if ([59,120,240,330].includes(tick)) {
      samples.push({raceSeconds:s.time,secondsSinceFiring:tick*H,mph:s.speed,heat:s.cafeHeat});
    }
    if (tick*H>=duration) assert.equal(s.cafeTime,0);
  }
  assert.ok(duration>=2 && duration<=3);
  assert.equal(s.speed,s.topSpeed);
  return { duration, peak, samples };
}
function lateralRelease(id) {
  const race=solo(id), s=race.state;
  s.speed=70;
  runTicks(race,48,{throttle:true,steer:0.75});
  const x=s.x;
  runTicks(race,72,{throttle:true});
  return s.x-x;
}
function strikeSlip(id) {
  const race=solo(id), s=race.state;
  runTicks(race,599,{throttle:true});
  Object.assign(s.rival,{speed:s.speed,s:s.s,x:s.x+1.8});
  race.step(H,{throttle:true});
  for(let i=0;i<40&&!s.events.some(e=>e.kind==='bash'&&e.hit);i++)race.step(H,{throttle:true});
  if(id==='coach-beard'){
    assert.ok(s.events.some(e=>e.actor==='player'&&e.kind==='whistle'));
    assert.ok(!s.events.some(e=>e.actor==='rival'&&e.kind==='bash'&&e.hit));
    return null;
  }
  assert.ok(s.events.some(e=>e.actor==='rival'&&e.kind==='bash'&&e.hit),id+' receives the mounted strike');
  const x=s.x;
  runTicks(race,72,{throttle:true});
  return Math.abs(s.x-x);
}

const launch={}, cafe={}, slip={};
for (const {id} of racers) {
  launch[id]=launchSample(id); slip[id]=strikeSlip(id);
  if(id==='king-carlos'){
    const clean=solo(id);clean.state.held='cafecito';clean.step(H,{item:true});
    assert.equal(clean.state.cafeHeat,0);assert.equal(clean.state.actionReady.item,false);
  }else cafe[id]=cannon(id);
}
for (const {id} of racers) {
  if (id!=='couple') {
    assert.ok(launch.couple.firstSecond<launch[id].firstSecond && launch.couple.first60>launch[id].first60);
    if(id!=='coach-beard')assert.ok(slip.couple<slip[id]);
  }
  if (id!=='cafecito' && id!=='king-carlos') {
    assert.ok(cafe.cafecito.peak>cafe[id].peak && cafe.cafecito.samples[0].mph>cafe[id].samples[0].mph);
  }
}
const release=Object.fromEntries(['mick','ipadkid','euro'].map(id=>[id,lateralRelease(id)]));
assert.ok(release.ipadkid>release.mick*1.3 && release.euro<release.mick*0.7);
near(launch.mick.first70,4.641666666666667);
for (const waterType of ['FRESH','SALT']) {
  const base=waterType==='FRESH'?70.2:76.5, layout={...flume,waterType};
  assert.equal(solo('chains',layout).state.topSpeed,base);
  assert.equal(solo('mick',layout).state.topSpeed,base+2.5);
  const rental=solo('springbreaker',layout);
  rental.state.held='cafecito'; rental.state.charge=1;
  for (let i=0;i<1200;i++) {
    rental.step(H,{throttle:true,item:true,super:true});
    assert.ok(rental.state.speed<=base*0.9);
  }
  assert.equal(rental.state.speed,base*0.9);
  assert.ok(rental.state.events.some(e=>e.kind==='super'));
}

function strikeAt(id,action,dx,ds=0,dy=0) {
  const race=isolateRace(createRace(flume,id)), s=race.state;
  // Hold the chosen separation through the wind-up. The range verdict is
  // measured on the collision tick, after both hulls advance.
  for(let i=0;i<60;i++){
    Object.assign(s.rival,{x:s.x+dx,s:s.s+ds,y:s.y+dy,speed:0});
    race.step(H,{[action]:i===0});
  }
  return s.events.find(e=>id==='coach-beard'?e.kind==='ball-release' && e.action===action:e.kind===action);
}
for (const p of racers) {
  for (const [action,label] of [['bash',p.strike],['kick',p.kick]]) {
    if(p.id==='king-carlos'){
      assert.equal(strikeAt(p.id,action,2),undefined);
      continue;
    }
    if(p.id==='coach-beard'){
      const ball=strikeAt(p.id,action,0,9);
      assert.equal(ball?.label,label);
      continue;
    }
    const hit=strikeAt(p.id,action,2);
    assert.ok(hit.hit); assert.equal(hit.label,label);
    for (const [dx,ds,dy] of [[3.25,0,0],[2,2.1,0],[2,0,1.4]]) {
      assert.equal(strikeAt(p.id,action,dx,ds,dy).hit,false);
    }
  }
}
assert.equal(strikeAt('influencer','bash',3.12).hit,true);
assert.equal(strikeAt('cafecito','bash',3.12).hit,false);
assert.equal(strikeAt('cafecito','kick',3.12).hit,true);
function nextStrikeSeconds(id) {
  const race=isolateRace(createRace(flume,id)), s=race.state;
  race.step(H,{bash:true});
  while(!s.events.some(e=>e.kind==='bash'))race.step(H,{});
  assert.ok(s.events.at(-1).hit);
  const contact=s.time;
  do {
    // Keep the target alongside to measure just the swing and hit recovery.
    Object.assign(s.rival,{x:s.x+1.5,s:s.s,speed:0});
    race.step(H,{});
    assert.ok(s.time<2);
  } while (!s.actionReady.strike);
  const delay=s.time-contact;
  race.step(H,{bash:true});
  for(let i=0;i<45;i++){Object.assign(s.rival,{x:s.x+1.5,s:s.s,speed:0});race.step(H,{});}
  assert.equal(s.events.filter(e=>e.kind==='bash'&&e.hit).length,2);
  return delay;
}
const caneRecovery=nextStrikeSeconds('snowbird'), gaffRecovery=nextStrikeSeconds('mick');
near(caneRecovery,1.5,H+1e-9);near(gaffRecovery,1.5,H+1e-9);

const range=isolateRace(createRace(flume,'cafecito')), f=range.state;
f.rival.x=3.1; f.rival.s=0; f.held='cafecito'; f.charge=1;
range.step(H,{});
assert.ok(f.inReach);
assert.deepEqual(f.actionReady,{strike:false,kick:true,item:true,super:true});
range.step(H,{bash:true});
assert.equal(f.events.at(-1).kind,'strike-windup');
assert.equal(f.actionReady.kick,false); // A missed pot swing also needs recovery.
range.step(H,{kick:true,item:true,super:true});
assert.ok(!f.events.some(e=>e.kind==='strike-windup'&&e.action==='kick') && !f.actionReady.item && !f.actionReady.super);

function filmDuel(id) {
  const race=isolateRace(createRace(course,id)), s=race.state;
  while (!s.finished && s.time<100) {
    const rivalWiped=s.events.some(e=>e.kind==='beached'&&e.actor==='rival');
    const playerWiped=s.events.some(e=>e.kind==='beached'&&e.actor==='player');
    // Stage two mounted exchanges at race pace; a 65% hit now separates the
    // racers by a full ski length in a fraction of a second without a rematch.
    if(!rivalWiped||!playerWiped){
      Object.assign(s,{x:0,s:32,speed:40,heading:0});
      Object.assign(s.rival,{x:2,s:32,speed:40,heading:0,y:s.y});
    }
    race.step(H,{throttle:true,bash:!rivalWiped&&s.actionReady.strike});
    if (!s.rings || s.finished) assert.deepEqual(s.actionReady,{strike:false,kick:false,item:false,super:false});
  }
  assert.ok(s.finished);
  const rivalWipes=s.events.filter(e=>e.kind==='beached' && e.actor==='rival').map(e=>e.time);
  const ownWipes=s.events.filter(e=>e.kind==='beached' && e.actor==='player').length;
  const clips=s.events.filter(e=>e.kind==='filmed-wipeout');
  assert.ok(rivalWipes.length && ownWipes);
  assert.deepEqual(clips.map(e=>e.time),id==='influencer'?rivalWipes:[]);
  assert.ok(clips.every(e=>e.actor==='player' && e.targetId===s.rival.id));
  assert.equal(s.filmedWipeouts,clips.length);
  race.reset(); assert.equal(s.filmedWipeouts,0);
  return {rivalWipes:rivalWipes.length,ownWipes,clips:clips.length};
}
const filmed=filmDuel('influencer'); filmDuel('chains');

// Force the stern-contact geometry as well as an approaching rival. Check the
// oriented hull corners against the actual GIS banks on every physics tick.
const circuit=JSON.parse(readFileSync(new URL('../data/authoring/eureka-loop.json',import.meta.url)));
const loopCourse=circuitCourse(course,circuit);
function checkSlowPass(layout,direction,side,touching) {
  const race=isolateRace(createRace(layout,'influencer')), p=race.state, r=p.rival;
  const station=circuit.start.s, bank=raceChannelAt(layout,station);
  p.s=station;
  p.x=side<0?bank.left+1.25:side>0?bank.right-1.25:bank.center;
  r.s=p.s-direction*(touching?3.21:14);
  r.x=p.x+.2*side; // The shorter steering correction at a bank would run ashore.
  r.speed=touching?.8:38;
  r.heading=p.heading=direction>0?0:Math.PI;
  if(touching && side) for(const hull of [p,r]) {
    const bow=raceChannelAt(layout,hull.s+1.6), stern=raceChannelAt(layout,hull.s-1.6);
    hull.x=side<0?Math.max(bow.left,stern.left)+.721:Math.min(bow.right,stern.right)-.721;
  }
  if(r.loop && direction<0) {
    r.loop.index=circuit.gates.findIndex(g=>g.entry && g.ns<0);
    r.loop.next=circuit.gates[r.loop.index];
    r.loop.lastGate=circuit.gates[r.loop.index-1];
  }
  while(direction*(r.s-p.s)<4.5 && p.time<6) {
    const x=r.x,s=r.s;
    race.step(H,{brake:true});
    assert.ok(Math.hypot(r.x-x,r.s-s)<.30,'Unexpected step during overtake');
    assert.equal(sweepHull({x:p.x,s:p.s,yaw:p.heading,width:1.44,length:3.2},r,r),null);
    for(const hull of [p,r]) {
      assert.ok([hull.y,hull.pitch,hull.lean].every(Number.isFinite),'Nonfinite pose in the passing wake');
      assert.equal(hull.surface,'water');
      const sn=Math.sin(hull.heading), cs=Math.cos(hull.heading);
      for(const ahead of [-1.6,1.6]) for(const beam of [-.72,.72]) {
        const cornerX=hull.x+ahead*sn+beam*cs;
        const b=raceChannelAt(layout,hull.s+ahead*cs-beam*sn);
        assert.ok(cornerX>=b.left && cornerX<=b.right,'Hull crossed a bank during overtake');
      }
    }
    if(side && Math.abs(r.s-p.s)<.5) assert.ok((p.x-r.x)*side>1.4,'Pass must use open water');
  }
  assert.ok(direction*(r.s-p.s)>=4.5 && Math.abs(p.s-station)<1,'Rival must clear the braked ski');
  if(r.loop) {
    const gate=r.loop.next;
    while(r.loop.next===gate && p.time<10) race.step(H,{brake:true});
    assert.notEqual(r.loop.next,gate,'Rival must rejoin and cross the next directed gate');
  }
}
for(const layout of [course,{...course,mode:undefined},loopCourse]) {
  for(const direction of layout===loopCourse?[1,-1]:[1])
    for(const side of [-1,0,1]) for(const touching of [false,true])
      checkSlowPass(layout,direction,side,touching);
}

function charterRun() {
  const race=createRace(course,'charter'), s=race.state;
  while (!s.finished && s.time<100) {
    const cue=s.shortcutHint;
    if (cue) {
      const water=raceChannelAt(course,cue.landingS);
      assert.ok(cue.distance>0 && cue.distance<=100 && water && cue.landingX>water.left && cue.landingX<water.right);
      near(cue.s-s.s,cue.distance);
    }
    race.step(H,{throttle:true,steer:cue?Math.max(-.5,Math.min(.5,(cue.x-s.x)*.12)):0});
  }
  assert.ok(s.finished && !s.shortcutHint);
  const cues=s.events.filter(e=>e.kind==='shortcut-hint');
  const landings=s.events.filter(e=>e.kind==='landing' && e.actor==='player' && e.clean);
  assert.deepEqual(cues.map(e=>e.objectId),s.objects.filter(o=>o.kind==='ramp').map(o=>o.id));
  assert.deepEqual(cues.map(e=>e.objectId),landings.map(e=>e.objectId));
  for (const cue of cues) {
    const deck=s.objects.find(o=>o.id===cue.objectId && o.kind==='ramp');
    assert.equal(cue.entryX,deck.x); near(deck.s-cue.s,cue.distance);
  }
  return cues.map(e=>({ramp:e.objectId,leadMetres:e.distance}));
}
const rampCues=charterRun();
const dryLanding={id:'off-course',kind:'ramp',s:18,x:0,length:10,width:4,height:2,landingWidth:8,landingStart:70,landingEnd:90};
const dryRace=createRace({...flume,crossing:{gapS:[65,95]},raceDressing:{objects:[dryLanding]}},'charter');
dryRace.step(H,{throttle:true}); assert.equal(dryRace.state.shortcutHint,null);
const realtor=createRace(course,'realtor'), tandem=createRace(course,'couple');
runTicks(realtor,480,{throttle:true}); runTicks(tandem,400,{throttle:true});
const pitch=realtor.state.events.find(e=>e.kind==='dialogue');
assert.ok(pitch.time>0 && pitch.s>0 && pitch.target==='rival' && /lot/i.test(pitch.text));
assert.ok(tandem.state.tauntTime>0 && tandem.state.events.some(e=>e.emote==='twerk'));

function euroRun(variant,hz) {
  const race=createRace(course,'euro',{variant}), s=race.state;
  for (const input of [{throttle:true},{throttle:true,steer:.7,carve:true},{throttle:true},{throttle:true,item:true}]) {
    for (let i=0;i<hz;i++) race.step(1/hz,input);
  }
  assert.equal(s.id,'euro'); assert.equal(s.variant,variant); assert.equal(s.modelId,'euro-'+variant);
  const {variant:_,modelId:__,...physics}=s;
  return physics;
}
const hans=euroRun('hans',120);
for (const hz of [30,60,144]) assert.deepEqual(euroRun('greta',hz),hans);
assert.equal(createRace(flume,'moretti').state.id,'mick');
assert.equal(createRace(flume,'unknown').state.id,'mick');
assert.equal(createRace(flume,'euro-greta').state.modelId,'euro-greta');
console.log(JSON.stringify({course:course.source.objectId,idle,straight:baseline,unstruckLine:cleanLine,duelFirstKilometre:impacts,pickupsUsed:used,pickupDrive,
  gasparillaRival:secondRival,rosterSlots:racers.length,launch:{mick:launch.mick,couple:launch.couple,rental:launch.springbreaker},
  cafe:{regular:cafe.chains,brewer:cafe.cafecito},releaseMetres:release,struckMetres:{mick:slip.mick,couple:slip.couple},
  strikeRecoverySeconds:{cane:caneRecovery,gaff:gaffRecovery},filmed,rampCues,firstListingMetres:pitch.s},null,2));
