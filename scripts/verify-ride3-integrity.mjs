// Focused Ride 3 combinations on the shipped Eureka layouts.
// Run with node, or import the same probes on the local ride origin in Chrome.
import {isolateRace} from './race-fixture.mjs';
import course from '../data/eureka.json' with {type:'json'};
import circuit from '../data/authoring/eureka-loop.json' with {type:'json'};
import {createRace, FIXED_STEP as H, raceChannelAt} from '../app/race.js';
import {approachHalfWidth, crossingStructure} from '../app/crossing-collision.js';
import {circuitCourse} from '../app/loop.js';
import {permanentWaterSolids} from '../app/wet-structures.js';
import {createRaceInput} from '../app/ride-controls.js';
import {hull, polygon, separation} from './hull-clearance.mjs';

const gate=course.raceDressing.objects.find(o=>o.required);
const road=crossingStructure(course);
const wedge=polygon({...gate,s:gate.s+gate.length/2});
const guideLines=[-1,1].map(side=>{
  const dx=side*(gate.width/2-gate.guide.halfWidth), ds=gate.s-gate.guide.startS;
  return polygon({x:gate.x+side*gate.guide.halfWidth+dx/2,s:gate.guide.startS+ds/2,
    width:.33,length:Math.hypot(dx,ds),yaw:Math.atan2(dx,ds)});
});
const circuitLayout=circuitCourse(course,circuit);
const fixtures=[...course.residentialSolids,...permanentWaterSolids(course),...circuitLayout.circuitSolids]
  .map(o=>({...o,outline:polygon(o)}));
const tolerance=1e-7;
const gas={throttle:true};
function requireCase(ok,message) { if(!ok)throw Error(message); }

function stage(layout,s,x,rivalS=s-45,rivalX=0) {
  const race=isolateRace(createRace(layout,'cafecito')),p=race.state;
  Object.assign(p,{s,x,speed:78,doubloons:10,held:'doble'});
  Object.assign(p.rival,{s:rivalS,x:rivalX,speed:76,doubloons:10,held:'doble',heldAt:-2});
  return race;
}

function observe(row,p,layout) {
  for(const [actor,r] of [['player',p],['rival',p.rival]]) {
    const pts=hull(r);
    const measure=(key,gap)=>{
      if(Number.isFinite(gap) && (!row.min[key] || gap<row.min[key].m))
        row.min[key]={m:gap,actor,s:r.s,x:r.x,t:p.time,mph:r.speed};
    };
    row.peak[actor]=Math.max(row.peak[actor],r.speed);
    for(const [x,s] of pts) {
      const bank=raceChannelAt(layout,s);
      if(bank && !r.airborne)measure('bank',Math.min(x-bank.left,bank.right-x));
      if(layout===course && !r.airborne && s>=gate.guide.startS && s<=gate.s) {
        measure('funnel',approachHalfWidth(gate,s)-Math.abs(x-gate.x));
      }
    }
    if(layout===course && !r.airborne && r.s>gate.guide.startS-2 && r.s<gate.s+2)
      for(const line of guideLines)measure('float',separation(pts,line));
    if(row.name.startsWith('wedge flank') && actor==='player' && r.surface==='water' && r.s>gate.s+1.8)
      measure('wedge',separation(pts,wedge));
    for(const o of fixtures) {
      if(Math.abs(o.s-r.s)>o.length/2+o.width/2+2 ||
        (!layout.circuit && o.kind==='turn-mark') ||
        (r.airborne && r.y-.25>(o.topY??(o.kind==='lift'?3.45:1.23))))continue;
      measure('fixture',separation(pts,o.outline));
    }
    const top=road.hullTop(r);
    if(Number.isFinite(top))measure('road',r.y-top);
    if(!raceChannelAt(layout,r.s) && !r.airborne && r.surface!=='tow')row.dryTicks++;
    if(p.wobbleUntil>p.time || p.rival.wobbleUntil>p.time)row.stunTicks+=Number(actor==='player');
  }
  if(Math.abs(p.y-p.rival.y)<=.76 && Math.abs(p.s-p.rival.s)<8)
    measurePair(row,p);
}

