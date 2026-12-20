// Synthetic mobile events on the production listeners and Eureka motor.
// The physical iPhone's event history is unknown.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import raw from '../data/rides/eureka-demo.json' with {type:'json'};
import {createRace,FIXED_STEP as dt} from '../app/race.js';
import {createBindings,posture} from '../app/ride-controls.js';
import {installRideDevices} from '../app/ride-devices.js';

class Element extends EventTarget {
  dataset={}; children=[]; selectedIndex=0;
  setAttribute(k,v){this[k]=v;}
  replaceChildren(...nodes){this.children=nodes;this.selectedIndex=0;}
  get value(){return this.children[this.selectedIndex]?.value;}
  querySelectorAll(){return [];}
  focus(){}
}
const page=readFileSync(new URL('../ride.html',import.meta.url),'utf8');
const nodes=new Map([...page.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Element()]));
const el=id=>nodes.get(id);
const buttons=Array.from(page.matchAll(/<button\b[^>]*data-input="([^"]+)"/g),m=>{
  const b=new Element();b.dataset.input=m[1];return b;
});
const nav={userAgent:'mobile test',maxTouchPoints:5};
let time=0,requests=0;
const win=Object.assign(new EventTarget(),{navigator:nav,isSecureContext:true,
  DeviceOrientationEvent:{requestPermission:async()=>{requests++;return 'granted';}}});
Object.defineProperty(globalThis,'navigator',{configurable:true,value:nav});
Object.assign(globalThis,{window:win,screen:{orientation:{angle:0}},matchMedia:()=>({matches:true}),
  document:{getElementById:el,body:new Element(),querySelectorAll:()=>buttons},
  Option:class {constructor(label,value){this.value=value;}}});
Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>time}});
el('mapping-device').replaceChildren(new Option('Keyboard','KEYS'));
const emit=(target,type,props)=>target.dispatchEvent(Object.assign(new Event(type),props));
const water=el('water');
water.getBoundingClientRect=()=>({left:0,width:400});
const touch=(type,clientX,pointerId=1)=>emit(water,type,{pointerId,clientX,clientY:300,button:0,pointerType:'touch'});
const down=(x,id)=>touch('pointerdown',x,id);
const up=(x,id)=>touch('pointerup',x,id);
const orient=(beta,gamma)=>emit(win,'deviceorientation',{beta,gamma});
const race=createRace(raw,'mr-o'),p=race.state;
let phase='racing',menu=null;
const device=installRideDevices({canvas:el('water'),bindings:createBindings(),enabled:()=>true,
  phase:()=>phase,menuRoot:()=>menu,advance:()=>{},latch:()=>race.step(0,device.current()),
  full:()=>false,refresh:()=>{}});
const poll=ms=>device.samplePads(time+=ms);
function hold(beta,gamma,count=45,hz=60){
  for(let i=0;i<count;i++){poll(1000/hz);orient(beta,gamma);}
}
const read=()=>{
  const {scheme,tilt,input}=device.telemetry();
  return {scheme,notice:el('tilt-state').textContent,permission:tilt.permission,center:tilt.center,
    steer:input.steer,gas:input.throttle,brake:input.brake};
};
async function approach(repeat){
  race.reset();
  const start={x:-100,s:1462,heading:-1.8};
  Object.assign(p,start);Object.assign(p.atlasCursor.lastWet,start);p.atlasCursor.routeM=raw.atlas.turns.at(-1).m+90;
  p.atlasCursor.clearedConnectors=raw.atlas.connectors.filter(d=>d.stationM<p.atlasCursor.routeM).map(d=>d.id);
  race.step(.75,{});p.speed=40;p.held='cafecito';
  await device.requestMotion();hold(60,0);hold(45,0,12);
  assert.equal(read().gas,1);
  let x,s,press,stall,firstDrop=null;
  for(let tick=0;tick<435;tick++){
    poll(1000*dt);
    if(tick===68){x=p.x;s=p.s;orient(60,0);}
    if(repeat && tick>68 && tick%4===0)orient(60,0);
    if(tick===73){
      stall=Math.hypot(p.x-x,p.s-s);
      down(200,7);
      press=read();
    }
    if(tick===97)up(200,7);
    race.step(dt,device.current());
    if(device.input.scheme!=='TILT')firstDrop??=tick;
  }
  const burst=p.events.filter(e=>e.kind==='item' && e.actor==='player');
  assert.ok(stall<.01 && p.events.some(e=>e.objectId==='lot-548617'));
  assert.deepEqual(burst.map(e=>e.item),['cafecito']);
  const distanceM=Math.hypot(p.x-x,p.s-s);
  assert.ok(distanceM>6 && !p.held);
  const recovery=read();
  hold(45,15,12);
  return {repeat,stall,press,distanceM,firstDrop,recovery,lean:read()};
}
const steady=await approach(true),quiet=await approach(false);
poll(2600);
const lost=read();
await device.requestMotion();orient(60,0);poll(5100);
const silent=read();
await device.requestMotion();orient(null,0);poll(2600);
const absent=read();
const report={steady,quiet,lost,silent,absent,requests};
for(const run of [steady,quiet]){
  assert.equal(run.press.scheme,'TILT');
  assert.equal(run.firstDrop,null,'unwanted stick during recovery');
  assert.equal(run.recovery.notice,run.repeat?'Tilt on':'Tilt granted · Waiting for motion');
  assert.equal(run.recovery.gas,0);
  assert.deepEqual(run.lean.center,{roll:0,pitch:60});
  assert.equal(run.lean.steer,1);assert.equal(run.lean.gas,1);
  assert.equal(run.lean.notice,'Tilt on');
}
for(const state of [lost,silent,absent]){
  assert.equal(state.scheme,'TOUCH');
  assert.equal(state.notice,'Tilt granted · '+(state===absent?'No signal':'Signal lost')+' · Stick');
  assert.equal(state.permission,'granted');
  assert.equal(state.steer+state.gas+state.brake,0);
}
assert.equal(requests,4);

