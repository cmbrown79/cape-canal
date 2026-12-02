// CPU replay at the shipping tick rate. Sample rendered, morphed cross-sections
// independently of the collision spine, on the production triangulated bank.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import {createRace,FIXED_STEP} from '../app/race.js';
import {createRaceVisuals} from '../app/race-visuals.js';
import {sweepHull} from '../app/solid-contact.js';
import {createWorld} from '../app/world.js';
import {waveHeight} from '../app/waves.js';

const course=JSON.parse(readFileSync(new URL('../data/eureka.json',import.meta.url)));
// The world builds its normal terrain and wake field. CPU checks need no decoded textures.
THREE.TextureLoader.prototype.load=()=>new THREE.Texture();
globalThis.document={createElement:()=>({getContext:()=>({fillRect(){}})})};
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera();
const world=createWorld(scene,course,{state:'day',billboard:'none',racing:true});
const authored=course.raceDressing.objects.find(o=>o.kind==='gator');
camera.position.z=-authored.s;
world.update(0,camera);

// These are the model's actual body rings. Use unique skin vertices, so multiple
// triangles sharing a point do not bias the measured centre towards one flank.
function ringSamples(body) {
  const attr=body.geometry.attributes.position;
  return [-2.96,-2.43,-1.95,-1.34,-.71,.69,1.31,2.32].map((x,i)=>{
    const unique=new Map();
    for(let j=0;j<attr.count && unique.size<8;j++){
      if(Math.abs(attr.getX(j)-x)<1e-6)unique.set(attr.getY(j)+','+attr.getZ(j),j);
    }
    assert.equal(unique.size,8,'incomplete model ring '+i);
    return [...unique.values()];
  });
}
const pos=new THREE.Vector3(),vertex=new THREE.Vector3();
function ringCentre(body,indices) {
  pos.set(0,0,0);
  for(const i of indices)pos.add(body.getVertexPosition(i,vertex));
  return pos.multiplyScalar(1/indices.length).applyMatrix4(body.matrixWorld);
}
const rounded=x=>Number(x.toFixed(7));

// Clip the actual posed mesh edges to a 1.44 m wide hull corridor. Its first
// or last visible edge determines when the 1.6 m bow must meet the animal.
function edgeCheck(body) {
  const g=body.geometry,attr=g.attributes.position,indices=g.index.array;
  const vertices=[],lookup=new Map(),unique=new Uint32Array(attr.count);
  for(let i=0;i<attr.count;i++){
    // Only the jaw hinge gives vertices at identical X/Z different plan motion.
    const key=[attr.getX(i),attr.getZ(i),g.morphAttributes.position[3].getX(i)].join(',');
    if(!lookup.has(key)){lookup.set(key,vertices.length);vertices.push(i);}
    unique[i]=lookup.get(key);
  }
  const edges=[],seen=new Set(),n=vertices.length;
  for(let i=0;i<indices.length;i+=3){
    for(let k=0;k<3;k++){
      const a=unique[indices[i+k]],b=unique[indices[i+(k+1)%3]];
      const id=Math.min(a,b)*n+Math.max(a,b);
      if(a===b || seen.has(id))continue;
      seen.add(id);edges.push([a,b]);
    }
  }
  const x=new Float64Array(n),s=new Float64Array(n);
  const result={sweeps:0,earlyM:0,lateM:0};
  function tick(animal){
    for(let i=0;i<n;i++){
      body.getVertexPosition(vertices[i],vertex).applyMatrix4(body.matrixWorld);
      x[i]=vertex.x;s[i]=-vertex.z;
    }
    for(const axial of [-.71,0,.7,1.31,2.05]){
      const lane=animal.x+axial*Math.cos(animal.gatorMotion.yaw),left=lane-.72,right=lane+.72;
      let near=Infinity,far=-Infinity;
      for(const [a,b] of edges){
        if(Math.max(x[a],x[b])<left || Math.min(x[a],x[b])>right)continue;
        const dx=x[b]-x[a],ds=s[b]-s[a];
        const ends=dx===0?[s[a],s[b]]:[
          s[a]+ds*THREE.MathUtils.clamp((left-x[a])/dx,0,1),
          s[a]+ds*THREE.MathUtils.clamp((right-x[a])/dx,0,1)];
        near=Math.min(near,...ends);far=Math.max(far,...ends);
      }
      assert.ok(Number.isFinite(near)&&Number.isFinite(far));
      for(const dir of [-1,1]){
        const from={x:lane,s:animal.s-dir*6},to={x:lane,s:animal.s+dir*6,heading:0};
        const contact=sweepHull(animal,from,to);
        assert.ok(contact,'missed the visible torso or jaw');
        const at=from.s+dir*12*contact.fraction;
        const error=dir*((dir===1?near-1.6:far+1.6)-at);
        result.earlyM=Math.max(result.earlyM,error);result.lateM=Math.max(result.lateM,-error);
        result.sweeps++;
      }
    }
  }
  return {tick,result};
}

