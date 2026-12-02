import {MathUtils,Quaternion,Vector3} from '../vendor/three.module.js';
import {atlasRampGeometry} from './atlas-navigation.js';
import poses from '../data/authoring/eureka-crossing-cameras.json' with {type:'json'};

// Extra room behind the ski as the Eureka grid releases. The 80 m
// pickup and ramp sightline checks use the same chase distance as the ride.
export function eurekaChaseRoom(speed) {
  return 1.75 * MathUtils.smoothstep(speed, 0, 30);
}

export function setCrossingCamera(camera, course, shot) {
  const pose=poses[shot];
  const s=course.crossing.gapS[pose.gapIndex]+pose.stationOffset;
  const [dx,dy,dz]=pose.lookOffset;
  camera.fov=pose.verticalFov;
  camera.position.set(pose.eyeX,pose.eyeY,-s);
  camera.lookAt(pose.eyeX+dx,pose.eyeY+dy,-s+dz);
}

// The two ridden crests have a measured approach, lip and receiving bank.
// The eye follows the road axis while the rider keeps control of the bow.
function riddenCrest(course,id){
  if(id==='eureka'){
    const ramp=course.raceDressing?.objects?.find(o=>o.required && o.id==='ramp-0');
    if(ramp)return {x:ramp.x,s:ramp.s+ramp.length,ux:0,us:1,length:ramp.length,
      span:ramp.landingStart-ramp.s-ramp.length,width:ramp.width};
  }
  if(id==='gator-endurance'){
    const road=course.atlas?.connectors?.find(c=>c.required && c.id==='gator-crossing-0');
    if(road){
      const dx=road.to[0]-road.from[0],ds=road.to[1]-road.from[1],span=Math.hypot(dx,ds);
      if(span>0)return {x:road.from[0],s:road.from[1],ux:dx/span,us:ds/span,span,
        length:atlasRampGeometry(road).length,width:road.width};
    }
  }
}

export function createCrestCamera(course,id){
  const lip=riddenCrest(course,id);
  if(!lip)return null;
  const offset=new Vector3(),movement=new Vector3(),direction=new Vector3(),forward=new Vector3(0,0,-1);
  const correction=new Quaternion(),target=new Quaternion(),inverse=new Quaternion(),straight=new Quaternion();
  const maxAngle=MathUtils.degToRad(7),turnRate=MathUtils.degToRad(10);
  let lastTime=-1;
  return (rider,camera,dt,active)=>{
    if(!active || rider.time<lastTime){offset.set(0,0,0);correction.identity();}
    lastTime=rider.time;
    if(!active)return;
    const dx=rider.x-lip.x,ds=rider.s-lip.s;
    const along=dx*lip.ux+ds*lip.us,across=Math.abs(dx*lip.us-ds*lip.ux);
    let weight=0;
    if(along>=-lip.length-100 && along<=lip.span+90 && across<=lip.width/2+18){
      const approach=MathUtils.smoothstep(along,-lip.length-95,-lip.length-9);
      const exit=1-MathUtils.smoothstep(along,lip.span+5,lip.span+76);
      const aim=Math.sin(rider.heading)*lip.ux+Math.cos(rider.heading)*lip.us;
      const lane=1-MathUtils.smoothstep(across,lip.width/2+4,lip.width/2+18);
      weight=approach*exit*MathUtils.smoothstep(aim,.30,.75)*lane*MathUtils.smoothstep(rider.speed,8,24);
    }
    if(!weight && !offset.lengthSq() && correction.w===1)return;
    const step=MathUtils.clamp(dt,0,.05);
    movement.set(-1.6*lip.us,2.5,-1.6*lip.ux).multiplyScalar(weight).sub(offset)
      .multiplyScalar(-Math.expm1(-7*step)).clampLength(0,3.6*step);
    offset.add(movement);
    if(!weight && offset.lengthSq()<1e-8)offset.set(0,0,0);
    direction.copy(offset).multiplyScalar(-.54).applyQuaternion(inverse.copy(camera.quaternion).invert());
    direction.addScaledVector(forward,14).normalize();
    target.setFromUnitVectors(forward,direction);
    const angle=target.angleTo(straight);
    if(angle>maxAngle)target.rotateTowards(straight,angle-maxAngle);
    correction.rotateTowards(target,step*turnRate);
    if(!offset.lengthSq() && correction.angleTo(straight)<1e-6)correction.identity();
    camera.position.add(offset);camera.quaternion.multiply(correction);
  };
}