function measurePair(row,p) {
  const gap=separation(hull(p),hull(p.rival));
  if(!row.min.craft || gap<row.min.craft.m)row.min.craft={m:gap,s:p.s,x:p.x,t:p.time};
}

function run(name,race,layout,ticks,controls) {
  const p=race.state,row={name,min:{},peak:{player:0,rival:0},dryTicks:0,airCrossings:0,stunTicks:0,contacts:[]};
  observe(row,p,layout);
  for(const [key,v] of Object.entries(row.min))
    requireCase(v.m>=-tolerance,name+' invalid start at '+key);
  for(let i=0;i<ticks;i++) {
    const previous=p.events.length;
    const entry={player:p.speed,rival:p.rival.speed};
    const poses=[p,p.rival].map(r=>({x:r.x,s:r.s,y:r.y,pitch:r.pitch,heading:r.heading}));
    race.step(H,{...gas,item:i===0,...controls(p,i)});
    for(const [j,r] of [p,p.rival].entries()) {
      const last=poses[j],far=course.crossing.gapS[1];
      if(last.s<far && r.s>=far && r.airborne)row.airCrossings++;
      if(r.s<course.crossing.gapS[0]-3 || r.s>far+5)continue;
      // Thin pipe faces can lie between fixed-tick poses. Sample the swept
      // interval at eighth-ticks using the same road surface as verify-crossing.
      for(let k=1;k<8;k++) {
        const at={};
        for(const key of Object.keys(last))at[key]=last[key]+(r[key]-last[key])*k/8;
        const m=at.y-road.hullTop(at);
        if(Number.isFinite(m) && (!row.min.roadSweep || m<row.min.roadSweep.m))
          row.min.roadSweep={m,actor:j?'rival':'player',s:at.s,t:p.time-H+k*H/8};
      }
    }
    observe(row,p,layout);
    for(const e of p.events.slice(previous)) {
      if(e.obstacle || ['carve-hop','launch','landing','shoulder-boost','slingshot','stink-hit'].includes(e.kind))
        row.contacts.push({kind:e.kind,actor:e.actor,id:e.objectId??e.obstacle,s:e.s,x:e.x,t:e.time,entry:entry[e.actor],target:e.target,victimEntry:e.targetEntryMPH});
    }
  }
  row.end={playerS:p.s,rivalS:p.rival.s};
  return row;
}

