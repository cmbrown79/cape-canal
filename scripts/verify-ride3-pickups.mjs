// Offline physics + actual Three.js instance/pose checks. An optional checkout
// runs the same probes on the pre-Ride-3 game for the before/after evidence.
import {isolateRace} from './race-fixture.mjs';
import assert from 'node:assert/strict';
import {verifyPickupDrive} from './pickup-drive.mjs';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const before=!!process.argv[2];
const base=before?pathToFileURL(resolve(process.argv[2])+'/'):new URL('../',import.meta.url);
const load=path=>import(new URL(path,base));
const json=path=>JSON.parse(readFileSync(new URL(path,base)));
const {createRace,createRaceObjects,raceChannelAt,FIXED_STEP:H}=await load('app/race.js');
const {createRaceVisuals}=await load('app/race-visuals.js');
const {circuitCourse}=await load('app/loop.js');
const T=await load('vendor/three.module.js');
const course=json('data/eureka.json'),loop=circuitCourse(course,json('data/authoring/eureka-loop.json'));
const flume={length:5000,waterType:'SALT',sections:[{s:0,left:-30,right:30},{s:5000,left:-30,right:30}]};
const rounded=n=>+n.toFixed(4);
const check=(ok,msg)=>{if(!before)assert.ok(ok,msg);};
const pickup=o=>['cafecito','stink','citrus'].includes(o.kind)&&!o.deployed;
const object=(id,kind,s,x=0)=>({id,kind,s,x,width:2,length:2});
const fixture=objects=>({...flume,raceDressing:{objects}});
function step(race,n=1,input={throttle:true}) {for(let i=0;i<n;i++)race.step(H,input);}
function park(r,x,s,speed=0) {Object.assign(r,{x,s,speed,heading:0});}

function placements(c) {
  const objects=createRaceObjects(c),items=objects.filter(pickup),coins=objects.filter(o=>o.kind==='doubloon');
  const groups=Map.groupBy(items,o=>o.group??o.id);
  const lengths=[...groups.values()].map(g=>g.length);
  check(lengths.every(n=>n===3),'single placement on '+c.name);
  assert.equal(new Set(objects.map(o=>o.id)).size,objects.length);
  for(const o of [...items,...coins]) {
    const banks=raceChannelAt(c,o.s);
    assert(banks && o.x-.8>banks.left && o.x+.8<banks.right,o.id+' dry');
    if(o.formation==='weed-line')assert(objects.some(w=>w.kind==='weeds' &&
      Math.abs(w.x-o.x)<=w.width/2 && Math.abs(w.s-o.s)<=w.length/2));
  }
  for(const g of groups.values()) if(!before) {
    assert.equal(new Set(g.map(o=>o.x)).size,3);
    assert.equal(new Set(g.map(o=>o.kind)).size,3);
  }
  return {course:c.name,groups:lengths,items:items.length,doubloons:coins.length,
    weedRiskItems:items.filter(o=>o.formation==='weed-line').length};
}

function shown(scene,kind,o) {
  const m=new T.Matrix4();let count=0;
  scene.traverse(mesh=>{
    if(mesh.name!==kind || !mesh.isInstancedMesh || !mesh.visible) return;
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,m);
      if(Math.abs(m.elements[12]-o.x)<.01 && Math.abs(m.elements[14]+o.s)<.01)count++;
    }
  });
  return count;
}

