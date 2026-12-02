// node scripts/verify-ramp-ride.mjs [path to a local 161041e archive]
// Baseline and current use their own code AND authored course. Inputs after seeding
// go exclusively through createRace.step at the production fixed timestep.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const baseline=!!process.argv[2];
const root=baseline?pathToFileURL(resolve(process.argv[2])+'/'):new URL('../',import.meta.url);
const {createRace,raceChannelAt,FIXED_STEP:h}=await import(new URL('app/race.js',root));
const {circuitCourse}=await import(new URL('app/loop.js',root));
const {approachHalfWidth,crossingStructure}=await import(new URL('app/crossing-collision.js',root));
const data=name=>JSON.parse(fs.readFileSync(new URL('data/'+name+'.json',root)));
const course=data('eureka'), gate=course.raceDressing.objects.find(o=>o.required);
const small=course.raceDressing.objects.find(o=>o.id==='south-cut'), road=crossingStructure(course);
const round=n=>Math.round(n*10000)/10000;
function jump(deck,sequence,armBefore=.10) {
  const race=createRace(course,'cafecito'),s=race.state;
  Object.assign(s,{s:deck.s-8,x:deck.x,speed:72});
  let launch,previousSpeed,landing,apex=0,minClearance=Infinity,pressTime,partialTime,firstKind;
  let frames=0,peakWobble=0,observedBoost=0;
  const seen=new Set(),profile=[];
  while(frames++<h**-1*5){
    const age=launch?s.time-launch.time:-1;
    const d=deck.s+deck.length-s.s;
    const input={throttle:true};
    if(pressTime==null && (armBefore>=0 ? !launch && d<armBefore*s.speed*.44704 : age>=-armBefore)){
      input.carve=true;pressTime=s.time+h;
    }
    const inputStart=Math.max(0,-armBefore);
    if(sequence==='lip-chord' && input.carve){input.kick=input.bash=true;}
    if(age>=inputStart && age<inputStart+.06) {
      if(sequence==='can-can' || sequence==='double')input.kick=true;
      if(sequence==='one-hander' || sequence==='superman')input.bash=true;
      if(sequence==='superman')input.kick=true;
      if(sequence==='whip')input.steer=-1;
      if(sequence==='steer-punch' || sequence==='steer-kick'){
        input.steer=1;
        if(sequence==='steer-punch')input.bash=true;
        else input.kick=true;
      }
      if(sequence==='staggered-chord')input.bash=true;
    }
    if(sequence==='staggered-chord' && age>.06 && age<.1)input.kick=true;
    if(sequence==='double' && age>.53 && age<.56)input.bash=true;
    if(sequence==='late' && launch && s.pitch<-.06 && s.y<.80 && !partialTime) {
      input.kick=true;partialTime=s.time+h;
    }
    previousSpeed=s.speed;
    race.step(h,input);
    if(s.surface==='ramp')profile.push({s:s.s,y:s.y,pitch:s.pitch});
    launch??=s.events.find(e=>e.kind==='launch' && e.actor==='player');
    const top=road.hullTop(s);
    if(Number.isFinite(top)){minClearance=Math.min(minClearance,s.y-top);assert(s.y>=top+.1299);}
    apex=Math.max(apex,s.y);
    if(s.trick?.kind){seen.add(s.trick.kind);firstKind??=s.trick.kind;}
    landing=s.events.find(e=>e.kind==='landing' && e.actor==='player');
    if(landing){peakWobble=s.wobbleTime??0;observedBoost=s.boostTime;break;}
  }
  assert(launch && landing);
  const speedAfter=s.speed,rings=s.rings;
  const strikes=s.events.filter(e=>e.actor==='player' && ['strike-windup','kick','bash'].includes(e.kind)).length;
  if(!baseline){
    assert.equal(strikes,0);
    assert.equal(s.trick,null);
    assert.equal(rings,3);
    if(sequence==='late'){
      assert.equal(landing.result,'wobble');assert.equal(landing.bonus,0);
      assert(peakWobble>.5 && speedAfter/previousSpeed>.83 && speedAfter/previousSpeed<.85);
    } else {
      assert.equal(landing.clean,true,deck.id+' '+sequence);
      const armed=Math.abs(pressTime-launch.time)<=.15+1e-9;
      const expected=armed?(sequence==='double'?2:sequence==='plain'?0:1):0;
      assert.equal(landing.completed,expected);
      assert.equal(observedBoost,.60+.36*expected);
      const moves={'lip-chord':'superman','steer-punch':'one-hander','steer-kick':'can-can'};
      if(sequence==='staggered-chord')assert.deepEqual([...seen],['one-hander','superman']);
      else if(expected && sequence!=='double')assert.equal(firstKind,moves[sequence]??(sequence==='superman'&&!deck.required?'can-can':sequence));
    }
  }
  let boostTicks=0,wobbleTicks=0;
  for(let i=0;i<Math.ceil(2.2/h);i++){
    if(s.boostTime>1e-9)boostTicks++;
    if((s.wobbleTime??0)>1e-9)wobbleTicks++;
    race.step(h,{throttle:true});
    if(s.events.some(e=>e.actor==='player' && e.kind==='glide'))break;
  }
  const closest=f=>profile.reduce((a,b)=>Math.abs(a.s-deck.s-deck.length*f)<Math.abs(b.s-deck.s-deck.length*f)?a:b);
  return {deck:deck.id,sequence,armedOffsetS:round(pressTime-launch.time),takeoffS:round(launch.s),
    flightS:round(landing.time-launch.time),apexM:round(apex),roadClearanceM:Number.isFinite(minClearance)?round(minClearance):null,
    profiles:[.25,.5,.75].map(f=>{const p=closest(f);return [round(p.s),round(p.y),round(p.pitch)];}),
    poses:[...seen],groundStrikeEvents:strikes,landingS:round(landing.s),result:landing.result,
    completed:landing.completed??0,partial:landing.partial??null,landingBoostS:round(observedBoost),
    observedBoostUntilExpiryOrNextPanelS:round(boostTicks*h),wobbleS:round(wobbleTicks*h),
    speedInMPH:round(previousSpeed),speedOutMPH:round(speedAfter),rings};
}
const jumps=['plain','whip','can-can','one-hander','superman','double','late','lip-chord'].map(s=>jump(gate,s));
if(!baseline)for(const seq of ['steer-punch','steer-kick','staggered-chord'])jumps.push(jump(gate,seq));
jumps.push(jump(small,'superman'),jump(gate,'whip',.24),jump(gate,'whip',-.10),jump(gate,'whip',-.20));
const layouts=[course,circuitCourse(course,data('authoring/eureka-loop')),data('commercial-mast'),data('commercial-highlander')];
const panels=layouts.flatMap(layout=>createRace(layout).state.objects.filter(o=>o.kind==='glide')
  .map(({id,s,x,width,length,nx,ns})=>({layout:layout.name,id,s,x,width,length,nx,ns})));
