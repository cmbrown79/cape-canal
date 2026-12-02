// CPU audit of production instancing, LOD, GIS water triangles and the shared swell.
// Run with node scripts/measure-aquatic-shore.mjs. Area is a top-down estimate.
import * as T from '../vendor/three.module.js';
import assert from 'node:assert/strict';
import course from '../data/eureka.json' with {type:'json'};
import {createWorld} from '../app/world.js';
import {waveHeight} from '../app/waves.js';

T.TextureLoader.prototype.load=()=>new T.Texture();
globalThis.document={createElement:()=>({getContext:()=>({fillRect(){}})})};
const scene=new T.Scene(), camera=new T.PerspectiveCamera();
const world=createWorld(scene,course,{billboard:'none'});
const water=scene.getObjectByName('GIS water surface');
const cell=.20;
const times=Array.from({length:24},(_,i)=>i*.193);
const waterBands=new Map();
const corners=[new T.Vector3(),new T.Vector3(),new T.Vector3()];

function forTriangles(geometry,matrix,visit) {
  const points=geometry.attributes.position,index=geometry.index.array;
  for(let i=0;i<index.length;i+=3) {
    for(let j=0;j<3;j++) corners[j].fromBufferAttribute(points,index[i+j]).applyMatrix4(matrix);
    visit(...corners);
  }
}

function weights(x,z,a,b,c) {
  const ux=b.x-a.x,uz=b.z-a.z,vx=c.x-a.x,vz=c.z-a.z;
  const det=ux*vz-uz*vx;
  if(Math.abs(det)<1e-9) return;
  const u=((x-a.x)*vz-(z-a.z)*vx)/det, v=(ux*(z-a.z)-uz*(x-a.x))/det;
  if(u>=-1e-7 && v>=-1e-7 && u+v<=1+1e-7) return [1-u-v,u,v];
}

forTriangles(water.geometry,water.matrixWorld,(a,b,c)=>{
  const tri=[a.clone(),b.clone(),c.clone()];
  for(let k=Math.floor(Math.min(a.z,b.z,c.z));k<=Math.floor(Math.max(a.z,b.z,c.z));k++) {
    if(!waterBands.has(k)) waterBands.set(k,[]);
    waterBands.get(k).push(tri);
  }
});

function waterUnder(x,z) {
  for(const tri of waterBands.get(Math.floor(z))||[]) {
    const w=weights(x,z,...tri);
    if(w) return times.map(t=>tri.reduce((h,p,i)=>h+w[i]*waveHeight(p.x,p.z,t),0));
  }
  return null;
}

const round=x=>Math.round(100*x)/100;
function measure(name,from,to) {
  const mid=(from+to)/2;
  camera.position.z=-mid;
  world.update(0,camera);
  const occupied=[new Set(),new Set()], extrema=[-Infinity,Infinity];
  const contact={total:0,submerged:0,min:Infinity,max:-Infinity};
  const emergent={reed0:0,reed2:0,roots:0};
  let instances=0, drySamples=0;
  scene.traverseVisible(mesh=>{
    if(Object.hasOwn(emergent,mesh.name)) {
      const matrix=new T.Matrix4(),v=new T.Vector3(),points=mesh.geometry.attributes.position;
      for(let i=0;i<mesh.count;i++) {
        mesh.getMatrixAt(i,matrix);
        if(-matrix.elements[14]<from || -matrix.elements[14]>to) continue;
        let submerged=false,exposed=false;
        for(let j=0;j<points.count && !(submerged && exposed);j+=3) {
          v.fromBufferAttribute(points,j).applyMatrix4(matrix);
          const water=waterUnder(v.x,v.z);
          if(!water) continue;
          submerged ||= v.y<Math.min(...water);
          exposed ||= v.y>Math.max(...water);
        }
        if(submerged && exposed) emergent[mesh.name]++;
      }
    }
    if(mesh.name!=='pads') return;
    const shader={vertexShader:T.ShaderLib.lambert.vertexShader,uniforms:{}};
    mesh.material.onBeforeCompile(shader,{});
    const floating=shader.uniforms.swellTime===water.material.uniforms.swellTime &&
      /sampleSwell\([^;]+,\s*swellTime\)/.test(shader.vertexShader);
    const matrix=new T.Matrix4();
    for(let i=0;i<mesh.count;i++) {
      mesh.getMatrixAt(i,matrix);
      if(Math.abs(matrix.elements[14]+mid)>(to-from)/2+10) continue;
      const side=matrix.elements[12]<0?0:1;
      let used=false,faces=0;
      forTriangles(mesh.geometry,matrix,(a,b,c)=>{
        if(-Math.min(a.z,b.z,c.z)<from || -Math.max(a.z,b.z,c.z)>to) return;
        used=true;
        for(const p of [a,b,c]) {
          extrema[side]=side?Math.min(extrema[side],p.x):Math.max(extrema[side],p.x);
        }
        // Take stratified triangle-centre contact samples. Both surfaces use
        // the barycentric interpolation that rasterization applies to vertices.
        if(faces++%17===0) {
          const x=(a.x+b.x+c.x)/3,z=(a.z+b.z+c.z)/3,heights=waterUnder(x,z);
          if(!heights) drySamples++;
          else for(const [j,t] of times.entries()) {
            let y=(a.y+b.y+c.y)/3;
            if(floating) y+=(waveHeight(a.x,a.z,t)+waveHeight(b.x,b.z,t)+waveHeight(c.x,c.z,t))/3;
            const delta=y-heights[j];
            contact.total++;
            if(delta<0) contact.submerged++;
            contact.min=Math.min(contact.min,delta);contact.max=Math.max(contact.max,delta);
          }
        }
        for(let iz=Math.ceil(Math.max(-to,Math.min(a.z,b.z,c.z))/cell);iz<=Math.floor(Math.min(-from,Math.max(a.z,b.z,c.z))/cell);iz++) {
          for(let ix=Math.ceil(Math.min(a.x,b.x,c.x)/cell);ix<=Math.floor(Math.max(a.x,b.x,c.x)/cell);ix++) {
            if(weights(ix*cell,iz*cell,a,b,c)) occupied[side].add(iz*10000+ix);
          }
        }
      });
      if(used) instances++;
    }
  });
  return {name,stations:[round(from),round(to)],instances,planAreaM2:occupied.map(s=>round(s.size*cell*cell)),
    clearWidthM:round(extrema[1]-extrema[0]),contactSamples:contact.total,drySamples,emergent,
    submergedSamples:contact.submerged,
    submergedPct:round(100*contact.submerged/contact.total),heightAboveWaterCm:[round(contact.min*100),round(contact.max*100)]};
}

