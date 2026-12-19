import assert from 'node:assert/strict';
import {createRace,FIXED_STEP as dt} from '../app/race.js';
import {makeRider} from '../app/cast.js';
import {attachSignature,signatureContactAge} from '../app/signature.js';
import {Vector3} from '../vendor/three.module.js';

const lane={length:3000,waterType:'FRESH',sections:[{s:0,left:-100,right:100},{s:3000,left:-100,right:100}]};
for(const kind of ['bash','kick'])for(const side of [-1,1])for(const lean of [-1,0,1]){
  const race=createRace(lane,'mick'), s=race.state;
  // A press and an opposite lean between display frames must not reverse the strike.
  race.step(0,{[kind]:true,strikeSide:lean});
  for(let i=0;i<65;i++){
    Object.assign(s,{x:0,s:100,speed:45,heading:0});
    Object.assign(s.rival,{x:side*2,s:100,y:s.y,speed:45,heading:0});
    race.step(dt,{throttle:true,strikeSide:-lean});
  }
  const hit=s.events.find(e=>e.actor==='player'&&e.kind===kind);
  assert.equal(hit.side,lean||side);
  assert.equal(hit.hit,!lean||side===lean);
  assert.ok(Math.abs(hit.time-hit.startedAt-signatureContactAge('mick',kind))<=dt);
}

for(const kind of ['bash','kick'])for(const side of [-1,1]){
  const actor=makeRider('mick',{riding:true}),rig=attachSignature(actor,'mick',{riding:true});
  const beat=signatureContactAge('mick',kind);
  const position=age=>{
    actor.userData.animate(1,0,0,{kind,side,age});
    return actor.getObjectByName((kind==='kick'?'Foot ':'Hand ')+side).getWorldPosition(new Vector3());
  };
  const rest=position(0),wind=position(.16),reach=position(beat),hang=position(beat+.06),follow=position(beat+.22);
  assert.ok(wind.distanceTo(rest)>.08 && reach.distanceTo(wind)>.16);
  assert.ok(reach.distanceTo(hang)<.02);
  assert.ok(follow.distanceTo(rest)>.14 && follow.distanceTo(reach)>.02);
  assert.ok(position(beat+.55).distanceTo(rest)<1e-6);
  rig.dispose();
  console.log(kind,side,{contact:beat,windM:wind.distanceTo(rest),outwardM:side*(reach.x-rest.x),followM:follow.distanceTo(rest)});
}
