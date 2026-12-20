import * as T from '../vendor/three.module.js';
import {uploadPrefix} from './dynamic-buffer.js';
import {swellGLSL} from './waves.js';
import {wakeSurfaceGLSL} from './wake-surface.js';
import {hullWake} from './race-wake.js';
import {wedgeHeight} from './ramp-ride.js';

function grid(across, rows, vertex) {
  const xyz=[],uv=[],indices=[];
  for(let j=0;j<=rows;j++)for(let i=0;i<across.length;i++){
    const u=across[i],v=j/rows;
    xyz.push(...vertex(u,v)); uv.push(u,v);
    const n=j*across.length+i;
    if(i && j)indices.push(n-across.length-1,n-across.length,n,n-across.length-1,n,n-1);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);g.computeVertexNormals();return g;
}

const fragmentHeader=`
varying vec2 mark;
uniform float markTime;
float band(float p,float lo,float hi) {
  float aa=clamp(fwidth(p),.006,.09);
  return smoothstep(lo-aa,lo+aa,p)*(1.-smoothstep(hi-aa,hi+aa,p));
}
`;
const wedgeInk=`
float edge=abs(mark.x*2.-1.);
float current=fract(mark.y*3.15+edge*.70);
float arrow=band(current,.43,.73)*smoothstep(.17,.34,mark.y)*(1.-smoothstep(.89,.97,edge));
float crest=band(mark.y,.95,.99);
float wave=.5+.5*cos(6.283*(mark.y*1.65-markTime*.97));
vec3 cold=mix(vec3(.058,.402,1.),vec3(0.,.680,.540),smoothstep(.20,.55,mark.y));
vec3 hot=mix(vec3(1.,.319,.058),vec3(1.,.047,.212),smoothstep(.65,.94,mark.y));
vec3 heat=mix(cold,hot,smoothstep(.48,.75,mark.y));
float ripple=sin(mark.y*40.+3.*sin(mark.x*20.))*.5+.5;
vec3 enamel=mix(vec3(.42,.65,.62),vec3(.86,.94,.87),.45+.45*ripple);
enamel=mix(enamel,vec3(.05,.20,.22),smoothstep(.92,.99,edge)*.80);
float signal=max(arrow,crest);
diffuseColor.rgb=mix(enamel,heat,signal);
`;
// Fractional UV distances on the existing crossing face, shared with the
// pixel-centre projection check. The outer marks open a sightline past the pickups.
export const crossingChevrons={
  main:{slope:.27,outer:[.76,.86],cool:[.59,.68],hot:[.81,.90]},
  guides:{centre:.88,slope:1.28,inner:[.76,.83],outer:[.96,.995],cool:[.245,.36],hot:[.55,.68]},
};
const mainMark=crossingChevrons.main;
const guideMark=crossingChevrons.guides;
// The required crossing has one continuous run-in. Both chevrons finish on
// the raised end of that same face. The UV origin is the flush, wet toe.
const crossingInk=`
float edge=abs(2.*mark.x-1.);
float rise=smoothstep(0.,.68,mark.y);
float flow=(mark.x-.5)*(1.+.21*mark.y);
float drift=sin(6.*mark.y+9.*flow);
float swath=sin(41.*flow+.68*drift);
float strand=sin(143.*flow+2.1*swath+.9*drift);
float foam=smoothstep(-.64,.66,swath+.43*strand);
float filament=smoothstep(.44,.93,strand)*(1.-smoothstep(.4,2.6,fwidth(143.*flow)));
vec3 wash=mix(vec3(.12,.20,.21),vec3(.86,.92,.88),.18+.63*foam+.13*filament);
vec3 enamel=mix(wash*.61,wash,.34+.66*rise);

// Turn the highlight over the curved shoulder and around the nose. The toe
// is flush, so the shoulder shading grows in with height.
float endRoll=mark.y+.033*edge*edge;
float roll=max(smoothstep(.89,1.,edge)*rise,smoothstep(.947,1.015,endRoll));
enamel=mix(enamel,vec3(.94,1.,.93),3.5*roll*(1.-roll));
enamel=mix(enamel,vec3(.022,.097,.108),roll*roll);

// The clear rolled nose follows the same crown as the face; leave a narrow
// enamel reveal before the light turns across the end.
float reveal=band(endRoll,.933,.949);
enamel=mix(enamel,vec3(.075,.14,.15),.53*reveal);

float sweep=mark.y+${mainMark.slope}*edge;
float shoulder=1.-smoothstep(${mainMark.outer},edge);
float coolArrow=band(sweep,${mainMark.cool});
float hotArrow=band(sweep,${mainMark.hot});
float signal=max(coolArrow,hotArrow)*shoulder*(1.-roll);
vec3 cold=mix(vec3(.058,.402,1.),vec3(0.,.680,.540),smoothstep(${mainMark.cool},sweep));
vec3 hot=mix(vec3(1.,.319,.058),vec3(1.,.047,.212),smoothstep(${mainMark.hot},sweep));
vec3 heat=mix(cold,hot,smoothstep(${mainMark.cool[1]},${mainMark.hot[0]},sweep));

// Short marks in the outer sightlines bracket the approach. The higher pair
// ends below the rolled lip, leaving the crown and central ribs exposed.
float guideSweep=mark.y+${guideMark.slope}*abs(edge-${guideMark.centre});
float guideMargin=smoothstep(${guideMark.inner},edge)*(1.-smoothstep(${guideMark.outer},edge));
float guide=max(band(guideSweep,${guideMark.cool}),band(guideSweep,${guideMark.hot}))*guideMargin*(1.-roll);
vec3 guideHeat=mix(vec3(0.,.680,.540),vec3(1.,.319,.058),smoothstep(${guideMark.cool[1]},${guideMark.hot[0]},guideSweep));
heat=mix(heat,guideHeat,step(signal,guide));
signal=max(signal,guide);
float wave=.5+.5*cos(6.283*(sweep*2.5-markTime*.97));
float top=float(gl_FrontFacing);
signal*=top;
enamel=mix(vec3(.045,.145,.146),enamel,top);
diffuseColor.rgb=mix(enamel,heat,signal);
`;
const panelInk=`
float edge=abs(mark.x*2.-1.);
float p=fract(mark.y*2.60+edge*.77);
float ink=band(p,.37,.79)*(1.-smoothstep(.93,1.,edge));
float phase=.5+.5*cos(6.283*(mark.y*1.5-markTime*1.2));
if(ink<.23)discard;
diffuseColor.rgb=mix(vec3(.27,.83,.74),vec3(1.,.99,.81),.55+.45*phase);
diffuseColor.a*=ink;
`;
const curtainInk=`
float rim=sin(mark.x*99.+markTime*3.)*.05+sin(mark.x*46.-markTime*2.)*.12;
float lace=abs(sin(mark.x*136.+sin(mark.y*10.+markTime*2.))*
               cos(mark.y*11.-markTime*3.+2.*sin(mark.x*43.)));
float ink=1.-smoothstep(.16,.57,abs(mark.y-.53-rim)+.24*lace);
if(ink<.12)discard;
diffuseColor.rgb=mix(vec3(.28,.65,.58),vec3(.96,1.,.89),.52+.48*lace);
diffuseColor.a*=ink;
`;
const trailInk=`
float edge=abs(mark.x*2.-1.), distanceAlong=mark.y;
float strand=sin(17.*distanceAlong+edge*13.+sin(distanceAlong*4.));
float ink=(1.-smoothstep(.64,1.,edge))*(.64+.36*strand);
if(ink<.18)discard;
diffuseColor.rgb=mix(vec3(.18,.93,.39),vec3(1.,.85,.19),smoothstep(-.6,.6,strand));
diffuseColor.a*=ink*(1.-smoothstep(.35,1.22,markTime-distanceAlong/3.2));
`;

