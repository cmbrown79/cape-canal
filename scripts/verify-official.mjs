// Scene-graph and DOM state only. No browser, WebGL context or audio device.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.js';
import {createRace,FIXED_STEP as h,raceChannelAt} from '../app/race.js';
import {wedgeHeight} from '../app/ramp-ride.js';
import {circuitCourse,circuitPilot} from '../app/loop.js';
import {createRaceOfficial,oddsSlip,bookResults,frameOfficialGrid} from '../app/race-official.js';
import eureka from '../data/eureka.json' with {type:'json'};
import loop from '../data/authoring/eureka-loop.json' with {type:'json'};
import book from '../data/book.json' with {type:'json'};
import {roster} from '../app/roster.js';

class Element {
  children=[]; textContent='';
  append(...els){this.children.push(...els);}
  setAttribute(key,value){this[key]=value;}
  getContext(){return {fillRect(){},strokeRect(){},fillText(){}};}
}
const guide=new Element(),messages=new Element();
globalThis.document={head:new Element(),createElement:()=>new Element(),getElementById:()=>guide,querySelector:()=>messages};
const scene=new T.Scene(),race=createRace(eureka,'chains'),st=race.state;
const official=createRaceOfficial(scene,eureka);
const update=(phase,seconds=0,preview=false)=>{
  official.update(st,phase,seconds,preview,390/844);
  scene.updateMatrixWorld(true);
  return official.snapshot();
};
const craft=scene.getObjectByName('Sheriff Moretti on duty');
const tree=scene.getObjectByName('Handheld drag light tree');
assert.ok(tree.parent.parent===craft.getObjectByName('Hand 1'));
assert.ok(craft.getObjectByName('moretti') && craft.getObjectByName('Sheriff patrol ski and tow winch'));
const lights=[];
for(const beat of [3,2,1,0]){
  const snap=update(beat?'countdown':'racing',beat);
  const lit=tree.children.filter(b=>b.name.startsWith('Grid lens ') && b.material.color.getHex()!==0x514940);
  assert.ok(snap.visible && lit.length===2 && tree.visible);
  assert.ok(lit.every(lamp=>lamp.name.startsWith('Grid lens '+(3-beat)+' ')));
  const position=lit[0].getWorldPosition(new T.Vector3()),normal=lit[0].getWorldDirection(new T.Vector3());
  const racers=[st,st.rival].map(r=>new T.Vector3(r.x-position.x,0,-r.s-position.z).normalize());
  const minFacing=Math.min(...racers.map(direction=>direction.dot(normal)));
  assert.ok(minFacing>.85,'active lens faces both starts');
  lights.push({beat:snap.beat,bulb:3-beat,minRacerFacingCosine:+minFacing.toFixed(3)});
}
const station=st.s,launch=update('racing'),camera=new T.PerspectiveCamera(61,390/844,.1,500);
camera.position.set(st.x-6.6*Math.sin(st.heading),3.97,-st.s+6.6*Math.cos(st.heading));
camera.lookAt(st.x+3*Math.sin(st.heading),1.25,-st.s-3*Math.cos(st.heading));frameOfficialGrid(camera,st,'countdown');camera.updateMatrixWorld();
const lens=tree.children[0].getWorldPosition(new T.Vector3()).project(camera);
assert.ok(Math.abs(lens.x)<1 && Math.abs(lens.y)<1 && lens.z>0 && lens.z<1,'The handheld signal must be in the phone camera frustum');
race.step(1.5,{throttle:true});
const cleared=update('racing');
assert.equal(cleared.job,'moored');assert.ok(Math.abs(cleared.x-st.x)>8 && Math.abs(cleared.x-st.rival.x)>6);
assert.equal(station,0);assert.equal(update('pinned').visible,false);
const eventsBefore=st.events.length;
for(let i=0;i<5;i++)update('racing');
assert.equal(st.events.length,eventsBefore);
const loopCourse=circuitCourse(eureka,loop),laps=createRace(loopCourse,'cafecito'),ls=laps.state;
const loopScene=new T.Scene(),flag=createRaceOfficial(loopScene,loopCourse);
flag.update(ls,'idle',0,false);
assert.ok(loopScene.getObjectByName('Circuit start flag').visible);
let finalAt,wrongCalls=0;
while(!ls.finished && ls.time<150) {
  const pilot=circuitPilot(ls);
  laps.step(h,{throttle:ls.speed<pilot.pace,brake:ls.speed>pilot.pace+.7,steer:pilot.steer,
    carve:pilot.carve && (!ls.carveSide || ls.carveSide*pilot.steer>0)});
  flag.update(ls,ls.finished?'finished':'racing',0,false);
  const duty=flag.snapshot().job;
  if(duty==='final-stretch' && finalAt===undefined) {
    finalAt=ls.time;assert.equal(ls.loop.lap,ls.loop.laps);
    assert.ok(loopScene.getObjectByName('Signal staff').parent.visible);
  }
  if(duty==='wrong-way')wrongCalls++;
}
assert.ok(finalAt && ls.finished && ls.loop.passed===ls.loop.laps*loop.gates.length);
laps.reset();
ls.s=loop.limits[1]-.1;ls.speed=35;ls.heading=0;
while(!ls.loop.returning && ls.time<1)laps.step(h,{throttle:true});
flag.update(ls,'racing',0,false);
assert.equal(flag.snapshot().job,'wrong-way');
laps.reset();flag.update(ls,'countdown',2,false);assert.equal(flag.snapshot().job,'grid');
const raceBook=JSON.stringify(book);
let predictions=0;
for(const r of roster.filter(r=>r.role==='racer')){
  const player={id:r.id,rival:{id:r.id==='gasparilla'?'mick':'gasparilla'},events:[]};
  const {pick,entries}=oddsSlip(player);
  assert.equal(pick.odds,Math.min(...entries.map(r=>r.odds)));
  for(const place of [1,2]){
    const rows=bookResults({...player,place});
    assert.ok(rows[0][1].includes(pick.name) && rows[1][1].includes(entries[place-1].name));
    predictions++;
  }
}
assert.equal(JSON.stringify(book),raceBook);
assert.equal(book.escrow.enabled,false);assert.equal(book.escrow.payouts.length,0);
race.reset();update('countdown',3);
Object.assign(st,{s:535,x:0,speed:78,charge:.8,held:'cafecito'});
Object.assign(st.rival,{s:529,x:11,speed:75});
let line=false,fee=false,withReceipt=false,returned=false;
const deck=eureka.raceDressing.objects.find(o=>o.required);
const stage={ticks:0,deckTicks:0,minimumWetFlankClearance:Infinity,minimumCableDeckClearance:Infinity};
const matrix=new T.Matrix4(),bend=new T.Vector3();
for(let i=0;i<1200;i++){
  const brake=st.s>576 && st.s<617 && st.speed>22;
  race.step(h,{throttle:!brake,brake});
  const snap=update('racing');
  if(snap.line){
    line=true;
    const rope=scene.getObjectByName('Moretti tow line');
    assert.ok(rope.visible && rope.isInstancedMesh);
    const row=raceChannelAt(eureka,snap.s);
    assert.ok(row && snap.x>row.left+2 && snap.x<row.right-2);
    stage.ticks++;
    if(snap.s>=deck.s && snap.s<=deck.s+deck.length){
      const clearance=Math.abs(snap.x-deck.x)-deck.width/2;
      assert.ok(clearance>=2.4,'patrol hull needs a full wet flank beside the ramp');
      stage.minimumWetFlankClearance=Math.min(stage.minimumWetFlankClearance,clearance);stage.deckTicks++;
    }
    for(let j=0;j<rope.count;j++){
      rope.getMatrixAt(j,matrix);bend.setFromMatrixPosition(matrix);
      if(-bend.z<deck.s || -bend.z>deck.s+deck.length || Math.abs(bend.x-deck.x)>deck.width/2)continue;
      const clearance=bend.y-wedgeHeight(deck,-bend.z,bend.x);
      stage.minimumCableDeckClearance=Math.min(stage.minimumCableDeckClearance,clearance);
      assert.ok(clearance>.05,'winch cable crossed takeoff deck');
    }
  }
  if(snap.feeIcon)fee=true;
  if(st.extraction)withReceipt=bookResults({...st,place:2}).some(([label,value])=>label==='Motel receipt #1'&&value.includes('30% SUPER'));
  if(line&&fee&&!st.extraction){returned=true;break;}
}
assert.ok(line && fee && withReceipt && returned && stage.deckTicks>0);
race.reset();const restart=update('countdown',3);
assert.ok(!restart.line && !restart.feeIcon && !restart.citation && restart.job==='grid');
console.log(JSON.stringify({rendering:'Three.js scene graph, CPU projection and DOM stub',lights,
  portraitSignalNDC:lens.toArray(),gridX:launch.x,clearedX:cleared.x,flag:true,finalStretchAt:finalAt,wrongWay:true,wrongWayTicksOnPilotRide:wrongCalls,
  paidPredictions:0,predictions,physicalLine:line,transfer:fee,receipt:withReceipt,restart:true,stage},null,2));
