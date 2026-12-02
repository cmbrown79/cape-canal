// CPU measurements on the indexed terrain and production vegetation instances.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.js';
import {createWorld} from '../app/world.js';
import {dressCrossing} from '../app/crossing.js';
import {eurekaGrade} from '../app/shore-grade.js';
import course from '../data/eureka.json' with {type:'json'};
import grade from '../data/authoring/eureka-grade.json' with {type:'json'};

T.TextureLoader.prototype.load=()=>new T.Texture();
globalThis.document={createElement:()=>({getContext:()=>({fillRect(){}})})};
assert.equal(eurekaGrade({...course,source:{...course.source,objectId:0}}),null);
assert.equal(eurekaGrade({...course,origin:{...course.origin,lon:0}}),null);
assert.equal(eurekaGrade({...course,projection:{...course.projection,forwardEN:[0,1]}}),null);

const scene=new T.Scene(), cam=new T.PerspectiveCamera();
const world=createWorld(scene,course,{billboard:'none'});
const crossing=dressCrossing(scene,course,'day',world.roadsidePlants);
for(let s=0;s<course.length+64;s+=64) {
  cam.position.z=-s;
  world.update(0,cam);
}
scene.updateMatrixWorld(true);
const patches=[], ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
scene.traverse(g=>{
  if(!g.name.startsWith('Banks ')) return;
  const mesh=g.children.find(child=>child.isMesh && !child.isInstancedMesh);
  mesh.geometry.computeBoundingBox();
  patches.push(mesh);
});
const verge=scene.getObjectByName('Roadside ground');
function surface(x,s,roadside=false) {
  const near=patches.filter(p=>{
    const b=p.geometry.boundingBox;
    return -s>=b.min.z-.0001 && -s<=b.max.z+.0001;
  });
  if(roadside) near.push(verge);
  ray.ray.origin.set(x,20,-s);
  return ray.intersectObjects(near,false)[0]?.point.y;
}
function stats(samples) {
  samples.sort((a,b)=>a-b);
  const q=p=>Number(samples[Math.floor((samples.length-1)*p)].toFixed(4));
  return {n:samples.length,min:q(0),p50:q(.5),p95:q(.95),max:q(1)};
}
const terrain=[],toes=[], slope=[[],[]], verticalShift=grade.provenance.outerLand36m.median-2.4;
for(const run of grade.runs) {
  const approach=course.approaches.find(a=>a.wetRangeS[0]<=run.start && a.wetRangeS[1]>=run.end);
  const sections=course.sections.filter(r=>r.s>=approach.wetRangeS[0] && r.s<=approach.wetRangeS[1] && r.right-r.left>1);
  const field=run.side<0?'left':'right', step=(run.end-run.start)/run.rows.length;
  for(const [i,observed] of run.rows.entries()) {
    const s=run.start+(i+.5)*step;
    const next=sections.findIndex(r=>r.s>=s);
    const j=next<0?sections.length-1:Math.max(1,next);
    const a=sections[j-1],b=sections[j],x=a[field]+(b[field]-a[field])*(s-a.s)/(b.s-a.s);
    toes.push(Math.abs(surface(x,s)));
    const heights=[];
    for(const [k,d] of grade.depths.entries()) {
      const y=surface(x+d*run.side,s);
      assert(Number.isFinite(y));
      heights.push(y);
      if(observed[k]!=null) terrain.push(Math.abs(y-Math.max(.06,observed[k]-verticalShift)));
    }
    if(observed[0]!=null && observed[3]!=null)
      slope[run.side<0?0:1].push((heights[3]-heights[0])/8);
  }
}
const roots=[], roadside=[];
const pose=new T.Matrix4(), pos=new T.Vector3();
scene.traverse(o=>{
  const approach=o.name==='Roadside broadleaf trees' || o.name==='Roadside brush';
  if(!o.isInstancedMesh || !(approach || ['oak','palm0','palm1','reed0','reed1','reed2'].includes(o.name))) return;
  for(let i=0;i<o.count;i++) {
    o.getMatrixAt(i,pose);
    pos.setFromMatrixPosition(pose).applyMatrix4(o.matrixWorld);
    const s=-pos.z;
    if(!approach && ![[370,460],[555,616],[646,730],[822,883],[904,960]].some(([a,b])=>s>a && s<b)) continue;
    const y=surface(pos.x,s,approach);
    if(!Number.isFinite(y)) {
      // Emergent clumps can root on the underwater side of the toe skirt.
      assert(!approach,'Roadside plant misses both terrain meshes');
      continue;
    }
    (approach?roadside:roots).push(pos.y-y);
  }
});
const result={terrainErrorM:stats(terrain),toeAbsYM:stats(toes),westGrade:stats(slope[0]),
  eastGrade:stats(slope[1]),uprightBaseMinusGroundM:stats(roots),roadsideBaseMinusGroundM:stats(roadside)};
console.log(JSON.stringify(result,null,2));
assert(result.terrainErrorM.p95<.06 && result.terrainErrorM.max<.25);
assert(result.toeAbsYM.max<.005);
assert(result.uprightBaseMinusGroundM.max<=0 && result.roadsideBaseMinusGroundM.max<=0);
assert(result.roadsideBaseMinusGroundM.min>-.42);
assert.equal(surface(-17,course.crossingS),undefined);
for(const m of course.landmarks.filter(m=>m.mouth)) assert.equal(surface(m.x-5,m.s),undefined);
crossing.dispose();world.dispose();
