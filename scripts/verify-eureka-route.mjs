// The race and renderer must share the actual municipal perimeter. Run this
// after both the Python course build and the residential parcel join.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import raw from '../data/rides/eureka-demo.json' with {type:'json'};
import {createAtlasNavigation} from '../app/atlas-navigation.js';
import {decorateEurekaDemo} from '../app/eureka-encounters.js';
import {extraReaches,inlandGround} from '../app/eureka-reaches.js';
import {ribbonPoint} from '../app/eureka-guidance.js';
import {selectCourse} from '../app/commercial-courses.js';
const course=decorateEurekaDemo(raw), {atlas,projection:p,origin}=course;
const nav=createAtlasNavigation(course);
const gis=JSON.parse(readFileSync(new URL('../'+raw.source.file,import.meta.url)));
assert.equal(course.id,'eureka-demo');
assert.equal(selectCourse(course.id).format,(atlas.distanceM/1000).toFixed(2)+' km');
assert.equal(course.name,'Eureka Run');
assert.equal(atlas.kind,'point');
assert.equal(atlas.laps,1);
assert.deepEqual(atlas.turns.map(t=>t.direction),['left','right','right','left','left']);
assert.equal(course.circuit.gates.length,10);
assert.equal(nav.connectors.length,4);
for(const water of atlas.water){
  const [,fid,part]=water.id.split(':');
  const {geometry:g,properties}=gis.features.find(f=>f.id===Number(fid));
  const rings=g.type==='Polygon'?g.coordinates:g.coordinates[part];
  assert.equal(properties.NAME,water.name);
  assert.equal(properties.WATER_TYPE,water.type);
  assert.equal(rings.length,water.rings.length);
  const projected=rings[0].slice(0,-1).map(([x,y])=>{
    const east=(x-origin.lon)*p.metresPerDegreeLon,north=(y-origin.lat)*p.metresPerDegreeLat;
    return [p.rightEN,p.forwardEN].map(([u,v])=>u*east+v*north);
  });
  assert.equal(water.rings[0].length,projected.length);
  projected.forEach(([x,s],i)=>assert(Math.hypot(x-water.rings[0][i][0],s-water.rings[0][i][1])<.000008));
}
const areas=[];
extraReaches(atlas,{shade:()=>1},(name,g,id)=>{
  const mesh=g.attributes.position,t=g.index.array;
  let area=0;
  for(let i=0;i<t.length;i+=3){
    const a=t[i],b=t[i+1],c=t[i+2];
    const twice=(mesh.getZ(b)-mesh.getZ(a))*(mesh.getX(c)-mesh.getX(a))-
      (mesh.getX(b)-mesh.getX(a))*(mesh.getZ(c)-mesh.getZ(a));
    assert(twice>=-1e-5,name+' reversed water face');
    area+=twice/2;
  }
  const ring=atlas.water.find(w=>w.id===id).rings[0];
  const expected=ring.reduce((sum,[x,s],i)=>{
    const [u,v]=ring[(i+1)%ring.length];
    return sum+(x*v-u*s)/2;
  },0);
  areas.push({id,name,area,expected});
});
assert.equal(areas.length,11);
for(const {name,area,expected} of areas)assert(Math.abs(area-expected)<.2,name+' surface area mismatch '+area+' vs '+expected);
// One apron must stop at every surveyed water boundary. Check both its
// area and a point in each face against the motor's independent wet test.
const ground=inlandGround(atlas),pos=ground.attributes.position,indices=ground.index.array;
ground.computeBoundingBox();
const {min,max}=ground.boundingBox;
let earthArea=0;
const waterArea=atlas.water.reduce((sum,{rings:[ring]})=>sum+ring.reduce((a,[x,s],i)=>{
  const [u,v]=ring[(i+1)%ring.length];
  return a+(x*v-u*s)/2;
},0),0);
for(let i=0;i<indices.length;i+=3){
  const [a,b,c]=indices.slice(i,i+3);
  const x=(pos.getX(a)+pos.getX(b)+pos.getX(c))/3;
  const s=-(pos.getZ(a)+pos.getZ(b)+pos.getZ(c))/3;
  const area=((pos.getZ(b)-pos.getZ(a))*(pos.getX(c)-pos.getX(a))-
    (pos.getX(b)-pos.getX(a))*(pos.getZ(c)-pos.getZ(a)))/2;
  // Quantizing a long, near-collinear shore edge to GPU float32 can
  // move its centroid across the line. Allow only sub-mm boundary noise.
  if(nav.wetAt(x,s))assert([[.0002,0],[-.0002,0],[0,.0002],[0,-.0002]]
    .some(([dx,ds])=>!nav.wetAt(x+dx,s+ds)),'Ground over canal at '+[x,s]);
  earthArea+=area;
}
const inland={triangles:indices.length/3,waterArea,cutout:(max.x-min.x)*(max.z-min.z)-earthArea};
assert(Math.abs(inland.cutout-waterArea)<.25);
for(const d of nav.connectors){
  const ramp=course.raceDressing.objects.find(o=>o.atlasConnector===d.id);
  assert(Math.hypot(ramp.x+ramp.nx*ramp.length-d.from[0],ramp.s+ramp.ns*ramp.length-d.from[1])<.001);
  assert(Math.abs(d.entryM-d.stationM)<.001);
  assert.equal(ramp.width,d.width);
  assert.equal(ramp.height,d.height);
  assert(nav.fits(ramp.x,ramp.s,d.heading));
  assert(nav.fits(d.to[0]+3*d.ux,d.to[1]+3*d.us,d.heading));
}
let wetSamples=0;
for(let m=0;m<atlas.distanceM;m+=.25){
  if(nav.connectors.some(d=>m>d.entryM-1.65 && m<d.entryM+d.span+1.65))continue;
  const {x,s,heading}=nav.sample(m);
  assert(nav.fits(x,s,heading),'Dry hull at '+m);
  assert(nav.fits(...ribbonPoint(course,m),heading),'Dry guidance at '+m);
  wetSamples++;
}
for(const g of course.circuit.gates){
  assert(nav.fits(g.x,g.s,Math.atan2(g.nx,g.ns)));
  assert(Math.abs(nav.spanAt(g.x,g.s,Math.atan2(g.nx,g.ns))-g.width)<.01);
}
console.log(JSON.stringify({water:atlas.water.map(w=>w.id),areas,inland,wetSamples,metres:atlas.distanceM,
  turns:atlas.turns,connectors:atlas.connectors,gates:course.circuit.gates,encounters:course.demoEncounters.length},null,2));