export function matrix() {
  const rows=[];
  for(const side of [-1,1]) {
    // Charge the real doble on a straight run-up. Start turning as it peaks.
    const bank=run('bank pivot '+side,stage(course,315,side*13),course,145,(p,i)=>({
      steer:i<48?0:side,carve:i>=48,brake:i>=64 && i<87}));
    rows.push(bank);
    const dock=course.residentialSolids.find(o=>o.kind==='dock' && Math.sign(o.x)===side && o.s>100);
    const lift=course.residentialSolids.find(o=>o.fixtureId===dock.fixtureId && o.kind==='lift');
    const start=dock.s-dock.length/2-25;
    for(const target of [dock,lift]) {
      // Doble peaks earlier at R199 cruise. Meet the same >=123 mph
      // impact threshold before the burst tails off, on the same solid.
      const race=stage(course,start+5,target.x,start,target.x-side*1.9);
      rows.push(run(target.kind+' loaded bow '+side,race,course,180,(p,i)=>({
        steer:i<52?0:i<78?side:-side,carve:i>=52 && i<90,brake:i>=63 && i<72})));
    }
    // A faster player's overtaking line converges with the AI on the water side of the lift.
    const race=stage(course,start,lift.x-side*3,start+4,lift.x-side*.45);
    rows.push(run('lift shoulder '+side,race,course,190,(p,i)=>({
      steer:i<49?0:i<78?side:-side,carve:i>=49 && i<83})));
    // Give each AI a legal, already deployed cloud in its approach lane. The live hit
    // applies damage, purse spill, yaw and immunity before the hull reaches the berth.
    for(const victim of ['player','rival']) {
      const race=stage(course,start,lift.x,start,lift.x-side*4);
      const r=victim==='player'?race.state:race.state.rival;
      if(victim==='rival'){race.state.x=lift.x-side*4;r.x=lift.x;}
      const cloudS=lift.s-lift.length/2-7;
      race.state.objects.push({id:'audit-cloud',kind:'stink',active:true,deployed:true,owner:victim==='player'?'rival':'player',
        x:r.x,s:cloudS,width:3.8,length:3,expires:2});
      rows.push(run('stunned '+victim+' '+side,race,course,185,(p,i)=>({
        steer:i>=49 && i<85?side:0,carve:i>=49 && i<85})));
    }
    // The inner ski turns into the other boat while the guide narrows.
    const edge=approachHalfWidth(gate,554)-1.28;
    const squeeze=stage(course,554,side*(edge-1.5),555,side*edge);
    squeeze.state.speed=100;
    squeeze.state.rival.speed=90;
    rows.push(run('funnel squeeze '+side,squeeze,course,180,(p,i)=>({
      steer:side,carve:i>3})));
    const outside=stage(course,gate.s+2,side*(gate.width/2+1.45),gate.s-20,0);
    outside.state.speed=123;
    rows.push(run('wedge flank '+side,outside,course,190,()=>({steer:-side,carve:true})));
    for(const mode of ['funnel carve','lip straight','lip pivot']) {
      const funnel=mode==='funnel carve';
      const race=stage(course,funnel?530:gate.s-29,side*(funnel?13:9.7),
        funnel?514:gate.s-32,side*(funnel?12:7));
      // Unwind on the approach. Holding to 593 now leaves the side
      // of the ramp at s=603, below the lip and into the road.
      rows.push(run(mode+' '+side,race,course,470,(p,i)=>({
        steer:funnel && p.s>553 && p.s<575?side:mode==='lip pivot' && p.s>gate.s-4 && p.s<gate.s+4?-side:0,
        carve:funnel && p.s>553 && p.s<575 || mode==='lip pivot' && p.s>gate.s-4 && p.s<gate.s+4,
        brake:mode==='lip pivot' && p.s>gate.s-2 && p.s<gate.s+2})));
    }
  }
  const loop=isolateRace(createRace(circuitLayout,'cafecito')),p=loop.state;
  Object.assign(p,{x:9.7,s:1100,heading:0,speed:72,doubloons:10,held:'doble'});
  Object.assign(p.rival,{x:8,s:1118,heading:0,speed:77,doubloons:10});
  let cut=false,released=false;
  rows.push(run('circuit draft exit',loop,circuitLayout,320,p=>{
    cut ||= p.slipstream.slingReady;
    released ||= p.slipstream.slingTime>0;
    return {steer:cut?1:0,carve:cut,item:released};
  }));
  return rows;
}

export function splitFrame() {
  // Last 350 ms straddle the 180 ms dual-action hold while approaching the left lift.
  // Give identical input timestamps to both render cadences, including the fractional tick.
  const lift=course.residentialSolids.find(o=>o.kind==='lift');
  function drive(single) {
    const race=stage(course,lift.s-37,lift.x+2.6),p=race.state;
    race.step(.45,{throttle:true,item:true});
    const input=createRaceInput();
    for(const [id,act] of [['w','throttle'],['a','left'],['space','dual']])
      input.press(id,'KEYS',act,1,0);
    if(single)input.stepRace(race,0,350);
    else for(let i=0;i<42;i++) {
      input.stepRace(race,i*1000/120,(i+1)*1000/120);
      const gap=separation(hull(p),polygon(lift));
      requireCase(gap>=-tolerance,'split replay crossed lift on tick '+i);
    }
    return p;
  }
  const p=drive(true),reference=drive(false);
  requireCase(JSON.stringify(p)===JSON.stringify(reference),'split frame diverged from 42 ticks');
  const contacts=p.events.filter(e=>e.actor==='player' && (e.kind==='carve-hop'||e.objectId===lift.id));
  requireCase(contacts.some(e=>e.kind==='carve-hop') && contacts.some(e=>e.objectId===lift.id),'long frame missed hop or lift');
  return {longFrameMs:350,fixedSteps:42,sameFullState:true,contacts,station:p.s,x:p.x,speed:p.speed};
}

