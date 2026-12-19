// Geometric checks complement the fixed front and three-quarter scene shots.
import assert from 'node:assert/strict';
import {Color} from '../vendor/three.module.js';
import {makeRider} from '../app/cast.js';

function inspect(id,options){
  const figure=makeRider(id,options);
  const face=figure.getObjectByName('Face, hair and headwear');
  const g=face.geometry,{position,color}=g.attributes;
  const points=Array.from({length:position.count},(_,i)=>{
    const [x,y,z]=[position.getX(i),position.getY(i),position.getZ(i)].map(n=>100*n);
    const {r,g,b}=new Color().fromBufferAttribute(color,i).convertLinearToSRGB();
    return {x,y,z,r,g,b};
  });
  const bytes=[g.index,...Object.values(g.attributes)].reduce((sum,a)=>sum+a.array.byteLength,0);
  const stats={vertices:position.count,triangles:g.index.count/3,bytes};
  console.log(id,options,stats);
  return {points,stats};
}
for(const riding of [false,true]){
  const {points,stats}=inspect('mr-o',{riding});
  assert(stats.triangles<=936 && stats.vertices<=1776 && stats.bytes<=69552);
  const frames=points.filter(p=>p.y>21 && p.y<36 && p.r<.13 && p.g<.13 && p.b<.13);
  assert(frames.some(p=>Math.abs(p.x)<4 && p.y>29 && p.z>23),'black bridge');
  for(const side of [-1,1]){
    const lens=frames.filter(p=>p.x*side>0 && p.z>21);
    for(const high of [false,true])for(const outer of [false,true]){
      assert(lens.some(p=>(p.y>29)===high && (Math.abs(p.x)>14)===outer),'four rim corners');
    }
    assert(frames.some(p=>p.x*side>25 && p.z<4),'temple over ear');
  }
  const jaw=points.filter(p=>p.y<10 && p.z>7 && p.r<.5);
  assert(jaw.some(p=>p.y<0 && Math.abs(p.x)<1),'dark chin below jaw');
  assert(jaw.every(p=>p.r<.25 && p.r>p.g && p.g>=p.b),'only black-brown beard shades');
  for(const side of [-1,1]){
    assert(jaw.some(p=>p.x*side>14),'jaw coverage');
    assert(points.some(p=>p.y>17 && p.y<25 && p.x*side>22 && p.z>2 && p.r<.25),'cheek coverage');
  }
}
for(const riding of [false,true]){
  const {points,stats}=inspect('haji',{riding});
  assert(stats.triangles<=988 && stats.vertices<=1864 && stats.bytes<=73032);
  // The outside edges finish at y=46 inside the band.
  const hair=points.filter(p=>p.y>=46 && p.r<.38 && p.g<.3);
  const section=new Map(hair.filter(p=>Math.abs(p.z)<6).map(p=>[p.x,p.y]));
  const xs=[...section.keys()].sort((a,b)=>a-b);
  const crests=xs.filter((x,i)=>section.get(x)>section.get(xs[i-1]) && section.get(x)>section.get(xs[i+1]));
  assert.equal(crests.length,8,'distinct cornrows over the top');
  for(const x of crests){
    const row=hair.filter(p=>Math.abs(p.x-x)<.05);
    assert(row.some(p=>p.z>8) && row.some(p=>p.z<-9),'straight-back ridge spans the scalp');
  }
  assert(points.some(p=>p.y>40 && p.y<48 && p.z>16 && p.r>.65 && p.g<.5),'rust headband');
}
for(const wardrobe of ['ceremonial','duty','tactical']){
  const {points,stats}=inspect('moretti',{wardrobe});
  const pigment=p=>new Color(p.r,p.g,p.b).convertSRGBToLinear().getHexString();
  // The hair at the temple ends just above the ear lobe, at y=21.98.
  const jaw=points.filter(p=>p.y<11 || (p.y<21 && Math.abs(p.x)>12 && p.z>5));
  assert(jaw.length>0 && jaw.every(p=>['c99376','e1b396','9e7568','ca9275'].includes(pigment(p))),
    'chin, jaw and lower cheeks must be skin');
  const mustache=points.filter(p=>pigment(p)==='4c4847');
  for(const side of [-1,1]){
    assert(mustache.some(p=>p.x*side>9 && p.y>14 && p.y<19 && p.z>20),'both mustache wings stay');
  }
  assert(stats.triangles<2320 && stats.vertices<4296 && stats.bytes<168576);
}
