// node scripts/verify-handling.mjs > cook/captures/r17/steer/handling.json
// Run both real simulation modules. The temporary archive does not touch the shared checkout.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, rmSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {runInNewContext} from 'node:vm';
import * as T from '../vendor/three.module.js';
import {createCrestCamera,eurekaChaseRoom} from '../app/crossing-camera.js';
import {frameOfficialGrid} from '../app/race-official.js';
import {angleDifference, circuitCourse, circuitPilot} from '../app/loop.js';

const repo=fileURLToPath(new URL('..',import.meta.url));
const revision='161041e', deg=180/Math.PI;
const round=x=>Number(x.toFixed(4));
const flume={length:4000,waterType:'FRESH',
  sections:[{s:0,left:-500,right:500},{s:4000,left:-500,right:500}]};
const layout={mode:'loop',circuitSolids:[],circuit:{limits:[10,3950],start:{s:300,x:0,heading:0},laps:3,
  gates:[{s:2400,x:0,ns:1,nx:0,width:60,name:'North'}, {s:100,x:0,ns:-1,nx:0,width:60,name:'South'}]}};

function cameraProbe(root, state) {
  const source=readFileSync(join(root,'app/ride.js'),'utf8');
  const positionStart=source.indexOf('  function positionCamera(');
  // Current chase framing includes the velocity-relative atlas camera. Use its
  // production body so the flume also exercises the ordinary no-atlas branch.
  const pursuitStart=source.lastIndexOf('  const pursuitDirection =',positionStart);
  const body=source.slice(pursuitStart<0?positionStart:pursuitStart,source.indexOf('\n  function render(',positionStart));
  const camera=new T.PerspectiveCamera(66,16/9,.1,1200);
  const scene={T, demo:false, frameDemoDuel:null, eurekaChaseRoom, angleDifference, camera, selected:{id:"flume"}, frameCrest:createCrestCamera(flume,'flume'), reviewTake:false, reducedMotion:()=>false, pinned:false, preview:false,
    lag:0,lastEvent:null,shake:0,chaseDistance:6.6,cameraDistance:6.6,
    phase:"racing",frameOfficialGrid,official:{frameTow(){}},siteShot:false,shot:null,wildChase:false,frameNight:false,frameJump:false};
  const position=runInNewContext(body+'\npositionCamera',scene);
  function sample(fields) {
    const s={...state,lean:0,heading:.5,velocityHeading:0,carveSide:0,carveBoostTime:0,
      boostTime:0,glideTime:0,events:[],...fields};
    position(s,10,0);
    return {fov:camera.fov,yaw:Math.atan2(s.x-camera.position.x,camera.position.z+s.s)};
  }
  // Measure the carve angle against the ski's bow. A non-carving ski can
  // also have sideways momentum and a chase camera biased toward its track.
  const base=sample({velocityHeading:.5});
  return {carveBoostDeg:round(sample({carveBoostTime:.6,boostTime:.6}).fov-base.fov),
    glideTimerAloneDeg:round(sample({glideTime:.55}).fov-base.fov),
    velocityBiasDeg:round((base.yaw-sample({carveSide:1}).yaw)*deg)};
}

