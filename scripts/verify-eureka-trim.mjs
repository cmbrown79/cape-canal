import {isolateRace} from './race-fixture.mjs';
import assert from 'node:assert/strict';
import raw from '../data/rides/eureka-demo.json' with {type:'json'};
import {createRace,FIXED_STEP as dt} from '../app/race.js';

function run(press,trim='none'){
  const race=isolateRace(createRace(raw,'mick'),0),s=race.state;
  for(let i=360;i>0;i--){
    race.prepareLaunch(dt,{throttle:i/120<=press},i/120);
    race.idle(dt);
  }
  let lastTap=-1;
  const speeds=[];
  for(let i=0;i<480;i++){
    const carve=trim==='green'?s.demoDuel.green && s.time-lastTap>.3:trim==='miss' && i===103;
    if(carve)lastTap=s.time;
    race.step(dt,{throttle:true,carve});
    if(i%120===119)speeds.push(s.speed);
  }
  const result={press,trim,launch:s.slipstream.launch,speeds,
    trims:s.events.filter(e=>e.kind==='demo-trim').map(e=>[e.time,e.clean])};
  console.log(JSON.stringify(result));
  return result;
}
const clean=run(1.8),early=run(2.8),late=run(.4),hits=run(.4,'green'),miss=run(.4,'miss');
assert.equal(clean.launch,'clean');
assert.equal(early.launch,'bog');
assert.ok(early.speeds[0]<late.speeds[0] && late.speeds[0]<clean.speeds[0]);
assert.ok(hits.trims.length>=2 && hits.trims.every(e=>e[1]));
assert.ok(hits.speeds[2]>late.speeds[2]);
assert.equal(miss.trims[0][1],false);
assert.ok(miss.speeds[0]<late.speeds[0]);

// A wake costs momentum under continuous gas. A short lift settles the bow.
const {stepEurekaTrim}=await import('../app/eureka-encounters.js');
const race=createRace(raw,'mick'),s=race.state;
s.speed=70;
s.atlasCursor.routeM=330;
Object.assign(s.slipstream.wake,{leader:'rival',zone:'rough',intensity:1});
function hold(throttle,ticks){
  let line;
  for(let i=0;i<ticks;i++){
    line={efficiency:1,thrust:1};
    s.time+=dt;
    stepEurekaTrim(raw,s,{throttle},line,dt);
  }
  return {load:s.demoDuel.chop,pitch:s.demoDuel.porpoise,...line};
}
const pinned=hold(true,195),lifted=hold(false,30);
console.log(JSON.stringify({pinned,lifted}));
assert.ok(pinned.load>.9 && pinned.efficiency<1 && Math.abs(pinned.pitch)>.01);
assert.equal(lifted.load,0);
assert.equal(lifted.efficiency,1);
