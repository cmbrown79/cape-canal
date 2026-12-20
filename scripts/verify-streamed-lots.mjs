// Exercise every chunk with the real survey. The geometry hashes cover every
// side-window sill, frame and pane, including instances on overlapping banks.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as T from '../vendor/three.module.js';
import {createWorld} from '../app/world.js';
import lots from '../data/authoring/eureka-demo-lots.json' with {type:'json'};
import demo from '../data/rides/eureka-demo.json' with {type:'json'};
import course from '../data/eureka.json' with {type:'json'};
T.TextureLoader.prototype.load=()=>new T.Texture();
globalThis.document={createElement:()=>({getContext:()=>({fillRect(){}})})};
const ray=T.Raycaster.prototype.intersectObjects;
let calls=0,ms=0;
T.Raycaster.prototype.intersectObjects=function(...args){
  const t=performance.now(),value=ray.apply(this,args);
  ms+=performance.now()-t;calls++;return value;
};
const scene=new T.Scene(),camera=new T.PerspectiveCamera();
const world=createWorld(scene,{...course,demoLots:lots,demoAtlas:demo.atlas},{state:'night',billboard:'none',racing:true});
const times=[];
// Touch every 96 m tile, including rear lots at the lake and the return.
const stations=Array.from({length:Math.ceil(course.length/64)+1},(_,i)=>[0,i*64]);
const tiles=new Set();
for(const {x,s} of lots.lots){
  const key=Math.floor(x/96)+','+Math.floor(s/96);
  if(tiles.has(key))continue;
  tiles.add(key);
  stations.push([x,s]);
}
for(const [x,s] of stations){
  camera.position.set(x,3,-s);
  const at=performance.now(),before=ms;
  world.update(0,camera);
  times.push({s,elapsed:performance.now()-at,ray:ms-before});
}
// Distant cells finish in a different order when a frame runs out of
// streaming time. Preserve each buffer's exact bytes and multiplicity.
const buffers=[];
const record=array=>buffers.push(createHash('sha256').update(array).digest('hex'));
let houses=0,arms=0,vertices=0,indices=0;
scene.traverse(o=>{
  if(o.isMesh && o.name.endsWith(' banks') && o.name!=='Eureka north end cap'){
    const g=o.geometry,n=g.attributes.position.count;
    assert.equal(g.attributes.uv.count,n);
    assert.equal(g.attributes.color.count,n);
    assert(g.index.count>n*4,'The side arms should share vertices between neighbouring patches');
    const p=g.attributes.position.array,t=g.index.array;
    let reversed=0;
    for(let i=0;i<t.length;i+=3){
      const a=t[i]*3,b=t[i+1]*3,c=t[i+2]*3;
      const ny=(p[b+2]-p[a+2])*(p[c]-p[a])-(p[b]-p[a])*(p[c+2]-p[a+2]);
      if(ny<0)reversed++;
    }
    assert.equal(reversed,0,o.name+' has inside-out terrain');
    vertices+=n;indices+=g.index.count;arms++;
  }
  if(o.name==='County residential footprints'){
    houses+=o.userData.buildingCount;
    for(const a of Object.values(o.geometry.attributes))record(a.array);
  }
  if(o.name==='block')record(o.instanceMatrix.array);
});
const signature=createHash('sha256').update(buffers.sort().join('')).digest('hex');
console.log(JSON.stringify({houses,signature,arms,vertices,indices,calls,ms,slowest:times.sort((a,b)=>b.elapsed-a.elapsed).slice(0,4)},null,2));
assert.equal(houses,lots.buildings.length);
assert.equal(arms,7);
// R206 surveyed houses, fitted facades and the masonry on open shells.
assert.equal(signature,'f818328d2c7faf6926b154fdb6fdfb6ce87bbeca5f682fe096234db2f1b6617a');
assert.equal(calls,0,'A sill should only test nearby triangles, never raycast across every bank');
