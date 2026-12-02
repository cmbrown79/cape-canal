// Pass an isolated checkout path to measure the same replay on the baseline.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const baseline=process.argv[2];
const root=baseline?pathToFileURL(resolve(baseline)+'/'):new URL('../',import.meta.url);
const data=async name=>(await import(new URL('data/'+name+'.json',root),{with:{type:'json'}})).default;
const {createRace,FIXED_STEP:h,raceChannelAt}=await import(new URL('app/race.js',root));
const eureka=await data('eureka'),mast=await data('commercial-mast');
const pose=p=>({x:p.x,s:p.s,y:p.y,heading:p.heading,speed:p.speed});

function roadRun(empty) {
  const race=createRace(eureka,'cafecito'),p=race.state;
  Object.assign(p,{s:535,x:0,speed:78,charge:.8,held:'cafecito'});
  Object.assign(p.rival,{s:529,x:11,speed:75});
  let cursor=0,hit=null,release=null,maxTravel=0,debited;
  for(let i=0;i<120*22;i++){
    const braking=p.s>576 && p.s<617 && !release && p.speed>22;
    // Empty-wallet fixture at the incident itself. The approach normally
    // collects items and charge, which would make a grid seed insufficient.
    if(empty && p.airborne && !hit){p.held=null;p.charge=0;}
    const before={...pose(p),held:p.held,charge:p.charge,purse:p.doubloons};
    race.step(h,{throttle:!braking,brake:braking});
    if(hit&&!release)maxTravel=Math.max(maxTravel,Math.hypot(p.s-before.s,p.x-before.x,p.y-before.y));
    for(const e of p.events.slice(cursor).filter(e=>e.actor==='player')){
      if(e.obstacle==='crossing' && e.kind==='head-on')hit=e;
      if(e.kind==='official-citation')debited={before,after:{held:p.held,charge:p.charge,purse:p.doubloons}};
      if(e.obstacle==='crossing' && e.kind==='recovery')release={...e,...pose(p)};
    }
    cursor=p.events.length;
    if(release && p.s>650)break;
  }
  const citations=p.events.filter(e=>e.kind==='official-citation' && e.actor==='player');
  return {hit,release,elapsed:release&&release.time-hit.time,maxTravel,clearedOnRetry:p.s>650,citations,debited};
}

function poolRun() {
  const race=createRace(mast,'cafecito'),p=race.state,deck=p.objects.find(o=>o.kind==='ramp');
  let minX=p.x,release=null,lastWet=null,maxTowTravel=0;
  for(let i=0;i<120*12 && !p.finished;i++){
    const old=pose(p),wasTowed=!!p.extraction;
    const steer=p.s>=deck.s-3?-1:0;
    race.step(h,{throttle:true,steer,item:p.s>=deck.s+4 && p.held==='cafecito'});
    if(p.surface==='ramp'&&!lastWet) lastWet=old;
    if(wasTowed)maxTowTravel=Math.max(maxTowTravel,Math.hypot(old.s-p.s,old.x-p.x,old.y-p.y));
    minX=Math.min(minX,p.x);
    if(wasTowed&&!p.extraction){release=pose(p);break;}
  }
  const events=p.events.filter(e=>e.actor==='player' && ['launch','official-citation','recovery'].includes(e.kind));
  return {start:'Mast grid',useAtS:deck.s+4,leftAtS:deck.s-3,minX,lastWet,maxTowTravel,events,release};
}
function bankRun(course,side) {
  const race=createRace(course,'mick'),p=race.state,station=course===mast?31:310,bank=raceChannelAt(course,station);
  Object.assign(p,{s:station,x:side<0?bank.left+6:bank.right-3,speed:72});
  let impact,entry,onExit;
  for(let i=0;i<150;i++){
    const speed=p.speed;
    race.step(h,{throttle:true,steer:side});
    if(!impact){impact=p.events.find(e=>e.obstacle==='bank');if(impact){entry=speed;onExit=p.speed;break;}}
  }
  return {side,impact,entryMPH:entry,exitMPH:onExit,rings:p.rings,
    citations:p.events.filter(e=>e.kind==='official-citation').length};
}
function otherRoadApproach(actor) {
  const reverse=actor==='player',race=createRace(eureka,'mick',reverse?{start:'crossing'}:{}),p=race.state;
  if(!reverse)Object.assign(p.rival,{s:594,x:0,speed:7,held:'citrus',heldAt:60});
  for(let i=0;i<120*10;i++){
    race.step(h,reverse?{reverse:true,brake:true}:{});
    const release=p.events.at(-1);
    if(release?.kind==='recovery' && release.site==='road' && release.actor===actor)return release;
  }
  throw new Error('Missing '+actor+' road recovery');
}
const road=roadRun(false),broke=roadRun(true),pool=poolRun();
const banks=[bankRun(eureka,-1),bankRun(eureka,1),bankRun(mast,-1),bankRun(mast,1)];
if(!baseline) {
  for(const run of [road,broke]){
    assert.equal(run.citations.length,1);
    const [c]=run.citations;
    assert.ok(run.release && run.elapsed<=2.5 && run.release.speed>0 && run.clearedOnRetry);
    assert.equal(run.release.s,c.safeS);
    assert.ok(run.maxTravel<.66);
    assert.ok(Math.abs(run.release.heading)<.1);
    assert.equal(run.debited.after.held,null);
    assert.equal(run.debited.before.purse,run.debited.after.purse);
    assert.ok(Math.abs(run.debited.before.charge-run.debited.after.charge-c.superTaken)<1e-9);
  }
  assert.equal(road.citations[0].superTaken,.30);
  assert.ok(road.citations[0].item);
  assert.equal(broke.citations[0].tab,1);
  assert.equal(broke.citations[0].item,null);
  const c=pool.events.find(e=>e.kind==='official-citation');
  assert.equal(c?.objectId,'mast-pool-2');
  const [cx,z,width,length]=mast.commercial.layout.pools[1];
  assert.ok(Math.abs(c.x-cx)<=width/2 && Math.abs(c.s+z)<=length/2,'Must actually hit the water in this pool');
  assert.equal(c.site,'pool');assert.ok(c.superTaken>0 || c.tab===1 || c.item);
  assert.equal(pool.release.s,pool.lastWet.s);assert.equal(pool.release.x,pool.lastWet.x);
  assert.ok(pool.release.speed>0 && pool.events.at(-1).elapsed<=2.5 && pool.maxTowTravel<.66);
  for(const b of banks){assert.ok(b.impact && b.exitMPH>0);assert.equal(b.rings,3);assert.equal(b.citations,0);}
}
const otherApproaches=baseline?undefined:[otherRoadApproach('player'),otherRoadApproach('rival')];
if(otherApproaches) for(const r of otherApproaches)assert.ok(r.speed>0 && r.elapsed<=2.5);
console.log(JSON.stringify({fixedStep:h,road,broke,pool,banks,otherApproaches},null,2));
