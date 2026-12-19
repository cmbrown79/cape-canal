// Device inputs through the Eureka motor, including a single long render frame.
import assert from 'node:assert/strict';
import raw from '../data/rides/eureka-demo.json' with {type:'json'};
import {decorateEurekaDemo} from '../app/eureka-encounters.js';
import {createRace} from '../app/race.js';
import {createRaceInput,tiltValues} from '../app/ride-controls.js';
import {floatingStick} from '../app/thumb.js';
const course=decorateEurekaDemo(raw);
function turn(scheme,amount,ms=75,split=false){
  const race=createRace(course,'mr-o'),p=race.state;
  p.speed=52;
  const heading=p.heading,input=createRaceInput(undefined,scheme);
  if(scheme==='KEYS')input.press('key',scheme,amount<0?'left':'right',1,0);
  if(scheme==='TILT')input.setTilt(tiltValues({roll:amount,pitch:60},{roll:0,pitch:60}));
  if(scheme==='TOUCH'){
    const zone=new EventTarget();
    zone.dataset={};zone.firstElementChild={style:{setProperty(){}}};
    floatingStick(zone,(steer,gas,carve)=>input.setTilt({steer,throttle:gas,carve}));
    for(const [type,x] of [['pointerdown',0],['pointermove',amount*64]])
      zone.dispatchEvent(Object.assign(new Event(type),{pointerId:1,button:0,clientX:x,clientY:0}));
  }
  if(split)for(let n=0;n<ms;n+=5)input.stepRace(race,n,n+5);
  else input.stepRace(race,0,ms);
  const lock=p.steeringLock,deg=(p.heading-heading)*180/Math.PI;
  input.release('key',ms);input.setTilt({steer:0,throttle:0});
  input.stepRace(race,ms,ms+25);
  assert.equal(p.steeringLock,0);
  return {lock,deg};
}
const runs={tap:turn('KEYS',1),held:turn('KEYS',1,200),touchNoise:turn('TOUCH',.17),
  touchHalf:turn('TOUCH',.5),touchFull:turn('TOUCH',1),tiltNoise:turn('TILT',2),
  tiltHalf:turn('TILT',8.5),tiltFull:turn('TILT',15)};
console.log(JSON.stringify(runs,null,2));
assert.deepEqual(turn('KEYS',1,75,true),runs.tap);
assert.ok(runs.tap.deg>1.5 && runs.tap.deg<4,'a 75 ms tap at 52 mph should be a small correction');
assert.equal(runs.held.lock,1);
assert.equal(runs.touchNoise.lock,0);
assert.ok(runs.touchHalf.lock>.20 && runs.touchHalf.lock<.32);
assert.equal(runs.tiltNoise.lock,0);
assert.ok(runs.tiltHalf.lock>.29 && runs.tiltHalf.lock<.35);
assert.equal(runs.touchFull.lock,1);
assert.equal(runs.tiltFull.lock,1);
for(const [scheme,value] of [['KEYS',1],['TOUCH',.5],['TILT',8.5]])
  assert.equal(turn(scheme,-value).lock,-turn(scheme,value).lock);

// The whole tap can arrive between paints. Apply it once, then release
// immediately. A reversal starts a fresh ramp on the opposite side.
const keys=createRaceInput(),race=createRace(course,'mr-o');
race.state.speed=52;
const start=race.state.heading;
let before=keys.read(0);
keys.press('right','KEYS','right',1,0);keys.recordDrive(0,before);
before=keys.read(75);
keys.release('right',75);keys.recordDrive(75,before);
keys.stepRace(race,0,100);
assert.ok(Math.abs((race.state.heading-start)*180/Math.PI-runs.tap.deg)<1e-6);
assert.equal(race.state.steeringLock,0);
keys.press('right','KEYS','right',1,100);
keys.stepRace(race,100,300);
assert.equal(race.state.steeringLock,1);
keys.release('right',300);keys.press('left','KEYS','left',1,300);
keys.stepRace(race,300,325);
assert.ok(race.state.steeringLock<-.2 && race.state.steeringLock>-.4);