// Replay the same posture samples at the listener and read actual motor lock.
// The clock is synthetic so that host load cannot change the filter response.
await device.requestMotion();
function trace(roll,hz=60){
  phase='countdown';
  orient(60,0);
  device.stageCalibration();
  hold(60,0);
  assert.deepEqual(read().center,{roll:0,pitch:60});
  phase='racing';
  race.reset();p.speed=52;
  return roll.map(angle=>{
    hold(60,angle,1,hz);
    const input=device.current();
    assert.equal(input.throttle+input.brake,0);
    race.step(1/hz,input);
    return p.steeringLock;
  });
}
const halfLock=.3077861033362291; // R191 at 8.5° lean
// At full gas, compare actual yaw against the same motor and steering curve
// with the filter bypassed. Start the yaw clock on the first leaned event.
function yawStep(degrees,bypass=false,landscape=false){
  phase='countdown';
  screen.orientation.angle=landscape?90:0;
  device.stageCalibration();
  if(landscape){hold(0,-60);hold(0,-45,15);}
  else {hold(60,0);hold(45,0,15);}
  phase='racing';
  race.reset();p.speed=52;
  const start=p.heading;
  const yaw=[],lock=[];
  for(let tick=0;tick<18;tick++){
    if(tick%2===0){
      if(landscape)hold(5.99934171347833,-45.316406864814184,1);
      else hold(45,degrees,1);
    }
    const v=device.current();
    assert.equal(v.throttle,1);
    race.step(dt,bypass?{...v,steer:halfLock}:v);
    yaw.push((p.heading-start)*180/Math.PI);
    lock.push(p.steeringLock);
  }
  const firstMs=(values,test)=>{
    const i=values.findIndex(test);
    assert.ok(i>=0);
    return (i+1)*dt*1000;
  };
  screen.orientation.angle=0;
  return {oneDegreeMs:firstMs(yaw,x=>x>=1),yaw100:yaw[11],
    lock90Ms:firstMs(lock,x=>x>=.9*(degrees===15?1:halfLock)),
    carve:p.events.some(e=>e.kind==='carve-hop' && e.actor==='player')};
}
// Same gravity vector in screen coordinates at an 8.5° right lean.
// Rotate the vector before expressing it as device beta/gamma. Swapping
// Euler angles directly would change the physical grip in landscape.
const projection=[[0,60,8.5,45,8.5],
  [90,4.238291894184265,-60.27326255845922,5.99934171347833,-45.316406864814184],
  [180,-60,-8.5,-45,-8.5],
  [270,-4.238291894184265,60.27326255845922,-5.99934171347833,45.316406864814184]].map(([angle,b,g,b2,g2])=>
    ({angle,rest:posture(b,g,angle),gas:posture(b2,g2,angle)}));
