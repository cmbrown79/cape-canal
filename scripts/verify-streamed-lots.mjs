// Exercise every chunk with the real survey. The geometry hashes cover every
// side-window sill, frame and pane, including instances on overlapping banks.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as T from '../vendor/three.module.js';
import {createWorld} from '../app/world.js';
import lots from '../data/authoring/eureka-demo-lots.json' with {type:'json'};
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
const world=createWorld(scene,{...course,demoLots:lots},{state:'night',billboard:'none',racing:true});
const times=[];
for(let s=0;s<course.length+64;s+=64){
  camera.position.z=-s;
  const at=performance.now(),before=ms;
  world.update(0,camera);
  times.push({s,elapsed:performance.now()-at,ray:ms-before});
}
const hash=createHash('sha256');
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
    for(const a of Object.values(o.geometry.attributes))hash.update(a.array);
  }
  if(o.name==='block')hash.update(o.instanceMatrix.array);
});
const signature=hash.digest('hex');
console.log(JSON.stringify({houses,signature,arms,vertices,indices,calls,ms,slowest:times.sort((a,b)=>b.elapsed-a.elapsed).slice(0,4)},null,2));
assert.equal(houses,lots.buildings.length);
assert.equal(arms,2);
// R178 adds the rear streets, arm-facing glazing, measured roof tones,
// three unfinished sites and the transverse section of the return pier.
assert.equal(signature,'21eec2e4f21b8f1ed4fbec1f1edf53508cfa6c1f1ed1c3087069503693d2ce37');
assert.equal(calls,0,'A sill should only test nearby triangles, never raycast across every bank');
