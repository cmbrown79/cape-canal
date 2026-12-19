// Synthetic mobile events on the production listeners and Eureka motor.
// The physical iPhone's event history is unknown.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import raw from '../data/rides/eureka-demo.json' with {type:'json'};
import {createRace,FIXED_STEP as dt} from '../app/race.js';
import {createBindings} from '../app/ride-controls.js';
import {installRideDevices} from '../app/ride-devices.js';

class Element extends EventTarget {
  dataset={}; children=[]; selectedIndex=0;
  setAttribute(k,v){this[k]=v;}
  replaceChildren(...nodes){this.children=nodes;this.selectedIndex=0;}
  get value(){return this.children[this.selectedIndex]?.value;}
  querySelectorAll(){return [];}
}
const page=readFileSync(new URL('../ride.html',import.meta.url),'utf8');
const nodes=new Map([...page.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Element()]));
const el=id=>nodes.get(id);
const buttons=Array.from(page.matchAll(/<button\b[^>]*data-input="([^"]+)"/g),m=>{
  const b=new Element();b.dataset.input=m[1];return b;
});
const item=buttons.find(b=>b.dataset.input==='item');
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
const orient=(beta,gamma)=>emit(win,'deviceorientation',{beta,gamma});
const race=createRace(raw,'mr-o'),p=race.state;
const device=installRideDevices({canvas:el('water'),bindings:createBindings(),enabled:()=>true,
  phase:()=> 'racing',menuRoot:()=>null,advance:()=>{},latch:()=>race.step(0,device.current()),
  full:()=>false,refresh:()=>{}});
const poll=ms=>device.samplePads(time+=ms);
const read=()=>{
  const {scheme,tilt,input}=device.telemetry();
  return {scheme,notice:el('tilt-state').textContent,permission:tilt.permission,center:tilt.center,
    steer:input.steer,gas:input.throttle,brake:input.brake};
};
async function approach(repeat){
  race.reset();
  const start={x:-100,s:1462,heading:-1.8};
  Object.assign(p,start);Object.assign(p.atlasCursor.lastWet,start);p.atlasCursor.routeM=1550;
  p.atlasCursor.clearedConnectors=['eureka-street'];
  race.step(.75,{});p.speed=40;p.held='cafecito';
  await device.requestMotion();orient(60,0);orient(45,0);
  let x,s,press,stall,firstDrop=null;
  for(let tick=0;tick<435;tick++){
    poll(1000*dt);
    if(tick===68){x=p.x;s=p.s;orient(60,0);}
    if(repeat && tick>68 && tick%4===0)orient(60,0);
    if(tick===73){
      stall=Math.hypot(p.x-x,p.s-s);
      emit(item,'pointerdown',{button:0,pointerId:7});
      press=read();
    }
    if(tick===78)emit(item,'pointerup',{pointerId:7});
    race.step(dt,device.current());
    if(device.input.scheme!=='TILT')firstDrop??=tick;
  }
  const burst=p.events.filter(e=>e.kind==='item' && e.actor==='player');
  assert.ok(stall<.01 && p.events.some(e=>e.objectId==='lot-548617'));
  assert.deepEqual(burst.map(e=>e.item),['cafecito']);
  const distanceM=Math.hypot(p.x-x,p.s-s);
  assert.ok(distanceM>6 && !p.held);
  const recovery=read();
  orient(45,15);
  return {repeat,stall,press,distanceM,firstDrop,recovery,lean:read()};
}
const steady=await approach(true),quiet=await approach(false);
poll(2600);
const lost=read();
await device.requestMotion();orient(60,0);poll(5100);
const silent=read();
await device.requestMotion();orient(null,0);poll(2600);
const absent=read();
console.log(JSON.stringify({steady,quiet,lost,silent,absent,requests},null,2));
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
