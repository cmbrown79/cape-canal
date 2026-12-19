// Raycast the same streamed meshes used by the ordinary Eureka ride.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.js';
import {createWorld} from '../app/world.js';
import {residentialDockFixtures} from '../app/residential-docks.js';
import {courseDocks,liftMembers} from '../app/atlas-docks.js';
import {surveyedDockGeometry} from '../app/surveyed-dock.js';
import {commercialBerths,commercialBerthParts} from '../app/wet-structures.js';
import eastCape from '../data/rides/east-cape-reaches.json' with {type:'json'};
import bikini from '../data/rides/bikini.json' with {type:'json'};
import commercial from '../data/commercial-mast.json' with {type:'json'};
import {wedgeHeight} from '../app/ramp-ride.js';
import course from '../data/eureka.json' with {type:'json'};

T.TextureLoader.prototype.load=()=>new T.Texture();
globalThis.document={createElement:()=>({getContext:()=>({fillRect(){}})})};
const scene=new T.Scene(),camera=new T.PerspectiveCamera();
const world=createWorld(scene,course,{billboard:'none'});
const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
const height=(mesh,x,s)=>{
  ray.ray.direction.set(0,-1,0);
  ray.ray.origin.set(x,12,-s);
  return ray.intersectObject(mesh,false)[0]?.point.y;
};
function shore(station,side){
  const hi=course.sections.findIndex(p=>p.s>=station);
  const a=course.sections[hi-1],b=course.sections[hi],key=side<0?'left':'right';
  return a[key]+(b[key]-a[key])*(station-a.s)/(b.s-a.s);
}

const measurements=[];
for(const fixture of residentialDockFixtures){
  const deck=fixture.solids.find(p=>p.kind==='dock'),side=fixture.bankSide;
  camera.position.set(0,3,-deck.s);
  world.update(0,camera);
  scene.updateMatrixWorld(true);
  const mesh=scene.getObjectByName(fixture.id);
  assert(mesh,'missing '+fixture.id);
  const s=deck.s+deck.length/2+1;
  const edge=shore(s,side);
  const cap=height(mesh,edge+side*.22,s);
  const boards=height(mesh,deck.x-side*.36,deck.s+deck.length*.28);
  ray.ray.origin.set(edge-side*2,.65,-s);
  ray.ray.direction.set(side,0,0);
  const face=ray.intersectObject(mesh,false)[0];
  measurements.push({id:fixture.id,s:deck.s,cap:cap??null,deck:boards??null,faceFromBank:face?face.point.x-edge:null});
}
const water=scene.getObjectByName('GIS water surface').geometry.attributes.position;
let highest=-Infinity,lowest=Infinity;
for(let i=0;i<water.count;i++){lowest=Math.min(lowest,water.getY(i));highest=Math.max(highest,water.getY(i));}
const toes=course.raceDressing.objects.filter(o=>o.kind==='ramp').map(o=>wedgeHeight(o,o.s,o.x));
const atlasDecks=[...courseDocks(eastCape),...courseDocks(bikini)];
const tops=new Set(),liftTops=new Set();
for(const dock of atlasDecks){
  const geometry=surveyedDockGeometry(dock);geometry.computeBoundingBox();
  const expected=dock.quayPavingEdge?1.2:.8;
  const y=geometry.boundingBox.max.y;
  assert(Math.abs(y-expected)<.001);
  tops.add(y.toFixed(2));
  for(const member of liftMembers(dock)){
    assert(member.bottom>=0 && member.top<expected);
    liftTops.add(member.top.toFixed(2));
  }
  geometry.dispose();
}
const commercialDocks=[];
for(const berth of commercialBerths(commercial)){
  commercialBerthParts(berth,null,(label,kind,x,z,w,d,top)=>{
    if(label==='deck'){assert(Math.abs(top-.8)<.001);commercialDocks.push(top);}
  });
}
assert(commercialDocks.length>0 && atlasDecks.length>0);
console.log(JSON.stringify({water:[lowest,highest],eurekaFrontages:measurements,rampToes:toes,
  eastCapeAndBikini:{measuredDecks:atlasDecks.length,deckAndQuayTops:[...tops],liftMemberTops:[...liftTops]},
  mast:{measuredDecks:commercialDocks.length,colliderTop:commercialDocks[0]}},null,2));
assert.equal(lowest,0);assert.equal(highest,0);
assert(toes.length && toes.every(y=>y===0));
for(const site of measurements){
  assert(Math.abs(site.cap-1.2)<.001,'cap at '+site.s);
  assert(Math.abs(site.deck-.8)<.001,'deck at '+site.s);
  assert(site.faceFromBank!==null && Math.abs(site.faceFromBank)<.01,'exposed face at '+site.s);
}
world.dispose();
