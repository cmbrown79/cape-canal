import { Box3, MathUtils, Quaternion, Vector3 } from '../vendor/three.module.js';
import { RACE_HULL_LENGTH, RACE_HULL_BEAM } from './race-hull-dimensions.js';

const rollLimit = .245;
const pitchLimit = .24;

// Support of positive lengths a,b under rotation through [-angle, angle].
function support(a,b,angle) {
  const t=Math.min(angle,Math.atan2(b,a));
  return a*Math.cos(t)+b*Math.sin(t);
}

function fallback(geometry,size,ski) {
  if(!geometry) return {geometry,scale:1,centre:0,pivotY:0};
  if(!geometry.boundingBox) geometry.computeBoundingBox();
  const bounds=ski?new Box3().setFromObject(ski,true):geometry.boundingBox;
  const {min,max}=bounds;
  const centre=(min.z+max.z)/2 || 0;
  const pivotY=(min.y+max.y)/2 || 0;
  const side=Math.max(Math.abs(min.x),Math.abs(max.x));
  const height=(max.y-min.y)/2;
  const width=support(side,height,rollLimit);
  const length=support((max.z-min.z)/2,support(height,side,rollLimit),pitchLimit);
  const scale=Math.min(size*RACE_HULL_LENGTH/(2*length),size*RACE_HULL_BEAM/(2*width));
  return {geometry,scale:Number.isFinite(scale)&&scale>0?scale:1,centre,pivotY};
}

function contactSurface(geometry,profile) {
  const p=geometry.attributes.position,index=geometry.index;
  if(!Array.isArray(profile?.stations) || !index || profile.stations.length<2) return null;
  const {firstVertex,vertexCount,firstIndex,indexCount}=profile;
  if(firstVertex<0 || vertexCount<=0 || firstVertex+vertexCount>p.count ||
      firstIndex<0 || indexCount<=0 || firstIndex+indexCount>index.count) return null;
  const stations=[];
  for(const ring of profile.stations) {
    if(!ring.length || ring.some(i=>!Number.isInteger(i)||i<firstVertex||i>=firstVertex+vertexCount)) return null;
    const z=ring.reduce((a,i)=>a+p.getZ(i),0)/ring.length;
    if(stations.length && z<=stations.at(-1).z) return null;
    stations.push({z,y:Math.max(...ring.map(i=>p.getY(i)))});
  }
  function belowRail(i) {
    const z=p.getZ(i);
    let j=1;
    while(j<stations.length-1 && z>stations[j].z) j++;
    const a=stations[j-1],b=stations[j];
    const t=MathUtils.clamp((z-a.z)/(b.z-a.z),0,1);
    return p.getY(i)<=MathUtils.lerp(a.y,b.y,t)+.00001;
  }
  // The closed shell and every triangle touching its local sheer participate.
  // The combined ski mesh also contains the handlebars and tall deck hardware.
  const included=new Set();
  for(let k=0;k<index.count;k+=3) {
    const a=index.getX(k),b=index.getX(k+1),c=index.getX(k+2);
    if((k>=firstIndex && k<firstIndex+indexCount) || belowRail(a)||belowRail(b)||belowRail(c)) {
      included.add(a);included.add(b);included.add(c);
    }
  }
  let beam=0,pivotY=0,samples=0;
  for(let i=firstVertex;i<firstVertex+vertexCount;i++) beam=Math.max(beam,Math.abs(p.getX(i)));
  for(let i=firstVertex;i<firstVertex+vertexCount;i++) {
    if(Math.abs(p.getX(i))<.99*beam)continue;
    pivotY+=p.getY(i);samples++;
  }
  return {included,pivotY:pivotY/samples,stem:stations.at(-1).z};
}

// Called at mount/remount and cached by the caller. Dock and sheet geometries
// are immutable. New untagged craft fit their measured bounds without reshaping.
export function fitRaceMount(geometry,size,ski) {
  const surface=geometry && contactSurface(geometry,geometry.userData.raceHull);
  if(!surface) return fallback(geometry,size,ski);
  const {included,pivotY,stem}=surface,p=geometry.attributes.position;
  let lo=Infinity,hi=-Infinity,width=0,protectedFront=-Infinity;
  // All current boats put their throttle console above this deck datum.
  for(let i=0;i<p.count;i++) if(p.getY(i)>.78*size) protectedFront=Math.max(protectedFront,p.getZ(i));
  if(!Number.isFinite(protectedFront) || stem<=protectedFront) return fallback(geometry,size,ski);
  const end=protectedFront+.82*(stem-protectedFront);
  for(const i of included) {
    const z=p.getZ(i);
    lo=Math.min(lo,z);hi=Math.max(hi,z);
    width=Math.max(width,support(Math.abs(p.getX(i)),Math.abs(p.getY(i)-pivotY),rollLimit));
  }
  const middle=(lo+hi)*.5;
  let length=0;
  const heights=[];
  for(const i of included) {
    const h=support(Math.abs(p.getY(i)-pivotY),Math.abs(p.getX(i)),rollLimit);
    heights.push(h);
    length=Math.max(length,support(Math.abs(p.getZ(i)-middle),h,pitchLimit));
  }
  const scale=size*Math.min(RACE_HULL_BEAM/(2*width),RACE_HULL_LENGTH/(2*length));
  const capacity=size*RACE_HULL_LENGTH/(2*scale);
  const cap=.12*(hi-lo);
  let extension=cap,j=0;
  for(const i of included) {
    // With extension d, a vertex's centred z is (z-middle)+(blend-.5)*d.
    // Solve its limit directly at the most restrictive pitch.
    const height=heights[j++],z=p.getZ(i),rate=MathUtils.smoothstep(z,protectedFront,end)-.5;
    if(!rate)continue;
    const angle=Math.min(pitchLimit,Math.asin(Math.min(1,height/capacity)));
    const allowed=(capacity-height*Math.sin(angle))/Math.cos(angle);
    const limit=(allowed-Math.sign(rate)*(z-middle))/Math.abs(rate);
    extension=Math.min(extension,Math.max(0,limit));
  }
  // Ignore submicrometre differences in authored geometry.
  if(extension<.000001)extension=0;
  let fitted=geometry;
  if(extension>0) {
    fitted=geometry.clone();
    const positions=fitted.attributes.position;
    for(let i=0;i<positions.count;i++){
      const z=positions.getZ(i);
      positions.setZ(i,z+extension*MathUtils.smoothstep(z,protectedFront,end));
    }
    fitted.computeVertexNormals();fitted.computeBoundingBox();fitted.computeBoundingSphere();
  }
  return {geometry:fitted,scale,centre:middle+extension*.5,pivotY};
}

export function mountRegistration(group,ski,rider,fit) {
  const inverse=new Quaternion(),shift=new Vector3(),feetY=ski.userData.riderFeetY??.32;
  // Particles need the transformed mount origin without the actor's scale.
  const emitter={position:new Vector3(),quaternion:group.quaternion};
  if(fit.geometry)group.scale.setScalar(fit.scale);
  function pose() {
    shift.set(0,fit.pivotY,0).applyQuaternion(inverse.copy(group.quaternion).invert());
    shift.y-=fit.pivotY;
    ski.position.copy(shift);ski.position.z-=fit.centre;
    rider.position.copy(ski.position);rider.position.y+=feetY;
    emitter.position.copy(shift).multiplyScalar(fit.scale).applyQuaternion(group.quaternion).add(group.position);
  }
  pose();
  return {pose,emitter};
}