const direct=yawStep(8.5,true);
for(const {angle,rest,gas} of projection){
  for(const [reading,pitch] of [[rest,60],[gas,45]]){
    assert.ok(Math.abs(reading.roll-8.5)<1e-8,'lean at '+angle+'° / pitch '+pitch+'°');
    assert.ok(Math.abs(reading.pitch-pitch)<1e-8);
  }
}
function measure(){
  const jitter=Array.from({length:60},(_,i)=>[0,3,3,0,-3,-3][i%6]);
  const rms=values=>Math.sqrt(values.reduce((sum,x)=>sum+x*x,0)/values.length);
  const straight=trace(jitter),turn=trace(jitter.map(x=>x+8.5));
  const step=trace(Array(15).fill(15));
  assert.equal(step.at(-1),1);
  assert.ok(Math.abs(trace(Array(15).fill(-8.5)).at(-1)+halfLock)<1e-6);
  const response=[30,60,120].map(hz=>{
    const n=hz/3;
    const lock=trace([15,-15,0].flatMap(x=>Array(n).fill(x)),hz);
    function firstMs(part,meets){
      const i=lock.slice(part*n,(part+1)*n).findIndex(meets);
      assert.ok(i>=0);
      return (i+1)*1000/hz;
    }
    const t90=firstMs(0,x=>x>=.9),reverse=firstMs(1,x=>x<0),release=firstMs(2,x=>x===0);
    assert.ok(t90<=100 && reverse<=34 && release<=67);
    return {hz,t90,reverse,release};
  });
  const ramp=trace(Array.from({length:15},(_,i)=>i+1));
  const fine=trace(Array(15).fill(4));
  const fine90=1+fine.findIndex(x=>x>=.9*fine.at(-1));
  return {step,ramp,response,fine90,half:yawStep(8.5),landscape:yawStep(8.5,false,true),full:yawStep(15),straightRms:rms(straight),straightPeak:Math.max(...straight.map(Math.abs)),
    turnRmsError:rms(turn.slice(12).map(x=>x-halfLock))};
}
assert.equal(el('tilt-standard')['aria-pressed'],'true');
const standard=measure();
assert.ok(standard.straightRms<.002 && standard.turnRmsError<.13);
assert.ok(standard.step[0]>.1 && standard.step[0]<.6 && standard.step[3]>.9);
el('tilt-calm').onclick();
const calm=measure();
assert.ok(calm.step[0]>.1 && calm.step[0]<standard.step[0]);
assert.ok(calm.straightRms<standard.straightRms && calm.turnRmsError<.1);
for(const [mode,result,straight,turn] of [['standard',standard,.000331,.12112],['calm',calm,0,.092]]){
  assert.ok(result.half.oneDegreeMs<=direct.oneDegreeMs+dt*1000+.001,mode+' yaw delay exceeds one motor tick');
  assert.ok(result.half.yaw100>=.85*direct.yaw100,mode+' weak early turn');
  assert.ok(Math.abs(result.landscape.yaw100-result.half.yaw100)<1e-6,mode+' landscape heading');
  assert.ok(result.ramp.at(-1)>.94,mode+' falls behind a 250 ms lean');
  assert.ok(result.fine90>0 && result.fine90<=(mode==='standard'?5:7),mode+' slower 4° correction');
  assert.equal(result.full.carve,false,mode+' full lean should only steer');
  for(const {hz,t90} of result.response)assert.ok(t90<=2000/hz,mode+' step at '+hz+' Hz');
  assert.ok(result.straightRms<=straight && result.turnRmsError<=turn,mode+' regressed on R218 shake');
}
el('tilt-standard').onclick();
assert.ok(Math.abs(trace([15])[0]-standard.step[0])<1e-6);
// A browser can stop emitting as soon as the angle stops changing.
poll(50);
assert.ok(read().steer>.9);
hold(45,15);
hold(60,0,1);poll(50);
assert.equal(read().gas+Math.abs(read().steer),0);

// A timer or a single orientation event is not evidence of a still grip.
phase='countdown';
device.stageCalibration();
orient(43,10);poll(800);
assert.equal(device.telemetry().tilt.calibrated,false);
assert.equal(read().center,null);
function waiting(){
  const v=read();
  assert.equal(v.center,null);
  assert.equal(Math.abs(v.steer)+v.gas+v.brake,0);
  assert.match(v.notice,/Hold steady/);
}
for(let i=0;i<60;i++){
  hold(45,i%2?4:6,1);
  waiting();
}
phase='racing';
for(let i=0;i<60;i++){
  hold(i%2?44:46,5,1);
  waiting();
}
hold(55,-4);
assert.deepEqual(read().center,{pitch:55,roll:-4});
assert.equal(read().gas,0);
hold(40,11,12);
assert.equal(read().gas,1);
assert.equal(read().steer,1);
menu=el('pit');device.reset();
assert.ok(!el('recenter-tilt').hidden);
el('recenter-tilt').onclick();
hold(40,11,9);hold(60,0,32);
waiting();
hold(60,0,12);
assert.deepEqual(read().center,{pitch:60,roll:0});
menu=null;device.reset();hold(60,0,1);
assert.equal(read().gas+Math.abs(read().steer),0);

