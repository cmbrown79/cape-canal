// Run with Node against the vendored Three.js meshes and the actual Eureka race.
import {isolateRace} from './race-fixture.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Scene,Vector3} from '../vendor/three.module.js';
import {createRace,FIXED_STEP} from '../app/race.js';
import {createRaceVisuals} from '../app/race-visuals.js';
import {makeRider,makeSki} from '../app/cast.js';
import {attachSignature,signatureContactAge} from '../app/signature.js';
import {strikeDuration} from '../app/race-combat.js';
import {impactPlayback} from '../app/impact-playback.js';
import {roster} from '../app/roster.js';

const course=JSON.parse(readFileSync(new URL('../data/eureka.json',import.meta.url)));
const round=n=>Number(n.toFixed(5));
const coords=v=>v.toArray().map(round);
const at=(o)=>o.getWorldPosition(new Vector3());
const ids=roster.flatMap(r=>r.variants?r.variants.map(v=>v.modelId):[r.id]);

function rigChecks(){
  let maxIdleError=0, maxOffHandError=0, maxFootError=0, minKickTravel=Infinity;
  const taunts=[0,1.4,.73,.18];
  for(const id of ids){
    const actor=makeRider(id,{riding:true}), reference=makeRider(id,{riding:true});
    const original=actor.userData.animate, sig=attachSignature(actor,id,{riding:true});
    if(id==='moretti'){
      assert.equal(sig,undefined);assert.equal(actor.userData.animate,original);
      assert.deepEqual(makeSki(id).children,[]);continue;
    }
    if(id==='king-carlos'){
      const palm=actor.getObjectByName('Hand -1'),offHand=actor.getObjectByName('Hand 1');
      actor.userData.animate(.3,0,0,{});
      const grip=at(palm),fixed=at(offHand);
      actor.userData.animate(.3,0,0,{pulseAge:.3});
      assert(actor.getObjectByName('Open pulse hand').visible);
      assert(at(palm).distanceTo(grip)>.18 && at(offHand).distanceTo(fixed)<1e-7);
      actor.userData.animate(.3,0,0,{pulseAge:.9});
      assert(!actor.getObjectByName('Open pulse hand').visible && at(palm).distanceTo(grip)<1e-7);
      sig.dispose();continue;
    }
    const tablet=id==='ipadkid',tableware=id==='euro-hans'||id==='euro-greta';
    const referenceKit=(tablet||tableware)?attachSignature(reference,id,{riding:true}):null;
    const carrier=id==='couple'?actor.getObjectByName('Passenger'):actor;
    const other=id==='couple'?reference.getObjectByName('Passenger'):reference;
    function error(name){return at(carrier.getObjectByName(name)).distanceTo(at(other.getObjectByName(name)));}
    for(const side of [-1,1])for(const lean of [-1,0,1])for(const tauntTime of taunts){
      const t=.64+tauntTime;
      reference.userData.animate(t,lean,0,referenceKit?{tauntTime}:tauntTime);
      actor.userData.animate(t,lean,0,{tauntTime});
      const neutralFoot=at(carrier.getObjectByName('Foot '+side));
      for(const kind of ['bash','kick']){
        const age=signatureContactAge(id,kind);
        for(const f of [.04,.45,.8,1,1.27,1.6]){
          actor.userData.animate(t,lean,0,{kind,side,age:age*f,tauntTime});
          // The tablet normally occupies its own hand and passes between hands.
          if(tableware){
            // A backhand crosses the bow without moving the stein or tray into the other hand.
            const grippingHand=carrier.getObjectByName('Hand -1');
            assert.equal(grippingHand.getObjectById(sig.prop.id),sig.prop);
            maxOffHandError=Math.max(maxOffHandError,error('Hand 1'));
          }else if(!tablet||kind==='kick'||side>0)maxOffHandError=Math.max(maxOffHandError,error('Hand '+(-side)));
          else if(f===1){
            const pos=carrier.worldToLocal(at(carrier.getObjectByName('Hand 1')));
            assert(pos.distanceTo(new Vector3(.32,.67,.39))<1e-5);
            assert.equal(sig.prop.parent.name,'Hand -1');
          }
          maxFootError=Math.max(maxFootError,error('Foot '+(-side)));
          if(kind==='bash')maxFootError=Math.max(maxFootError,error('Foot '+side));
          if(id==='couple')for(const s of [-1,1])for(const joint of ['Hand','Foot']){
            const name=joint+' '+s;
            assert(at(actor.getObjectByName('Driver').getObjectByName(name)).distanceTo(at(reference.getObjectByName('Driver').getObjectByName(name)))<1e-8);
          }
          if(f===1){
            const tip=sig.contactPoint(kind,side,new Vector3());
            assert(tip.toArray().every(Number.isFinite));
            if(kind==='kick')minKickTravel=Math.min(minKickTravel,side*(at(carrier.getObjectByName('Foot '+side)).x-neutralFoot.x));
          }
        }
        actor.userData.animate(t,lean,0,{tauntTime});
        for(const s of [-1,1]){
          maxIdleError=Math.max(maxIdleError,error('Foot '+s),error('Hand '+s));
        }
      }
    }
    referenceKit?.dispose();sig.dispose();
  }
  assert(maxFootError<1e-7&&maxOffHandError<1e-7&&maxIdleError<1e-7);
  assert(minKickTravel>.16);
  return {models:ids.length,maxOffHandErrorM:round(maxOffHandError),maxPlantedFootErrorM:round(maxFootError),
    maxReturnedHandOrFootErrorM:round(maxIdleError),minOutwardKickTravelM:round(minKickTravel),moretti:'original animator and empty ski'};
}

