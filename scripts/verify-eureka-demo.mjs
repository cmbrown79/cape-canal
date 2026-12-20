// Production fixed-step race, steering only through public inputs. "Read" follows
// the ribbon and the next visible lane reward at a 10 Hz control cadence.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import raw from '../data/rides/eureka-demo.json' with {type:'json'};
import {createRace,FIXED_STEP as dt} from '../app/race.js';
import {angleDifference} from '../app/loop.js';
import {createAtlasNavigation} from '../app/atlas-navigation.js';
import {decorateEurekaDemo} from '../app/eureka-encounters.js';

const course=decorateEurekaDemo(raw),nav=createAtlasNavigation(course);
const round=n=>Math.round(n*100)/100;
const clamp=(n,min,max)=>Math.max(min,Math.min(n,max));
const marks=[0,...course.demoEncounters.map(z=>z.m),...course.atlas.turns.map(t=>t.m),...nav.connectors.map(d=>d.entryM),course.atlas.distanceM].sort((a,b)=>a-b);
const longestBeatM=Math.max(...marks.slice(1).map((m,i)=>m-marks[i]));
assert.equal(course.demoEncounters.length,new Set(course.demoEncounters.map(e=>e.id)).size);
for(const o of course.raceDressing.objects.filter(o=>o.feature||o.routeM)){
  assert.ok(nav.wetAt(o.x,o.s),o.id+' is dry');
}
// The inside line is a wager on steering precision. Reject a faster course
// edit if the full hull would have to cross a dry corner to take it.
const cut=course.atlas.insideLine;
let cutLength=0;
for(let i=1;i<cut.line.length;i++){
  const a=cut.line[i-1],b=cut.line[i],dx=b[0]-a[0],ds=b[1]-a[1];
  const length=Math.hypot(dx,ds),heading=Math.atan2(dx,ds),steps=Math.ceil(length/.5);
  cutLength+=length;
  for(let j=0;j<=steps;j++){
    assert.ok(nav.fits(a[0]+dx*j/steps,a[1]+ds*j/steps,heading),'Dry hull on Montezuma inside line');
  }
}
assert.ok(cutLength<cut.toM-cut.fromM,'Montezuma inside line must save distance');