function replay(leader) {
  const race=createRace(course,'mick',{start:'crossing'}),s=race.state;
  const animal=s.objects.find(o=>o.kind==='gator'), p=animal.gatorMotion;
  const front=leader==='player'?s:s.rival,rear=leader==='player'?s.rival:s;
  const visuals=createRaceVisuals(scene,course,race);
  // Drive two legal, separated wet lines through the approach; normal contact
  // replay below also checks the event/response without any position playback.
  const lines=[{hull:front,gap:0,x:6.5},{hull:rear,gap:24,x:10.5}];
  let body,rings,edge,dry=0,wet=0,misses=0,skinHits=0,emptyTests=0;
  let maxTailY=0,maxChinY=0,maxPlan=0,afterLeader=0,bankWarning=0,ticks=0;
  const phases={banked:0,launch:0,swim:0,diving:0};
  const view=Object.create(s);view.objects=[animal];view.events=[];
  for(let frame=0;frame<650;frame++){
    for(const {hull,gap,x} of lines){
      Object.assign(hull,{s:p.station-60+frame*.23-gap,x,heading:0,speed:60});
    }
    const lastRear=rear.s,lastFront=front.s;
    race.step(FIXED_STEP,{throttle:true});
    scene.userData.raceWakeSurface?.update(s);
    visuals.update(view,s.waveTime,{lowEffects:true});
    body??=scene.getObjectByName('gator');
    assert.ok(body);
    assert.equal(body.visible,animal.active);
    if(!animal.active){
      assert.ok(lastRear>=p.station+15);
      assert.equal(sweepHull(animal,animal,{...animal,heading:0}),null);
      break;
    }
    ticks++;body.updateWorldMatrix(true,false);
    rings??=ringSamples(body);
    edge??=edgeCheck(body);edge.tick(animal);
    phases[p.dive>0?'diving':p.release>=1?'swim':p.release>0?'launch':'banked']++;
    if(lastFront>p.station && lastRear<p.station)afterLeader++;
    if(p.station-lastFront>=35 && p.station-lastFront<=50 && body.userData.windup.value>.4)bankWarning++;
    for(let i=0;i<rings.length;i++){
      const v=ringCentre(body,rings[i]),q=p.points[i];
      maxPlan=Math.max(maxPlan,Math.hypot(v.x-q.x,v.z+q.s));
      const hull={x:v.x,s:-v.z,heading:0};
      skinHits++;
      if(!sweepHull(animal,hull,hull))misses++;
      if(i===0){
        const bed=scene.userData.bankGroundAt(v.x,v.z);
        if(bed!=null){
          dry++;maxTailY=Math.max(maxTailY,Math.abs(v.y-bed-.034));
        }
      }
    }
    for(const sign of [-1,1]){
      const hull={x:p.x,s:-p.z+sign*4,heading:0};
      assert.equal(sweepHull(animal,hull,hull),null);emptyTests++;
    }
    if(p.release===0){
      const hull={x:p.swimX,s:p.station,heading:0};
      assert.equal(sweepHull(animal,hull,hull),null);emptyTests++;
    }
    if(p.release>=.48&&p.dive===0){
      pos.set(2.18,.178,0).applyMatrix4(body.matrixWorld);
      const water=waveHeight(pos.x,pos.z,s.waveTime)+(scene.userData.raceWakeSurface?.sample(pos.x,pos.z)??0);
      assert.equal(scene.userData.bankGroundAt(pos.x,pos.z),null);
      wet++;maxChinY=Math.max(maxChinY,Math.abs(pos.y-water+.035));
    }
  }
  assert.equal(animal.active,false);
  assert.ok(Object.values(phases).every(n=>n>0) && bankWarning>0 && afterLeader>0 && dry && wet);
  assert.equal(misses,0);
  assert.ok(maxPlan<.0001 && maxTailY<.0001 && maxChinY<.0001);
  assert.ok(edge.result.earlyM<.10 && edge.result.lateM<.12,JSON.stringify(edge.result));
  visuals.dispose();
  return {leader,ticks,phases,afterLeader,bankWarning,skinHits,emptyTests,dry,wet,
    maxPlanM:rounded(maxPlan),maxDryTailErrorM:rounded(maxTailY),maxWetChinErrorM:rounded(maxChinY),
    meshEdge:edge.result};
}

function crossing(actor,lane,expectHit){
  const race=createRace(course,'mick',{start:'crossing'}),s=race.state;
  const a=s.objects.find(o=>o.kind==='gator'),station=a.gatorMotion.station;
  const front=actor==='player'?s:s.rival,back=actor==='player'?s.rival:s;
  Object.assign(front,{x:lane,s:station-3.5,speed:64,heading:0});
  Object.assign(back,{x:8,s:station-55,speed:50,heading:0});
  for(let i=0;i<170 && front.s<station+8;i++)race.step(FIXED_STEP,{throttle:true});
  const hits=s.events.filter(e=>e.objectId===a.id && e.actor===actor);
  assert.equal(hits.length>0,expectHit,actor+' at x='+lane);
  if(!expectHit)assert.ok(front.s>station+4);
  return {actor,lane,contacts:hits.map(e=>e.kind),exitS:rounded(front.s)};
}
const replayResults=['player','rival'].map(replay);
const encounters=['player','rival'].flatMap(actor=>[crossing(actor,-2.5,true),crossing(actor,7,false)]);
world.dispose();
console.log(JSON.stringify({rateHz:1/FIXED_STEP,replayResults,encounters},null,2));
