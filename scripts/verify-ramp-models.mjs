// Geometry and material checks in Three's production scene graph. No renderer.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.js';
import course from '../data/eureka.json' with {type:'json'};
import {createRace} from '../app/race.js';
import {createRaceVisuals} from '../app/race-visuals.js';
import {wedgeHeight} from '../app/ramp-ride.js';
const scene=new T.Scene(),race=createRace(course,'cafecito'),st=race.state;
const visuals=createRaceVisuals(scene,course,race);
const deck=st.objects.find(o=>o.required);
const player=visuals.player, body=player.getObjectByName('cafecito');
const ski=player.getObjectByName('cafecito ski');
function point(name){
  const pos=body.getObjectByName(name).getWorldPosition(new T.Vector3());
  // Test against the moving bars and footboards while the craft rolls about its rail.
  return ski.worldToLocal(pos).multiplyScalar(ski.getWorldScale(new T.Vector3()).x);
}
const round=n=>Number(n.toFixed(4));
function measure(kind,progress) {
  st.trick=kind?{kind,side:1,progress}:null;
  visuals.update(st,st.time);
  const result={};
  for(const name of ['Foot 1','Foot -1','Hand 1','Hand -1','Waist','Neck'])result[name]=point(name).toArray().map(round);
  result.yawRad=round(player.rotation.y);
  return result;
}
st.s=deck.s-80; st.x=deck.x;st.airborne=true;
const neutral=measure(null),poses={};
for(const kind of ['whip','can-can','one-hander','superman']){
  poses[kind]=measure(kind,.5);
  assert.deepEqual(measure(kind,.5),poses[kind],kind+' accumulated over repeated draw');
  assert.deepEqual(measure(null),neutral,kind+' failed to restore the normal mount');
}
for(const [kind,pose] of Object.entries(poses)){
  const hands=kind==='one-hander'?['Hand -1']:['Hand 1','Hand -1'];
  for(const hand of hands)assert(Math.hypot(...pose[hand].map((x,i)=>x-neutral[hand][i]))<.008,kind+' lost its grip');
}
const metres=(kind,part,axis)=>poses[kind][part][axis]-neutral[part][axis];
assert(Math.abs(poses.whip.yawRad-neutral.yawRad)>.85);
assert(metres('one-hander','Waist',1)>.20,'one-hander stayed seated');
assert(poses['one-hander']['Hand 1'][1]-poses['one-hander'].Neck[1]>.8,'free hand lost its overhead reach');
for(const foot of ['Foot 1','Foot -1']){
  assert(Math.hypot(...poses['one-hander'][foot].map((v,i)=>v-neutral[foot][i]))<.008,'boot left the footboard');
}
assert(metres('can-can','Foot 1',0)>.45);
assert(poses['can-can']['Foot 1'][1]-poses['can-can'].Waist[1]>.55,'can-can foot fell below the riding pose');
assert(metres('superman','Foot 1',2)<-1.05);
const wedge=scene.getObjectByName(deck.id+' wake wedge');
const pos=wedge.geometry.attributes.position;
let error=0;
for(let i=0;i<pos.count;i++){
  error=Math.max(error,Math.abs(pos.getY(i)-wedgeHeight(deck,-pos.getZ(i),pos.getX(i))));
}
assert(error<1e-4);
let triangleError=0;
const index=wedge.geometry.index,centroid=new T.Vector3(),vertex=new T.Vector3();
for(let i=0;i<index.count;i+=3){
  centroid.set(0,0,0);
  for(let j=0;j<3;j++)centroid.add(vertex.fromBufferAttribute(pos,index.getX(i+j)));
  centroid.divideScalar(3);
  triangleError=Math.max(triangleError,Math.abs(centroid.y-wedgeHeight(deck,-centroid.z,centroid.x)));
}
assert(triangleError<.006);
const materials={};
function material(mesh,source) {
  const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>\n#include <emissivemap_fragment>'};
  mesh.material.onBeforeCompile(shader);
  assert(shader.fragmentShader.includes(source));
  assert(shader.uniforms.markTime || shader.uniforms.ringTime);
  materials[mesh.name]={material:mesh.material.type,vertices:mesh.geometry.attributes.position.count};
}
material(wedge,'totalEmissiveRadiance+=heat');
material(scene.getObjectByName(deck.id+' toe foam'),'lace');
material(player.getObjectByName('Inner red'),'ringTime');
const glide=st.objects.find(o=>o.kind==='glide');
race.reset();Object.assign(st,{s:glide.s-13,x:glide.x,speed:70});
race.step(.18,{throttle:true});
race.step(.42,{throttle:false});
assert(st.glassGlide);
visuals.update(st,st.time);
material(scene.getObjectByName(glide.id),'float ink=band');
const trail=scene.getObjectByName('Glass glide foam');
material(trail,'distanceAlong');assert(trail.visible && trail.geometry.drawRange.count>0);
const triangleCount=trail.geometry.drawRange.count/3;
race.step(3,{throttle:true});visuals.update(st,st.time);assert(!trail.visible);
visuals.dispose();
console.log(JSON.stringify({measurement:'Mounted joint positions in ski-local metres after actor scale. Positive z is the bow.',
  neutral,poses,maxVertexErrorM:error,maxTriangleCentroidErrorM:triangleError,materials,glassFoamTrianglesAtSample:triangleCount},null,2));