function markMaterial(kind,clock,surfTime,swell,wake) {
  const crossing=kind==='crossing',solid=kind==='wedge' || crossing;
  const paint=solid?new T.MeshStandardMaterial({roughness:.37,metalness:crossing?.025:.12,side:T.DoubleSide}):
    new T.MeshBasicMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true});
  paint.name=kind;
  const waterHeader=(swell?swellGLSL:'')+(wake?wakeSurfaceGLSL:'');
  const waterHeight=(swell?'transformed.y+=sampleSwell(position.xz,surfTime).x;':'')+
    (wake?'transformed.y+=raceDisturbance(position.xz).x;':'');
  paint.customProgramCacheKey=()=>[kind,swell,!!wake].join('-');
  paint.onBeforeCompile=shader=>{
    shader.uniforms.markTime=clock;shader.uniforms.surfTime=surfTime;
    if(!solid && wake)Object.assign(shader.uniforms,wake);
    shader.vertexShader='varying vec2 mark; uniform float surfTime; uniform float markTime;\n'+
      (solid?'':waterHeader)+'\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nmark=uv;\n'+(solid?'':waterHeight)+
      (kind==='curtain'?'transformed.y+=sin(mark.y*3.14159)*(.09+.062*sin(mark.x*61.+markTime*5.));':''));
    shader.fragmentShader=fragmentHeader+shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n'+({crossing:crossingInk,wedge:wedgeInk,panel:panelInk,curtain:curtainInk,trail:trailInk}[kind]));
    if(solid)shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=heat*signal*(.52+.76*wave)*float(gl_FrontFacing);');
    if(crossing)shader.fragmentShader=shader.fragmentShader
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(.22,.46,foam*(1.-roll));')
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=enamel*.14*(1.-signal)*top;');
  };
  return paint;
}