// Run in an isolated, freshly opened ride.html after the ordinary countdown.
export async function liveLongFrame() {
  const frame=()=>new Promise(requestAnimationFrame);
  const canvas=document.querySelector('#water');
  const key=(code,down)=>canvas.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',
    {code,bubbles:true,cancelable:true}));
  const start=performance.now();
  async function until(condition) {
    while(!condition(rideTelemetry())){
      requireCase(performance.now()-start<25000,'browser approach timed out');
      await frame();
    }
  }
  await until(s=>s.phase==='racing');
  requireCase(!rideTelemetry().paused && rideTelemetry().s<65,'live check needs the normal grid');
  try {
    key('KeyW',true);
    await until(s=>s.s>=70);
    key('KeyA',true);
    await until(s=>s.x<=-12);
    key('Space',true);
    const before=rideTelemetry(),begin=performance.now();
    while(performance.now()-begin<410){} // one deliberately delayed animation frame
    const blockedMs=performance.now()-begin;
    await frame();await frame();
    const after=rideTelemetry(),events=after.events.filter(e=>e.time>before.time);
    const ticks=Math.round((after.time-before.time)/H);
    requireCase(ticks>=49 && events.some(e=>e.kind==='carve-hop') &&
      events.some(e=>e.obstacle==='bank'),'live stall missed fixed ticks, hold or bank');
    const pose=s=>({t:s.time,s:s.s,x:s.x,mph:s.speed});
    return {url:location.href,browser:navigator.userAgent,blockedMs,renderedFrames:after.frames-before.frames,
      fixedTicks:ticks,before:pose(before),after:pose(after),events};
  } finally {
    for(const code of ['Space','KeyA','KeyW'])key(code,false);
  }
}

function validate(row) {
  const {name,contacts,min}=row;
  const hit=(kind,actor,id)=>contacts.some(e=>(!kind || e.kind===kind) && e.actor===actor && (!id || e.id===id));
  const check=(ok,why)=>requireCase(ok,name+' '+why);
  check(row.dryTicks===0,'grounded on dry station');
  for(const [key,v] of Object.entries(min))
    check(v.m>=(key.startsWith('road')?.13:0)-tolerance,key+' '+JSON.stringify(v));
  check(row.peak.player>=123,'missed powered approach');
  if(name.startsWith('bank pivot'))check(hit('carve-hop','player') && hit(null,'player','bank'),'missed turning contact');
  if(name.includes('loaded bow'))check(contacts.some(e=>e.kind==='head-on' && e.actor==='player' &&
    e.id.endsWith('-'+name.split(' ')[0]) && e.entry>=123),'missed boosted solid');
  if(name.startsWith('lift shoulder')){
    const glance=contacts.find(e=>e.actor==='player' && e.kind==='glance' && e.id.endsWith('-lift'));
    const lift=fixtures.find(o=>o.id===glance?.id);
    check(min.craft?.m<.01 && lift && row.end.playerS>lift.s+lift.length/2+1.75,'failed to slide clear of lift');
  }
  if(name.startsWith('stunned')){
    const victim=name.split(' ')[1];
    const stun=contacts.find(e=>e.kind==='stink-hit' && e.target===victim);
    check(row.stunTicks>0 && stun && contacts.some(e=>e.actor===victim && e.id?.startsWith('eu-dock') &&
      e.t>=stun.t && e.t<stun.t+1.5),'missed berth impact during stun');
  }
  if(name.startsWith('funnel squeeze'))check(hit('shoulder-boost','player') && min.craft?.m<.01 && min.float?.m<.001,'missed compound guide contact');
  if(name.startsWith('wedge flank'))check(hit('glance','player',gate.id) &&
    hit('head-on','player','crossing') && min.wedge?.m<.01,'missed solid flank or blocked road');
  if(name.startsWith('lip') || name.startsWith('funnel carve'))check(row.airCrossings===2 &&
    hit('launch','player',gate.id) && hit('landing','player',gate.id) && hit('launch','rival',gate.id),'missing legal jump');
  if(name.startsWith('circuit'))check(hit('slingshot','player') &&
    contacts.some(e=>e.id==='bank' && e.entry>=123),'missing loaded draft exit into bank');
}

if(typeof process!=='undefined' && process.argv[1]?.endsWith('/verify-ride3-integrity.mjs')) {
  const rows=matrix();
  console.log(JSON.stringify(rows,null,2));
  rows.forEach(validate);
  splitFrame();
}
