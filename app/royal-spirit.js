// The solid mounted rider anchors a second cast. Only the apparition has these materials.
import * as T from '../vendor/three.module.js';
import {makeRider} from './cast.js';

const smooth=T.MathUtils.smoothstep,clamp=T.MathUtils.clamp;
const colorOutput=`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;
const vaporNoise=`
  float grain(vec2 p){
    vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    vec3 k=vec3(37.3,91.7,4375.19);
    return mix(mix(fract(sin(dot(i,k.xy))*k.z),fract(sin(dot(i+vec2(1,0),k.xy))*k.z),f.x),
               mix(fract(sin(dot(i+vec2(0,1),k.xy))*k.z),fract(sin(dot(i+1.,k.xy))*k.z),f.x),f.y);
  }
  float cloud(vec2 p){return .56*grain(p)+.29*grain(p*2.03+7.)+.15*grain(p*4.13-9.);}
`;

function spiritSkin(uniforms,gold){
  return new T.ShaderMaterial({
    uniforms:{...uniforms,gold:{value:gold?1:0}},vertexColors:true,transparent:true,depthWrite:false,
    vertexShader:`
      uniform mat4 shapeFromWorld,worldFromShape;
      uniform float clock;
      varying vec3 ink,local,eye,norm;
      #include <morphtarget_pars_vertex>
      void main(){
        #include <begin_vertex>
        #include <morphtarget_vertex>
        local=(shapeFromWorld*modelMatrix*vec4(transformed,1.)).xyz;
        float solid=smoothstep(.05,.82,local.y);
        local.xz=mix(.17*local.xz+vec2(.07*sin(5.*local.y-clock*.7),.05*cos(6.*local.y-clock*.5)),local.xz,solid);
        vec4 mv=viewMatrix*worldFromShape*vec4(local,1.);
        eye=-mv.xyz;norm=normalMatrix*normal;ink=color.rgb;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      uniform float clock,presence,gold,casting;
      varying vec3 ink,local,eye,norm;
      ${vaporNoise}
      void main(){
        float height=smoothstep(.06,.81,local.y);
        float vapor=cloud(local.xz*4.+vec2(local.y*3.,local.y*4.-clock*.44));
        float rim=pow(1.-abs(dot(normalize(eye),normalize(norm))),1.8);
        float shade=.50+.50*max(0.,dot(normalize(norm),normalize(vec3(-.45,.75,.42))));
        float value=dot(ink,vec3(.22,.67,.11));
        vec3 body=ink*(.65+.82*shade)+vec3(.028,.13,.135)*(.5+shade+vapor);
        body+=vec3(.18,.48,.40)*rim*(.5+vapor);
        vec3 metal=ink*.94+vec3(.79,.46,.12)*(.29+.43*shade+rim);
        float opacity=mix(.26+.21*value+.19*rim+.16*vapor,.86,gold);
        opacity*=height*mix(.2,1.,smoothstep(.13,.64,vapor+height*.27))*presence;
        if(opacity<.012)discard;
        gl_FragColor=vec4(mix(body,metal,gold)+vec3(.012,.052,.042)*casting,opacity);
        ${colorOutput}
      }`
  });
}

// A continuous train of soft eddies gathers behind the shoulders and thins above the crest.
function risingMist(uniforms){
  const positions=[],seeds=[],indices=[];
  for(let i=0;i<26;i++){
    const j=4*i;
    positions.push(-1,-1,0,1,-1,0,-1,1,0,1,1,0);
    seeds.push(i,i,i,i);indices.push(j,j+1,j+2,j+2,j+1,j+3);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('seed',new T.Float32BufferAttribute(seeds,1));geometry.setIndex(indices);
  const material=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      attribute float seed;
      uniform float clock,casting;
      varying vec2 uvMist;varying float age,phase;
      void main(){
        phase=seed*2.39996;
        age=fract(seed/26.+clock*(.105+.015*sin(phase)));
        float twist=phase+age*3.7+.29*sin(clock*.4+phase);
        float spread=.16+1.18*sin(age*2.90);
        vec3 center=vec3(-.45*age+spread*cos(twist),-.35+age*(5.55+.35*casting),-1.10*age+spread*.66*sin(twist));
        vec4 mv=modelViewMatrix*vec4(center,1.);
        float size=(.20+.76*sin(age*3.14159))*(.83+.16*sin(phase));
        mv.xy+=position.xy*vec2(size,size*1.48)*length(modelMatrix[0].xyz);
        gl_Position=projectionMatrix*mv;uvMist=position.xy;
      }`,
    fragmentShader:`
      varying vec2 uvMist;varying float age,phase;
      uniform float clock,presence,casting;
      ${vaporNoise}
      void main(){
        vec2 p=uvMist;
        float billow=cloud(p*2.5+vec2(phase,p.y-clock*.21));
        float edge=1.-dot(p,p)+1.65*(billow-.53);
        float curl=smoothstep(-.08,.28,edge)*(1.-smoothstep(.28,.89,edge));
        float density=smoothstep(.04,.74,edge)*(.24+.76*billow)+curl*.42;
        float fade=smoothstep(0.,.10,age)*(1.-smoothstep(.63,1.,age));
        float alpha=density*fade*(.29+.05*casting)*presence;
        if(alpha<.006)discard;
        gl_FragColor=vec4(mix(vec3(.11,.33,.34),vec3(.51,.74,.61),billow+curl*.22),alpha);
        ${colorOutput}
      }`
  });
  const mesh=new T.Mesh(geometry,material);mesh.name='Rising old-water vapor';mesh.frustumCulled=false;return mesh;
}

