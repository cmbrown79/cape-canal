import * as T from '../vendor/three.module.js';

const up=new T.Vector3(), endpoint=new T.Vector3(), axis=new T.Vector3();
const desired=new T.Quaternion(), inverse=new T.Quaternion();
function extend(proximal, middle, end, direction, weight) {
  desired.setFromUnitVectors(axis.copy(middle.position).normalize(),direction);
  proximal.quaternion.slerp(desired,weight);
  inverse.copy(proximal.quaternion).invert();
  desired.setFromUnitVectors(axis.copy(end.position).normalize(),endpoint.copy(direction).applyQuaternion(inverse));
  middle.quaternion.slerp(desired,weight);
}

// Pin a hand to its grip or a boot to its footboard using the mounted bone lengths.
// Keep the existing elbow or knee bend plane as the torso moves.
const reach=new T.Vector3(),direction=new T.Vector3(),bend=new T.Vector3();
function pinLimb(upper,middle,tip,target,orientation) {
  upper.parent.worldToLocal(reach.copy(target)).sub(upper.position);
  direction.copy(reach).normalize();
  const a=middle.position.length(),b=tip.position.length();
  const d=T.MathUtils.clamp(reach.length(),Math.abs(a-b)+.000001,a+b-.000001);
  const along=(a*a-b*b+d*d)/(2*d);
  bend.copy(middle.position).applyQuaternion(upper.quaternion);
  bend.addScaledVector(direction,-bend.dot(direction));
  if(bend.lengthSq()<1e-8)bend.set(0,0,-1).addScaledVector(direction,direction.z);
  bend.normalize().multiplyScalar(Math.sqrt(Math.max(0,a*a-along*along))).addScaledVector(direction,along);
  upper.quaternion.setFromUnitVectors(axis.copy(middle.position).normalize(),endpoint.copy(bend).normalize());
  endpoint.copy(direction).multiplyScalar(d).sub(bend).applyQuaternion(inverse.copy(upper.quaternion).invert()).normalize();
  middle.quaternion.setFromUnitVectors(axis.copy(tip.position).normalize(),endpoint);
  middle.getWorldQuaternion(tip.quaternion).invert().multiply(orientation);
}

export function trickEnvelope(trick) {
  if(!trick?.kind)return 0;
  // Briefly hold the silhouette before returning to the saddle.
  return Math.min(1, Math.sin(Math.PI*trick.progress)*1.22);
}

