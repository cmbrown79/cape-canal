// CPU projection at pixel centres. Run with a local 161041e archive path for the
// same camera on the old timber. Records the mount's real depth obstruction.
import {eurekaChaseRoom} from '../app/crossing-camera.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const old=Boolean(process.argv[2]);
const root=old?pathToFileURL(resolve(process.argv[2])+'/'):new URL('../',import.meta.url);
const T=await import(new URL('vendor/three.module.js',root));
const {createRace}=await import(new URL('app/race.js',root));
const {createRaceVisuals}=await import(new URL('app/race-visuals.js',root));
const {crossingChevrons}=old?{}:await import(new URL('app/ramp-models.js',root));
const {waveHeight}=await import(new URL('app/waves.js',root));
const course=JSON.parse(fs.readFileSync(new URL('data/eureka.json',root)));
const race=createRace(course,'cafecito'),st=race.state,scene=new T.Scene();
const view=createRaceVisuals(scene,course,race);
const width=1280,height=720,camera=new T.PerspectiveCamera(73,width/height,.08,1250);
const cameraMatrix=new T.Matrix4(),matrix=new T.Matrix4(),instance=new T.Matrix4();
const pt=new T.Vector4(),round=n=>Number(n.toFixed(4));
const yellow=[0xf3d79d,0xffce59].map(hex=>new T.Color(hex));
const tempColor=new T.Color();
function rampMesh(deck) {
  if(!old)return {mesh:scene.getObjectByName(deck.kind==='glide'?deck.id:deck.id+' wake wedge'),transform:new T.Matrix4()};
  let answer;
  scene.traverse(mesh=>{
    if(mesh.name!=='ramp' || !mesh.visible)return;
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,instance);
      if(Math.abs(instance.elements[14]+deck.s)<.01)answer={mesh,transform:instance.clone()};
    }
  });
  return answer;
}
function vertices(mesh,transform,kind) {
  matrix.multiplyMatrices(cameraMatrix,mesh.matrixWorld).multiply(transform);
  const {position,uv,color}=mesh.geometry.attributes;
  const out=[];
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),z=position.getZ(i);
    const y=position.getY(i)+(kind==='glide'?waveHeight(x,z,st.waveTime):0);
    pt.set(x,y,z,1).applyMatrix4(matrix);
    const paint=kind==='timber' && yellow.some(c=>{
      tempColor.fromBufferAttribute(color,i);
      return Math.abs(c.r-tempColor.r)+Math.abs(c.g-tempColor.g)+Math.abs(c.b-tempColor.b)<.001;
    });
    out.push({x:(1+pt.x/pt.w)*width/2,y:(1-pt.y/pt.w)*height/2,
      depth:pt.w,u:uv?.getX(i)??0,v:uv?.getY(i)??0,paint});
  }
  return out;
}
function ink(u,v,panel){
  const edge=Math.abs(2*u-1),phase=(3.15*v+.70*edge)%1;
  if(panel){
    const stripe=(2.60*v+.77*edge)%1;
    return edge<.93 && stripe>=.37 && stripe<=.79;
  }
  // Interior of the material's marked band, omitting filtered antialias edges.
  return (v>.34 && edge<.89 && phase>=.43 && phase<=.73) || (v>=.95 && v<=.99);
}
// Use the same authored band positions as the required-face shader. Evaluate
// band() on adjacent pixel centres to include its derivative-based filtering.
function crossingSignal(u,v,quadX,quadY) {
  const edge=Math.abs(2*u-1);
  const ss=(lo,hi,x)=>T.MathUtils.smoothstep(x,lo,hi);
  const roll=Math.max(ss(.89,1,edge)*ss(0,.68,v),ss(.947,1.015,v+.033*edge*edge));
  let signal=0;
  for(const mark of Object.values(crossingChevrons)){
    const sweep=(u,v)=>v+mark.slope*Math.abs(Math.abs(2*u-1)-(mark.centre??0));
    const p=sweep(u,v);
    const fw=Math.abs(sweep(...quadX)-p)+Math.abs(sweep(...quadY)-p);
    const aa=T.MathUtils.clamp(fw,.006,.09);
    const band=([lo,hi])=>ss(lo-aa,lo+aa,p)*(1-ss(hi-aa,hi+aa,p));
    const margin=(mark.inner?ss(...mark.inner,edge):1)*(1-ss(...mark.outer,edge));
    signal=Math.max(signal,Math.max(band(mark.cool),band(mark.hot))*margin);
  }
  return signal*(1-roll);
}
function project(deck,station,pose={}) {
  const target=station==='lip'?deck.s+deck.length:deck.s;
  Object.assign(st,{s:target-80,x:deck.x,speed:st.topSpeed,y:0,pitch:0,heading:0,lean:0,time:8,waveTime:8},pose);
  view.update(st,st.time);
  const dx=Math.sin(st.heading),ds=Math.cos(st.heading);
  const chase=7.22+(old?0:eurekaChaseRoom(st.speed));
  camera.position.set(st.x-chase*dx,3.97+.62*st.y,-st.s+chase*ds);
  camera.lookAt(st.x+3*dx,st.y*.45+.65+1.42*.42,-st.s-3*ds);
  camera.updateMatrixWorld();scene.updateMatrixWorld(true);
  cameraMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const {mesh,transform}=rampMesh(deck);
  const points=vertices(mesh,transform,old?'timber':deck.kind);
  const bounds=new T.Box2();for(const p of points)bounds.expandByPoint(new T.Vector2(p.x,p.y));
  const x0=Math.max(0,Math.floor(bounds.min.x)),y0=Math.max(0,Math.floor(bounds.min.y));
  const cols=Math.ceil(bounds.max.x)-x0+1,rows=Math.ceil(bounds.max.y)-y0+1;
  const face=new Float32Array(cols*rows).fill(Infinity),block=new Float32Array(cols*rows).fill(Infinity);
  const marks=new Uint8Array(cols*rows);
  function triangles(geo,pts,depth,occluder){
    const index=geo.index, len=index?.count??pts.length;
    for(let k=0;k<len;k+=3){
      const a=pts[index?index.getX(k):k],b=pts[index?index.getX(k+1):k+1],c=pts[index?index.getX(k+2):k+2];
      if(Math.min(a.depth,b.depth,c.depth)<=.08)continue;
      const dx=b.x-a.x,dy=b.y-a.y,ex=c.x-a.x,ey=c.y-a.y,det=dx*ey-dy*ex;
      if(Math.abs(det)<.000001)continue;
      const left=Math.max(x0,Math.floor(Math.min(a.x,b.x,c.x))),right=Math.min(x0+cols-1,Math.ceil(Math.max(a.x,b.x,c.x)));
      const top=Math.max(y0,Math.floor(Math.min(a.y,b.y,c.y))),bottom=Math.min(y0+rows-1,Math.ceil(Math.max(a.y,b.y,c.y)));
      for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
        const px=x+.5-a.x,py=y+.5-a.y;
        const wb=(px*ey-py*ex)/det,wc=(dx*py-dy*px)/det,wa=1-wb-wc;
        if(Math.min(wa,wb,wc)<0)continue;
        const z=1/(wa/a.depth+wb/b.depth+wc/c.depth),n=(y-y0)*cols+x-x0;
        if(z>=depth[n])continue;
        depth[n]=z;
        if(!occluder){
          const U=z*(wa*a.u/a.depth+wb*b.u/b.depth+wc*c.u/c.depth);
          const V=z*(wa*a.v/a.depth+wb*b.v/b.depth+wc*c.v/c.depth);
          if(!old && deck.required){
            // Pixel and its horizontal/vertical quad partners on this primitive,
            // including helper fragments just beyond the triangle edge.
            const uvAt=(ox,oy)=>{
              const B=wb+(ox*ey-oy*ex)/det,C=wc+(dx*oy-dy*ox)/det,A=1-B-C;
              const invW=A/a.depth+B/b.depth+C/c.depth;
              return [(A*a.u/a.depth+B*b.u/b.depth+C*c.u/c.depth)/invW,
                (A*a.v/a.depth+B*b.v/b.depth+C*c.v/c.depth)/invW];
            };
            marks[n]=Number(det<0 && crossingSignal(U,V,uvAt(x%2?-1:1,0),uvAt(0,y%2?-1:1))>=.5);
          } else marks[n]=Number(old?a.paint:ink(U,V,deck.kind==='glide'));
        }
      }
    }
  }
  triangles(mesh.geometry,points,face,false);
  const identity=new T.Matrix4();
  view.player.traverseVisible(m=>{
    if(m.isMesh)triangles(m.geometry,vertices(m,identity,'rider'),block,true);
  });
  let raw=0,visible=0,inkRaw=0,inkVisible=0;
  let near=Infinity,far=0;
  for(let n=0;n<face.length;n++)if(Number.isFinite(face[n])){
    raw++;inkRaw+=marks[n];
    if(face[n]<=block[n]){visible++;inkVisible+=marks[n];near=Math.min(near,face[n]);far=Math.max(far,face[n]);}
  }
  assert(raw>0);
  if(deck.required && !old)assert(inkVisible>32 && visible>300);
  return {objectId:deck.id,distanceTo:station,widthPx:round(bounds.max.x-bounds.min.x),heightPx:round(bounds.max.y-bounds.min.y),
    footprintPx:raw,footprintPastRiderPx:visible,markPx:inkRaw,markPastRiderPx:inkVisible,visibleDepthM:visible?[round(near),round(far)]:null};
}
const main=st.objects.find(o=>o.required);
const observations=[project(main,'toe'),...st.objects.filter(o=>o.kind==='ramp').map(d=>project(d,'lip'))];
if(!old){
  const panel=st.objects.find(o=>o.kind==='glide'),target=panel.s-80;
  const flight=createRace(course,'cafecito'),r=flight.state;
  Object.assign(r,{s:main.s-10,x:main.x,speed:78});
  const keys=['s','x','y','pitch','heading','time','waveTime'];
  let prev;
  while(r.s<target && r.time<4){
    prev=Object.fromEntries(keys.map(k=>[k,r[k]]));flight.step(1/120,{throttle:true});
  }
  assert(prev && r.s>=target && prev.s<target);
  // An earlier glide puts its 80 m sightline on the face of the crossing ramp.
  if(target>=main.s && target<main.lipS)assert.equal(r.surface,'ramp');
  else assert(r.airborne);
  const f=(target-prev.s)/(r.s-prev.s);
  const pose=Object.fromEntries(keys.map(k=>[k,prev[k]+f*(r[k]-prev[k])]));
  const result=project(panel,'centre',pose);
  assert(result.markPastRiderPx>=12 && result.footprintPastRiderPx>=45);
  observations.push({...result,riderAltitudeM:round(pose.y),riderSurface:r.surface});
}
const profiles={};
for(const [light,density] of [['day',.00096],['night',.0052]]){
  const depths=observations.find(o=>o.objectId===main.id && o.distanceTo==='lip').visibleDepthM;
  profiles[light]={fogDensity:density,crossingFaceFogTransmittance:depths.map(z=>round(Math.exp(-((density*z)**2))))};
}
// Inspect the material on the mounted mesh. Extract the emission and pulse
// coefficients from the shader the game supplies to Three.
st.s=main.lipS-80;view.update(st,st.time);
const paint=rampMesh(main).mesh.material;
const measured={baseEmissive:paint.emissive.toArray(),roughness:paint.roughness,metalness:paint.metalness};
const shader={uniforms:{},fragmentShader:'#include <color_fragment>\n#include <emissivemap_fragment>',vertexShader:'#include <begin_vertex>'};
paint.onBeforeCompile(shader);
measured.animatedInk=!!shader.uniforms.markTime;
if(!old){
  const gain=shader.fragmentShader.match(/heat\*signal\*\(([.\d]+)\+([.\d]+)\*wave\)/);
  const hz=shader.fragmentShader.match(/markTime\*([.\d]+)\)/);
  assert(gain && hz && shader.uniforms.markTime);
  measured.emissiveGain=[+gain[1],round(+gain[1]+ +gain[2])];
  measured.pulsePeriodS=round(1/+hz[1]);
  const hot=shader.fragmentShader.match(/vec3 hot=mix\(vec3\([^)]+\),vec3\(([^)]+)\)/)[1].split(',').map(Number);
  measured.hotEndpointUnitSignalLinearEmission=measured.emissiveGain.map(g=>hot.map(channel=>round(channel*g)));
  measured.hotEndpointSRGB='#'+new T.Color().setRGB(...hot).getHexString();
  measured.lipCentreHeatSignal=crossingSignal(.5,1,[.5,1],[.5,1]);
  const t0=shader.uniforms.markTime.value;
  view.update(st,t0+.25);assert.equal(shader.uniforms.markTime.value,t0+.25);
}
view.dispose();
console.log(JSON.stringify({source:old?'161041e':'local working tree',viewport:[width,height],rider:'cafecito',fov:73,
  method:'Ski 80 station metres from indicated toe or lip, level trim, aligned to deck centre, settled full-speed chase. Pixel-centre triangle coverage includes mounted player depth. Scenery, rivals, antialiasing, reflections and final displayed pixel colour are outside this measurement. Day and night share geometry.',
  marks:old?'Old yellow lip and painted chevrons':'Required face uses the mounted crossing shader’s chevron signal >= 0.5 with derivative filtering; optional faces use solid mark interiors',observations,profiles,material:measured},null,2));