function glassTrail(parent,paint) {
  // The coloured foam stays where the ski laid it, including its turns.
  const count=96, xyz=new T.Float32BufferAttribute(new Float32Array(count*12),3);
  const uv=new T.Float32BufferAttribute(new Float32Array(count*8),2), indices=[];
  for(let i=0;i<count;i++){const n=i*4;indices.push(n,n+1,n+2,n,n+2,n+3);}
  const g=new T.BufferGeometry();
  g.setAttribute('position',xyz.setUsage(T.DynamicDrawUsage));g.setAttribute('uv',uv.setUsage(T.DynamicDrawUsage));g.setIndex(indices);
  const mesh=new T.Mesh(g,paint);mesh.name='Glass glide foam';mesh.frustumCulled=false;mesh.renderOrder=3;
  parent.add(mesh);
  function update(rider,time) {
    const track=rider && hullWake(rider);
    let used=0, b=rider && {x:rider.x,s:rider.s,h:rider.heading,t:time,glass:rider.glassGlide,wet:!rider.airborne};
    for(let i=0;track && i<track.size && used<count;i++){
      const a=track.points[(track.head-i+track.points.length)%track.points.length];
      if(time-a.t>1.22)break;
      if(a.wet && b.wet && a.glass && Math.hypot(a.x-b.x,a.s-b.s)>.03){
        for(let j=0;j<4;j++){
          const p=j<2?a:b;
          const width=(j===1 || j===2?1:-1)*(.35+.43*(time-p.t));
          const n=4*used+j;
          xyz.setXYZ(n,p.x-.9*Math.sin(p.h)+width*Math.cos(p.h),.080,-p.s+.9*Math.cos(p.h)+width*Math.sin(p.h));
          uv.setXY(n,j===1 || j===2?1:0,p.t*3.2);
        }
        used++;
      }
      b=a;
    }
    mesh.visible=used>0;g.setDrawRange(0,used*6);
    if(used){uploadPrefix(xyz,used*4);uploadPrefix(uv,used*4);}
  }
  return {update,dispose(){g.dispose();}};
}