function outcome(kind,wantHit,low=false,side=1,diverging=false){
  const race=createRace(course,'cafecito'),state=race.state, scene=new Scene();
  const view=createRaceVisuals(scene,course,race,'cafecito'),playback=impactPlayback();
  const actor=view.player.getObjectByName('cafecito'),socket=(kind==='kick'?'Foot ':'Hand ')+(-side);
  let input=null,receipt=null,holds=0,clockDuringHold=0,positionDuringHold=0,priorPosition;
  let presentedTime=0,peakCameraKick=0;
  const poses=[],beat=signatureContactAge('cafecito',kind);
  const phases=[['start',0],['wind-up',beat*.56],['contact',beat],['follow-through',beat+.22],['returned',strikeDuration('cafecito',kind)+.03]];
  try{
    // Start underway in a clear reach. Force only the initial lane geometry,
    // then leave movement, strike resolution, and both rigs on their normal clocks.
    state.s=state.rival.s=32;
    state.speed=state.rival.speed=45;
    state.rival.x=state.x+(wantHit?1.75:7)*side;
    for(let tick=1;tick<120*40;tick++){
      const across=(state.rival.x-state.x)*Math.cos(state.heading)-(state.rival.s-state.s)*Math.sin(state.heading);
      const press=!input&&tick>5&&(side>0||across<-.15)&&state.actionReady[kind==='kick'?'kick':'strike']===wantHit;
      if(diverging && input)state.rival.s=state.s+8;
      const n=state.events.length;
      race.step(FIXED_STEP,{throttle:true,steer:0,[kind]:press});
      if(press)input=state.events.slice(n).find(e=>e.kind==='strike-windup'&&e.action===kind&&e.actor==='player');
      const ms=tick*FIXED_STEP*1000;
      if(playback.holding(ms,low)){
        holds++;clockDuringHold+=FIXED_STEP;positionDuringHold+=state.s-priorPosition;
      }else{
        const contact=view.update(state,state.time,{sampleContact:true,lowEffects:low});
        presentedTime=contact?.time??state.time;
        if(contact){
          assert(!receipt);receipt=contact;
          assert.equal(contact.kind,kind);assert.equal(contact.actor,'player');
          assert(Math.abs(contact.time-input.time-beat)<1e-8);
          if(contact.presented&&contact.reached)playback.contact(contact,ms,low);
          peakCameraKick=playback.recoil(ms,low);
        }
      }
      priorPosition=state.s;
      if(!input)continue;
      const age=state.time-input.time;
      while(phases.length&&age+1e-9>=phases[0][1]){
        const [phase]=phases.shift(),pos=at(actor.getObjectByName(socket));
        poses.push({phase,simulationAge:round(age),poseAge:round(presentedTime-input.time),limbInRiderM:coords(actor.worldToLocal(pos)),
          actorYawRad:round(view.player.rotation.y),victimRollRad:round(view.rival.rotation.z),visibleVictimRings:
            view.rival.getObjectByName('Stern life rings').children.filter(r=>r.visible).length});
      }
      if(!phases.length)break;
    }
    const verdict=state.events.find(e=>e.kind===kind&&e.startedAt===input?.time);
    assert.equal(verdict?.hit,wantHit&&!diverging);assert.equal(input.side,side);assert.equal(!!receipt,wantHit&&!diverging);assert.equal(poses.length,5);
    assert.equal(holds>0,wantHit&&!low&&!diverging);
    if(receipt){assert.equal(receipt.reached,!diverging);assert.equal(receipt.presented,true);}
    if(wantHit&&side<0&&!diverging)assert.equal(receipt.region,kind==='kick'?'thigh':'upper arm near shoulder');
    if(holds){
      assert(clockDuringHold>0&&positionDuringHold>0,JSON.stringify({kind,side,diverging,holds,clockDuringHold,positionDuringHold,input,receipt}));
      assert.equal(Math.sign(peakCameraKick),side);
    }else assert.equal(peakCameraKick,0);
    assert.equal(poses[0].visibleVictimRings-poses[2].visibleVictimRings,wantHit&&!diverging?1:0);
    assert.equal(playback.recoil(1e6,low),0);
    return {input,verdict,lowEffects:low,receipt,cameraKickM:peakCameraKick,holdMs:playback.latest?.holdMs??0,held120HzFrames:holds,
      simSecondsThroughHold:round(clockDuringHold),distanceThroughHoldM:round(positionDuringHold),poses};
  }finally{view.dispose();}
}
function lateContactChecks(){
  const race=createRace(course,'cafecito'),state=race.state;
  const view=createRaceVisuals(new Scene(),course,race,'cafecito');
  const pirate=view.rival.getObjectByName('gasparilla'),reference=makeRider('gasparilla',{riding:true});
  const checks=[];
  try{
    for(const lowEffects of [false,true])for(const kind of ['bash','kick']){
      race.reset();isolateRace(race);race.idle(3);race.step(.65,{throttle:true});view.update(state,state.waveTime);
      race.step(FIXED_STEP,{throttle:true,[kind]:true});
      view.update(state,state.waveTime,{sampleContact:true,lowEffects});
      const beat=state.waveTime+signatureContactAge('cafecito',kind);
      race.step(signatureContactAge('cafecito',kind)+.30,{throttle:true});
      const contact=view.update(state,state.waveTime,{sampleContact:true,lowEffects});
      assert(contact?.presented&&contact.reached&&Math.abs(beat-contact.time)<1e-7);
      reference.userData.animate(beat,-(state.rival.lean||0));
      function displacement(name){
        const local=pirate.worldToLocal(at(pirate.getObjectByName(name)));
        return local.distanceTo(at(reference.getObjectByName(name)));
      }
      const supportError=Math.max(...['Waist','Hip -1','Hip 1','Foot -1','Foot 1','Hand -1','Hand 1'].map(displacement));
      const neckMovement=displacement('Neck');
      assert(supportError<1e-7&&neckMovement>(lowEffects?.04:.14));
      checks.push({kind,lowEffects,lateBySeconds:round(state.waveTime-beat),region:contact.region,
        gapM:round(contact.gapM),victimNeckMovementOnRigM:round(neckMovement),supportErrorM:round(supportError)});
    }
    return checks;
  }finally{view.dispose();}
}
function wallClockChecks(){
  const samples=[];
  for(const kind of ['bash','kick'])for(const hz of [8,12,30,60,120,144]){
    const playback=impactPlayback(),start=1000,dt=1000/hz;
    playback.contact({kind,side:-1},start,false);
    const hold=playback.latest.holdMs;
    let frame=1;
    while(playback.holding(start+frame*dt,false))frame++;
    assert(frame>=2 && frame===Math.min(kind==='kick'?3:2,Math.max(2,Math.ceil(hold/dt))));
    assert.equal(playback.latest.heldFrames,frame-1);
    assert.equal(playback.latest.firstHeldMs,start+dt);
    assert.equal(playback.latest.resumedMs,start+frame*dt);
    assert(playback.recoil(start,false)<0);
    assert(Math.abs(playback.recoil(start+hold+200,false))<.015);
    assert.equal(playback.recoil(start+hold+321,false),0);
    samples.push({kind,hz,firstResumedFrame:frame,firstResumedMs:round(frame*dt)});
    playback.contact({kind,side:1},start+1000,false);
    assert.equal(playback.holding(start+1001,true),false);
    assert.equal(playback.recoil(start+1002,false),0);
    playback.reset();assert.equal(playback.latest,null);
  }
  return samples;
}
console.log(JSON.stringify({course:course.name,measurement:'Fixed-step inputs and Three.js scene geometry, CPU sampled at 120 Hz',
  wallClock:wallClockChecks(),lateContacts:lateContactChecks(),rig:rigChecks(),outcomes:[outcome('bash',true),outcome('kick',true),outcome('bash',false),outcome('kick',false),outcome('kick',true,true),outcome('bash',true,false,-1),outcome('kick',true,false,-1),outcome('bash',true,false,-1,true),outcome('kick',true,false,-1,true)]},null,2));
