// Registered contact bearings, clearances at every vertex and alpha-tested
// water rays through the production crossing plants. Uses the shipped atlas.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import * as T from '../vendor/three.module.js';
import {createWorld} from '../app/world.js';
import {crossingCanopy} from '../app/crossing-canopy.js';
import {setCrossingCamera} from '../app/crossing-camera.js';
import {approachHalfWidth} from '../app/crossing-collision.js';
import course from '../data/eureka.json' with {type:'json'};
import survey from '../data/authoring/eureka-canopy.json' with {type:'json'};

const atlas=fileURLToPath(new URL('../data/procedural-leaves.png',import.meta.url));
const alpha=execFileSync('python3',['-c',
  'from PIL import Image;import sys;sys.stdout.buffer.write(Image.open(sys.argv[1]).getchannel("A").tobytes())',atlas],
  {maxBuffer:2*1024*1024});
assert.equal(alpha.length,1024*1024);
T.TextureLoader.prototype.load=()=>new T.Texture();
globalThis.document={createElement:()=>({getContext:()=>({fillRect(){}})})};
const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,.75,.08,1250);
const world=createWorld(scene,course,{billboard:'none'}), water=scene.getObjectByName('GIS water surface');
const variants=crossingCanopy(course,null);
const lookup=new Map(Object.entries(survey.views).flatMap(([shot,view])=>view.fringe.map(f=>[f.s.toFixed(3),{shot,view,f}])));
const rows=course.sections, ramp=course.raceDressing.objects.find(o=>o.required && o.guide);
const wetRay=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0)), leafRay=new T.Raycaster();
const point=new T.Vector3(),matrix=new T.Matrix4(),dryMeshes=[],seen=new Set();
function section(s) {
  const i=rows.findIndex(r=>r.s>=s),a=rows[i-1],b=rows[i],t=(s-a.s)/(b.s-a.s);
  return [T.MathUtils.lerp(a.left,b.left,t),T.MathUtils.lerp(a.right,b.right,t)];
}
function opaque(hit) {
  const g=hit.object.geometry;
  if(g.attributes.leafSurface.getX(hit.face.a)<.5) return true;
  const x=Math.min(1023,Math.floor(hit.uv.x*1024)),y=Math.min(1023,Math.floor((1-hit.uv.y)*1024));
  return alpha[y*1024+x]>=69;
}
function measure(mesh,i) {
  mesh.getMatrixAt(i,matrix);matrix.premultiply(mesh.matrixWorld);
  const x=matrix.elements[12],s=-matrix.elements[14],station=s.toFixed(3);
  const {shot,view,f}=lookup.get(station);
  assert(!seen.has(station));seen.add(station);
  assert(mesh.layers.isEnabled(29),'Plant excluded from the freshwater mirror');
  const [left,right]=section(s),edge=f.side===-1?left:right;
  const isBough=f.kind==='bough',foot=matrix.elements[13];
  if(isBough) {
    wetRay.ray.origin.set(x,30,-s);
    const ground=wetRay.intersectObjects(dryMeshes,false)[0];
    assert(ground && foot<=ground.point.y+.001,'Woody root above terrain');
    assert((x-edge)*f.side>0,'Woody root is not on its bank');
  } else assert(foot<0,'Emergent bases must enter water');
  setCrossingCamera(camera,course,shot);camera.updateProjectionMatrix();camera.updateMatrixWorld();
  // The measured column locates the outer bough tip or the centre of a
  // reed stand. Use the production instance transform for that bearing.
  const contactX=isBough?x+matrix.elements[0]:x;
  point.set(contactX,0,-s).project(camera);
  const deltaPx=(point.x*.5+.5)*survey.imageSize[0]-view.registrationPx[0]-f.sourceX[1];
  assert(Math.abs(deltaPx)<.12,'Contact bearing misses the photo column');
  let minLane=Infinity,minGuide=Infinity,minLanding=Infinity,maxInset=0;
  const readings=[];
  for(const geometry of [variants.models[mesh.name],variants.reduced[mesh.name]]) {
    const positions=geometry.attributes.position;
    let submerged=0,emerged=0,rootVertices=0;
    for(let k=0;k<positions.count;k++) {
      const rootRing=isBough && geometry.attributes.leafSurface.getX(k)<-.5 &&
        positions.getX(k)<.10 && positions.getY(k)<.15;
      point.fromBufferAttribute(positions,k).applyMatrix4(matrix);
      const st=-point.z,[l,r]=section(st),lane=f.side*(point.x-(l+r)*.5);
      if(rootRing) {
        wetRay.ray.origin.set(point.x,30,point.z);
        const ground=wetRay.intersectObjects(dryMeshes,false)[0];
        assert(ground && point.y<=ground.point.y+.002,'A fork starts above the bank');
        rootVertices++;
      }
      minLane=Math.min(minLane,lane);
      maxInset=Math.max(maxInset,(f.side<0?l:r)*f.side-point.x*f.side);
      const width=approachHalfWidth(ramp,st);
      if(width!=null) minGuide=Math.min(minGuide,f.side*(point.x-ramp.x)-width);
      if(st>=ramp.landingStart && st<=ramp.landingEnd)
        minLanding=Math.min(minLanding,f.side*(point.x-ramp.x)-ramp.landingWidth*.5);
      if(l<point.x && point.x<r) {if(point.y<0) submerged++;else emerged++;}
    }
    if(isBough) assert.equal(rootVertices,35,'Missing rooted fork vertices');
    assert(emerged && submerged,'Wet plant lacks either emergent or submerged geometry');
    const specimen=new T.Mesh(geometry,mesh.material);
    specimen.matrixWorld.copy(matrix);
    // Hit the actual GIS water triangles and the cutout foliage above them.
    // These vertical rays measure canopy gaps, independent of sun and camera.
    let wet=0,covered=0;
    for(let j=0;j<11;j++) for(let k=0;k<9;k++) {
      const st=s+(j-5)*f.halfLength/5.5,bank=section(st)[f.side<0?0:1];
      const inset=(k+.5)*maxInset/9;
      wetRay.ray.origin.set(bank-f.side*inset,20,-st);
      const surface=wetRay.intersectObject(water,false)[0];if(!surface) continue;
      wet++;
      leafRay.ray.copy(wetRay.ray);leafRay.far=surface.distance;
      if(leafRay.intersectObject(specimen,false).some(opaque)) covered++;
    }
    assert.equal(wet,99);assert(covered>0 && covered<wet,'Solid fill or empty canopy');
    readings.push(covered);
  }
  assert(minLane>=10-.002 && minGuide>=1-.002 && minLanding>=.5-.002);
  const rounded=n=>Number.isFinite(n)?+n.toFixed(3):null;
  return {shot,kind:f.kind,column:f.sourceX[1],station:f.s,deltaPx:rounded(deltaPx),
    wetExtentM:rounded(maxInset),halfLaneM:rounded(minLane),guideClearanceM:rounded(minGuide),
    landingClearanceM:rounded(minLanding),raysHittingCanopyOf99:readings};
}
try {
  for(let s=480;s<930;s+=32) {camera.position.z=-s;world.update(0,camera);}
  scene.updateMatrixWorld(true);
  scene.traverse(o=>{if(!o.isInstancedMesh && o.parent?.name.startsWith('Banks ') && o.material?.map?.isCanvasTexture) dryMeshes.push(o);});
  const plants=[];
  scene.traverse(mesh=>{
    if(mesh.name!=='crossing-bough' && mesh.name!=='crossing-rush') return;
    for(let i=0;i<mesh.count;i++) plants.push(measure(mesh,i));
  });
  assert.equal(seen.size,lookup.size);
  console.log(JSON.stringify(plants,null,2));
} finally {
  world.dispose();variants.material.dispose();
  for(const g of [...Object.values(variants.models),...Object.values(variants.reduced)]) g.dispose();
}