export function makeRampModels(parent,course) {
  const clock={value:0},surfTime={value:0},models=new Map();
  const swell=course.waterType==='FRESH' && (course.source?.objectId===2113 || course.name==='Eureka Canal');
  const wake=parent.parent?.userData.raceWakeSurface?.uniforms;
  const paints=Object.fromEntries(['wedge','crossing','curtain','panel','trail'].map(k=>[k,markMaterial(k,clock,surfTime,swell,wake)]));
  const trails=[glassTrail(parent,paints.trail),glassTrail(parent,paints.trail)];
  const across=[0,.028,.075,.16,.30,.50,.70,.84,.925,.972,1];
  function mesh(g,kind,name) {
    const m=new T.Mesh(g,paints[kind]);m.name=name;m.renderOrder=m.material.transparent?2:0;
    parent.add(m);return m;
  }
  function build(o) {
    if(o.kind==='glide'){
      const g=grid(across,10,(u,v)=>{
        const dx=(u-.5)*o.width, ds=(v-.5)*o.length;
        return [o.x+dx*o.ns+ds*o.nx,.065,-o.s+dx*o.nx-ds*o.ns];
      });
      return [mesh(g,'panel',o.id)];
    }
    const w=o.width, bevel=Math.min(.54,w*.11)/w;
    const shoulders=[0,.25,.50,.75,1].map(f=>f*bevel);
    const faceColumns=[...shoulders,.24,.5,.76,...shoulders.map(u=>1-u).reverse()];
    const face=grid(faceColumns,24,(u,v)=>{
      const x=o.x+(u-.5)*w,s=o.s+v*o.length;
      return [x,wedgeHeight(o,s,x),-s];
    });
    const curtain=grid(Array.from({length:33},(_,i)=>i/32),4,(u,v)=>
      [o.x+(u-.5)*w,.048,-o.s+.82-v*1.48+.13*Math.sin(u*51.)]);
    // The model is built pointing north from its toe. Align it with the
    // connector frame used by the motor, including both cross-canal jumps.
    if(o.atlasConnector && o.nx)for(const g of [face,curtain]){
      g.translate(-o.x,0,o.s).rotateY(-Math.atan2(o.nx,o.ns)).translate(o.x,0,-o.s);
    }
    return [mesh(face,o.required?'crossing':'wedge',o.id+' wake wedge'),mesh(curtain,'curtain',o.id+' toe foam')];
  }
  function update(state,time) {
    clock.value=time;surfTime.value=state.waveTime??time;
    for(const o of state.objects??[]){
      if(o.kind!=='ramp' && o.kind!=='glide')continue;
      const visible=o.active!==false && Math.abs(o.s-state.s)<280;
      let group=models.get(o.id);
      if(visible && !group){group=build(o);models.set(o.id,group);}
      if(group)for(const part of group)part.visible=visible;
    }
    trails[0].update(state,surfTime.value);trails[1].update(state.rival,surfTime.value);
  }
  // Surveyed launch tiles have their own clocks and no scene wake uniforms.
  // Link their actual material variants on the grid, before the tile streams in.
  let atlasPaints;
  function prepareAtlasPrograms(renderer,camera,geometry,reflected=false) {
    const connectors=course.atlas?.connectors;
    if(course.oldWater || !connectors?.length)return;
    if(!atlasPaints){
      const kinds=new Set(connectors.map(c=>c.required?'crossing':'wedge'));
      kinds.add('curtain');
      atlasPaints=Array.from(kinds,kind=>markMaterial(kind,clock,surfTime,swell,null));
    }
    const materials=reflected?atlasPaints.filter(p=>!p.transparent):atlasPaints;
    renderer.compile(new T.Mesh(geometry,materials),camera,parent.parent);
  }
  function preparePrograms(renderer,camera,objects,geometry) {
    prepareAtlasPrograms(renderer,camera,geometry);
    const materials=new Set();
    for(const o of objects){
      if(o.kind==='ramp'){
        materials.add(o.required?paints.crossing:paints.wedge);
        materials.add(paints.curtain);
      } else if(o.kind==='glide'){
        materials.add(paints.panel);
        materials.add(paints.trail);
      }
    }
    if(materials.size)renderer.compile(new T.Mesh(geometry,[...materials]),camera,parent.parent);
  }
  return {update,preparePrograms,prepareAtlasPrograms,dispose(){
    if(atlasPaints)for(const paint of atlasPaints)paint.dispose();
    for(const group of models.values())for(const m of group)m.geometry.dispose();
    for(const trail of trails)trail.dispose();
    for(const paint of Object.values(paints))paint.dispose();
  }};
}

export function lifeRingPaint(base) {
  const paint=base.clone(),clock={value:0};
  paint.onBeforeCompile=shader=>{
    shader.uniforms.ringTime=clock;
    shader.fragmentShader='uniform float ringTime;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*(.32+.12*sin(ringTime*4.2));');
  };
  paint.userData.clock=clock;
  return paint;
}
