// Follow the same binding, input reducer and fixed-step motor as the ride.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createBindings,createRaceInput} from '../app/ride-controls.js';
import {createRace,FIXED_STEP} from '../app/race.js';
import {angleDifference} from '../app/loop.js';

const baseline=process.argv.includes('--baseline');
const cases=[
  ['KEYS','KeyS','eureka',1],['KEYS','ArrowDown','rides/bikini',1],
  ['TOUCH','brake','rides/weir-run',1],['TILT','brake','rides/weir-run',1],
  ['PAD','B6','rides/weir-run',.5],['KEYS','KeyQ','rides/weir-run',1]
];
const rows=[];
for(const [scheme,token,track,pressure] of cases){
  const course=JSON.parse(readFileSync(new URL('../data/'+track+'.json',import.meta.url)));
  const bindings=createBindings();
  if(token==='KeyQ')bindings.assign('KEYS','brake',0,token);
  const input=createRaceInput(bindings,scheme);
  const race=createRace(course,'cafecito'),s=race.state;
  const device=scheme==='TILT'?'TOUCH':scheme;
  const brake=device==='TOUCH'?'brake':input.action(scheme,token);
  const gas=device==='PAD'?'B7':device==='KEYS'?'KeyW':'throttle';
  const press=(id,a,v=1)=>input.press(id,device,a,v,s.time*1000);
  const release=id=>input.release(id,s.time*1000,false);
  const run=ticks=>{for(let i=0;i<ticks;i++)race.step(FIXED_STEP,input.read(s.time*1000));};
  if(scheme==='TILT')input.setTilt({steer:0,throttle:.8});
  else press(gas,'throttle');
  run(120);
  const entryMPH=s.speed;
  release(gas);press(token,brake,pressure);
  let brakingTicks=0;
  while(s.speed>.001 && brakingTicks++<250)run(1);
  const x=s.x,z=s.s,h=s.heading,gates=s.loop?.passed??0;
  run(75);
  const projection=(s.x-x)*Math.sin(h)+(s.s-z)*Math.cos(h);
  const reverse=s.reverseSpeed??0;
  if(scheme==='TILT')input.setTilt({steer:1,throttle:.8});
  else press('turn','right');
  run(60);
  const turnDeg=angleDifference(s.heading,h)*180/Math.PI;
  const gatesBacking=(s.loop?.passed??0)-gates;
  release('turn');release(token);
  if(scheme==='TILT')input.setTilt({steer:0,throttle:0});
  run(60);
  const released=s.reverseSpeed??0;
  if(scheme==='TILT')input.setTilt({steer:0,throttle:1});
  else press(gas,'throttle');
  run(60);
  rows.push({scheme,token,track,pressure,entryMPH,brakingTicks,asternM:-projection,
    reverseMPH:reverse,turnDeg,gatesBacking,released,forwardMPH:s.speed});
}
// Hold the bars all the way over from forward speed through a complete brake-to-reverse.
const course=JSON.parse(readFileSync(new URL('../data/rides/weir-run.json',import.meta.url)));
const race=createRace(course,'cafecito'),input=createRaceInput(createBindings());
input.press('w','KEYS','throttle',1,0);
race.step(1,input.read(0));
input.release('w',1000,false);
input.press('s','KEYS','brake',1,1000);
input.press('d','KEYS','right',1,1000);
const forwardAtBrake=race.state.speed;
race.step(2.5,input.read(1000));
const fullLock={forwardAtBrake,reverseAfterHolding:race.state.reverseSpeed,forwardAtEnd:race.state.speed};
if(!baseline)assert(fullLock.reverseAfterHolding>2 && !fullLock.forwardAtEnd,JSON.stringify(fullLock));
console.log(JSON.stringify({cases:rows,fullLock},null,2));
if(!baseline)for(const row of rows){
  assert(row.entryMPH>10 && row.brakingTicks<250,JSON.stringify(row));
  assert(row.asternM>.35 && row.reverseMPH>2 && row.reverseMPH<=6,JSON.stringify(row));
  assert(row.turnDeg < -1 && !row.gatesBacking,JSON.stringify(row));
  assert(row.released===0 && row.forwardMPH>5,JSON.stringify(row));
}