function contact(actor,hold) {
  const race=createRace(fixture([object('pot','cafecito',110)]),'chains'),s=race.state;
  const obj=s.objects[0],r=actor==='player'?s:s.rival,other=r===s?s.rival:s;
  park(r,0,104,88);park(other,10,108);race.idle(3*H);step(race);
  const scene=new T.Scene(),visual=createRaceVisuals(scene,flume,race);
  const rig=scene.getObjectByName(actor==='player'?'Player':'Rival');
  const name=before?'cafecito':'Display case';
  const startCount=shown(scene,name,obj);assert.equal(startCount,1);
  let hit,poseFrozen=false,burst=0,rings=0,mounted=false;
  for(let i=0;i<32;i++) {
    const old=rig.position.clone();step(race);
    hit=s.events.find(e=>e.kind==='pickup' && e.actor===actor);
    if(hold && hit)visual.syncPickupProps?.(s,s.waveTime,{});
    else visual.update(s,s.waveTime);
    if(hit){
      poseFrozen=old.equals(rig.position);
      burst=scene.getObjectByName(before?'Pickup square splash':'Case shards')?.count??0;
      rings=scene.getObjectByName('Pickup spray rings')?.count??0;
      mounted=rig.getObjectByName('Mounted pickup')?.visible??false;
      break;
    }
  }
  const remaining=shown(scene,name,obj);
  check(hit && !remaining && burst>=8 && rings && mounted && (!hold||poseFrozen),'contact '+actor+' hold='+hold);
  const approach=s.events.find(e=>e.kind==='pickup-approach' && e.actor===actor);
  check(approach?.distance<=5 && approach.time<hit.time,'approach missing');
  const result={actor,hitStop:hold,contactS:hit?.s??null,remaining,burst,rings,mounted,poseFrozen,
    approachM:approach?.distance??null,respawnSeconds:null};
  if(hit) {
    let pre;
    for(let i=0;i<980;i++) {
      park(r,0,124);park(other,8,125);
      pre=obj.active;step(race);
      if(obj.active){result.respawnSeconds=rounded(s.time-hit.time);break;}
    }
    if(!before){
      assert.equal(pre,false);assert.equal(result.respawnSeconds,3);
      visual.update(s,s.waveTime);
      const model=scene.getObjectByName(name),mat=new T.Matrix4();
      assert.equal(shown(scene,name,obj),1);
      model.getMatrixAt(0,mat);const startSize=new T.Vector3().setFromMatrixScale(mat).x;
      step(race,60,{});visual.update(s,s.waveTime);model.getMatrixAt(0,mat);
      result.growth=rounded(new T.Vector3().setFromMatrixScale(mat).x/startSize);
      assert(result.growth>4,'respawn should scale up');
      park(other,obj.x,obj.s);park(r,9,obj.s+8);step(race);
      assert(!obj.active && s.events.filter(e=>e.kind==='pickup'&&e.objectId===obj.id).length===2);
      result.recollectedBy=s.events.filter(e=>e.kind==='pickup').at(-1).actor;
      assert.notEqual(result.recollectedBy,actor);
      const respawn=s.events.find(e=>e.kind==='pickup-respawn');
      assert.equal(respawn.item,'cafecito');assert.equal(respawn.actor,actor);
    }
  }
  visual.dispose();return result;
}

function circuitRespawn() {
  const race=createRace(loop),s=race.state,o=s.objects.find(pickup);
  park(s,o.x,o.s);park(s.rival,8,o.s+30);step(race);
  const e=s.events.find(e=>e.kind==='pickup'&&e.objectId===o.id);assert(e);
  let elapsed=null;
  for(let i=0;i<1100;i++) {
    park(s,0,1141);park(s.rival,7,1143);step(race,1,{});
    if(o.active){elapsed=rounded(s.time-e.time);break;}
  }
  check(elapsed===3,'loop respawn');return elapsed;
}

function mountedSize() {
  if(before)return null;
  const race=createRace(course,'cafecito'),scene=new T.Scene(),s=race.state;
  const visual=createRaceVisuals(scene,course,race),report=[];
  for(const item of ['cafecito','doble','stink','citrus']) {
    s.held=s.rival.held=item;visual.update(s);scene.updateMatrixWorld(true);
    for(const rig of [visual.player,visual.rival]){
      const bound=new T.Box3().setFromObject(rig.getObjectByName('Mounted pickup'),true);
      const size=bound.getSize(new T.Vector3());
      const waist=rig.getObjectByName('Waist').getWorldPosition(new T.Vector3());
      const top=new T.Box3().setFromObject(rig.getObjectByName('Face, hair and headwear'),true).max.y;
      const fraction=size.y/(top-waist.y);
      assert(size.y>.20 && size.y<.48 && fraction<.25,'Oversized or unreadably small mounted '+item);
      report.push({rig:rig.name,item,heightM:rounded(size.y),widthM:rounded(size.x),waistToHeadFraction:rounded(fraction)});
    }
  }
  visual.dispose();return report;
}