// A re-center tap in the neutral signal grace period must not hand off
// to the stick between the tap and the next sample.
poll(2600);
menu=el('pit');device.reset();el('recenter-tilt').onclick();poll(16);
assert.equal(read().scheme,'TILT');
assert.equal(read().center,null);
hold(55,3);
assert.deepEqual(read().center,{pitch:55,roll:3});
menu=null;device.reset();

// A real rotation restages both axes. Equivalent angle codes do not.
screen.orientation.angle=-90;
hold(0,40,1);waiting();
hold(0,40);
screen.orientation.angle=270;
hold(-15,25);
assert.ok(read().steer>.999 && read().gas>.999);
hold(0,40,1);poll(200);
assert.equal(Math.abs(read().steer)+read().gas+read().brake,0);
screen.orientation.angle=0;
for(let i=0;i<45;i++)hold(i%2?179.8:-179.8,0,1);
assert.ok(Math.abs(read().center.pitch)>179.9);
assert.equal(read().gas+read().brake,0);

function ready(pitch=60){
  phase='countdown';
  device.stageCalibration();
  hold(pitch,0);
  phase='racing';
  race.reset();p.speed=52;
}
const events=kind=>p.events.filter(e=>e.actor==='player' && e.kind===kind);
const tick=()=>race.step(dt,device.current());
for(const ms of [180,182,183,184]){
  ready();
  down(390);
  const start=time;
  poll(ms);
  device.input.stepRace(race,start,time);
  up(390);tick();tick();
  assert.equal(events('carve-hop').length,1,'lost edge hold released at '+ms+' ms');
  assert.equal(p.carveSide,0);
}
for(const side of [-1,1]){
  ready();
  hold(45,-side*8.5,15);
  const x=200+side*175;
  down(x);poll(179);tick();
  assert.equal(events('strike-windup').length,0);
  assert.equal(p.carveSide,0);
  up(x);tick();
  assert.deepEqual(events('strike-windup').map(e=>e.aimSide),[side],'tap side wins over lean');
  assert.equal(p.carveSide,0);
  assert.equal(device.input.scheme,'TILT');
  assert.equal(read().gas,1);

  for(const lean of [0,-side*8.5]){
    ready();hold(45,lean,15);
    const steer=read().steer;
    down(x);poll(179);tick();
    assert.equal(device.current().carve,false);
    poll(1);tick();
    assert.equal(p.carveSide,side,'edge selects carve direction even against the lean');
    assert.equal(read().steer,steer);
    assert.equal(events('demo-trim').length,0);
    up(x);tick();
    assert.equal(p.carveSide,0);
    assert.equal(events('strike-windup').length,0);
  }
}
ready();
p.held='cafecito';
down(200);poll(179);tick();
assert.equal(p.held,'cafecito');
poll(1);tick();
assert.equal(p.held,null);
p.held='citrus';poll(250);tick();up(200);tick();
assert.equal(p.held,'citrus','one item per hold');
assert.equal(events('item').length,1);
assert.equal(events('strike-windup').length,0);
for(const first of [1,2]){
  for(const charge of [0,1]){
    ready();
    p.charge=charge;p.held='cafecito';
    down(200);poll(40);down(390,2);poll(40);
    const lift=id=>up(id===1?200:390,id);
    lift(first);tick();
    assert.equal(events('super').length,0);
    lift(3-first);tick();
    assert.equal(events('super').length,charge,'two-finger tap only spends full SUPER');
    assert.equal(events('strike-windup').length,0);
    assert.equal(p.held,'cafecito');
    assert.equal(p.carveSide,0);
  }
}
ready();p.charge=1;p.held='cafecito';
const bolt=buttons.find(b=>b.dataset.input==='super');
emit(bolt,'pointerdown',{button:0,pointerId:7});
emit(bolt,'pointerup',{pointerId:7});tick();
assert.equal(events('super').length,0,'the hidden bolt is inert in tilt');
down(25);poll(200);tick();
assert.equal(p.carveSide,-1);
el('ride-recenter').onclick();tick();
waiting();
assert.equal(p.carveSide,-1,'re-centre must not release the other thumb');
hold(52,-3);tick();
assert.deepEqual(read().center,{pitch:52,roll:-3});
up(25);tick();
assert.equal(p.held,'cafecito');
assert.equal(events('strike-windup').length+events('super').length,0);
// A frame spanning the hold threshold must not backdate the carve.
ready();
down(25);
const start=time;
poll(240);
device.input.stepRace(race,start,time);
assert.ok(Math.abs(events('carve-hop')[0].time-.18)<=dt);
down(260,2);poll(50);up(260,2);tick();
assert.equal(p.carveSide,-1);
assert.equal(events('strike-windup')[0].aimSide,1);
touch('lostpointercapture',25);tick();
assert.equal(p.carveSide,0);