async function measure(root, current) {
  const {createRace,FIXED_STEP:h}=await import(pathToFileURL(join(root,'app/race.js')));
  function solo(mph=70,id='cafecito',course=flume){
    const r=createRace(course,id);
    Object.assign(r.state,{speed:mph,s:300});
    Object.assign(r.state.rival,{s:3500,finished:true});
    return r;
  }
  function ticks(r,n,input){
    for(let i=0;i<n;i++)r.step(h,input);
  }
  function lock(mph,id='cafecito'){
    const drag=solo(mph,id,{...flume,mode:'drag'}), loop=solo(mph,id,{...flume,...layout});
    let fullAt, firstBow, trackAt12;
    for(let i=1;i<=120;i++) {
      // A speed-controlled fixture feeds the motor at the requested MPH each tick.
      // 100 MPH represents a boosted approach above the ordinary fresh-water cap.
      drag.state.speed=loop.state.speed=mph;
      const x=drag.state.x,s=drag.state.s;
      drag.step(h,{throttle:1,steer:1});
      loop.step(h,{throttle:1,steer:1});
      if(i===1)firstBow=drag.state.heading/h*deg;
      if(i===12)trackAt12=Math.atan2(drag.state.x-x,drag.state.s-s)*deg/(12*h);
      if(fullAt===undefined && drag.state.heading>=.63-1e-8)fullAt=i*h*1000;
    }
    return {mph,fullBowLockMs:round(fullAt),initialDragBowDegPerSec:round(firstBow),
      dragTrackFirst100msDegPerSec:round(trackAt12),sustainedLoopBowDegPerSec:round(loop.state.heading*deg)};
  }
  const locks=[40,70,100].map(v=>lock(v));
  function carve(steer) {
    const r=solo(), st=r.state;
    r.step(h,{steer:1,carve:true,throttle:1});
    let top=0,track;
    const q0=st.carveCharge??0;
    for(let i=0;i<120;i++) {
      const x=st.x,s=st.s;
      r.step(h,{steer,carve:true,throttle:1});
      top=Math.max(top,st.carveHopHeight??0);
      track=Math.atan2(st.x-x,st.s-s);
    }
    const charge=st.carveCharge===undefined?null:round(st.carveCharge-q0);
    return {chargePerSec:charge,bowDeg:round(st.heading*deg),trackDeg:round(track*deg),
      hopPeakM:round(top),tiers:st.events.filter(e=>e.kind==='carve-tier').map(e=>e.tier)};
  }
  function trackLag(waterType){
    const r=solo(70,'cafecito',{...flume,waterType});
    for(let i=0;i<120;i++){
      const s=r.state.s,x=r.state.x;
      r.step(h,{throttle:1,steer:1});
      if(Math.atan2(r.state.x-x,r.state.s-s)>.63*.63)return round((i+1)*h*1000);
    }
  }
  function snapProbe(){
    const hop=solo(),normal=solo();
    ticks(hop,60,{steer:1,throttle:1});ticks(normal,60,{steer:1,throttle:1});
    hop.step(h,{steer:1,throttle:1,carve:true});normal.step(h,{steer:1,throttle:1});
    return {extraBowDeg:round(angleDifference(hop.state.heading,normal.state.heading)*deg),
      entryCostPct:round(100*(1-hop.state.speed/normal.state.speed))};
  }
  function topSpeed(waterType,weeds=false) {
    const objects=weeds?[{id:'bed',kind:'weeds',x:0,s:600,width:80,length:1200}]:[];
    const r=solo(70,'cafecito',{...flume,waterType,raceDressing:{objects}});
    ticks(r,360,{throttle:1});return round(r.state.speed);
  }
  async function mountedRoll() {
    const {createRaceVisuals}=await import(pathToFileURL(join(root,'app/race-visuals.js')));
    const r=solo(),scene=new T.Scene(),view=createRaceVisuals(scene,flume,r,'cafecito');
    const torso=view.player.getObjectByName('Waist'), neck=view.player.getObjectByName('Neck');
    const samples=[];
    try {
      for(let i=1;i<=60;i++){
        r.step(h,{steer:1,throttle:1});
        if(i===5 || i===15 || i===60){
          view.update(r.state,r.state.time);
          samples.push({ms:round(i*h*1000),hullDeg:round(view.player.rotation.z*deg),
            shoulderRelativeDeg:round(torso.rotation.z*deg),neckRelativeDeg:round(neck.rotation.z*deg)});
        }
      }
    } finally {view.dispose();}
    return samples;
  }
  function courseLoop(){
    const base=JSON.parse(readFileSync(join(root,'data/eureka.json')));
    const gates=JSON.parse(readFileSync(join(root,'data/authoring/eureka-loop.json')));
    const r=createRace(circuitCourse(base,gates),'cafecito'), s=r.state;
    while(!s.finished && s.time<180){
      const pilot=circuitPilot(s);
      r.step(h,{throttle:s.speed<pilot.pace,brake:s.speed>pilot.pace+.7,steer:pilot.steer,
        carve:pilot.carve && (!s.carveSide || s.carveSide*pilot.steer>0)});
    }
    return {passed:s.loop.passed,required:gates.gates.length*gates.laps,finishSeconds:s.finishTime,
      npcGatesAtPlayerFinish:s.rival.loop.passed};
  }
  const c=solo(), st=c.state, held={carve:true,steer:1,throttle:1};
  ticks(c,120,held);
  const beforeBrake=st.carveCharge??null,entry=st.speed;
  ticks(c,36,{carve:true,steer:0,brake:.5});
  const brake={chargeBefore:beforeBrake,chargeAfter:st.carveCharge??null,mphLost:round(entry-st.speed)};
  ticks(c,240,held);
  const tierEvents=st.events.filter(e=>e.kind==='carve-tier').map(e=>e.tier);
  const hopEvents=st.events.filter(e=>e.kind==='carve-hop');
  c.step(h,{throttle:1});
  const carveBoost=st.events.filter(e=>e.kind==='carve-boost').map(e=>e.tier);
  const pivot=solo();ticks(pivot,120,{steer:1,brake:1});
  const scrub=solo(78);ticks(scrub,120,{steer:-1,throttle:1});
  const lean=solo();
  let headAt=0,hullAt=0;
  for(let i=1;i<=60;i++){
    lean.step(h,{steer:1,throttle:1});
    if(!headAt && lean.state.lean>.5)headAt=i*h;
    if(!hullAt && (lean.state.hullLean??lean.state.lean)>.5)hullAt=i*h;
  }
  const analog=([.25,.5,1]).map(p=>{
    const gas=solo(0),brake=solo(70);
    gas.step(h,{throttle:p});brake.step(h,{brake:p});
    return {pedal:p,launchMPHPerSec:round(gas.state.speed/h),brakeMPHPerSec:round((70-brake.state.speed)/h)};
  });
  const data={fixedStepSeconds:h,locks,loop:courseLoop(),snap:snapProbe(),mountedRoll:await mountedRoll(),
    cruiseMPH:{fresh:topSpeed('FRESH'),freshWeeds:topSpeed('FRESH',true),salt:topSpeed('SALT')},carve:{counter:carve(-1),neutral:carve(0),inward:carve(1)},
    scrubLossPctAfter1s:round((1-scrub.state.speed/78)*100),pivotDegreesAfter1s:round(pivot.state.heading*deg),
    pivotRetainedPct:round(pivot.state.speed/70*100),brake,tierEvents,hopEvents,carveBoost,
    halfRollDelayMs:round((hullAt-headAt)*1000),analog,trackTo63pctMs:{fresh:trackLag('FRESH'),salt:trackLag('SALT')},
    handlingRate70:{mick:lock(70,'mick').sustainedLoopBowDegPerSec,couple:lock(70,'couple').sustainedLoopBowDegPerSec},
    camera:cameraProbe(root,st)};
  if(current){
    assert.equal(data.loop.passed,data.loop.required);
    assert(data.snap.extraBowDeg>=10 && data.snap.extraBowDeg<=15 && data.snap.entryCostPct>1 && data.snap.entryCostPct<2);
    assert(data.mountedRoll[0].hullDeg===0 && data.mountedRoll[0].shoulderRelativeDeg>4);
    assert(data.mountedRoll.at(-1).hullDeg>10 && data.mountedRoll.at(-1).hullDeg<18);
    assert(data.cruiseMPH.freshWeeds<data.cruiseMPH.fresh && data.cruiseMPH.fresh<data.cruiseMPH.salt);
    assert(locks.every(l=>l.fullBowLockMs<=105));
    assert(locks[0].sustainedLoopBowDegPerSec>locks[1].sustainedLoopBowDegPerSec && locks[1].sustainedLoopBowDegPerSec>locks[2].sustainedLoopBowDegPerSec);
    assert(Math.abs(data.handlingRate70.mick/locks[1].sustainedLoopBowDegPerSec-1.15)<.001);
    assert(Math.abs(data.handlingRate70.couple/locks[1].sustainedLoopBowDegPerSec-.85)<.001);
    assert(data.scrubLossPctAfter1s>1 && data.scrubLossPctAfter1s<2);
    assert(Math.abs(data.pivotDegreesAfter1s-90)<1 && Math.abs(data.pivotRetainedPct-45)<.1);
    assert(data.trackTo63pctMs.fresh>data.trackTo63pctMs.salt);
    const {counter,neutral,inward}=data.carve;
    assert(counter.trackDeg>0 && counter.trackDeg<neutral.trackDeg && neutral.trackDeg<inward.trackDeg);
    assert.equal(inward.chargePerSec/counter.chargePerSec,2.5);
    assert.equal(counter.chargePerSec,neutral.chargePerSec);
    assert(Math.abs(inward.hopPeakM-.2)<.001 && hopEvents.length===1);
    assert.deepEqual(tierEvents,[1,2,3]);assert.deepEqual(carveBoost,[3]);
    assert(brake.chargeBefore===brake.chargeAfter && Math.abs(brake.mphLost-5.4)<.001);
    assert(data.halfRollDelayMs>=75 && data.halfRollDelayMs<=90);
    assert.equal(analog[1].launchMPHPerSec*2,analog[2].launchMPHPerSec);
    assert.equal(analog[0].brakeMPHPerSec*4,analog[2].brakeMPHPerSec);
    assert.deepEqual(data.camera,{carveBoostDeg:5,glideTimerAloneDeg:3,velocityBiasDeg:12});
  }
  return data;
}

const temp=mkdtempSync(join(tmpdir(),'cape-handling-'));
try{
  const tar=execFileSync('git',['archive',revision,'app','data','vendor'],{cwd:repo,maxBuffer:32*1024*1024});
  execFileSync('tar',['-x','-C',temp],{input:tar});
  const before=await measure(temp,false), after=await measure(repo,true);
  console.log(JSON.stringify({baseline:revision,rider:'cafecito',water:'FRESH',units:'degrees, milliseconds, MPH',
    method:'Straight, wide flume. Each lock tick starts at the stated MPH. Full drag bow lock is the first tick at 0.63 radians. Drag track bearing comes from measured X/station displacement. Loop rate is the physical bow displacement during a one-second turn. Other fixtures run the motor freely. Camera uses the production chase function on a headless perspective camera.',before,after},null,2));
}finally{rmSync(temp,{recursive:true,force:true});}