function exchange() {
  const kinds=['cafecito','cafecito','citrus','stink'];
  const race=createRace(fixture(kinds.map((k,i)=>object('slot'+i,k,100+12*i))));
  const s=race.state;park(s,0,96,75);park(s.rival,11,240);
  const scene=new T.Scene(),visual=createRaceVisuals(scene,flume,race);
  let toss=false,splashAfterToss=false;
  for(let i=0;s.s<160 && i<500;i++) {
    step(race);visual.update(s,s.waveTime);
    toss ||= scene.getObjectByName('Discarded pickup')?.visible??false;
    splashAfterToss ||= toss && scene.getObjectByName('Pickup spray rings')?.count>=2;
  }
  const events=s.events.filter(e=>e.kind==='pickup' && e.actor==='player');
  if(!before){
    assert.deepEqual(events.map(e=>e.item),['cafecito','doble','citrus','stink']);
    assert.deepEqual(events.map(e=>e.discarded),[null,null,'doble','citrus']);
    assert.equal(events.filter(e=>e.first).length,1);assert(toss && splashAfterToss);
  }
  visual.dispose();return {items:events.map(e=>e.item),toss,splashAfterToss};
}

function opening(start) {
  const race=createRace(course,'cafecito',{start}),s=race.state;
  // The outside lane now contests both opening cups. Earn the line with
  // the normal launch and a mounted strike to the right.
  for(let i=360;i>0;i--){
    race.prepareLaunch?.(H,{throttle:i*H<=1.8},i*H);
    race.idle(H);
  }
  const cup=s.objects.find(o=>o.kind==='cafecito'&&o.s>s.s);
  let used;
  for(let i=0;s.s<=cup.s+cup.length && !used && i<4000;i++) {
    const steer=Math.min(.45,Math.max(-.45,(cup.x-s.x)*.12));
    race.step(H,{steer,throttle:true,bash:s.actionReady.strike,strikeSide:1,item:s.held==='cafecito'});
    used=s.events.find(e=>e.actor==='player' && e.kind==='item' && e.item==='cafecito');
  }
  check(used,'normal cafe replay missed '+cup.id);
  return {start:start??'grid',objectId:cup.id,usedAt:used?.s??null};
}

async function sweep() {
  if(before)return null;
  const {stepPickups}=await load('app/race-pickups.js');
  const result=[];
  for(const [x0,s0,x1,s1,winner] of [[0,98,0,123,'player'],[0,123,0,98,'player'],[-12,110,12,110,'player'],[0,90,0,113,'rival']]) {
    const race=createRace(fixture([object('across','citrus',110)])),state=race.state,events=[];
    park(state,x1,s1);park(state.rival,winner==='rival'?0:15,111);
    state.heading=Math.atan2(x1-x0,s1-s0);
    const starts=state.rivals.map(r=>({x:r.x,s:r===state.rival?105:r.s}));
    stepPickups(state,{x:x0,s:s0},starts,(kind,r,data)=>events.push({kind,r,data}));
    const hits=events.filter(e=>e.kind==='pickup');
    assert.equal(hits.length,1);assert.equal(hits[0].r,winner==='player'?state:state.rival);
    result.push({from:[x0,s0],to:[x1,s1],winner});
  }
  return result;
}

function motor(item,purse) {
  const race=isolateRace(createRace(flume,'chains',{bandStrength:0})),s=race.state;
  park(s,0,100,85);park(s.rival,2,2200,83.8);
  s.held=item;s.doubloons=s.rival.doubloons=purse;
  let peak=0,heatSeconds=0;
  for(let i=0;i<1440;i++) {
    race.step(H,{throttle:true,item:i===0});
    peak=Math.max(peak,s.speed);
    if(s.cafeHeat)heatSeconds+=H;
  }
  return {item,purse,peak:rounded(peak),heatSeconds:rounded(heatSeconds),playerMPH:rounded(s.speed),rivalMPH:rounded(s.rival.speed)};
}

