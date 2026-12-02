// Aim an already animated striking limb at a surface on the other rendered ski.
// Mesh vertices and joint rotations stay local to the visual rig.
import {Vector3,Triangle,Quaternion} from '../vendor/three.module.js';

export function fitCafecitoContact(rider,pot,arm) {
  const tri=new Triangle(),probe=new Vector3(),closest=new Vector3(),target=new Vector3();
  const surface=new Vector3(),pivot=new Vector3(),direction=new Vector3(),anchor=new Vector3();
  const tipLocal=new Vector3(),end=new Vector3(),from=new Vector3(),to=new Vector3();
  const normal=new Vector3(),guide=new Vector3(),up=new Vector3(),turnAxis=new Vector3();
  const rotation=new Quaternion(),identity=new Quaternion(),correction=new Quaternion();
  const potBase=new Vector3(),entry=new Vector3(),handPoint=new Vector3();
  const grip=new Quaternion(),riderFacing=new Quaternion(),aim=new Quaternion();
  pot.geometry.computeBoundingBox();
  const bottom=pot.geometry.boundingBox.min.y;
  let outer=-Infinity;
  for(let i=0;i<pot.geometry.attributes.position.count;i++){
    pot.getVertexPosition(i,entry);
    if(entry.y<=bottom+.012&&entry.x>outer){outer=entry.x;potBase.copy(entry);}
  }
  const sides=[-1,1].map(side=>{
    const joint=name=>rider.getObjectByName(name+' '+side);
    return {bash:[joint('Elbow'),joint('Shoulder'),joint('Wrist')],kick:[joint('Knee'),joint('Hip'),joint('Ankle')],
      shoe:joint('Foot').getObjectByName('Chancleta with V-strap')};
  });
  function nearestSurface(mesh,point){
    mesh.worldToLocal(probe.copy(point));
    const g=mesh.geometry,index=g.index,count=index?.count??g.attributes.position.count;
    let best=Infinity;
    for(let i=0;i<count;i+=3){
      tri.a.fromBufferAttribute(g.attributes.position,index?index.getX(i):i);
      tri.b.fromBufferAttribute(g.attributes.position,index?index.getX(i+1):i+1);
      tri.c.fromBufferAttribute(g.attributes.position,index?index.getX(i+2):i+2);
      tri.closestPointToPoint(probe,closest);
      const d=probe.distanceToSquared(closest);
      if(d<best){best=d;target.copy(closest);tri.getNormal(normal);}
    }
    mesh.localToWorld(target);
    normal.transformDirection(mesh.matrixWorld);
    if(normal.dot(direction.subVectors(point,target))<0)normal.negate();
    return target;
  }
  const hipRest=new Quaternion(),kneeRest=new Quaternion(),ankleRest=new Quaternion(),toeAim=new Quaternion();
  function toeContact(limbs,side,weight,opponent,tip){
    const [knee,hip,ankle]=limbs.kick,shoe=limbs.shoe;
    // The inside tip of the toe is an actual vertex of the mounted sandal.
    if(!limbs.toe){
      limbs.toe=new Vector3();
      let longest=-1;
      for(let i=0;i<shoe.geometry.attributes.position.count;i++){
        shoe.getVertexPosition(i,entry);
        if(entry.z<=0 || entry.x*side>0)continue;
        ankle.worldToLocal(shoe.localToWorld(probe.copy(entry)));
        if(probe.lengthSq()>longest){longest=probe.lengthSq();limbs.toe.copy(entry);}
      }
    }
    hip.getWorldPosition(pivot);knee.getWorldPosition(anchor);ankle.getWorldPosition(end);
    shoe.localToWorld(handPoint.copy(limbs.toe));
    const upper=pivot.distanceTo(anchor),shin=anchor.distanceTo(end),toe=end.distanceTo(handPoint);
    ankle.worldToLocal(from.copy(handPoint)).normalize();
    ankle.worldToLocal(to.copy(anchor)).negate().normalize();
    const initialAngle=from.angleTo(to);
    // Aim the ankle towards extension only as far as this surface needs. Keep
    // the sole pitched across the shin, and preserve a bend in the knee when possible.
    const soleAngle=guide.set(0,0,1).transformDirection(shoe.matrixWorld).angleTo(direction.subVectors(end,anchor));
    const limit=Math.min(initialAngle,1.10,Math.max(0,soleAngle-Math.PI/4));
    const maxLower=Math.sqrt(shin*shin+toe*toe+2*shin*toe*Math.cos(initialAngle-limit));
    toeAim.setFromUnitVectors(from,to);
    const near=side<0?'Left':'Right';
    for(const name of [near+' thigh','Hips',near+' shin','ski']){
      const mesh=name==='ski'?opponent.craft:opponent.rider.getObjectByName(name);
      if(!mesh)continue;
      nearestSurface(mesh,pivot);
      const distance=target.distanceTo(pivot);
      // Keep the existing lateral-sole hull stroke when its real two-link
      // span already covers this triangle. Try the extended toe for a shortfall.
      if(name==='ski' && distance<=upper+anchor.distanceTo(tip))continue;
      if(distance>=upper+maxLower || distance<.0001)continue;
      const flex=.20;
      const lowerWanted=Math.sqrt(Math.max(0,distance*distance-(upper*Math.sin(flex))**2))-upper*Math.cos(flex);
      const cosine=(lowerWanted*lowerWanted-shin*shin-toe*toe)/(2*shin*toe);
      const turn=Math.min(limit,Math.max(0,initialAngle-Math.acos(Math.max(-1,Math.min(1,cosine)))));
      hipRest.copy(hip.quaternion);kneeRest.copy(knee.quaternion);ankleRest.copy(ankle.quaternion);
      ankle.quaternion.multiply(correction.identity().slerp(toeAim,initialAngle>0?turn/initialAngle:0));
      shoe.localToWorld(end.copy(limbs.toe));
      const lower=end.distanceTo(anchor);
      if(distance<Math.abs(upper-lower) || distance>upper+lower){
        ankle.quaternion.copy(ankleRest);
        continue;
      }
      // Place the knee on the two-link intersection in its original bend plane.
      direction.subVectors(target,pivot).normalize();
      const along=(upper*upper-lower*lower+distance*distance)/(2*distance);
      guide.subVectors(anchor,pivot).addScaledVector(direction,-guide.dot(direction));
      if(guide.lengthSq()<1e-12){
        guide.set(0,0,1).applyQuaternion(rider.getWorldQuaternion(riderFacing));
        guide.addScaledVector(direction,-guide.dot(direction));
      }
      guide.setLength(Math.sqrt(Math.max(0,upper*upper-along*along)));
      guide.addScaledVector(direction,along).add(pivot);
      hip.worldToLocal(from.copy(anchor)).normalize();hip.worldToLocal(to.copy(guide)).normalize();
      hip.quaternion.multiply(rotation.setFromUnitVectors(from,to));
      shoe.localToWorld(end.copy(limbs.toe));
      knee.worldToLocal(from.copy(end)).normalize();knee.worldToLocal(to.copy(target)).normalize();
      knee.quaternion.multiply(rotation.setFromUnitVectors(from,to));
      hip.quaternion.slerp(hipRest,1-weight);knee.quaternion.slerp(kneeRest,1-weight);ankle.quaternion.slerp(ankleRest,1-weight);
      shoe.localToWorld(tip.copy(limbs.toe));
      return {surface:mesh.name,region:name==='Hips'?'hip':name==='ski'?'ski':name.endsWith(' shin')?'shin':'thigh',gap:tip.distanceTo(target)};
    }
  }
  return function fit(kind,side,weight,opponent,tip) {
    const limbs=sides[side<0?0:1],joints=limbs[kind],tool=kind==='kick'?limbs.shoe:pot;
    if(!weight)return null;
    const otherSide=-side,near=otherSide>0?'Left':'Right';
    if(kind==='bash')pot.localToWorld(tip.copy(potBase));
    const [middle,root,distal]=joints;
    root.getWorldPosition(pivot);
    const reach=middle.getWorldPosition(from).distanceTo(pivot)+distal.getWorldPosition(to).distanceTo(from)+to.distanceTo(tip);
    let mesh,region;
    if(kind==='bash'){
      mesh=opponent.rider.getObjectByName(near+' arm');
      if(!mesh)return null;
      const shoulder=mesh.parent,elbow=shoulder.getObjectByName('Elbow '+otherSide);
      shoulder.getWorldPosition(anchor).lerp(elbow.getWorldPosition(from),.23);
      anchor.addScaledVector(direction.subVectors(pivot,anchor).normalize(),.18);
      anchor.y+=.29;
      nearestSurface(mesh,anchor);
      region='upper arm near shoulder';
      if(target.distanceTo(pivot)>reach-.035){
        nearestSurface(mesh,pivot);
        region='nearest upper arm';
        // A bent elbow can put the forearm closer than the upper sleeve.
        if(pivot.distanceTo(target)>reach){
          const forearm=opponent.rider.getObjectByName(near+' forearm');
          if(forearm){
            nearestSurface(forearm,pivot);
            if(pivot.distanceTo(target)<=reach){
              mesh=forearm;region='forearm';
            }else nearestSurface(mesh,pivot);
          }
        }
      }
    }else{
      // The near thigh is the first choice. Test the posed surface against
      // actual limb length before committing the sole to a body contact.
      for(const name of [near+' thigh','Hips']){
        const body=opponent.rider.getObjectByName(name);
        if(!body)continue;
        if(name!=='Hips'){
          body.parent.getWorldPosition(anchor).lerp(body.parent.getObjectByName('Knee '+otherSide).getWorldPosition(from),.36);
          anchor.addScaledVector(direction.subVectors(pivot,anchor).normalize(),.35);
          nearestSurface(body,anchor);
        }else nearestSurface(body,pivot);
        if(target.distanceTo(pivot)>reach-.055)nearestSurface(body,pivot);
        if(target.distanceTo(pivot)<=reach-.025){
          mesh=body;region=name==='Hips'?'hip':'thigh';
          break;
        }
      }
      if(!mesh){
        const contact=toeContact(limbs,side,weight,opponent,tip);
        if(contact)return contact;
        mesh=opponent.craft;
        if(!mesh)return null;
        region='gunwale';
        nearestSurface(mesh,tip);
        if(pivot.distanceTo(target)>reach-.09)nearestSurface(mesh,pivot);
      }
    }
    surface.copy(target);
    target.addScaledVector(normal,-.005);
    // Keep the same lip or sole vertex throughout the adjustment.
    tool.worldToLocal(tipLocal.copy(tip));target.lerp(tip,1-weight);
    if(kind==='bash'){
      // Drive the bottom rim down to the near shoulder. Preserve the angle of
      // the pot so its two chambers stay above the contact and clear of the face.
      const hand=arm(side);
      distal.getWorldPosition(end);
      from.subVectors(tip,end);to.subVectors(target,pivot);
      const lever=from.length(),distance=to.length();
      from.normalize();to.normalize();
      rider.getWorldQuaternion(riderFacing);
      // At elbow-to-elbow distance keep the wrist aft of the shoulder. The
      // two-link arm can bend there without drawing the handle into the face.
      const space=.61;
      if(distance-lever<space){
        const cos=Math.max(-1,Math.min(1,(lever*lever+distance*distance-space*space)/(2*lever*Math.max(.001,distance))));
        guide.set(0,.16,-1).applyQuaternion(riderFacing);
        guide.addScaledVector(to,-guide.dot(to)).normalize();
        to.multiplyScalar(cos).addScaledVector(guide,-Math.sqrt(1-cos*cos)).normalize();
      }
      rotation.setFromUnitVectors(from,to);
      // Keep the octagons in profile as the arm extends. The bottom rim
      // takes the contact while the lid and knob tip back toward the chase.
      tool.getWorldQuaternion(grip);
      up.set(0,1,0).applyQuaternion(grip).applyQuaternion(rotation);
      guide.set(0,1,-.58).applyQuaternion(riderFacing);
      up.addScaledVector(to,-up.dot(to)).normalize();
      guide.addScaledVector(to,-guide.dot(to)).normalize();
      const twist=Math.atan2(turnAxis.crossVectors(up,guide).dot(to),up.dot(guide));
      rotation.premultiply(correction.setFromAxisAngle(to,twist));
      aim.identity().slerp(rotation,weight);
      hand.palm.getWorldPosition(handPoint).sub(tip).applyQuaternion(aim).add(target);
      rider.worldToLocal(handPoint);
      rider.getWorldQuaternion(riderFacing);
      distal.getWorldQuaternion(grip).premultiply(aim).premultiply(riderFacing.invert());
      hand.reach(handPoint,1,grip);
      tool.localToWorld(tip.copy(tipLocal));
      return {surface:mesh.name,region,gap:tip.distanceTo(surface)};
    }
    for(let pass=0;pass<72;pass++){
      for(let i=0;i<2;i++){
        const joint=joints[i];
        tool.localToWorld(end.copy(tipLocal));
        if(end.distanceToSquared(target)<.000004)break;
        joint.worldToLocal(from.copy(end));joint.worldToLocal(to.copy(target));
        rotation.setFromUnitVectors(from.normalize(),to.normalize());
        const angle=identity.angleTo(rotation);
        if(angle>1e-6)joint.quaternion.multiply(correction.identity().slerp(rotation,Math.min(1,.31/angle)));
      }
      if(tool.localToWorld(end.copy(tipLocal)).distanceToSquared(target)<.000004)break;
    }
    tip.copy(end);
    return {surface:mesh.name,region,gap:tip.distanceTo(surface)};
  };
}