// Two-link solve in the shoulder parent's coordinates. The wrist presents the open palm.
function castingArm(figure){
  const arm=figure.getObjectByName('Shoulder -1'),elbow=figure.getObjectByName('Elbow -1');
  const wrist=figure.getObjectByName('Wrist -1'),hand=figure.getObjectByName('Open pulse hand');
  const grip=figure.getObjectByName('Hand -1');
  const upper=elbow.position.clone(),lower=wrist.position.clone(),a=upper.length(),b=lower.length();
  upper.normalize();lower.normalize();
  const along=new T.Vector3(),bend=new T.Vector3(),fore=new T.Vector3(),q=new T.Quaternion();
  const forward=new T.Vector3(0,0,1),parentRotation=new T.Quaternion();
  const palm=new T.Group();palm.name='Royal spirit casting palm';palm.position.set(0,.045,.01);wrist.add(palm);
  function pose(weight,target){
    hand.visible=weight>.12;grip.visible=!hand.visible;
    if(!weight)return;
    if(target)arm.parent.worldToLocal(along.copy(target)).sub(arm.position);
    else along.set(-.30,.12,1);
    if(along.lengthSq()<1e-8)along.set(0,0,1);
    along.normalize();
    const length=(a+b)*(.76+.20*weight);
    const projection=clamp((a*a-b*b+length*length)/(2*length),-a,a);
    bend.set(-.7,-1,-.15).addScaledVector(along,-bend.dot(along));
    if(bend.lengthSq()<1e-6)bend.set(0,0,1).addScaledVector(along,-along.z);
    bend.normalize().multiplyScalar(Math.sqrt(Math.max(0,a*a-projection*projection))).addScaledVector(along,projection);
    fore.copy(along).multiplyScalar(length).sub(bend);
    q.setFromUnitVectors(upper,bend.normalize());arm.quaternion.slerp(q,weight);
    fore.applyQuaternion(q.copy(arm.quaternion).invert()).normalize();
    elbow.quaternion.slerp(q.setFromUnitVectors(lower,fore),weight);
    // The authored raised hand presents its palm toward local +Z with fingers up.
    q.setFromUnitVectors(forward,along);
    wrist.quaternion.slerp(q.premultiply(parentRotation.copy(arm.quaternion).multiply(elbow.quaternion).invert()),weight);
  }
  return {palm,pose};
}

