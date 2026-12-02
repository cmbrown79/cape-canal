import assert from 'node:assert/strict';

// Exercise the ordinary race input API from grid to finish with a live rival.
export function verifyPickupDrive(pickupRace,dt) {
  const p=pickupRace.state;
  const requiredItems=['cafecito','doble','citrus','stink'];
  const used=[],pickupDrive=[];
  let target=null,collectedItem=null,itemEventIndex=0;
  while(!p.finished && p.time<120){
   const stacking=p.held==='cafecito' && used.includes('cafecito') && !used.includes('doble');
   if(!target || !target.active || target.s<p.s-1){
    // Pick a visible lane in the next arc. Stay committed until contact or a
    // rival takes it. Re-selecting each tick used to send us between two wings.
    const visible=p.objects.filter(o=>o.group && o.revealed && o.active && o.s>p.s-1 && o.s-p.s<82);
    const arc=visible.filter(o=>o.group===visible[0].group);
    const preferred=stacking?'cafecito':p.charge<.5&&!used.includes('citrus')?'citrus':null;
    const rank=o=>{
     if(o.kind===preferred)return 0;
     if(!used.includes(o.kind))return 1;
     if(o.kind==='cafecito'&&!used.includes('doble'))return 2;
     return 3;
    };
    arc.sort((a,b)=>rank(a)-rank(b) || Math.abs(a.x-p.x)-Math.abs(b.x-p.x));
    target=arc[0];
   }
   const steer=Math.max(-.65,Math.min(.65,((target?.x??0)-p.x)*.16));
   pickupRace.step(dt,{throttle:true,steer,item:!!p.held&&!stacking,super:p.charge>=1});
   for(;itemEventIndex<p.events.length;itemEventIndex++){
    const e=p.events[itemEventIndex];
    if(e.actor!=='player' || !['pickup','item','super'].includes(e.kind))continue;
    if(e.kind==='pickup')collectedItem=e.item;
    if(e.kind==='item'){
     assert.equal(e.item,collectedItem,'Use must follow the player collecting that item');
     collectedItem=null;used.push(e.item);
    }
    pickupDrive.push({kind:e.kind,item:e.item,objectId:e.objectId,s:e.s,time:e.time});
   }
  }
  assert.ok(p.finished && requiredItems.every(item=>used.includes(item)),JSON.stringify(pickupDrive));
  assert.ok(pickupDrive.some(e=>e.kind==='super'));
  return {used,pickupDrive,finishS:p.s,finishTime:p.finishTime};
}
