import * as T from '../vendor/three.module.js';
import {makeRider} from './cast.js';
import {attachSignature} from './signature.js';
import {groundFeet} from './dock-art.js';

const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const smooth=T.MathUtils.smoothstep;

// Pick a point on the native fingers that faces the back of the valve. With
// the wrist held parallel to the card no finger protrudes through its face.
function awardArm(actor,side,stage){
  const shoulder=actor.getObjectByName('Shoulder '+side),elbow=actor.getObjectByName('Elbow '+side);
  const wrist=actor.getObjectByName('Wrist '+side),palm=actor.getObjectByName('Hand '+side);
  const fingers=palm.children[0],pos=fingers.geometry.attributes.position,tip=v(),point=v();
  let best=-Infinity;
  for(let i=0;i<pos.count;i++){
    point.fromBufferAttribute(pos,i);wrist.worldToLocal(fingers.localToWorld(point));
    if(point.z>best){best=point.z;tip.copy(point);}
  }
  const upper=elbow.position.clone(),lower=wrist.position.clone(),a=upper.length(),b=lower.length();
  upper.normalize();lower.normalize();
  const scale=wrist.getWorldScale(v()),goal=v(),axis=v(),bend=v(),q=new T.Quaternion();
  const orientation=stage.getWorldQuaternion(new T.Quaternion()),offset=tip.clone().multiply(scale).applyQuaternion(orientation);
  const rest=shoulder.position.clone();
  function reach(contact){
    shoulder.position.copy(rest);
    stage.localToWorld(goal.copy(contact)).sub(offset);shoulder.parent.worldToLocal(goal).sub(shoulder.position);
    // The shoulder rolls forward a few millimetres at full extension. Keep
    // the same elbow and forearm lengths and return to rest on withdrawal.
    const roll=T.MathUtils.clamp(goal.length()-a-b+.00001,0,.018);
    if(roll){axis.copy(goal).setLength(roll);shoulder.position.add(axis);goal.sub(axis);}
    const d=T.MathUtils.clamp(goal.length(),Math.abs(a-b)+1e-6,a+b-1e-6);
    axis.copy(goal).normalize();goal.copy(axis).multiplyScalar(d);
    const along=(a*a+d*d-b*b)/(2*d);
    bend.set(side*.7,-1,-.26).addScaledVector(axis,-bend.dot(axis)).normalize()
      .multiplyScalar(Math.sqrt(Math.max(0,a*a-along*along))).addScaledVector(axis,along);
    shoulder.quaternion.setFromUnitVectors(upper,point.copy(bend).normalize());
    elbow.quaternion.setFromUnitVectors(lower,goal.sub(bend).applyQuaternion(q.copy(shoulder.quaternion).invert()).normalize());
    wrist.quaternion.copy(wrist.parent.getWorldQuaternion(q).invert()).multiply(orientation);
  }
  function minimumDepth(contact){
    stage.localToWorld(goal.copy(contact)).sub(offset);
    const delta=goal.sub(shoulder.getWorldPosition(point));
    const minimum=(Math.abs(a-b)+.018)*scale.y;
    const depth=Math.sqrt(Math.max(0,minimum*minimum-delta.x*delta.x-delta.y*delta.y));
    return Math.max(0,depth-delta.z);
  }
  return {shoulder,reach,minimumDepth};
}

export function stageShellExchange(stage,sal,shell,recipient){
  const id=recipient.modelId,winner=makeRider(id);
  const signature=attachSignature(winner,id);
  stage.add(winner);winner.userData.animate(0);
  const lead=winner.getObjectByName('Driver')??winner;
  const inside=lead.getObjectByName('Hand -1'),other=lead.getObjectByName('Hand 1');
  // The tandem driver's other hand keeps steadying the passenger. Two-handed
  // performers free the inboard hand and keep the other hand’s native prop.
  const side=inside.children.length===1 || other.children.length>1?-1:1;
  const taking=side===1?other:inside;
  for(const prop of taking.children.slice(1))prop.visible=false;
  winner.rotation.y=side===1?-.89:-.60;
  const receiving=awardArm(lead,side,stage);
  const origin=stage.worldToLocal(receiving.shoulder.getWorldPosition(v()));
  // Use the free length of the jetty for the two-up stance and the court seat.
  const lane=({couple:-1.26,'king-carlos':-.68,chains:-.22,'mr-o':-.22})[id]??0;
  const scale=lead.getWorldScale(v()).y;
  winner.position.set(lane-.55-(1-scale)*.42-origin.x,.003,.11+(1-scale)*.30-origin.z);
  groundFeet(winner);
  sal.position.set(lane-1.53,.003,.19);sal.rotation.y=.54;
  sal.userData.animate(0);
  const giver=awardArm(sal,1,stage);
  const head=lead.getObjectByName('Neck');
  const gaze=stage.getWorldQuaternion(new T.Quaternion()).multiply(
    new T.Quaternion().setFromEuler(new T.Euler(.13,-.48,-.025,'YXZ')));
  head.quaternion.copy(head.parent.getWorldQuaternion(new T.Quaternion()).invert()).multiply(gaze);
  const salHead=sal.getObjectByName('Neck');salHead.rotation.y+=.26;salHead.rotation.x+=.09;
  const shoulderHeight=stage.worldToLocal(receiving.shoulder.getWorldPosition(v())).y;
  // Points inside the pigmented lower rim on the 160 × 144 earned cup artwork.
  const width=.61,height=width*.9;
  shell.scale.setScalar(width/.87);shell.rotation.set(0,0,0);
  const left=v((29/160-.5)*width,(.5-92/144)*height,0);
  const right=v((124/160-.5)*width,(.5-92/144)*height,0);
  const offer=v(lane-.99,T.MathUtils.clamp(shoulderHeight-.095,.765,1.10)-left.y,.34);
  const accept=offer.clone().add(v(.20,.045,.005));
  accept.z+=receiving.minimumDepth(accept.clone().add(right));
  const salTip=v(),winnerTip=v();
  function pose(beat){
    const join=smooth(beat,0,.28),take=smooth(beat,.40,1);
    shell.position.lerpVectors(offer,accept,take);
    salTip.copy(offer).add(left);salTip.x-=take*.22;salTip.y-=take*.21;salTip.z-=take*.065;
    winnerTip.copy(shell.position).add(right);winnerTip.x+=(1-join)*.13;winnerTip.y-=(1-join)*.09;
    giver.reach(salTip);receiving.reach(winnerTip);
  }
  pose(0);
  const bounds=new T.Box3().setFromObject(winner,true).union(new T.Box3().setFromObject(sal,true));
  bounds.applyMatrix4(stage.matrixWorld.clone().invert());
  bounds.min.y=Math.min(bounds.min.y,0);bounds.max.y+=.08;
  const center=bounds.getCenter(v()),extent=bounds.getSize(v());
  function frame(camera,aspect){
    const halfAngle=Math.tan(T.MathUtils.degToRad(camera.fov/2));
    const distance=Math.max(extent.y+.13,(extent.x+.24)/aspect)/(2*halfAngle)+extent.z*.50;
    camera.position.copy(stage.position).add(v(center.x+.18,center.y+.38,center.z+distance));
    camera.lookAt(stage.position.x+center.x,stage.position.y+center.y,stage.position.z+center.z);
  }
  return {pose,frame,dispose(){signature?.dispose();winner.getObjectByName('Sole contact').geometry.dispose();}};
}
