import assert from 'node:assert/strict';
import {decorateEurekaDemo} from '../app/eureka-encounters.js';
import demo from '../data/rides/eureka-demo.json' with {type:'json'};
import {drawLots,frontageIndex,patchAt,keepPlant} from '../app/lot-fronts.js';
import {residentialFront} from '../app/residential-front.js';
const {demoLots:{lots,buildings},residentialSolids,raceDressing}=decorateEurekaDemo(demo);
assert.equal(lots.length,399);
const ids=new Set(buildings.map(h=>h.parcel));
assert.equal(ids.size,195);
for(const lot of lots){
  assert.equal(ids.has(lot.id),lot.state==='built');
  if(lot.deck)assert.ok(lot.front&&ids.has(lot.id));
}
const blocks=[];
drawLots((...args)=>blocks.push(args),lots,()=>true,()=>1);
for(const [kind,x,y,z,w,h,d,yaw,color] of blocks){
  assert([x,y,z,w,h,d,yaw].every(Number.isFinite));
  if(kind==='block')assert(Math.abs(yaw)<=Math.PI*2 && Number.isInteger(color),
    'Missing tint or invalid block rotation at '+[x,z]);
}
assert.deepEqual([...new Set(residentialSolids.map(o=>o.fixtureId))].sort(),['lot-548617','lot-548693','lot-549575','lot-88603']);
assert.equal(residentialSolids.length,5);
const {deck,head}=lots.find(l=>l.id===548617);
assert(head.width>deck.width && Math.abs(head.s-head.length/2-deck.s-deck.length/2)<1e-7);
for(const o of residentialSolids)
  assert.ok(blocks.some(([key,x,y,z,w,h,l])=>key==='block'&&x===o.x&&z===-o.s&&w===o.width&&l===o.length));
assert.ok(!raceDressing.objects.some(o=>['lift','skiff'].includes(o.feature)));
const first=lots.filter(l=>l.front);
const index=frontageIndex(lots);
for(const l of first){
  assert.equal(index.at(l.x,-l.s),l);
  assert.match(l.surface,/^[bgts]{36}$/);
  assert.match(l.fringe,/^[0123]{12}$/);
  assert.match(patchAt(l,l.x,-l.s),/^[bgts]$/);
  if(l.wall){
    const [x,s,nx,ns]=l.toe;
    assert(!keepPlant(l,'oak',x+l.edge*nx,-s-l.edge*ns));
  }
}
assert.deepEqual(['built','vacant','construction'].map(s=>first.filter(l=>l.state===s).length),[19,99,3]);
assert.equal(first.filter(l=>l.wall).length,21);
assert(!first.find(l=>l.id===273032).deck,'Do not assume a pier under canopy');
let arms=0;
for(const house of buildings.filter(h=>h.front)){
  assert([0,1,2,3].includes(house.roofTone));
  const lot=first.find(l=>l.id===house.parcel);
  const [, ,nx,ns]=lot.toe;
  const facade=[];
  residentialFront((...a)=>facade.push(a),house,0,false,()=>2.4,[],lot);
  const glass=facade.find(a=>a[8]===0x413e3b);
  assert(glass,'Missing waterfront opening '+lot.id);
  const yaw=glass[7];
  assert(-nx*Math.sin(yaw)+ns*Math.cos(yaw)>.64,'Wrong water-facing wall '+lot.id);
  if(Math.abs(ns)>.7)arms++;
}
assert.equal(arms,5);
console.log('195 matched lots, zero houses without footprints, four docks with five matching solids.');