function glide(release,offset=0){
  const race=createRace(course,'cafecito'),s=race.state;
  const panel=panels.find(p=>p.id==='glide-ramp-0')??{s:gate.landingEnd+8,x:raceChannelAt(course,gate.landingEnd+8).center,length:5.6};
  const entry=panel.s-panel.length/2;
  Object.assign(s,{s:entry-19,x:panel.x+offset,speed:70});
  let releasedAt,hit,activeTicks=0,peak=0;
  for(let i=0;i<3/h;i++){
    if(release>0 && releasedAt==null && entry-s.s<=release*s.speed*.44704)releasedAt=s.time+h;
    race.step(h,{throttle:releasedAt==null});
    hit??=s.events.find(e=>e.actor==='player'&&e.kind==='glide');
    if(s.glideTime>1e-9)activeTicks++;
    if(hit)peak=Math.max(peak,s.speed);
  }
  if(!baseline && !offset) {
    assert(hit);assert.equal(hit.glass,release>0 && release<.31);
    assert.equal(round(activeTicks*h),hit.duration);assert.equal(s.glideTime,0);assert.equal(s.glassGlide,false);
  } else assert(!hit);
  const count=s.events.filter(e=>e.actor==='player'&&e.kind==='glide').length;
  return {releaseLeadS:releasedAt!=null && hit?round(hit.time-releasedAt):null,offsetM:offset,count,
    glass:hit?.glass??false,durationS:round(activeTicks*h),peakMPH:round(peak)};
}
function checkDirectedPanel(layout,panel,reverse) {
  const sign=reverse?-1:1,entry=(panel.length/2+2.4)*sign;
  const start={s:panel.s-entry*panel.ns,x:panel.x-entry*panel.nx,heading:Math.atan2(sign*panel.nx,sign*panel.ns)};
  // Initialize the loop helm's velocity and bow to the same test approach.
  const replay=layout.circuit?{...layout,circuit:{...layout.circuit,start}}:layout;
  const race=createRace(replay,'cafecito'),s=race.state;
  Object.assign(s,start,{speed:55});
  if(s.loop)s.loop.next=layout.circuit.gates.find(g=>g.name===(panel.ns<0?'South entry':'Timing gate'));
  for(let i=0;i<48;i++)race.step(h,{throttle:true});
  const hits=s.events.filter(e=>e.actor==='player' && e.kind==='glide' && e.objectId===panel.id).length;
  assert.equal(hits,reverse?0:1,panel.id);
  return {id:panel.id,reverse,hits};
}
const directed=[];
if(!baseline)for(const layout of layouts){
  for(const p of createRace(layout).state.objects.filter(o=>o.kind==='glide')){
    directed.push(checkDirectedPanel(layout,p,false));
    if(layout.circuit)directed.push(checkDirectedPanel(layout,p,true));
  }
}
const glides=[glide(0),glide(.22),glide(.36),glide(.22,4)];
if(!baseline)assert.equal(panels.length,5);
console.log(JSON.stringify({source:baseline?'161041e':'local working tree',step:h,
  gate:{width:gate.width,length:gate.length,lipHeight:gate.height,funnelLength:gate.s-gate.guide.startS,
    entryHalfWidth:approachHalfWidth(gate,gate.guide.startS),endHalfWidth:approachHalfWidth(gate,gate.s)},
  jumps,panels,glides,directed},null,2));