export function mountedTrickPose(rider) {
  const body=rider.getObjectByName('Passenger')??rider;
  const rig=side=>{
    const joint=name=>body.getObjectByName(name+' '+side);
    const soleOut=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(
      new T.Vector3(side*.65,.75,.10),new T.Vector3(),new T.Vector3(-side*.13,-.03,1)));
    return {grip:new T.Vector3(),orientation:new T.Quaternion(),shoulder:joint('Shoulder'),elbow:joint('Elbow'),wrist:joint('Wrist'),
      footrest:new T.Vector3(),bootOrientation:new T.Quaternion(),soleOut,hip:joint('Hip'),knee:joint('Knee'),ankle:joint('Ankle')};
  };
  const sides=[rig(-1),rig(1)];
  const seatedKing=rider.name==='king-carlos';
  const waist=body.getObjectByName('Waist'), neck=body.getObjectByName('Neck');
  const bones=[body,waist,neck,...sides.flatMap(l=>[l.shoulder,l.elbow,l.wrist,l.hip,l.knee,l.ankle])];
  const saved=bones.map(()=>new T.Quaternion()), origin=new T.Vector3();
  const grip=new T.Vector3(), hand=new T.Vector3();
  const gripMidpoint=out=>{
    sides[0].wrist.getWorldPosition(out);
    sides[1].wrist.getWorldPosition(hand);
    body.parent.worldToLocal(out.lerp(hand,.5));
  };
  let applied=false;
  function restore() {
    if(!applied)return;
    bones.forEach((bone,i)=>bone.quaternion.copy(saved[i]));
    body.position.copy(origin);
    applied=false;
  }
  function apply(trick) {
    const weight=trickEnvelope(trick);
    if(!weight)return;
    bones.forEach((bone,i)=>saved[i].copy(bone.quaternion));
    origin.copy(body.position); applied=true;
    for(const l of sides){l.wrist.getWorldPosition(l.grip);l.wrist.getWorldQuaternion(l.orientation);}
    const side=trick.side<0?-1:1, limb=sides[side<0?0:1];
    if(trick.kind==='whip'){
      waist.rotateY(-side*.47*weight); neck.rotateY(-side*.32*weight);
    } else if(trick.kind==='one-hander'){
      // Put the rider's weight over the hand that stays on the bar. The free
      // shoulder opens away from the bow and the palm reaches above the head.
      for(const l of sides){l.ankle.getWorldPosition(l.footrest);l.ankle.getWorldQuaternion(l.bootOrientation);}
      body.position.y+=.17*weight;
      body.position.z+=.08*weight;
      body.position.x-=side*.06*weight;
      waist.rotateZ(side*.48*weight);
      waist.rotateY(-side*.38*weight);
      neck.rotateZ(-side*.18*weight);
      neck.rotateY(side*.24*weight);
      extend(limb.shoulder,limb.elbow,limb.wrist,up.set(side*.83,1.5,-.31).normalize(),weight);
      limb.wrist.rotateZ(-side*.35*weight);
      for(const l of sides)pinLimb(l.hip,l.knee,l.ankle,l.footrest,l.bootOrientation);
    } else if(trick.kind==='can-can'){
      waist.rotateZ(side*.32*weight);
      neck.rotateY(side*.24*weight);
      extend(limb.hip,limb.knee,limb.ankle,up.set(side,.59,.12).normalize(),weight);
      // Roll at the hip, then flex the lifted foot. Its broad sole finishes
      // facing aft while the other boot stays planted on the running board.
      limb.hip.rotateOnAxis(axis.copy(limb.knee.position).normalize(),-side*weight);
      body.getWorldQuaternion(desired).multiply(limb.soleOut);
      limb.knee.getWorldQuaternion(inverse).invert().multiply(desired);
      limb.ankle.quaternion.rotateTowards(inverse,.86*weight);
    } else if(trick.kind==='superman'){
      // Hang the entire figure from the original grip midpoint. Straightening
      // both elbows and knees adds actual reach behind the saddle at full extension.
      gripMidpoint(grip);
      waist.rotateX(-.25*weight);
      neck.rotateX(-.58*weight);
      for(const [i,l] of sides.entries()){
        const sign=i*2-1;
        extend(l.shoulder,l.elbow,l.wrist,up.set(sign*.16,.90,.41).normalize(),weight);
        // Split the boots vertically as well as across the saddle so both
        // extended legs remain visible from the side of the crossing.
        extend(l.hip,l.knee,l.ankle,up.set(sign*.28,-1,-.20-sign*.34).normalize(),weight);
      }
      body.rotateX(1.45*weight);
      gripMidpoint(endpoint);
      body.position.add(grip.sub(endpoint));
      body.position.z+=.075*weight;
    }
    for(const l of sides)if(trick.kind!=='one-hander' || l!==limb)pinLimb(l.shoulder,l.elbow,l.wrist,l.grip,l.orientation);
    if(seatedKing){
      const left=sides[1];
      // Swivel the elbow about the fixed shoulder-to-grip line. Its two bone
      // lengths, the clasp position and the original wrist orientation survive.
      let angle=0;
      if(trick.kind==='can-can' && side>0)angle=70;
      if(trick.kind==='one-hander' && side<0)angle=36;
      if(angle){
        left.shoulder.parent.worldToLocal(endpoint.copy(left.grip)).sub(left.shoulder.position).normalize();
        left.shoulder.quaternion.premultiply(desired.setFromAxisAngle(endpoint,angle*Math.PI/180*weight));
        left.elbow.getWorldQuaternion(left.wrist.quaternion).invert().multiply(left.orientation);
      }
    }
  }
  return {restore,apply};
}
