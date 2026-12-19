import * as T from '../vendor/three.module.js';
import assert from 'node:assert/strict';
import {createWorld} from '../app/world.js';
import lots from '../data/authoring/eureka-demo-lots.json' with {type:'json'};
import course from '../data/eureka.json' with {type:'json'};
T.TextureLoader.prototype.load=()=>new T.Texture();
globalThis.document={createElement:()=>({getContext:()=>({fillRect(){}})})};
const scene=new T.Scene(),camera=new T.PerspectiveCamera(55,390/844,.08,1250);
createWorld(scene,{...course,demoLots:lots},{state:'night',billboard:'none',racing:true});
scene.updateMatrixWorld();
const main=scene.getObjectByName('GIS water surface');
const reaches=[];
scene.traverse(o=>{if(o.material===main.material)reaches.push(o)});
assert(reaches.length>1,'The surveyed side channels must be exercised');
for(const water of reaches){
  const geo=water.geometry;
  const light=geo.getAttribute('bankLight');
  assert(light?.normalized && light.count===geo.attributes.position.count,water.name+' needs per-reach exposure');
  let sheltered=0,open=0,interior=0,sideCenter=0;
  for(let i=0;i<light.count;i++){
    if(light.getX(i)===0)sheltered++;
    if(light.getX(i)===1)open++;
    if(water!==main){
      // The side water's local Z maps to world X and local X to -Z.
      const x=geo.attributes.position.getZ(i),s=geo.attributes.position.getX(i);
      if(x< -55 && x> -190 && (Math.abs(s-1470)<3 || Math.abs(s-196)<3)){
        interior++;
        if(light.getX(i)>.8)sideCenter++;
      }
    }
  }
  assert(sheltered && open,'Both margins and open water on '+water.name);
  if(water===main){
    for(const mark of course.landmarks.filter(m=>m.mouth?.length)){
      const [a,b]=mark.mouth,mid=(a[1]+b[1])*.5;
      const points=[];
      for(let i=0;i<light.count;i++){
        const x=geo.attributes.position.getX(i),z=geo.attributes.position.getZ(i);
        if(Math.abs(x-a[0])<.5 && Math.abs(z-mid)<4)points.push(light.getX(i));
      }
      assert(points.length && Math.min(...points)>.8,'Dark seam across '+mark.sourceId);
    }
  }
  if(water!==main)assert(interior && sideCenter>interior*.9,'Side centre falsely sheltered on '+water.name);
  assert.equal(main.material.uniforms.shoreProfile.value,null);
  console.log(JSON.stringify({name:water.name,bytes:light.array.byteLength,sheltered,open,interior,sideCenter}));
  const clip=new T.Matrix4(),frustum=new T.Frustum(),point=new T.Vector3(),bounds=new T.Box3();
  const total=geo.index.count;
  let submitted=0,samples=0;
  for(const s of [20,590,910,1440])for(const angle of [0,.75,-1.55,Math.PI]){
    camera.position.set(3,2.5,-s);
    camera.lookAt(3+10*Math.sin(angle),1,-s-10*Math.cos(angle));
    camera.updateMatrixWorld();
    water.onBeforeRender(null,scene,camera);
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(water.matrixWorld));
    const {start,count}=geo.drawRange;
    assert(start%3===0 && start+count<=total);
    submitted+=count;samples++;
    for(let i=0;i<total;i+=3){
      if(i>=start && i<start+count)continue;
      bounds.makeEmpty();
      for(let j=0;j<3;j++)bounds.expandByPoint(point.fromBufferAttribute(geo.attributes.position,geo.index.getX(i+j)));
      bounds.max.y=2;bounds.min.y=-2;
      assert(!frustum.intersectsBox(bounds),'Omitted possible water at '+s+' angle '+angle);
    }
  }
  if(water===main)assert(submitted<total*samples*.75);
  console.log(JSON.stringify({name:water.name,samples,submitted,full:total*samples}));
}
