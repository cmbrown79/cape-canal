import * as T from '../vendor/three.module.js';
import {swellGLSL} from './waves.js';
import {wakeSurfaceGLSL} from './wake-surface.js';

// A coloured current on the water, with the pointed end facing up-course.
// Keep the whole grid inside the surveyed 4.4 × 10 m footprint. The same
// wave clock and wake texture that lift the water also lift its markings.
export function slipstreamVisuals(root,marks,swell) {
  if(!marks?.length)return null;
  const wake=root.parent.userData.raceWakeSurface?.uniforms;
  const geometry=new T.PlaneGeometry(4.4,10,6,12).rotateX(-Math.PI/2);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{...wake,clock:{value:0},flow:{value:0}},
    vertexShader:`
      ${swell?swellGLSL:''}
      ${wake?wakeSurfaceGLSL:''}
      uniform float clock;
      varying vec2 lane;
      varying float fade;
      void main(){
        vec4 p=modelMatrix*instanceMatrix*vec4(position,1.);
        ${swell?'p.y+=sampleSwell(p.xz,clock).x;':''}
        ${wake?'p.y+=raceDisturbance(p.xz).x;':''}
        vec4 eye=viewMatrix*p;
        lane=vec2(uv.x*2.-1.,uv.y);
        fade=1.-smoothstep(100.,145.,-eye.z);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      uniform float flow;
      varying vec2 lane;
      varying float fade;
      void main(){
        float edge=abs(lane.x);
        float sweep=lane.y+.205*edge;
        float aa=clamp(.54*fwidth(sweep),.002,.095);
        // Three separate crests with a dark trough underneath each one.
        // Use distances instead of fract so the nose and tail end cleanly.
        float d=min(abs(sweep-.325),min(abs(sweep-.59),abs(sweep-.855)));
        float trim=1.-smoothstep(.76,.84,edge);
        float crest=trim*(1.-smoothstep(.069-aa,.069+aa,d));
        float trough=trim*(1.-smoothstep(.104-aa,.104+aa,d));
        float travel=.5+.5*cos(6.283*(sweep-flow));
        vec3 dye=mix(vec3(.01,.82,.94),vec3(.70,1.,.12),smoothstep(.31,.84,sweep));
        vec3 foam=mix(dye,vec3(.97,1.,.87),.72*travel);
        // Broken flanks move with the light along the arrows. Leave the
        // reflections visible through the thin wash between the crests.
        float ripple=sin(lane.y*27.-flow*16.+edge*9.);
        float rim=1.-smoothstep(.018,.064,abs(edge-.905+.011*ripple));
        float ends=smoothstep(.02,.18,lane.y)*(1.-smoothstep(.81,.98,lane.y));
        float rail=rim*ends*(.53+.35*ripple);
        float wash=ends*(1.-smoothstep(.8,.99,edge));
        vec3 ink=mix(vec3(.005,.026,.078),foam,max(crest,rail));
        gl_FragColor=vec4(ink,fade*max(max(.31*wash,rail),.89*trough+.1*crest));
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.InstancedMesh(geometry,material,marks.length);
  mesh.name='Boost slipstreams';
  mesh.renderOrder=1;
  mesh.frustumCulled=false;
  root.add(mesh);
  const poses=marks.map(p=>new T.Matrix4().makeRotationY(-p.heading).setPosition(p.x,.060,-p.s));
  // Repack only after moving a few metres. The extra margin covers the
  // chase boom and the ends of marks fading out in the distance.
  let lastX=Infinity,lastS=Infinity;
  function update(state,reduced){
    const clock=state.time;
    material.uniforms.clock.value=clock;
    material.uniforms.flow.value=reduced?0:clock*1.45;
    if((state.x-lastX)**2+(state.s-lastS)**2<100)return;
    lastX=state.x;lastS=state.s;
    let count=0;
    for(let i=0;i<marks.length;i++){
      const p=marks[i];
      if((p.x-lastX)**2+(p.s-lastS)**2<180*180)mesh.setMatrixAt(count++,poses[i]);
    }
    mesh.count=count;
    mesh.visible=count>0;
    if(count)mesh.instanceMatrix.needsUpdate=true;
  }
  return {mesh,update,dispose(){mesh.removeFromParent();mesh.dispose();geometry.dispose();material.dispose();}};
}
