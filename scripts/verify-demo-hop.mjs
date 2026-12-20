// Unit checks of the public motor. Isolated fixture contacts are not dock proofs.
import assert from 'node:assert/strict';
import raw from '../data/rides/eureka-demo.json' with {type:'json'};
import {createRace,FIXED_STEP as dt} from '../app/race.js';
import {decorateEurekaDemo} from '../app/eureka-encounters.js';
import {createAtlasNavigation} from '../app/atlas-navigation.js';
import {angleDifference} from '../app/loop.js';
const course=decorateEurekaDemo(raw),nav=createAtlasNavigation(course);
const motion=createRace(course),s=motion.state;
motion.step(0,{jump:true});
motion.step(.075,{});
assert.ok(s.pitch<-.09 && s.carveHopHeight<0,'Preload the bow');
motion.step(.35,{});
assert.ok(s.carveHopHeight>.45 && !s.carveSide && !s.airborne,'Unassisted hop from rest');
motion.step(.6,{});
assert.equal(s.carveHopHeight,0);
motion.reset();
motion.step(.7,{jump:true,steer:-.2});
assert.equal(s.carveSide,0,'Jump alone cannot request a carve');
motion.step(0,{});
motion.step(0,{jump:true});
motion.step(.2,{});
assert.equal(s.events.filter(e=>e.kind==='jump').length,2,'Buffer a tap just before splashdown');
motion.step(.56,{});
motion.step(.95,{jump:true});
assert.equal(s.events.filter(e=>e.kind==='jump').length,3);
motion.step(1,{jump:true});
assert.equal(s.events.filter(e=>e.kind==='jump').length,3,'No auto-repeat');
for(const side of [-1,1]){
  motion.reset();s.speed=40;
  motion.step(.18,{steer:side,carve:true,throttle:true});
  assert.equal(s.carveSide,side);
  assert.ok(s.carveCharge>.23);
  assert.equal(s.events.filter(e=>e.kind==='carve-hop').length,1);
}
function contact(jump,feature,distance=12){
  const p=nav.sample(distance);
  const fixture={id:'fixture',kind:'obstacle',feature,active:true,x:p.x,s:p.s,width:8,length:2,side:1,yaw:p.heading};
  const test={...course,raceDressing:{objects:[fixture]}};
  const race=createRace(test),s=race.state;
  s.speed=65;
  for(let tick=0;tick<100;tick++)race.step(dt,{throttle:true,jump});
  return s.events.filter(e=>e.actor==='player' && e.objectId==='fixture').map(e=>e.kind);
}
assert.deepEqual(contact(true,'dock'),['hop-clear']);
assert.ok(contact(false,'dock').includes('head-on'));
assert.ok(contact(true,'lift').includes('head-on'));
assert.ok(!contact(true,'dock',17).includes('hop-clear'),'Stern still on deck');
function ramp(when,sloppy=false){
  const race=createRace(course),s=race.state;
  const lip=course.atlas.connectors[0].stationM;
  let fired=false,whipped=false;
  for(let tick=0;tick<120*105;tick++){
    const m=s.atlasCursor.routeM;
    const aim=nav.sample(m+15);
    const steer=angleDifference(Math.atan2(aim.x-s.x,aim.s-s.s),s.heading)*2.6;
    const jump=!fired && (lip-m)<=s.speed*.44704*when;
    fired||=jump;
    const brake=sloppy && s.airborne && s.pitch<-.16;
    race.step(dt,{steer,throttle:!brake,brake,jump});
    whipped||=s.trick?.kind==='whip';
    const landing=s.events.find(e=>e.kind==='landing' && e.actor==='player');
    if(landing)return {whipped,...landing,speed:s.speed};
  }
  throw Error('No landing');
}
const clean=ramp(.12),late=ramp(-.10),sloppy=ramp(.08,true),early=ramp(.4);
console.log(JSON.stringify({clean,late,sloppy,early},null,2));
for(const result of [clean,late]){
  assert.ok(result.whipped && result.clean && result.showboat);
  assert.ok(result.bonus===.24 && result.power===.055);
}
assert.ok(sloppy.whipped && !sloppy.clean && sloppy.speed>0 && !sloppy.bonus);
assert.ok(!early.whipped && !early.bonus);