export function ride(style,rider='cafecito',rivalVisible=true) {
  assert.ok(['pinned','ribbon','read','inside','sight'].includes(style),'Unknown demo input policy '+style);
  const race=createRace(course,rider,{rivalOnCamera:()=>rivalVisible}),p=race.state;
  race.prepareLaunch(3,{throttle:false},3);race.idle(3);
  let input={},far=0,longestAlone=0,close=0,rangeMax=0,highest=0;
  let maxBeatSec=0,lastMark=0,index=1,peakReachM=0;
  let passes=0,leader=0,nextSwing=0;
  const tactic=style==='read' || style==='inside' || style==='sight';
  const inside=course.atlas.insideLine;
  let cornerStart=null,cornerEnd=null,cornerMinLane=0;
  const trace=[];
  for(let tick=0;tick<120*300 && !p.finished;tick++){
    const m=p.atlasCursor.routeM;
    if(!(tick%12)){
      input={throttle:true};
      if(style!=='pinned'){
        const speed=p.speed*.44704;
        const look=clamp(7+speed*.30,8,20),aim=nav.sample(m+look);
        const turn=course.atlas.turns.find(t=>Math.abs(t.m-m)<40);
        const deck=nav.connectors.some(d=>m>d.entryM-64 && m<d.entryM+d.span+24);
        const z=course.demoEncounters.find(z=>m>z.m-32 && m<z.m+6);
        const lane=tactic && z && !deck && !turn?z.line:0;
        let x=aim.x+Math.cos(aim.heading)*lane,s=aim.s-Math.sin(aim.heading)*lane;
        if(style==='inside' && m+look>=inside.fromM && m+look<inside.toM){
          const t=(m+look-inside.fromM)/(inside.toM-inside.fromM)*(inside.line.length-1);
          const a=inside.line[Math.floor(t)],b=inside.line[Math.ceil(t)];
          x=a[0]+(b[0]-a[0])*(t%1);s=a[1]+(b[1]-a[1])*(t%1);
        }
        const error=angleDifference(Math.atan2(x-p.x,s-p.s),p.heading);
        input.steer=clamp(error*2.6,-1,1);
        if(turn){
          const bend=Math.abs(angleDifference(nav.sample(m+look+12).heading,p.heading));
          input.brake=bend>.57 && p.speed>45;
          input.throttle=!input.brake;
          input.carve=tactic && turn.m-m<10 && turn.m-m> -4 && input.steer*(turn.direction==='left'?-1:1)>.15;
        }
        input.item=tactic && !!p.held && (p.held!=='stink' || p.demoDuel.rangeM<24);
        if(style==='sight' && p.held==='stink'){
          // Leave the rival a passing opportunity, then use the item when
          // their hull crosses the forward lane. Both camera runs use this input.
          input.item=p.demoDuel.gapM>3 && p.demoDuel.gapM<22;
          if(p.demoDuel.gapM<2){input.brake=true;input.throttle=false;}
        }
        input.super=tactic && p.actionReady.super;
        input.kick=tactic && p.actionReady.kick && p.time>=nextSwing;
        if(input.kick)nextSwing=p.time+.7;
        if(p.loop.missed){
          const retry=nav.pilot(p);input.steer=retry.steer;input.carve=false;input.brake=p.speed>retry.pace+2;
        }
      }
    }
    race.step(dt,input);
    if(m>=inside.fromM && cornerStart===null)cornerStart=p.time;
    if(m>=inside.toM && cornerEnd===null)cornerEnd=p.time;
    if(cornerStart!==null && cornerEnd===null)cornerMinLane=Math.min(cornerMinLane,p.atlasCursor.lateralM);
    const range=p.demoDuel.rangeM;
    highest=Math.max(highest,p.speed);peakReachM=Math.max(peakReachM,m);
    rangeMax=Math.max(rangeMax,range);
    if(range>24){far+=dt;longestAlone=Math.max(longestAlone,far);}else{far=0;close+=dt;}
    const nextLeader=Math.abs(p.demoDuel.gapM)>2.1?Math.sign(p.demoDuel.gapM):0;
    if(nextLeader && leader && nextLeader!==leader)passes++;
    if(nextLeader)leader=nextLeader;
    if(index<marks.length && p.atlasCursor.routeM>=marks[index]-.04){
      maxBeatSec=Math.max(maxBeatSec,p.time-lastMark);lastMark=p.time;index++;
    }
    if(tick%600===0)trace.push([round(p.time),round(m),round(p.atlasCursor.lateralM),round(p.speed),round(p.demoDuel.gapM),p.loop.passed]);
    if(style==='pinned' && p.time>=18)break;
  }
  const count=(kind,actor='player')=>p.events.filter(e=>e.kind===kind && e.actor===actor).length;
  const hits=p.events.filter(e=>(e.kind==='kick'||e.kind==='bash'||e.kind==='stink-hit')&&e.hit);
  const items=p.events.filter(e=>e.kind==='item');
  for(const e of items){
    assert.equal(!!e.targetId,e.itemMode==='aimed-throw');
    if(e.itemMode==='aimed-throw')assert.equal(e.item,'stink');
    if(!rivalVisible && e.actor==='player')assert.notEqual(e.itemMode,'aimed-throw');
  }
  const itemModes=Object.fromEntries(['self','rear-trap','aimed-throw'].map(mode=>[mode,
    {player:items.filter(e=>e.itemMode===mode&&e.actor==='player').length,rival:items.filter(e=>e.itemMode===mode&&e.actor==='rival').length}]));
  const offensiveUses=items.filter(e=>e.actor==='player' && e.item==='stink')
    .map(e=>({time:round(e.time),mode:e.itemMode,targetId:e.targetId??null}));
  return {style,rider,itemModes,offensiveUses,finishSec:p.finished?round(p.finishTime):null,place:p.place,progressM:round(peakReachM),
    insideSectorSec:cornerEnd===null?null:round(cornerEnd-cornerStart),insideMinLateralM:round(cornerMinLane),
    peakMPH:round(highest),longestAloneSec:round(longestAlone),within24mPct:round(close/p.time*100),maxRangeM:round(rangeMax),
    maxSecondsBetweenCourseBeats:round(maxBeatSec),leadChanges:passes,featuresPassed:count('demo-decision'),
    nearMisses:count('demo-near-miss'),turnSlings:count('demo-turn-sling'),rivalBarks:count('dialogue','rival'),
    playerItems:count('item'),rivalItems:count('item','rival'),hits:hits.map(e=>[round(e.time),e.actorId,e.targetId,e.kind]),
    fixtureHits:p.events.filter(e=>e.actor==='player' && e.entryMPH!==undefined).map(e=>({feature:e.obstacle,entryMPH:round(e.entryMPH),exitMPH:round(e.exitMPH)})),
    namedItemUses:p.events.filter(e=>e.kind==='item'&&e.targetId).length,
    connectorClears:p.atlasCursor.clearedConnectors,trace,...(process.env.EUREKA_TRACE && {events:p.events.filter(e=>['item','kick','bash','circuit-gate','recovery','head-on','glide','beached'].includes(e.kind))})};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const riders=process.argv.slice(2);
  const runs=riders.length?riders.map(arg=>ride(...arg.split('/'))):[ride('pinned'),ride('ribbon'),ride('read'),ride('read','gasparilla')];
  for(const run of runs){
    if(run.style==='pinned')continue;
    assert.ok(run.finishSec>0,run.style+'/'+run.rider+' failed to finish');
    assert.deepEqual(run.connectorClears,nav.connectors.map(c=>c.id));
    assert.ok(run.maxSecondsBetweenCourseBeats<10,'Ten seconds without a course beat');
  }
  console.log(JSON.stringify({lengthM:round(course.atlas.distanceM),longestBeatM:round(longestBeatM),encounters:course.demoEncounters.length,runs},null,2));
}