function collectionAndCap() {
  const coins=Array.from({length:12},(_,i)=>object('gold'+i,'doubloon',100+i*6));
  const results=[];
  for(const actor of ['player','rival']) {
    const race=createRace(fixture(coins)),s=race.state,r=actor==='player'?s:s.rival;
    const other=r===s?s.rival:s;
    const scene=new T.Scene(),visual=createRaceVisuals(scene,flume,race);
    for(const o of s.objects.filter(o=>o.kind==='doubloon')){
      park(r,o.x,o.s);park(other,10,o.s+16);step(race);visual.update(s,s.waveTime);
    }
    const n=s.events.filter(e=>e.kind==='doubloon').length;
    const pile=scene.getObjectByName(actor==='player'?'Player':'Rival').getObjectByName('Ski doubloon pile');
    check(n===10 && r.doubloons===10 && pile.count===10,'purse cap '+actor);
    results.push({actor,purse:r.doubloons??0,collected:n,pile: pile?.count??0});visual.dispose();
  }
  return results;
}

function strikeSpill(kind,collector) {
  const race=createRace(flume,'mick'),s=race.state,r=s.rival;
  r.doubloons=7;
  for(let i=0;i<48;i++) {
    park(s,0,110,50);park(r,1.9,110,50);
    race.step(H,{throttle:true,[kind]:i===0});
    if(s.events.some(e=>e.kind===kind && e.hit))break;
  }
  const e=s.events.find(e=>e.kind==='doubloon-spill');
  if(!e){check(false,'no strike spill');return null;}
  assert.equal(e.actor,'rival');assert.equal(r.doubloons,7-e.count);
  const drops=s.objects.filter(o=>e.objectIds.includes(o.id));assert.equal(drops.length,e.count);
  park(r,4,180);park(s,-3,140);step(race,48,{});
  const who=collector==='player'?s:r, other=who===s?r:s;
  const old=who.doubloons;
  for(const o of drops){park(who,o.x,o.s);park(other,15,160);step(race);}
  assert.equal(who.doubloons-old,e.count);assert(drops.every(o=>!o.active));
  return {kind,count:e.count,purseOnImpact:e.purse,collector,recovered:who.doubloons-old};
}

function weighting() {
  const groups=Array.from({length:90},(_,i)=>({...object('sample'+i,['cafecito','citrus','stink'][i%3],500),formation:'corner-exit'}));
  const counts={};
  for(const gap of [0,30,75,-75]) {
    const race=createRace(fixture(groups)),s=race.state;
    park(s,0,405);park(s.rival,5,s.s-gap);step(race);
    const items=s.objects.filter(pickup),chaserWing=gap<0?-1:1;
    const recovery=items.filter(o=>o.wing===chaserWing),remaining=items.filter(o=>o.wing!==chaserWing);
    counts[gap]={trailerWing:recovery.filter(o=>o.kind==='cafecito').length,totalWings:recovery.length,
      otherCoffee:remaining.filter(o=>o.kind==='cafecito').length,totalOther:remaining.length};
    const revealed=items.map(o=>o.kind);
    assert.deepEqual(revealed,items.map(o=>o.baseKind),'case contents depend on the gap');
    park(s,3,430);park(s.rival,2,480);step(race);
    assert.deepEqual(items.map(o=>o.kind),revealed,'known model changed while visible');
  }
  for(const gap of [-75,30,75])assert.deepEqual(counts[gap],counts[0]);
  return counts;
}

const empty=motor(null,0),full=motor(null,10),single=motor('cafecito',0),doble=motor('doble',0);
check(Math.abs(full.playerMPH/empty.playerMPH-1.05)<.00001 && Math.abs(full.rivalMPH/empty.rivalMPH-1.05)<.00001,'10 doubloon speed cap');
check(doble.peak>single.peak && doble.heatSeconds>single.heatSeconds,'doble surge');
const result={baseline:before?'161041e':'working tree',motor:[empty,full,single,doble],
  placement:[course,loop,...['mast','highlander'].map(id=>json('data/commercial-'+id+'.json'))].map(placements),
  contact:['player','rival'].flatMap(actor=>[false,true].map(hold=>contact(actor,hold))),
  mountedSize:mountedSize(),normalCourse:before?null:verifyPickupDrive(createRace(course,'chains'),H),
  openings:[opening(null),opening('crossing')],sweeps:await sweep(),
  loopRespawnSeconds:circuitRespawn(),exchange:exchange(),cap:collectionAndCap(),
  spills:[strikeSpill('bash','player'),strikeSpill('kick','rival')],weighting:weighting()};
console.log(JSON.stringify(result,null,2));
