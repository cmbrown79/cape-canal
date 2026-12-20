// Run here, or pass an extracted 161041e tree to measure the original game.
import {isolateRace} from './race-fixture.mjs';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=process.argv[2],baseline=!!root;
const base=root?pathToFileURL(resolve(root)+'/'):new URL('../',import.meta.url);
const {createRace,FIXED_STEP:H}=await import(new URL('app/race.js',base));
const {roster}=await import(new URL('app/roster.js',base));
const {impactPlayback}=await import(new URL('app/impact-playback.js',base));
const {signatureContactAge}=await import(new URL('app/signature.js',base));
const {existsSync,readFileSync}=await import('node:fs');
const course={length:3000,waterType:'SALT',sections:[{s:0,left:-100,right:100},{s:3000,left:-100,right:100}]};
const newRace=id=>isolateRace(createRace(course,id));
const landed=e=>['bash','kick','ram','stink-hit'].includes(e.kind)&&(e.hit||e.kind==='stink-hit');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} expected ${b}`);
const round=n=>+n.toFixed(5);
function formation(s,dx=2,ds=0){
  Object.assign(s,{x:0,s:100,speed:60,heading:0});
  Object.assign(s.rival,{x:dx,s:100+ds,y:s.y,speed:60,heading:0});
}
function attack(id,kind,dx,diverge=false){
  const race=newRace(id),s=race.state;
  for(let i=0;i<64;i++){
    formation(s,diverge&&i>8?9:dx);
    const prior=s.events.length;
    race.step(H,{throttle:true,[kind]:i===0});
    const emitted=s.events.slice(prior);
    if(id==='king-carlos'){
      assert(!emitted.some(e=>e.actor==='player' && (e.kind===kind || e.kind==='ball-release')));
      continue;
    }
    if(id==='coach-beard'){
      const ball=emitted.find(e=>e.kind==='ball-release' && e.actor==='player');
      if(!ball)continue;
      assert.equal(ball.action,kind);
      assert(s.balls.some(b=>b.id===ball.objectId));
      return {id,kind,release:ball.time,objectId:ball.objectId};
    }
    const e=emitted.find(e=>e.kind===kind);
    if(!e)continue;
    if(baseline)return {id,kind,hit:e.hit,t:e.time,attackerTickMPH:s.speed,victimTickMPH:s.rival.speed};
    assert.equal(e.hit,Math.abs(dx)<2.3&&!diverge);
    if(e.hit){
      near(e.actorExitMPH,e.actorEntryMPH*.92);near(e.targetExitMPH,e.targetEntryMPH*.35);
      near(s.speed,e.actorExitMPH);near(s.rival.speed,e.targetExitMPH);
      near(s.rival.wobbleUntil-e.time,1);near(s.rival.strikeImmuneUntil-e.time,1.5);
      assert.equal(e.actorId,s.id);assert.equal(e.modelId,s.modelId);
      const slot=roster.find(p=>p.id===s.id);
      assert.equal(e.signature,slot.variants?.find(v=>v.id===s.variant)?.strike??slot.strike);
    }else assert.equal(s.rival.rings,3);
    return {id,kind,hit:e.hit,side:e.side,time:e.time,signature:e.signature,actor:e.actor,
      attackerTickMPH:round(s.speed),victimTickMPH:round(s.rival.speed),actorEntryMPH:e.actorEntryMPH,targetEntryMPH:e.targetEntryMPH};
  }
  if(id==='king-carlos')return {id,kind,clean:true};
  assert.fail('Missing '+kind+' for '+id);
}
function pressure(actor){
  const race=newRace('mick'),s=race.state;
  if(actor==='rival'){
    s.rival.s=1500;
    race.step(4.96,{throttle:true});
  }
  for(let i=0;i<385;i++){
    formation(s);
    race.step(H,{throttle:true,bash:actor==='player'&&i%2===0});
  }
  const blows=s.events.filter(e=>e.actor===actor&&['bash','kick','ram'].includes(e.kind));
  if(!baseline){
    const hits=blows.filter(landed);assert(hits.length>=2);
    for(let i=1;i<hits.length;i++)assert(hits[i].time-hits[i-1].time>=1.5-1e-9);
    assert(blows.some(e=>e.hit===false&&e.reason==='immune'));
    if(actor==='rival')assert(hits.some(e=>e.kind==='kick')&&hits.some(e=>e.kind==='bash'));
  }
  return blows.map(({kind,hit,reason,time})=>({kind,hit,reason,time:round(time)}));
}
function stink(actor){
  const race=newRace('mick'),s=race.state;
  const victim=actor==='player'?s.rival:s;
  victim.doubloons=6;
  formation(s,15);
  const cloud=()=>s.objects.push({kind:'stink',deployed:true,active:true,width:2,length:3,
    id:'fixture-'+s.time,owner:actor,x:victim.x,s:victim.s,expires:s.time+.7});
  cloud();race.step(H,{throttle:true});
  const e=s.events.find(e=>e.kind==='stink-hit');
  const results={actor,first:e?.time,victimTickMPH:round(victim.speed),target:e?.target};
  if(!baseline){
    assert.equal(e?.actor,actor);assert.equal(e.target,actor==='player'?'rival':'player');
    near(e.targetExitMPH,.35*e.targetEntryMPH);near(victim.wobbleUntil-e.time,1.5);
    near(victim.strikeImmuneUntil-e.time,1.5);near(e.actorEntryMPH,e.actorExitMPH);
    assert.equal(victim.doubloons,3);
  }
  if(!e)return results;
  cloud();race.step(H,{throttle:true});
  results.repeatHits=s.events.filter(e=>e.kind==='stink-hit').length;
  if(!baseline){
    assert.equal(results.repeatHits,1);assert.equal(victim.doubloons,3);
    for(let i=2;i<180;i++){
      if(i===179)cloud();
      race.step(H,{throttle:true});
    }
    assert.equal(s.events.filter(e=>e.kind==='stink-hit').length,1);
    cloud();race.step(H,{throttle:true});
    const hits=s.events.filter(e=>e.kind==='stink-hit');
    assert.equal(hits.length,2);near(hits[1].time-hits[0].time,1.5);
  }
  return results;
}
// Resolve a real held item through each racer's normal input / AI decision.
// Then pressure the same target with a signature while the cloud guard is live.
function itemThenStrike(owner){
  const race=newRace('mick'),s=race.state,ai=owner==='rival';
  if(ai){s.rival.s=1200;race.step(4.96,{throttle:true});}
  formation(s,0,ai?5.5:-5.5);
  const attacker=ai?s.rival:s,target=ai?s:s.rival;
  attacker.held='stink';attacker.heldAt=s.time-2;
  target.doubloons=6;
  race.step(H,{throttle:true,item:!ai});
  assert(s.events.some(e=>e.kind==='item'&&e.actor===owner&&e.item==='stink'));
  const first=s.events.find(e=>e.kind==='stink-hit');
  assert.equal(first?.actor,owner);assert.equal(target.rings,2);
  for(let tick=0;tick<150;tick++){
    formation(s);
    race.step(H,{throttle:true,bash:!ai&&tick%2===0});
  }
  const blocked=s.events.filter(e=>e.actor===owner&&e.reason==='immune');
  assert(blocked.length>0);assert.equal(target.rings,2);assert.equal(target.doubloons,3);
  return {owner,cloud:first.objectId,hitTime:first.time,blockedSignatures:blocked.map(e=>e.kind),rings:target.rings,purse:target.doubloons};
}
function strikeThenItem(owner){
  const race=newRace('mick'),s=race.state,ai=owner==='rival';
  if(ai){s.rival.s=1200;race.step(4.96,{throttle:true});}
  let first;
  for(let tick=0;tick<70&&!first;tick++){
    formation(s);
    race.step(H,{throttle:true,bash:!ai&&tick===0});
    first=s.events.find(e=>e.actor===owner&&e.kind==='bash'&&e.hit);
  }
  assert(first);
  formation(s,0,ai?5.5:-5.5);
  const attacker=ai?s.rival:s,target=ai?s:s.rival;
  attacker.held='stink';attacker.heldAt=s.time-2;
  const purse=target.doubloons,rings=target.rings,until=target.strikeImmuneUntil;
  race.step(H,{throttle:true,item:!ai});
  const cloud=s.objects.find(o=>o.deployed);
  assert(cloud&&!cloud.active);assert(!s.events.some(e=>e.kind==='stink-hit'));
  assert.equal(target.doubloons,purse);assert.equal(target.rings,rings);assert.equal(target.strikeImmuneUntil,until);
  return {owner,signature:first.signature,cloud:cloud.id,immuneUntil:until};
}
function yawTrace(stink){
  const race=newRace('mick'),s=race.state;
  s.rival.s=1200;race.step(4.96,{throttle:true});
  for(let tick=0;tick<70&&!s.events.some(e=>e.target==='player'&&e.hit);tick++){
    formation(s,stink?0:2,stink?5.5:0);
    if(stink){s.rival.held='stink';s.rival.heldAt=0;}
    race.step(H,{throttle:true});
  }
  const hit=s.events.find(e=>e.target==='player'&&e.hit);assert(hit);
  const duration=stink?1.5:1;
  let min=0,max=0,lastDeflected=0;
  for(let tick=1;tick<=duration/H+2;tick++){
    // Leave the struck boat under its normal controller throughout recovery.
    s.rival.s=s.s+60;
    race.step(H,{throttle:true});
    min=Math.min(min,s.heading);max=Math.max(max,s.heading);
    if(Math.abs(s.heading)>1e-8)lastDeflected=s.time-hit.time;
  }
  assert(min<-.1 && max>.1);near(lastDeflected,duration-H);
  return {kind:hit.kind,seconds:duration,lastDeflected:round(lastDeflected),endHeading:s.heading,
    minDegrees:round(min*180/Math.PI),maxDegrees:round(max*180/Math.PI)};
}
function rub(x,ds,speed,attempt=false){
  const race=newRace('mick'),s=race.state;
  formation(s,x,ds);s.speed=s.rival.speed=speed;
  race.step(H,{throttle:true,bash:attempt});
  const at=s.time,events=s.events.filter(e=>e.kind==='shoulder-boost');
  const duration=[s,s.rival].map(r=>round(Math.max(0,(r.shoulderBoostUntil||0)-at)));
  for(let i=0;i<35;i++){
    s.rival.s=s.s+ds;
    // Keep the parallel hulls rubbing throughout the boost; release takes a new separation.
    s.rival.x=s.x+x;
    race.step(H,{throttle:true});
  }
  const result={x,ds,speed,attempt,duration,awards:s.events.filter(e=>e.kind==='shoulder-boost').length,
    playerMPH:round(s.speed),rivalMPH:round(s.rival.speed)};
  if(!baseline){const eligible=Math.abs(x)<1.44&&ds===0&&speed>=30&&!attempt;
    assert.equal(events.length,+eligible);assert.deepEqual(duration,eligible?[.3,.3]:[0,0]);assert.equal(result.awards,+eligible);}
  return result;
}
function steerIntoShoulder(side){
  const race=newRace('mick'),s=race.state;
  formation(s,side*2.1);
  for(let tick=0;tick<60;tick++){
    race.step(H,{throttle:true,steer:side});
    const event=s.events.find(e=>e.kind==='shoulder-boost');
    if(event){
      assert.equal(s.rings,3);assert.equal(s.rival.rings,3);
      return {side,time:event.time,initialGapM:2.1,awards:s.events.filter(e=>e.kind==='shoulder-boost').length};
    }
  }
  assert(baseline);
  return {side,initialGapM:2.1,awards:0};
}
const hitstop=[];
for(const hz of [8,30,60,120,144])for(const kind of ['bash','kick']){
  const playback=impactPlayback(),ms=1000;playback.contact({kind,side:1},ms,false);
  let frames=1;
  while(playback.holding(ms+frames*1000/hz,false))frames++;
  if(!baseline)assert(frames>=2&&frames<=3);
  hitstop.push({kind,hz,frames,holdMs:playback.latest.holdMs});
}
const signatures=[];
for(const p of roster.filter(p=>p.role==='racer')){
  for(const id of p.variants?.map(v=>v.modelId)??[p.id]){
    for(const kind of ['bash','kick'])signatures.push(attack(id,kind,2));
  }
}
const shoulders=[rub(1.40,0,60),rub(1.7,0,60),rub(1.40,0,18),rub(0,3.13,60),rub(1.40,0,60,true)];
if(!baseline)assert(shoulders[0].playerMPH>shoulders[1].playerMPH+1&&shoulders[0].rivalMPH>shoulders[1].rivalMPH+1);
const film=new URL('../cook/captures/r15/impact-ride.json',import.meta.url);
const prior=existsSync(film)?JSON.parse(readFileSync(film))[0]:null;
console.log(JSON.stringify({version:baseline?'161041e':'Ride 3 v2',step:H,
  previousRendered:prior?{windupFrames:prior.windup.frames,frames:prior.contacts.map(e=>e.identicalFrames)}:null,
  unchangedCafecitoPotSeconds:signatureContactAge('cafecito','bash'),hitstop,signatures,
  misses:[attack('mick','bash',5),attack('cafecito','kick',-2,true)],
  pressure:{player:pressure('player'),rival:pressure('rival')},
  neutralSteerYaw:baseline?null:[yawTrace(false),yawTrace(true)],
  crossClass:baseline?null:['player','rival'].map(owner=>({itemThenStrike:itemThenStrike(owner),strikeThenItem:strikeThenItem(owner)})),stink:[stink('player'),stink('rival')],steeredContact:[steerIntoShoulder(-1),steerIntoShoulder(1)],shoulders},null,2));
