// Offline diagnostic. Mark the work between successive yields, with no
// modifications to the actual rider build. Requires Node registerHooks.
import {registerHooks} from 'node:module';
import {strict as assert} from 'node:assert';
import * as T from '../vendor/three.module.js';
import lots from '../data/authoring/eureka-demo-lots.json' with {type:'json'};
import course from '../data/eureka.json' with {type:'json'};
const stages={},frames=[];
globalThis.measureChunk=(start,stage,station)=>{
  if(station<0)return;
  (stages[stage]??=[]).push(performance.now()-start);
};
registerHooks({load(url,ctx,next){
  const mod=next(url,ctx);
  if(!url.endsWith('/app/world.js'))return mod;
  const source=String(mod.source)
    .replace('if(chunk.build.next().done) {',`const start=performance.now(),step=chunk.build.next();
      if(Number.isFinite(deadline))measureChunk(start,step.value??'attach',chunk.s0);
      if(step.done) {`)
    .replace('chunk.grids=grids;\n    yield;', "chunk.grids=grids;\n    yield 'grids';")
    .replace('else saltShore(put,wet,side,s0,s1,r,night,signS);\n      yield;', "else saltShore(put,wet,side,s0,s1,r,night,signS);\n      yield 'shore';")
    .replace('group.add(new THREE.Mesh(geo,fresh?shore.bank:landMat));\n    yield;', "group.add(new THREE.Mesh(geo,fresh?shore.bank:landMat));\n    yield 'bank';")
    .replace('          yield;\n        }\n        const mesh=new THREE.Mesh(model.geometry()', "          yield 'house';\n        }\n        const mesh=new THREE.Mesh(model.geometry()")
    .replace('foliage.push(mesh);\n      yield;', "foliage.push(mesh);\n      yield 'batch';");
  return {...mod,source};
}});
T.TextureLoader.prototype.load=()=>new T.Texture();
globalThis.document={createElement:()=>({getContext:()=>({fillRect(){}})})};
const {createWorld}=await import('../app/world.js');
const scene=new T.Scene(),camera=new T.PerspectiveCamera();
const world=createWorld(scene,{...course,demoLots:lots},{state:'night',billboard:'none',racing:true});
for(let s=0;s<=course.length+64;s+=.65){
  camera.position.z=-s;
  const t=performance.now();
  world.update(0,camera);
  if(s>150)frames.push(performance.now()-t);
}
function stats(a){
  const ordered=a.slice().sort((a,b)=>a-b);
  return {samples:a.length,p99:ordered[Math.ceil(a.length*.99)-1],peak:ordered.at(-1)};
}
assert(stages.house?.length && stages.batch?.length);
console.log(JSON.stringify({stages:Object.fromEntries(Object.entries(stages).map(([k,a])=>[k,stats(a)])),update:stats(frames)},null,2));