export function createRoyalSpirit(mount){
  const physical=mount?.name==='king-carlos'?mount:mount?.getObjectByName('king-carlos');
  if(!physical?.parent||!physical.getObjectByName('Forehead chaguala'))throw new Error('Royal spirit requires the mounted King Carlos cast');
  const group=new T.Group();group.name='Old-water royal apparition';physical.parent.add(group);
  const figure=makeRider('king-carlos',{riding:true});figure.name='King Carlos · spirit';
  figure.position.set(-.42,.32,-1.02);figure.scale.setScalar(2.95);group.add(figure);
  const uniforms={clock:{value:0},presence:{value:1},casting:{value:0},
    shapeFromWorld:{value:new T.Matrix4()},worldFromShape:{value:figure.matrixWorld}};
  const body=spiritSkin(uniforms,false),gold=spiritSkin(uniforms,true);
  figure.traverse(o=>{
    if(o.isMesh){o.material=o.name==='Forehead chaguala'?gold:body;o.castShadow=false;}
  });
  const openHandGeometry=figure.getObjectByName('Open pulse hand').geometry;
  const mist=risingMist(uniforms);group.add(mist);
  const neck=figure.getObjectByName('Neck'),arm=castingArm(figure);
  const direction=new T.Vector3(),palmOffset=new T.Vector3(),groupOrigin=new T.Vector3();
  const pulseGeometry=new T.PlaneGeometry(2,2);
  const pulseMaterial=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{power:{value:0},clock:uniforms.clock},
    vertexShader:`varying vec2 p;
      void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 p;uniform float power,clock;
      void main(){
        float angle=atan(p.y,p.x);
        float r=length(p)+.022*sin(5.*angle-clock*2.)+.014*cos(3.*angle+clock);
        float edge=(r-.76)*15.;float rim=exp(-edge*edge);
        float inner=(r-.57)*22.;float echo=exp(-inner*inner);
        float arc=.66+.29*sin(2.*angle+clock);
        float intensity=arc*(rim+.45*echo)+.2*exp(-r*r*8.);
        gl_FragColor=vec4(.48+.42*rim,.95,.79,intensity*power);
        ${colorOutput}
      }`
  });
  const pulse=new T.Mesh(pulseGeometry,pulseMaterial);pulse.name='Royal palm pressure front';arm.palm.add(pulse);
  const pulseLight=new T.PointLight(0x94f6d9,0,5,2);arm.palm.add(pulseLight);
  function update(seconds,{mode='idle',age=seconds,regard=0,target,presence=1,contact=0,portMetres=0}={}){
    group.position.copy(physical.position);group.quaternion.copy(physical.quaternion);group.scale.copy(physical.scale);
    if(portMetres){
      physical.getWorldPosition(groupOrigin);
      direction.set(1,0,0).transformDirection(physical.matrixWorld);
      groupOrigin.addScaledVector(direction,portMetres);
      group.position.copy(group.parent.worldToLocal(groupOrigin));
    }
    group.visible=presence>0;
    uniforms.clock.value=seconds;uniforms.presence.value=clamp(presence,0,1);
    const rescue=mode==='extraction',casting=rescue||mode==='super';
    const reach=casting?smooth(age,0,rescue?.55:.16)*(rescue?1:1-smooth(age,.60,1.10)):0;
    uniforms.casting.value=reach;
    figure.position.y=.32+.055*Math.sin(seconds*.82);
    figure.userData.animate(seconds,0,0);
    figure.updateWorldMatrix(true,false);
    if(target){
      figure.worldToLocal(direction.copy(target));
      regard+=clamp(Math.atan2(direction.x,direction.z),-.85,.85)*.62;
    }
    neck.rotation.y+=clamp(regard,-.72,.72)+.17*Math.sin(seconds*.47);
    neck.rotation.x+=.045*Math.cos(seconds*.39)-.06*reach;
    arm.pose(reach,target);
    const phase=rescue?(age*.84)%1:clamp((age-.13)/.78,0,1);
    const power=reach*Math.sin(Math.PI*phase)**2*uniforms.presence.value;
    pulse.visible=power>.008;pulseMaterial.uniforms.power.value=.82*power;
    pulse.scale.setScalar(.06+.29*phase);pulse.position.z=.04+.29*phase;
    pulseLight.intensity=2.8*power;pulseLight.visible=pulse.visible;
    if(rescue && target && contact>0){
      // Travel once from this frame's mounted pose, even while the recipient moves.
      arm.palm.getWorldPosition(palmOffset);
      palmOffset.subVectors(target,palmOffset).multiplyScalar(clamp(contact,0,1));
      group.getWorldPosition(groupOrigin).add(palmOffset);
      group.position.copy(group.parent.worldToLocal(groupOrigin));
    }
    figure.updateWorldMatrix(true,true);
    uniforms.shapeFromWorld.value.copy(figure.matrixWorld).invert();
  }
  update(0);
  return {group,figure,palm:arm.palm,update,getPalmWorldPosition:out=>arm.palm.getWorldPosition(out),
    dispose(){group.removeFromParent();body.dispose();gold.dispose();mist.geometry.dispose();mist.material.dispose();
      openHandGeometry.dispose();pulseGeometry.dispose();pulseMaterial.dispose();pulseLight.dispose();}};
}