// Stream every reach, then inspect every original pad vertex against the GIS
// cross-section at its own station, including the oblique ends of the canal.
function courseClearance() {
  const rows=course.sections, m=new T.Matrix4(),v=new T.Vector3();
  const porch=course.crossingS+185;
  const mouths=course.landmarks.filter(mark=>mark.mouth?.length).map(mark=>{
    const stations=mark.mouth.map(p=>-p[1]);
    return {side:Math.sign(mark.x),start:Math.min(...stations),end:Math.max(...stations)};
  });
  let vertices=0,rafts=0,minHalfLane=Infinity,minBank=Infinity,openingViolations=0;
  for(let s=0;s<course.length+64;s+=64) {
    camera.position.z=-s;
    world.update(0,camera);
  }
  scene.traverse(mesh=>{
    if(mesh.name!=='pads') return;
    rafts+=mesh.count;
    const attr=mesh.geometry.attributes.position;
    for(let i=0;i<mesh.count;i++) {
      mesh.getMatrixAt(i,m);
      const side=Math.sign(m.elements[12]);
      let j=0;
      while(j<rows.length-2 && rows[j+1].s<-m.elements[14]) j++;
      for(let k=0;k<attr.count;k++) {
        v.fromBufferAttribute(attr,k).applyMatrix4(m);
        const s=-v.z;
        while(j>0 && rows[j].s>s) j--;
        while(j<rows.length-2 && rows[j+1].s<s) j++;
        const a=rows[j],b=rows[j+1],f=(s-a.s)/(b.s-a.s);
        assert([a.left,b.left,a.right,b.right].every(Number.isFinite),'Raft in a dry reach');
        const left=T.MathUtils.lerp(a.left,b.left,f),right=T.MathUtils.lerp(a.right,b.right,f);
        minHalfLane=Math.min(minHalfLane,(v.x-(left+right)*.5)*side);
        minBank=Math.min(minBank,v.x-left,right-v.x);
        if((side===1 && Math.abs(s-porch)<3.9) || mouths.some(q=>side===q.side && s>q.start && s<q.end)) openingViolations++;
        vertices++;
      }
    }
  });
  return {rafts,vertices,minHalfLaneM:round(minHalfLane),minInsideBankM:round(minBank),openingViolations};
}

const [south,north]=course.crossing.gapS, gator=course.raceDressing.objects.find(o=>o.kind==='gator');
const samples=[measure('E3 chase',gator.s-3,gator.s+37),measure('North photo',north+4,north+64),
  measure('South photo',south-64,south-4)];
const clearance=courseClearance();
console.log(JSON.stringify({samples,clearance},null,2));
assert(samples[0].contactSamples>0);
assert(samples.every(s=>s.drySamples===0 && s.submergedSamples===0));
assert(clearance.minHalfLaneM>=9 && clearance.minInsideBankM>=0 && clearance.openingViolations===0);
world.dispose();
