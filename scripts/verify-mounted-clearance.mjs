// Surface crossings on the real mounted models, including the shaped race hull,
// controls, rear rings, passenger, headwear and articulated clothing.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.js';
import course from '../data/eureka.json' with {type:'json'};
import {createRace} from '../app/race.js';
import {createRaceVisuals} from '../app/race-visuals.js';
import {attachSignature,signatureContactAge} from '../app/signature.js';
import {strikeDuration} from '../app/race-combat.js';

const trees=new WeakMap(),relative=new T.Matrix4(),bounds=new T.Box3();
const delta=new T.Vector3(),point=new T.Vector3(),ray=new T.Ray();
const transformed=[new T.Vector3(),new T.Vector3(),new T.Vector3()];
function split(triangles){
  const box=new T.Box3();
  for(const triangle of triangles)box.union(triangle.box);
  if(triangles.length<12)return {box,triangles};
  const size=box.getSize(delta),axis=size.x>size.y&&size.x>size.z?'x':size.y>size.z?'y':'z';
  triangles.sort((a,b)=>a.center[axis]-b.center[axis]);
  const mid=triangles.length>>1;
  return {box,left:split(triangles.slice(0,mid)),right:split(triangles.slice(mid))};
}
function surfaces(mesh){
  const geo=mesh.geometry,key=mesh.morphTargetInfluences?mesh:geo,phase=mesh.morphTargetInfluences?.join(',');
  const cached=trees.get(key);
  if(cached&&cached.phase===phase)return cached.tree;
  const index=geo.index,count=index?.count??geo.attributes.position.count,triangles=[];
  for(let i=0;i<count;i+=3){
    const vertices=[0,1,2].map(j=>mesh.getVertexPosition(index?index.getX(i+j):i+j,new T.Vector3()));
    const box=new T.Box3().setFromPoints(vertices);
    triangles.push({vertices,box,center:box.getCenter(new T.Vector3())});
  }
  const tree=split(triangles);
  trees.set(key,{tree,phase});
  return tree;
}
function pierces(a,b,triangle){
  delta.subVectors(b,a);
  const length=delta.length();
  if(length<1e-8)return false;
  ray.origin.copy(a);ray.direction.copy(delta).divideScalar(length);
  if(!ray.intersectTriangle(...triangle,false,point))return false;
  const distance=a.distanceToSquared(point);
  return distance>1e-10&&distance<length*length-1e-10;
}
function cross(a,b){
  if(!bounds.copy(a.box).applyMatrix4(relative).intersectsBox(b.box))return false;
  if(a.triangles&&b.triangles){
    for(const tri of a.triangles){
      for(let i=0;i<3;i++)transformed[i].copy(tri.vertices[i]).applyMatrix4(relative);
      bounds.setFromPoints(transformed);
      for(const other of b.triangles){
        if(!bounds.intersectsBox(other.box))continue;
        for(let i=0;i<3;i++){
          const j=(i+1)%3,verts=other.vertices;
          if(pierces(verts[i],verts[j],transformed)||pierces(transformed[i],transformed[j],verts))return true;
        }
      }
    }
    return false;
  }
  if(!a.triangles&&(b.triangles||a.box.getSize(delta).lengthSq()>b.box.getSize(delta).lengthSq()))
    return cross(a.left,b)||cross(a.right,b);
  return cross(a,b.left)||cross(a,b.right);
}
function intersects(a,b){
  if(!a.geometry.boundingBox)a.geometry.computeBoundingBox();
  if(!b.geometry.boundingBox)b.geometry.computeBoundingBox();
  relative.copy(b.matrixWorld).invert().multiply(a.matrixWorld);
  return bounds.copy(a.geometry.boundingBox).applyMatrix4(relative).intersectsBox(b.geometry.boundingBox)
    &&cross(surfaces(a),surfaces(b));
}
function verify(id){
  const slot=id.startsWith('euro-')?'euro':id,race=createRace(course,slot,{variant:id.split('-')[1]});
  const scene=new T.Scene(),view=createRaceVisuals(scene,course,race,id);
  const rider=view.player.getObjectByName(id),sig=attachSignature(rider,id,{riding:true});
  const prop=sig.prop,carrier=id==='couple'?rider.getObjectByName('Passenger'):rider;
  const meshes=[],report=[];
  view.player.traverse(m=>{
    if(m.isMesh&&m!==prop&&m.parent!==prop&&!m.name.startsWith('Harness '))meshes.push(m);
  });
  try{
    for(const side of [-1,1]){
      const gripSide=id.startsWith('euro-')?-1:side;
      const hand=carrier.getObjectByName('Hand '+gripSide);
      const fingers=hand.getObjectByName((gripSide<0?'Right':'Left')+' palm and fingers');
      const grip=()=>prop.parent.isLOD?prop.parent.parent:prop.parent;
      const contact=signatureContactAge(id),end=strikeDuration(id,'bash'),pickupFrames=new Set();
      let poses=0,grips=0,maxHandoff=0,minTip=Infinity;
      for(const lean of [-1,0,1])for(const t of [0,.42,1.39,4.72]){
        let previousParent,previousPosition;
        for(let i=0;i<=100;i++){
          // Sample equal increments of the authored motion on each side of the 80 ms extension.
          const age=i<=50?contact*i/50:end-(end-contact-.08)*(100-i)/50;
          rider.userData.animate(t+age,lean,0,{kind:'bash',side,age,tauntTime:t>1?.63:0});
          view.player.updateMatrixWorld(true);poses++;
          for(const mesh of meshes){
            if(!mesh.visible||!intersects(prop,mesh))continue;
            assert(mesh===fingers,id+' '+side+' at '+i+'% crosses '+mesh.name);
            if(grip()===hand)grips++;
            else pickupFrames.add(i);
          }
          if(grip()===hand)assert(intersects(prop,fingers),id+' lost grip at '+i+'%');
          const pos=prop.getWorldPosition(new T.Vector3());
          // Express distances on the cast rig so they also apply on the sheet.
          view.player.worldToLocal(pos);
          if(previousParent&&previousParent!==prop.parent)maxHandoff=Math.max(maxHandoff,pos.distanceTo(previousPosition));
          if(i===50)minTip=Math.min(minTip,side*carrier.worldToLocal(sig.contactPoint('bash',side,new T.Vector3())).x);
          previousParent=prop.parent;previousPosition=pos;
        }
      }
      assert(maxHandoff<.0066);
      assert([...pickupFrames].every(i=>(i>=11&&i<=13)||(i>=86&&i<=89)));
      report.push({side,poses,heldSamplesWithGripContact:grips,rackedFingerContactPercent:[...pickupFrames].sort((a,b)=>a-b),
        maxHandoffOnRigM:maxHandoff,maxHandoffInRaceM:maxHandoff*view.player.scale.x,minTipOutwardOnRigM:minTip});
    }
    return {id,sides:report};
  }finally{view.dispose();}
}
const models=['cafecito','couple','euro-hans','euro-greta','springbreaker'];
console.log(JSON.stringify({measurement:'Triangle edge/surface crossings. Clip hardware and its backing are the intended mount. Only the active fingers may touch the prop.',
  sweep:'101 phases including actual contact, three lean values, four animation times and both attack sides',
  models:models.map(verify)},null,2));
