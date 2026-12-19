import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Scene,Vector3} from '../vendor/three.module.js';
import {createRace} from '../app/race.js';
import {createRaceVisuals} from '../app/race-visuals.js';
import {signatureContactAge,strikeDuration} from '../app/race-combat.js';

const lane={length:3000,waterType:'FRESH',sections:[{s:0,left:-100,right:100},{s:3000,left:-100,right:100}]};
const round=n=>Number(n.toFixed(6));
function trace(id,actor,action,side){
  const race=createRace(lane,'mick'),s=race.state;
  Object.assign(s,{s:80,x:0,y:0,heading:0,speed:44,time:1});
  Object.assign(s.rival,{s:81,x:(actor==='player'?1:-1)*side*2.5,y:0,heading:0,speed:44});
  (actor==='player'?s:s.rival).id=id;
  const view=createRaceVisuals(new Scene(),lane,race),root=view[actor];
  const who=root.getObjectByName(id);
  const carrier=id==='couple'?who.getObjectByName('Passenger'):who;
  const limb=carrier.getObjectByName(action==='kick'?'Foot '+(-side):'Hand '+(id.startsWith('euro-')?-1:-side));
  const beat=signatureContactAge(id,action),end=strikeDuration(id,action);
  s.events.push({kind:'strike-windup',actor,action,side,time:1});
  const point=age=>{
    s.time=1+age;
    view.update(s,s.time);
    const p=limb.getWorldPosition(new Vector3()).sub(root.position);
    return {pos:p.toArray().map(round),yaw:round((root.rotation.y-Math.PI)*side),bank:round(root.rotation.z*side)};
  };
  const start=point(0),wind=point(beat*.6),hit=point(beat),hang=point(beat+.06),past=point(beat+.15),
    follow=point(beat+.24),settle=point(beat+.41),reset=point(end+.01);
  view.dispose();
  const dist=(a,b)=>round(new Vector3(...a.pos).distanceTo(new Vector3(...b.pos)));
  return {beat,end,start,wind,hit,hang,past,follow,settle,reset,windTravel:dist(start,wind),
    swing:dist(wind,hit),through:dist(hit,follow)};
}
const samples={};
for(const [id,actor] of [['mick','player'],['gasparilla','rival'],['cafecito','player'],['couple','rival'],
  ['springbreaker','player'],['euro-hans','rival'],['euro-greta','player']]){
  for(const kind of ['bash','kick'])for(const side of [-1,1])samples[[id,actor,kind,side].join('/')]=trace(id,actor,kind,side);
}
if(!process.argv.includes('--sample')){
  const before=JSON.parse(readFileSync(new URL('../cook/captures/r198/before.json',import.meta.url)));
  for(const [name,row] of Object.entries(samples)){
    const original=before[name];
    for(const k of ['beat','end','start','reset'])assert.deepEqual(row[k],original[k],name+' '+k);
    for(const k of ['hit','hang']){
      if(name.includes('/kick/')&&!name.startsWith('cafecito/')){
        assert.equal(row[k].bank,original[k].bank);
        assert.equal(row[k].yaw,original[k].yaw);
        assert(Math.abs(row[k].pos[0])>Math.abs(original[k].pos[0])+.10);
        assert(new Vector3(...row.hit.pos).distanceTo(new Vector3(...row.hang.pos))<.02);
      }else if(name==='euro-hans/rival/bash/-1'){
        // The backhand now crosses the bow instead of stopping beside his cheek.
        assert.equal(row[k].bank,original[k].bank);
        assert.equal(row[k].yaw,original[k].yaw);
        assert(row[k].pos[0]<original[k].pos[0]-.35);
        assert(row[k].pos[1]<original[k].pos[1]-.30);
        assert(new Vector3(...row.hit.pos).distanceTo(new Vector3(...row.hang.pos))<.002);
      }else assert.deepEqual(row[k],original[k],name+' '+k);
    }
    assert(row.swing>original.swing*1.2,name+' swing length');
    assert(row.through>original.through*1.1,name+' carry through');
    assert(row.wind.bank<original.wind.bank-.1,name+' anticipation');
    assert(row.past.bank>original.past.bank+.1,name+' overshoot');
    assert(row.follow.yaw>original.follow.yaw+.1,name+' follow');
    assert(row.settle.bank<0,name+' settle');
  }
}
console.log(JSON.stringify(samples,null,2));