// Bring the same right-hand stein or loaded tray into the other rider's arm.
// Both riders keep their seat and the utensil stays attached to the gripping palm.
export function fitTablewareContact(rider,prop,hand){
  const shoulder=rider.getObjectByName('Shoulder -1'),wrist=rider.getObjectByName('Wrist -1');
  const elbow=rider.getObjectByName('Elbow -1');
  const pivot=new Vector3(),joint=new Vector3(),fore=new Vector3(),tipLocal=new Vector3(),anchor=new Vector3();
  const tri=new Triangle(),probe=new Vector3(),candidate=new Vector3(),surface=new Vector3(),target=new Vector3();
  const from=new Vector3(),to=new Vector3(),palm=new Vector3(),worldGrip=new Quaternion(),riderQ=new Quaternion(),turn=new Quaternion(),neutral=new Quaternion();
  return (kind,side,weight,opponent,tip)=>{
    const near=side<0?'Left':'Right';
    shoulder.getWorldPosition(pivot);wrist.getWorldPosition(joint);elbow.getWorldPosition(fore);
    const armLength=pivot.distanceTo(fore)+fore.distanceTo(joint);
    const lever=joint.distanceTo(tip),reach=armLength+lever;
    let score=Infinity,mesh;
    for(const name of [near+' arm',near+' forearm']){
      const limb=opponent.rider.getObjectByName(name);
      if(!limb)continue;
      const g=limb.geometry,positions=g.attributes.position,index=g.index;
      limb.worldToLocal(probe.copy(tip));
      for(let i=0;i<(index?.count??positions.count);i+=3){
        tri.a.fromBufferAttribute(positions,index?index.getX(i):i);
        tri.b.fromBufferAttribute(positions,index?index.getX(i+1):i+1);
        tri.c.fromBufferAttribute(positions,index?index.getX(i+2):i+2);
        tri.closestPointToPoint(probe,candidate).applyMatrix4(limb.matrixWorld);
        // Stay on the approaching sleeve as the riders move from just out of
        // reach to elbow-to-elbow. Penalize points beyond full arm extension.
        const gap=Math.max(0,candidate.distanceTo(pivot)-reach+.008);
        const cost=12*gap+candidate.distanceTo(tip);
        if(cost<score){score=cost;surface.copy(candidate);mesh=limb;}
      }
    }
    if(!mesh)return;
    prop.worldToLocal(tipLocal.copy(tip));
    from.subVectors(tip,joint).normalize();
    to.subVectors(surface,pivot);
    const distance=to.length(),wristSpace=.48*armLength;
    to.normalize();
    if(distance<.00001)to.copy(from);
    else if(Math.abs(distance-lever)<wristSpace && lever>.00001){
      // At shoulder-to-shoulder distance a straight radial swing would put
      // the wrist inside the shoulder. Retain a bend in the gripping arm.
      const cosine=Math.max(-1,Math.min(1,(distance*distance+lever*lever-wristSpace*wristSpace)/(2*distance*lever)));
      anchor.copy(from).addScaledVector(to,-from.dot(to));
      if(anchor.lengthSq()<.00001){
        anchor.set(0,0,1);
        if(Math.abs(to.z)>.95)anchor.set(1,0,0);
        anchor.addScaledVector(to,-anchor.dot(to));
      }
      to.multiplyScalar(cosine).addScaledVector(anchor.normalize(),Math.sqrt(1-cosine*cosine));
    }
    turn.setFromUnitVectors(from,to);
    turn.slerp(neutral,1-weight);
    target.copy(tip).lerp(surface,weight);
    hand.palm.getWorldPosition(palm).sub(tip).applyQuaternion(turn).add(target);
    rider.worldToLocal(palm);
    wrist.getWorldQuaternion(worldGrip).premultiply(turn);
    rider.getWorldQuaternion(riderQ).invert();
    hand.reach(palm,1,worldGrip.premultiply(riderQ));
    prop.localToWorld(tip.copy(tipLocal));
    return {surface:mesh.name,region:'arm',gap:tip.distanceTo(surface)};
  };
}
