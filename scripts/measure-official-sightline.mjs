// CPU rasterization of production grid meshes. Counts unobscured pixels for
// each prop independently; the chase view, field of view and poses match ride.js.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {deflateSync,crc32} from 'node:zlib';
import * as T from '../vendor/three.module.js';
import course from '../data/eureka.json' with {type:'json'};
import circuit from '../data/authoring/eureka-loop.json' with {type:'json'};
import {createRace} from '../app/race.js';
import {circuitCourse,angleDifference} from '../app/loop.js';
import {createRaceVisuals} from '../app/race-visuals.js';
import {createRaceOfficial,frameOfficialGrid} from '../app/race-official.js';
const out=new URL('../cook/captures/r17/official/',import.meta.url);
const signalOnly=process.argv.includes('--signal');
const stub=()=>({append(){},setAttribute(){},getContext(){return {fillRect(){},strokeRect(){},fillText(){}};}});
globalThis.document={head:stub(),createElement:stub,getElementById:stub,querySelector:stub};
const palette=[[22,43,49],[216,175,102],[159,94,120],[212,231,224],[246,177,51],[49,177,177],[240,232,183]];
function png(file,w,h,ids) {
  const raw=Buffer.alloc(h*(w*3+1));
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)raw.set(palette[ids[y*w+x]],y*(w*3+1)+1+x*3);
  function chunk(name,data){
    const type=Buffer.from(name),len=Buffer.alloc(4),crc=Buffer.alloc(4);
    len.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([type,data])));
    return Buffer.concat([len,type,data,crc]);
  }
  const size=Buffer.alloc(13);size.writeUInt32BE(w);size.writeUInt32BE(h,4);size[8]=8;size[9]=2;
  writeFileSync(new URL(file,out),Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',size),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]));
}
function sample(w,h,loop,before) {
  const layout=loop?circuitCourse(course,circuit):course;
  const race=createRace(layout,'cafecito'),p=race.state,scene=new T.Scene();
  const v=createRaceVisuals(scene,layout,race,'cafecito');
  const official=createRaceOfficial(scene,layout);
  official.update(p,'countdown',3,false,w/h);v.update(p,0);
  const rig=scene.getObjectByName('Sheriff Moretti on duty');
  if(before)rig.position.set(p.x+8*Math.sin(p.heading)+3.4,0,-(p.startS+8));
  const c=new T.PerspectiveCamera(61,w/h,.1,500),d=6.6*(w<h?1.1:1);
  c.position.set(p.x-d*Math.sin(p.heading),2.55+p.y*.62+(loop?.72:1.42),-p.s+d*Math.cos(p.heading));
  if(loop){
    const g=p.loop.next, lead=p.heading+T.MathUtils.clamp(angleDifference(Math.atan2(g.x-p.x,g.s-p.s),p.heading),-.84,.84)*.55;
    c.lookAt(p.x+Math.sin(lead)*6,p.y*.45+.63,-p.s-Math.cos(lead)*6);
  } else c.lookAt(p.x+Math.sin(p.heading)*3,p.y*.45+.65+1.42*.42,-p.s-3*Math.cos(p.heading));
  if(!before)frameOfficialGrid(c,p,'countdown');
  c.updateMatrixWorld();scene.updateMatrixWorld(true);
  const view=new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse);
  const ids=new Uint8Array(w*h),depth=new Float32Array(w*h).fill(Infinity),pt=new T.Vector3();
  function draw(mesh,id) {
    const g=mesh.geometry,pos=g?.attributes.position;
    if(!pos)return;
    const m=new T.Matrix4().multiplyMatrices(view,mesh.matrixWorld);
    const points=new Float32Array(pos.count*3),index=g.index?.array;
    for(let i=0;i<pos.count;i++){
      pt.fromBufferAttribute(pos,i).applyMatrix4(m);
      points.set([(pt.x+1)*w*.5,(1-pt.y)*h*.5,pt.z],i*3);
    }
    for(let i=0;i<(index?.length??pos.count);i+=3){
      const a=(index?index[i]:i)*3,b=(index?index[i+1]:i+1)*3,d=(index?index[i+2]:i+2)*3;
      const ax=points[a],ay=points[a+1],bx=points[b],by=points[b+1],cx=points[d],cy=points[d+1];
      const den=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
      if(!den)continue;
      const loX=Math.max(0,Math.floor(Math.min(ax,bx,cx))),hiX=Math.min(w-1,Math.ceil(Math.max(ax,bx,cx)));
      const loY=Math.max(0,Math.floor(Math.min(ay,by,cy))),hiY=Math.min(h-1,Math.ceil(Math.max(ay,by,cy)));
      for(let y=loY;y<=hiY;y++)for(let x=loX;x<=hiX;x++){
        const u=((by-cy)*(x+.5-cx)+(cx-bx)*(y+.5-cy))/den;
        const v=((cy-ay)*(x+.5-cx)+(ax-cx)*(y+.5-cy))/den;
        if(u<0||v<0||u+v>1)continue;
        const z=u*points[a+2]+v*points[b+2]+(1-u-v)*points[d+2],n=y*w+x;
        if(z<depth[n]){depth[n]=z;ids[n]=id;}
      }
    }
  }
  function visit(obj,id){
    if(!obj.visible)return;
    if(obj.name==='Handheld drag light tree'||obj.name==='Circuit start flag')id=4;
    if(obj.name==='Sheriff patrol ski and tow winch')id=5;
    if(obj.name==='Neck' && id===3)id=6;
    if(obj.isMesh)draw(obj,id);
    for(const kid of obj.children)visit(kid,id);
  }
  visit(rig,3);
  const count=id=>ids.reduce((n,x)=>n+Number(x===id),0);
  const parts=[['uniform',3],['signal',4],['ski',5],['head',6]];
  const alone=parts.map(([,id])=>count(id));
  visit(v.player,1);visit(v.rival,2);
  const file=(signalOnly?'signal-':'')+(loop?'circuit':'drag')+'-'+w+'-'+(before?'before':'after')+'-projection.png';
  png(file,w,h,ids);
  const result=Object.fromEntries(parts.map(([part,id],i)=>[part,{pixels:count(id),visiblePercent:+(100*count(id)/alone[i]).toFixed(1)}]));
  let minX=w,maxX=0,minY=h,maxY=0,guideHits=0;
  for(let j=0;j<ids.length;j++)if(ids[j]>=3){
    const x=j%w,y=Math.floor(j/w);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
    // The guide occupies the left strip. Require horizontal clearance across
    // the full height so changes to bindings and ticker copy cannot hide Sal.
    if(x<=(w<h?262:315))guideHits++;
  }
  v.dispose();
  return {file,viewport:[w,h],bounds:[minX,minY,maxX,maxY],guideStripPixels:guideHits,...result};
}
const samples=[];
for(const loop of [false,true])for(const [w,h] of [[960,600],[390,844]])for(const before of signalOnly?[false]:[true,false])samples.push(sample(w,h,loop,before));
console.log(JSON.stringify({method:'Depth-tested triangle masks, production race and official meshes. Static grid, before and after. Gold = player, plum = rival, cream = head, amber = signal, teal = patrol ski.',samples},null,2));
for(const s of samples.filter(row=>row.file.includes('-after-'))){
 assert.ok(s.signal.visiblePercent>=95 && s.ski.visiblePercent>=95 && s.head.visiblePercent>=95,s.file);
 assert.ok(s.bounds[2]<s.viewport[0]-2 && s.bounds[0]>2 && !s.guideStripPixels,s.file+' staging clearance');
}
