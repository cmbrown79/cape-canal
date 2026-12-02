// R32. Race both stock hulls from the public grid using digital keys sampled
// at human decision intervals. Distance is signed route progress in metres.
import assert from 'node:assert/strict';
import {createPassTracker,sustainedNearbyPass} from './competition-pass.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {registerHooks} from 'node:module';
import {fileURLToPath} from 'node:url';
const root=new URL('../',import.meta.url),out=new URL('cook/captures/r32/competition/',root);
const [stage='check',id='gator-endurance',style='shoulder',profile='regular',duration]=process.argv.slice(2);
const profiles={quick:{cadence:12,delay:.25},regular:{cadence:18,delay:.55},deliberate:{cadence:24,delay:.8}};
const {cadence,delay}=profiles[profile],early=style==='early';
const startDelay=early||style==='on-time'?0:style==='poor'?3.8:delay;
const oldFiles=new Map();
function read(rel){
  if(stage!=='before'||!(/^(app|data)\//.test(rel)))return readFileSync(new URL(rel,root));
  if(!oldFiles.has(rel))oldFiles.set(rel,execFileSync('git',['show','78df64e:'+rel],{cwd:fileURLToPath(root),maxBuffer:40e6}));
  return oldFiles.get(rel);
}
if(stage==='before')registerHooks({load(url,ctx,next){
  const rel=url.startsWith(root.href)?url.slice(root.href.length):'';
  return /^(app|data)\//.test(rel)?{format:rel.endsWith('.json')?'json':'module',source:read(rel),shortCircuit:true}:next(url,ctx);
}});
const {createRace,FIXED_STEP:dt,raceChannelAt}=await import('../app/race.js');
const {createAtlasNavigation}=await import('../app/atlas-navigation.js');
const {raceMeters,angleDifference}=await import('../app/loop.js');
const {selectCourse}=await import('../app/commercial-courses.js');
const bytes=read('data/'+selectCourse(id).data+'.json'),course=JSON.parse(bytes);
const hash=b=>createHash('sha256').update(b).digest('hex').slice(0,16);
const source=Object.fromEntries(['app/race.js','app/drag.js','app/atlas-navigation.js','app/steering.js','scripts/verify-competition.mjs','scripts/competition-pass.mjs'].map(f=>[f,hash(read(f))]));
const nav=course.atlas&&createAtlasNavigation(course);
const race=createRace(course,'cafecito',{rivalOnCamera:()=>true}),p=race.state,r=p.rival;
assert.equal(r.id,'gasparilla');
for(let f=0;f<90;f++){
  race.prepareLaunch(1/30,{throttle:early},3-f/30);
  race.idle(1/30);
}
const round=v=>Number(v.toFixed(3));
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const metres=b=>raceMeters(b,course.circuit);
const grid={player:[p.x,p.s,p.speed],rival:[r.x,r.s,r.speed],gapM:round(metres(r)-metres(p))};
let input={},releaseUntil=0,key='',gapAtRivalFinish=null,eventIndex=0;
const inputs=[],samples=[],landings=[],hits=[],milestones={},zones={rough:0,shoulder:0,clear:0},timing={};
const passTracker=createPassTracker(dt),passes=passTracker.passes;
let firstGas=null;
let draftS=0,reachS=0,lateReachS=0,slings=0,maxDeficit=0,maxLead=0,peakP=0,peakR=0,peakAssist=0,maxStep=0;
const limit=Number(duration??(id==='eureka'?90:120));
const maxTicks=Math.round(limit/dt);
function keys(){
  const wake=p.slipstream.wake,c=p.atlasCursor;
  const active=['shoulder','crest','race','main-chase'].includes(style)||(style==='late-chase' && p.time>=18);
  const useItems=active && style!=='crest';
  const fork=course.atlas?.shortcut;
  const holdMain=style==='main-chase'&&fork&&(Math.abs(c.routeM-fork.forkM)<42||c.branch==='shortcut');
  const chase=active&&!holdMain&&wake.leader==='rival'&&wake.shoulderM>0;
  const cut=chase&&p.slipstream.slingReady&&releaseUntil<=p.time;
  if(cut)releaseUntil=p.time+.80;
  const edge=wake.shoulderM+(releaseUntil>p.time?3.7:0);
  let steer,brake=false;
  if(nav){
    // Look down the marked route. Use the near connector's real toe as the
    // sight line on its approach. Slow when the next visible bend is sharp.
    const look=clamp(10+p.speed*.22,12,29),m=c.routeM;
    const branch=holdMain?'main':c.branch;
    let target=nav.sample(m+look,branch),far=nav.sample(m+look+18,branch);
    let aim=active&&!holdMain?2.5:0;
    if(chase)aim=c.lateralM+edge-wake.offsetM;
    aim=clamp(aim,-10,10);
    const x=target.x+Math.cos(target.heading)*aim,s=target.s-Math.sin(target.heading)*aim;
    let wanted=Math.atan2(x-p.x,s-p.s);
    const deck=nav.connectors.find(d=>d.branch===branch&&!c.clearedConnectors.includes(d.id)&&Math.abs(d.entryM-m)<90);
    if(deck){
      const l=nav.local(deck,p.x,p.s);
      if(l.along> -65 && l.along<deck.span+3){
        wanted=Math.atan2(deck.from[0]+deck.ux*(l.along+look)-p.x,deck.from[1]+deck.us*(l.along+look)-p.s);
        far={heading:deck.heading};
      }
    }
    const error=angleDifference(wanted,p.heading);
    steer=Math.abs(error)>.008+cadence*dt*.83?Math.sign(error):0;
    const bend=Math.max(Math.abs(error),Math.abs(angleDifference(far.heading,wanted)));
    brake=bend>.42 && p.speed>clamp(86-35*bend,32,78);
    if(p.loop.missed){
      const plan=nav.pilot(p);steer=Math.abs(plan.steer)>.25?Math.sign(plan.steer):0;
      brake=p.speed>plan.pace+4;
    }
  }else{
    const centre=raceChannelAt(course,p.s)?.center??p.x;
    let target=centre+(active?4:0);
    if(chase)target=wake.trailX+edge*wake.normalX;
    const deck=p.objects.find(o=>o.kind==='ramp'&&o.required&&o.s-p.s<48&&p.s<o.lipS+2);
    if(deck)target=deck.x;
    else for(const o of p.objects){
      if(!o.active||!['obstacle','gator','ramp'].includes(o.kind)||o.s-p.s>40||o.s-p.s< -o.length-2)continue;
      if(Math.abs(target-o.x)<o.width/2+2)target=o.x+(Math.sign(centre-o.x)||1)*(o.width/2+3.3);
    }
    const error=target-p.x-Math.sin(p.velocityHeading??p.heading)*p.speed*.44704*.25;
    steer=Math.abs(error)>1.1?Math.sign(error):0;
  }
  if(cut && !brake && !p.airborne)steer=1; // tap right once when the shoulder charge lights
  const missedGas=style==='poor'&&p.time>=16&&p.time<20;
  return {throttle:p.time>=startDelay&&!brake&&!missedGas,brake,steer,item:useItems&&!!p.held,super:useItems&&p.charge>=1,
    kick:style==='race'&&p.actionReady.kick};
}
for(let tick=0;tick<maxTicks&&!p.finished;tick++){
  if(tick%cadence===0){
    input=keys();
    if(input.throttle)firstGas??=round(tick*dt);
    const k=JSON.stringify(input);
    if(k!==key){inputs.push([tick+1,+input.throttle,+input.brake,input.steer,+input.item,+input.super,+input.kick]);key=k;}
  }
  const x=p.x,s=p.s,rx=r.x,rs=r.s;
  race.step(dt,input);
  const m=metres(p),rm=metres(r),gap=rm-m,dist=Math.hypot(r.x-p.x,r.s-p.s);
  peakP=Math.max(peakP,p.speed);peakR=Math.max(peakR,r.speed);peakAssist=Math.max(peakAssist,Math.abs(r.assist));
  maxStep=Math.max(maxStep,Math.hypot(p.x-x,p.s-s),Math.hypot(r.x-rx,r.s-rs));
  for(const [b,n] of [[p,'player'],[r,'rival']])for(const speed of [20,40,60,75])if(b.speed>=speed)timing[n+speed]??=round(p.time);
  if(p.slipstream.wake.leader==='rival')zones[p.slipstream.wake.zone]+=dt;
  if(!r.finished){
    maxDeficit=Math.max(maxDeficit,gap);maxLead=Math.max(maxLead,-gap);
    if(dist<10){reachS+=dt;if(p.time>10)lateReachS+=dt;}
    if(p.slipstream.draft>0)draftS+=dt;
    passTracker.sample(tick+1,m,gap,dist);
  }else gapAtRivalFinish??=round(gap);
  for(;eventIndex<p.events.length;eventIndex++){
    const e=p.events[eventIndex];
    if(e.kind==='slingshot'&&e.actor==='player')slings++;
    if(e.kind==='landing')landings.push([round(e.time),e.actor,e.result]);
    if(e.hit||e.kind==='tow'||e.kind==='recovery'||e.kind==='beached')hits.push([round(e.time),e.actor,e.kind,e.obstacle??e.site??null]);
  }
  const second=Math.round(p.time);
  if((tick+1)%120===0){
    const row=[second,round(m),round(rm),round(gap),round(p.speed),round(r.speed),round(dist),p.slipstream.wake.zone,round(p.slipstream.draft),p.surface,r.surface,p.doubloons,r.doubloons];
    samples.push(row);if([1,2,5,10,20,30,45,60,90,120].includes(second))milestones[second]=row.slice(3,7);
  }
}
const result={id,style,profile,cadenceS:round(cadence*dt),startDelayS:firstGas,courseSha:hash(bytes),source,grid,launch:p.drag?.launch??'neutral',
  seconds:round(p.time),finished:p.finished,place:p.place,finish:p.finishTime,rivalFinish:r.finishTime,gapAtRivalFinish,
  endGapM:round(metres(r)-metres(p)),milestones,timing,peakP:round(peakP),peakR:round(peakR),peakAssist,reachS:round(reachS),
  lateReachS:round(lateReachS),draftS:round(draftS),slings,zones,passes,maxDeficit:round(maxDeficit),maxLead:round(maxLead),maxStep:round(maxStep),landings,hits};
assert.equal(peakAssist,0);
if(stage==='check'){
  if(profile==='regular' && ((id==='bikini'&&style==='late-chase') || (id!=='bikini'&&style==='shoulder'))){
    assert.ok(slings>0,'the pursuit must earn a physical wake release');
    assert.ok(passes.some(sustainedNearbyPass),
      'must recover from a measured deficit and sustain a nearby pass');
  }
  if(id==='eureka' && ['line','poor'].includes(style))assert.ok(p.finished&&p.place===2);
}
if(stage!=='check'){
  const name=stage+'-'+id+'-'+style+'-'+profile;
  writeFileSync(new URL(name+'.json',out),JSON.stringify(result,null,2)+'\n');
  writeFileSync(new URL(name+'.trace.json.gz',out),gzipSync(JSON.stringify({inputs,samples,inputColumns:['tick','gas','brake','steer','item','super','kick'],
    columns:['seconds','playerM','rivalM','gapM','playerMPH','rivalMPH','rangeM','wakeZone','draft','surface','rivalSurface','playerDoubloons','rivalDoubloons']})));
}
console.log(id,style,profile,JSON.stringify({seconds:result.seconds,finish:result.finish,gap:result.endGapM,gapAtRivalFinish,
  at10:milestones[10],at30:milestones[30],at60:milestones[60],passes:passes.slice(0,5),slings,lateReachS:result.lateReachS,shorts:landings.filter(e=>e[2]==='short').length}));
