import assert from 'node:assert/strict';
import {firstRide} from '../app/first-ride.js';
import {createBindings} from '../app/ride-controls.js';
const element=()=>({dataset:{},hidden:true,append(...nodes){this.children=nodes;},replaceChildren(...nodes){this.children=nodes;}});
const card=element(),pin=element(),lesson=element();
globalThis.document={getElementById:id=>({'device-card':card,'demo-player-pin':pin,lesson})[id],createElement:element};
const bindings=createBindings();
let device='KEYS',seen;
const storage={getItem:()=>seen,setItem:(_,s)=>{seen=s;}};
const course={demoEncounters:[{kind:'dock',m:104}],atlas:{turns:[{m:192}],connectors:[{stationM:608}]}};
const teach=()=>firstRide(course,storage,(action,all)=>bindings.label(device,action,all));
let update=teach();
const state={demoDuel:{},time:0,atlasCursor:{routeM:0},actionReady:{strike:true},inReach:true,speed:25};
for(const [scheme,strike] of [['KEYS','LMB'],['PAD','X'],['TOUCH','Tap fist'],['TILT','Tap left / right']]){
  device=scheme;
  update(state,'countdown',3,device,false);
  assert.equal(card.hidden,false);
  assert.equal(card.children.length,5);
  assert.equal(card.children[1].children[0].textContent,strike);
  if(scheme==='TILT'){
    assert.deepEqual(card.children.slice(2).map(row=>row.children[0].textContent),['Hold edge','Hold center','Flick up']);
    assert.equal(bindings.label(scheme,'super'),'Two-finger tap');
  }
  update(state,'countdown',1,device,false);
  assert.equal(card.hidden,true);
}
// Keep both readings visible through the last beat and update in place.
device='TILT';
const sensor={beta:43.2,gamma:-1.1};
update(state,'countdown',2.8,device,false,sensor);
const reading=card.children[5];
assert.match(reading.textContent,/β 43.2°.*γ -1.1°/);
Object.assign(sensor,{beta:28.2,gamma:13.9});
update(state,'countdown',.5,device,false,sensor);
assert(!card.hidden);
assert.match(reading.textContent,/Pitch β 28.2°.*Lean γ 13.9°/);
update(state,'countdown',2, 'TOUCH',false,null);
assert.equal(card.children.length,5);
pin.hidden=false;
const step=(time,scheme,m=0)=>{
  device=scheme;state.time=time;state.atlasCursor.routeM=m;
  update(state,'racing',0,device,false);
};
step(1,'KEYS');assert.equal(pin.dataset.hint,'LMB · Strike');
step(1.1,'PAD');assert.equal(pin.dataset.hint,'X · Strike');
step(1.2,'TILT');assert.equal(pin.dataset.hint,'Tap left / right · Strike');
step(3,'PAD',78);assert.equal(lesson.textContent,'Y · Hop');
step(4.6,'PAD',158);assert.equal(lesson.textContent,'LB / RB · Carve');
step(10,'KEYS',573);assert.equal(lesson.textContent,'J · Hop at the lip');
update=teach();step(1,'PAD');assert.equal(pin.dataset.hint,undefined);
state.actionReady.kick=true;
step(6,'TILT');assert.equal(pin.dataset.hint,undefined);
step(6.1,'TOUCH');assert.equal(pin.dataset.hint,'Swipe fist up · Kick');
step(6.2,'TILT');assert.equal(pin.dataset.hint,undefined);
console.log('Two seconds, five inputs, live scheme changes, first deck, carve, lip, saved lessons OK');