for(const x of [10,200]){
  ready();p.held='cafecito';
  down(390);poll(200);tick();
  down(x,2);poll(30);up(390);tick();poll(230);tick();
  if(x===10)assert.equal(p.carveSide,-1,'second thumb can take over');
  else assert.equal(events('item').length,1);
  up(x,2);tick();
}

for(const cancel of ['pointercancel','lostpointercapture','pointermove','pause','rotate','third','timeout']){
  ready();p.held='cafecito';p.charge=1;
  down(200);poll(50);
  if(cancel==='third'||cancel==='timeout'||cancel==='pointercancel')down(25,2);
  if(cancel==='pause'){
    menu=el('pit');device.reset();menu=null;device.reset();
  }else if(cancel==='rotate'){
    screen.orientation.angle=90;orient(0,-60);screen.orientation.angle=0;
  }else if(cancel==='third')down(300,3);
  else if(cancel==='timeout')poll(200);
  else touch(cancel,240);
  up(200);up(25,2);up(300,3);poll(250);tick();
  assert.equal(p.carveSide,0,cancel);
  assert.equal(p.held,'cafecito',cancel);
  assert.equal(events('super').length+events('strike-windup').length,0,cancel);
}
ready();
down(380);poll(100);el('pit-touch').onclick();poll(150);
up(380);down(100);poll(90);up(100);tick();
assert.equal(read().scheme,'TOUCH');
assert.equal(p.carveSide,0);
assert.equal(events('strike-windup').length,0);
await device.requestMotion();
ready();
hold(45,0);hold(56,0,1);tick();
assert.equal(events('jump').length,1,'a snap while still pitched for gas must jump');
assert.ok(read().gas>0 && !read().brake);
hold(45,0,1);tick();
assert.equal(events('jump').length,1);
ready();
hold(45,0);
for(let i=1;i<=9;i++){hold(45+15*i/9,0,1);tick();}
assert.equal(events('jump').length,0,'ordinary lift off the gas');
ready();
hold(45,0);hold(65,0,1);tick();
hold(60,0);race.step(1,device.current());
hold(75,0,1);tick();
assert.equal(events('jump').length,2,'returning to neutral should also rearm a gas flick');
ready();
hold(63,0,9,62.5);
poll(16);orient(75,0);tick();
poll(16);orient(70,0);
assert.equal(events('jump').length,1);
assert.equal(read().brake,0,'a flick must start a new brake window');
ready();
hold(60,0,1);poll(500);orient(60,15);
assert.ok(read().steer<.9,'one sample after sensor silence is not a held lean');
ready();
hold(75,0,1);tick();
assert.equal(events('jump').length,1,'a flick at GO can use the final countdown sample');
for(const feel of ['standard','calm']){
  el('tilt-'+feel).onclick();
  for(const hz of [30,60,120]){
    ready();
    hold(45,8.5,12,hz);
    const pose=beta=>{
      hold(beta,8.5,1,hz);
      const v=device.current();
      assert.equal(v.brake+v.reverse,0,'flick must not brake');
      assert.ok(v.steer>.3 && !v.carve);
      race.step(1/hz,v);
    };
    for(let n=1;n<=hz/30;n++)pose(45+20*n/(hz/30));
    assert.equal(events('jump').length,1,'jump on the rise from full gas');
    for(const pitch of [72,71,66,60,45])pose(pitch);
    assert.equal(events('jump').length,1);
    ready();
    for(let n=0;n<hz/4;n++){
      hold(60+15*n/(hz/4),0,1,hz);
      race.step(1/hz,device.current());
    }
    hold(75,0,hz/3,hz);
    assert.equal(events('jump').length,0,'normal brake is not a flick');
    assert.equal(device.current().brake,1);
    assert.equal(device.current().reverse,1);
    hold(60,0,1,hz);
    assert.equal(device.current().brake,0);
  }
  ready();
  hold(67,0,1);poll(80);
  assert.equal(read().brake,0);
  poll(130);
  assert.ok(read().brake>.35,'sustained brake when a still sensor goes quiet');
}
console.log(JSON.stringify({...report,projection,direct,standard,calm},null,2));
