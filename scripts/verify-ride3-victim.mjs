// Mounted geometry, contact sprays and hull flashes sampled without a renderer.
import {isolateRace} from './race-fixture.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Scene,Matrix4,Vector3} from '../vendor/three.module.js';
import {createRace,FIXED_STEP as H} from '../app/race.js';
import {createRaceVisuals,onWaveClock} from '../app/race-visuals.js';
import {impactPlayback} from '../app/impact-playback.js';
const course=JSON.parse(readFileSync(new URL('../data/eureka.json',import.meta.url)));
const round=x=>+x.toFixed(5);
function victimCheck(owner,attack,side,miss=false){
  const race=isolateRace(createRace(course,'cafecito')),s=race.state;
  const rival=owner==='rival', victim=rival?s:s.rival, actor=rival?s.rival:s;
  if(rival){s.rival.s=1200;race.step(4.99,{throttle:true});}
  Object.assign(s,{s:32,x:0,speed:45,heading:0});
  Object.assign(s.rival,{s:32,x:(rival?-side:side)*(miss?7:1.8),speed:45,heading:0});
  if(attack==='stink-hit')s.objects.push({kind:'stink',id:'test-cloud',expires:s.time+1,
    deployed:true,owner,active:true,s:victim.s,x:victim.x-side*.2,length:2,width:2});
  const scene=new Scene(), refScene=new Scene();
  const view=createRaceVisuals(scene,course,race,'cafecito');
  // Same racers, speed, rings, course and physical transforms; leave out only
  // combat events in the reference to isolate animation and burst geometry.
  const reference={...s,events:[]},ref=createRaceVisuals(refScene,course,reference,'cafecito');
  const received=rival?view.player:view.rival,quiet=rival?ref.player:ref.rival;
  const body=received.getObjectByName(victim.id),base=quiet.getObjectByName(victim.id);
  const craft=g=>g.getObjectByName('Hull, saddle and controls')??g.getObjectByName('Authored hull and fittings');
  const coords=(rig,name)=>rig.worldToLocal(rig.getObjectByName(name).getWorldPosition(new Vector3()));
  const distance=name=>coords(body,name).distanceTo(coords(base,name));
  const mesh=sc=>sc.getObjectByName('Spray, splinters and hit fragments');
  let maxHand=0,maxFoot=0,maxNeck=0,maxGrip=0,peakGlow=0,lastGlow=0,spraySample,landed,receipt;
  let first,windup,finished=false;
  try{
    for(let tick=0;tick<340;tick++){
      race.step(H,{throttle:true,bash:owner==='player'&&attack==='bash'&&tick===0});
      const hit=s.events.find(e=>e.actor===owner&&e.kind===attack);
      windup??=s.events.find(e=>e.actor===owner&&e.kind==='strike-windup');
      if(hit&&!first){first=hit.time;landed=hit;}
      const beat=view.update(s,s.time,{sampleContact:true});if(beat?.actor===owner)receipt=beat;
      Object.assign(reference,s,{events:[]});ref.update(reference,s.time,{sampleContact:true});
      if(!hit)continue;
      const age=s.time-first;
      maxHand=Math.max(maxHand,distance('Hand '+side));
      maxGrip=Math.max(maxGrip,distance('Hand '+(-side)));
      maxFoot=Math.max(maxFoot,distance('Foot 1'),distance('Foot -1'));
      maxNeck=Math.max(maxNeck,distance('Neck'));
      const flash=craft(received).material.emissive.r-craft(quiet).material.emissive.r;
      if(age<1.48)peakGlow=Math.max(peakGlow,flash);
      lastGlow=flash;
      if(!miss&&!spraySample&&age>=.12){
        const live=mesh(scene),plain=mesh(refScene),added=live.count-plain.count;
        assert(added>=22 && added<=30); // Banked hulls may shed different numbers of ambient chine flecks.
        const p=landed.targetPose,h=p.heading;
        const targetX=p.x,targetS=p.s;
        let least=Infinity,highest=-Infinity;
        const matrix=new Matrix4();
        for(let i=live.count-26;i<live.count;i++){
          live.getMatrixAt(i,matrix);
          const [x,y,z]=new Vector3().setFromMatrixPosition(matrix).toArray();
          const outward=-side*((x-targetX)*Math.cos(h)+(z+targetS)*Math.sin(h));
          least=Math.min(least,outward);highest=Math.max(highest,y);
        }
        assert(least>.25);
        spraySample={count:26,netNewInstances:added,minDistanceFromVictimCentreM:round(least),topY:round(highest)};
      }
      if(age>=1.52){
        assert(Math.abs(lastGlow)<1e-8);
        assert(distance('Hand '+side)<1e-6);
        finished=true;break;
      }
    }
    assert(finished);
    assert(maxGrip<1e-6);
    if(miss){assert(!receipt&&!landed.hit);assert(maxNeck<1e-7&&maxHand<1e-7&&peakGlow===0);}
    else {
      assert(landed.hit&&maxHand>.35&&maxNeck>.12&&maxFoot<1e-6&&peakGlow>.2,JSON.stringify({owner,attack,side,maxHand,maxGrip,maxFoot,maxNeck,peakGlow}));
      if(attack!=='stink-hit')assert(receipt?.presented&&receipt.reached);
    }
    return {owner,attack,side,miss,actor:actor.id,target:victim.id,windup:windup?.time,
      impact:first,receipt:receipt?.region??receipt?.kind,freeHandM:round(maxHand),barHandM:round(maxGrip),
      neckM:round(maxNeck),feetM:round(maxFoot),hullEmissivePeak:round(peakGlow),spray:spraySample};
  }finally{view.dispose();ref.dispose();}
}
function regularRide(){
  const race=createRace(course,'cafecito'),s=race.state,view=createRaceVisuals(new Scene(),course,race,'cafecito'),play=impactPlayback();
  race.idle(3);
  let stage=0,turnAt,kickAt,missAt,raised=0;
  const contacts=[];
  try{
    for(let i=0;i<720;i++){
      const ms=i*1000/60,boosted=s.events.some(e=>e.kind==='kick'&&e.hit&&e.actor==='player');
      const bash=stage===0 && s.time>=.65 && s.actionReady.strike;
      const kick=stage===1 && turnAt && s.actionReady.kick && Math.abs(s.rival.s-s.s)<1.5;
      const miss=stage===2 && boosted && !s.inReach && s.time>kickAt+1.52;
      if(bash)stage=1;
      if(kick){stage=2;kickAt=s.time;}
      if(miss){stage=3;missAt=s.time;}
      race.step(1/60,{throttle:true,bash:bash||miss,kick:!!kick,steer:s.time>=turnAt && s.time<turnAt+.24?1:0});
      if(!play.holding(ms,false)){
        const state=Object.create(s);
        state.time=s.waveTime;state.raceTime=s.time;
        state.events=s.events.map(e=>onWaveClock(e,s.waveTime-s.time));
        const beat=view.update(state,s.waveTime,{sampleContact:true});
        if(beat?.presented&&beat.reached){
          contacts.push({kind:beat.kind,time:beat.time-3,gapM:round(beat.gapM),region:beat.region});
          play.contact(beat,ms,false);
        }
      }
      if(stage===1 && view.potWindup())raised++;
      if(!turnAt && play.latest?.resumedMs)turnAt=s.time;
      if(missAt&&s.time>missAt+.8)break;
    }
    assert.deepEqual(s.events.filter(e=>['bash','kick'].includes(e.kind)&&e.actor==='player').map(e=>e.hit),[true,true,false]);
    assert.deepEqual(contacts.map(e=>e.kind),['bash','kick']);
    assert(contacts[0].region.includes('arm')&&['thigh','hip'].includes(contacts[1].region));
    assert(raised>=7&&raised<=9);
    return {sampleHz:60,raisedPotFrames:raised,contacts,missTime:missAt};
  }finally{view.dispose();}
}
console.log(JSON.stringify({ride:regularRide(),victims:[victimCheck('player','bash',1),victimCheck('rival','bash',-1),
  victimCheck('player','bash',1,true),victimCheck('player','stink-hit',1)]},null,2));
