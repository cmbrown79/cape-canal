import {opponentName} from './eureka-encounters.js';
import * as T from '../vendor/three.module.js';
import {atlasGuide} from './atlas-instruments.js';
import {municipalGates, gatePins, markBoxes} from './atlas-marks.js';
import {swellGLSL} from './waves.js';
import {wakeSurfaceGLSL} from './wake-surface.js';
import {angleDifference} from './loop.js';

// Follow the water displacement, including the wake of the other ski.
// Only the inside cut has a warmer glint. No geometry floats over the road.
function waterStrip(scene,points,halfWidth,clock,approach,gold=false) {
  const positions=[], uv=[], indices=[];
  let distance=0;
  for(let i=0;i<points.length;i++) {
    const [x,s]=points[i],a=points[Math.max(0,i-1)],b=points[Math.min(i+1,points.length-1)];
    const dx=b[0]-a[0],ds=b[1]-a[1],length=Math.hypot(dx,ds);
    if(i)distance+=Math.hypot(x-points[i-1][0],s-points[i-1][1]);
    for(const side of [-1,1]){
      positions.push(x+side*halfWidth*ds/length,.065,-s+side*halfWidth*dx/length);
      uv.push(side,gold?distance:i);
    }
    const j=i*2;
    if(i)indices.push(j-2,j-1,j,j-1,j+1,j);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  const material=new T.ShaderMaterial({
    uniforms:{clock,approach,...scene.userData.raceWakeSurface.uniforms},
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`uniform float clock; varying vec2 mark;
      ${swellGLSL} ${wakeSurfaceGLSL}
      void main(){vec3 p=position;mark=uv;
      p.y+=sampleSwell(p.xz,clock).x+raceDisturbance(p.xz).x;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader:`uniform float clock,approach; varying vec2 mark;
      void main(){
        float t=mark.y-clock*5.6;
        float u=mark.x+.08*sin(t*1.9)+.04*sin(mark.y*4.1-clock*2.);
        float seam=1.-smoothstep(.08,.82,abs(u));
        float skim=.5+.5*cos((t+abs(u)*1.7)*1.18);
        float grain=.5+.5*sin(38.*u+3.*sin(6.*t+u))*sin(17.*t+5.*sin(11.*u+t));
        float flash=pow(skim,5.)*smoothstep(.28,.85,grain);
        float range=1./max(.0001,gl_FragCoord.w);
        float fade=smoothstep(2.,7.,range)*(1.-smoothstep(112.,170.,range));
        float shine=seam*(.16+.15*skim+.38*flash+.23*approach);
        vec3 tint=${gold?'vec3(1.,.69,.27)':'vec3(.62,.82,.79)'};
        gl_FragColor=vec4(mix(tint,vec3(1.),flash*.68),fade*shine);
        #include <colorspace_fragment>
      }`
  });
  const strip=new T.Mesh(geometry,material);
  strip.name=gold?'Montezuma inside wager':'Eureka current';
  strip.renderOrder=2;scene.add(strip);
}

// Put the painted lane on the open side of each fixture. The plateau leaves
// room for the full ribbon and hull before easing back to the next turn.
export function ribbonPoint(course,m){
  const {mainAt}=atlasGuide(course),p=mainAt(m);
  const beat=course.demoEncounters.find(b=>m>=b.m-42 && m<=b.m+22);
  if(!beat)return p;
  const distance=m-beat.m;
  const weight=T.MathUtils.smoothstep(distance,-42,-9)*(1-T.MathUtils.smoothstep(distance,7,22));
  const a=mainAt(m-.4),b=mainAt(m+.4),yaw=Math.atan2(b[0]-a[0],b[1]-a[1]);
  const offset=(beat.line-beat.side*1.3)*weight;
  return [p[0]+Math.cos(yaw)*offset,p[1]-Math.sin(yaw)*offset];
}

// Give the moonlit riders a cool rim on the facets that turn away from the
// eye. Reuse the cast's vertex colours for fabric, skin and gold hat trim.
export function moonlitRiders(){
  const materials=new Map();
  return group=>{
    const rider=group.children.find(child=>child.userData.animate && child.getObjectByName('Waist'));
    rider?.traverse(part=>{
      const material=part.material;
      if(!material?.isMeshStandardMaterial || !material.vertexColors || material.onBeforeCompile!==T.Material.prototype.onBeforeCompile)return;
      if(!materials.has(material)){
        const fill=material.clone();
        fill.onBeforeCompile=shader=>{
          shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',
            `#include <lights_fragment_end>
            float moonRim=pow(1.-abs(dot(normal,normalize(vViewPosition))),1.7);
            reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.29,.40,.56)
              +moonRim*(diffuseColor.rgb*vec3(.34,.46,.64)+vec3(.020,.031,.046));`);
        };
        materials.set(material,fill);
      }
      part.material=materials.get(material);
    });
  };
}

export function placeEurekaGuidance(scene, course) {
  const clock={value:0},approach={value:0};
  const seam=Array.from({length:Math.ceil(course.atlas.distanceM)+1},(_,m)=>ribbonPoint(course,m));
  waterStrip(scene,seam,1.95,clock,approach);
  waterStrip(scene,course.atlas.insideLine.line,1.1,clock,approach,true);
  const pieces=[],transform=new T.Object3D();
  function box(x,y,s,w,h,d,yaw,color,tilt=0) {
    transform.position.set(x,y,-s);transform.rotation.set(0,-yaw,0);
    transform.rotateZ(tilt);transform.scale.set(w,h,d);transform.updateMatrix();
    pieces.push([transform.matrix.clone(),new T.Color(color)]);
  }
  // Reuse the actual collider dimensions for the timing poles and the flag.
  for(const gate of municipalGates(course)) {
    for(const pin of gatePins(course,gate)){
      const tint=pin.side<0?0xf38c66:0x77f2cb;
      const h=pin.yaw;
      for(const [y,w,height,d,forward=0] of markBoxes(gate.finish))
        box(pin.x-Math.sin(h)*forward,y,pin.s-Math.cos(h)*forward,w,height,d,h,y<1.1?0x2e4c51:tint);
    }
    if(gate.finish){
      for(let col=0;col<24;col++)for(let row=0;row<2;row++){
        const width=gate.width/24,side=(col-11.5)*width;
        box(gate.x+gate.ns*side,5.4+row*.5,gate.s-gate.nx*side,width,.5,.12,
          Math.atan2(gate.nx,gate.ns),(col+row)%2?0x233941:0xf8f4d7);
      }
    }
  }
  const hardware=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),pieces.length);
  pieces.forEach(([matrix,color],i)=>{hardware.setMatrixAt(i,matrix);hardware.setColorAt(i,color);});
  hardware.name='Eureka timing flags';hardware.computeBoundingSphere();scene.add(hardware);
  return (time,m)=>{
    clock.value=time;
    const bend=course.atlas.turns.find(t=>m<t.m+31);
    approach.value=bend?1-T.MathUtils.smoothstep(Math.abs(bend.m-m),22,104):0;
  };
}

// Each call selects one instruction. A missed gate remains the target until
// the rider re-enters its mouth; reaching a projected station alone cannot clear it.
export function demoInstruction(course,state) {
  const station=state.atlasCursor.routeM, gate=state.loop.next;
  if(state.loop.missed || state.loop.returning){
    const dx=gate.x-state.x,ds=gate.s-state.s;
    return {icon:'↶',title:'Rejoin '+gate.name,detail:Math.round(Math.hypot(dx,ds))+' m'};
  }
  const turn=course.atlas.turns.find(t=>station<=t.m+27);
  if(turn?.unusedBranch && Math.abs(state.atlasCursor.lateralM)>14){
    const [mouth]=turn.unusedBranch;
    if(state.s<mouth[1]){
      const target=atlasGuide(course).mainAt(turn.m+38);
      return {icon:'↶',title:'Turn back to '+turn.name,detail:Math.round(Math.hypot(state.x-target[0],state.s-target[1]))+' m'};
    }
  }
  const deck=course.atlas.connectors.find(d=>d.stationM>=station-13);
  const distance=turn?.m-station, direction=turn?.direction;
  const label=direction==='right'?'Right':'Left';
  const toDeck=deck?.stationM-station;
  if(toDeck>=-13 && toDeck<=150 && !state.atlasCursor.clearedConnectors.includes(deck.id))
    return {icon:'↑',title:'Street jump',detail:toDeck<=30?'Hold gas':Math.round(toDeck)+' m'};
  if(turn && distance<=Math.max(145,state.speed*.44704*5.5)){
    // The illuminated lane moves across the approach before it enters the
    // mouth. Keep the clearance call until the stern has passed the real deck.
    const pier=turn===course.atlas.turns[0] && course.demoEncounters.find(b=>
      b.kind==='dock' && b.m<turn.m && station>=b.m-42 && station<=b.m+b.length/2+1.6);
    if(pier){
      const side=pier.line>pier.tip?'right':'left';
      return {icon:'↑',offset:side,title:'Hop or pass '+side,
        detail:'Then left · '+Math.round(distance)+'\u00a0m'};
    }
    // A rider can turn through the exit heading before crossing the
    // centre of the timing plane. Never keep calling for a tighter circle.
    const {mainAt}=atlasGuide(course);
    const a=mainAt(turn.m+39),b=mainAt(turn.m+43);
    const exit=Math.atan2(b[0]-a[0],b[1]-a[1]);
    const aligned=angleDifference(state.heading,exit)*(direction==='right'?-1:1)<.40;
    if(distance< -2 || (distance<22 && (aligned || state.demoDuel.released===turn.m))){
      if(state.demoDuel.turn===turn.m && state.demoDuel.released!==turn.m)return {icon:'↑',title:'Release carve',detail:'Slingshot out'};
      return {icon:'↑',title:'Straighten up',detail:turn.name+' exit'};
    }
    const now=distance<Math.max(12,state.speed*.44704*.46);
    if(turn.name==='Montezuma' && !now && distance<112)
      return {icon:'↰',title:'Left into '+turn.name,detail:Math.round(distance)+' m · Gold cuts inside'};
    return {icon:direction==='right'?'↱':'↰',title:now?'Carve '+direction:label+' into '+turn.name,detail:now?turn.name+' · '+Math.max(0,Math.round(distance))+' m':Math.round(distance)+' m'};
  }
  if(turn)return {icon:'↑',title:'Straight ahead',detail:label+' in '+Math.round(distance)+' m'};
  return {icon:'⚑',title:'Finish straight',detail:Math.max(0,Math.round(course.atlas.distanceM-station))+' m'};
}

// Project the next piece of safe water into the chase view. Retain a
// bearing at the edge when a narrow phone cannot see the next ribbon point.
export function lanePointer(course,node){
  const target=new T.Vector3();
  return (camera,state,active)=>{
    const hide=!active || !!state.loop.missed || !!state.loop.returning;
    if(node.hidden!==hide)node.hidden=hide;
    if(hide)return;
    const m=state.atlasCursor.routeM;
    const look=Math.min(course.atlas.distanceM,m+Math.min(22,13+state.speed*.105));
    // Keep aiming clear of the pier until the entire ski has passed it.
    const pier=course.demoEncounters.find(b=>b.kind==='dock' && m>=b.m-15 && m<=b.m+3);
    let [x,s]=ribbonPoint(course,look);
    if(pier){
      const {mainAt}=atlasGuide(course);
      const centre=mainAt(look),p=mainAt(pier.m),q=ribbonPoint(course,pier.m);
      x=centre[0]+q[0]-p[0];s=centre[1]+q[1]-p[1];
    }
    const error=angleDifference(Math.atan2(x-state.x,s-state.s),state.heading);
    // Never cue a correction back across the end of a projecting dock.
    const clearing=pier && Math.sign(error)===pier.side && Math.abs(error)<.45;
    const bearing=clearing || Math.abs(error)<.12?0:Math.sign(error)*Math.min(85,Math.max(20,Math.round(Math.abs(error)*85)));
    target.set(x,.07,-s).project(camera);
    const side=clearing?0:target.z>1?Math.sign(error):T.MathUtils.clamp(target.x,-.82,.82);
    const y=T.MathUtils.clamp(target.y,-.44,.5);
    const transform='translate3d('+((side+1)*50).toFixed(1)+'vw,'+((1-y)*50).toFixed(1)+'vh,0) translate(-50%,-50%) rotate('+bearing+'deg)';
    if(node.style.transform!==transform)node.style.transform=transform;
  };
}

export function eurekaDuelCamera(marker,course) {
  const pier=course.demoEncounters.find(z=>z.kind==='dock').m;
  const aim=new T.Vector3(),playerPin=new T.Vector3(),rivalPin=new T.Vector3();
  let shift=0, room=0, yawBias=0, side=1, previousTime=-1, nameSide='left';
  return (camera,st,dt,active,reduced)=>{
    const dx=st.rival.x-st.x,ds=st.rival.s-st.s;
    const sn=Math.sin(st.heading),cs=Math.cos(st.heading);
    const along=dx*sn+ds*cs,across=dx*cs-ds*sn;
    const between=active && !st.rival.finished && along<-.8 && along> -9 && Math.abs(across)<4.6;
    const ahead=active && !st.rival.finished && along>5 && along<24;
    if(!active || st.time<previousTime){shift=0;room=0;yawBias=0;nameSide='left';}
    previousTime=st.time;
    if(between && Math.abs(across)>.65)side=across>0?-1:1;
    const portrait=camera.aspect<1;
    const atPier=st.atlasCursor.routeM-pier;
    const lift=active && portrait && !reduced
      ? T.MathUtils.smoothstep(atPier,-46,-14)*(1-T.MathUtils.smoothstep(atPier,6,44)) : 0;
    const closePair=active && !st.rival.finished && along> -9 && along<5 && Math.abs(across)<6;
    let target=0;
    if(between && !reduced)target=side*(portrait?1.25:2.2)*(1-T.MathUtils.smoothstep(Math.abs(across),1.2,4.6));
    if(ahead && !reduced && Math.abs(across)<3.8){
      const strength=(1-T.MathUtils.smoothstep(Math.abs(across),2,3.8))*T.MathUtils.smoothstep(along,5,9)*(1-T.MathUtils.smoothstep(along,18,24));
      target=(across<0?-1:1)*(portrait?2.15:3.65)*strength;
    }
    // Lift the saddle above foreground posts during a close pursuit.
    if(ahead && !reduced)camera.position.y+=.92*T.MathUtils.smoothstep(along,5,10)*(1-T.MathUtils.smoothstep(along,17,24));
    // The rate limit also holds when the rival crosses the centerline.
    const step=(target-shift)*(-Math.expm1(-dt*5));
    shift+=T.MathUtils.clamp(step,-dt*4,dt*4);
    const targetRoom=portrait && between && !reduced?1.65*T.MathUtils.smoothstep(-along,.5,2.5):0;
    room+=(targetRoom-room)*(-Math.expm1(-dt*5));
    if(active && !reduced && (lift>0 || Math.abs(shift)>.01 || portrait && (closePair || room>.01 || Math.abs(yawBias)>.001))){
      const distance=Math.hypot(camera.position.x-st.x,camera.position.z+st.s)+6;
      camera.getWorldDirection(aim).multiplyScalar(distance).add(camera.position);
      // Look down beyond the projecting pier. Keep the clear water and
      // the approaching post in frame on either side of the player's hull.
      camera.position.y+=lift*2.65;
      camera.position.x+=cs*shift-sn*room;
      camera.position.z+=sn*shift+cs*room;
      if(portrait){
        // A hull between eye and bow takes up more of the narrow viewport.
        // Bisect the two screen bearings without changing eye level or pitch.
        const eye=camera.position,aimYaw=Math.atan2(aim.x-eye.x,eye.z-aim.z);
        const playerYaw=Math.atan2(st.x-eye.x,eye.z+st.s);
        const rivalYaw=Math.atan2(st.rival.x-eye.x,eye.z+st.rival.s);
        const pairYaw=playerYaw+.5*angleDifference(rivalYaw,playerYaw);
        const halfWidth=Math.atan(camera.aspect*Math.tan(T.MathUtils.degToRad(camera.fov/2)));
        const edge=Math.abs(angleDifference(rivalYaw,aimYaw))/halfWidth;
        const weight=T.MathUtils.smoothstep(edge,.52,.86);
        const targetYaw=closePair?T.MathUtils.clamp(angleDifference(pairYaw,aimYaw),-.5,.5)*weight:0;
        const increment=(targetYaw-yawBias)*(-Math.expm1(-dt*8));
        yawBias+=T.MathUtils.clamp(increment,-dt*1.35,dt*1.35);
        const horizontal=Math.hypot(aim.x-eye.x,aim.z-eye.z);
        aim.x=eye.x+Math.sin(aimYaw+yawBias)*horizontal;
        aim.z=eye.z-Math.cos(aimYaw+yawBias)*horizontal;
      }
      camera.lookAt(aim);
    }
    if(!active || st.rival.finished){if(!marker.hidden)marker.hidden=true;return;}
    camera.updateMatrixWorld();
    // Names belong to physical positions. Keep the marker on the opponent
    // even when the two silhouettes trade places at the pier.
    rivalPin.set(st.rival.x,st.rival.y+2.8,-st.rival.s).project(camera);
    playerPin.set(st.x,st.y+2.7,-st.s).project(camera);
    let clipped=rivalPin.z>1 || Math.abs(rivalPin.x)>.9 || rivalPin.y<-.55;
    let label=clipped?(across>0?st.demoDuel.name+' →':'← '+st.demoDuel.name):st.demoDuel.name;
    // Reuse the one position tag. When a close rival drops out of frame,
    // show the next visible boat to catch instead of pointing offscreen.
    const outside=along< -9 || along>30;
    let chase=false,tagged=st.rival;
    if((outside || clipped) && !marker.dataset.gesture && !st.inReach){
      let closest=86;
      for(const r of st.rivals){
        const gap=r.atlasCursor.raceM-st.atlasCursor.raceM;
        if(r.finished || gap<4 || gap>=closest)continue;
        aim.set(r.x,r.y+2.8,-r.s).project(camera);
        if(aim.z>1 || aim.z< -1 || Math.abs(aim.x)>.75 || Math.abs(aim.y)>.4)continue;
        closest=gap;
        rivalPin.copy(aim);
        clipped=false;chase=true;tagged=r;
        label=opponentName(r.id);
      }
    }
    if(outside && !chase){if(!marker.hidden)marker.hidden=true;return;}
    let x=clipped?(across>0?.74:-.74):T.MathUtils.clamp(rivalPin.x,-.74,.74);
    const clear=portrait?0:1-T.MathUtils.smoothstep(st.atlasCursor.routeM,16,44);
    // Above the first pickups, join the strike hint to its actual target.
    // Downrange, put the name to one side of the hull and point back to it.
    // Keep the same cue when the boat we are catching becomes the nearest
    // opponent. A dead zone prevents left/right flicker on a straight.
    const pursuit=chase || (!clipped && along>6 && !st.inReach && !marker.dataset.gesture);
    const offset=pursuit && !portrait && Math.abs(x)<.58;
    if(offset){
      // Project the rider's head separately from the clearance for the
      // lesson. A fixed screen gap would point into pickups on the horizon.
      rivalPin.set(tagged.x,tagged.y+2.18,-tagged.s).project(camera);
      x=rivalPin.x;
    }
    if(offset && Math.abs(x-playerPin.x)>.05)nameSide=x<playerPin.x?'left':'right';
    const pin=offset?nameSide:!clipped && clear>.8?'grid':'';
    const anchor=offset?rivalPin.y+.108:Math.max(rivalPin.y-.055+lift*.08,portrait && !ahead?-.46:playerPin.y+.012)+.14*clear+(pursuit?.08:0);
    const y=clipped?-.1:T.MathUtils.clamp(anchor,-.4,.43);
    if(marker.hidden)marker.hidden=false;
    if(marker.dataset.rider!=='rival')marker.dataset.rider='rival';
    if(marker.textContent!==label)marker.textContent=label;
    if(marker.dataset.pin!==pin)marker.dataset.pin=pin;
    const align=offset?(pin==='left'?'calc(-100% - 3vh + 4px)':'calc(3vh - 4px)'):'-50%';
    marker.style.transform='translate3d('+((1+x)*50).toFixed(1)+'vw,'+((1-y)*50).toFixed(1)+'vh,0) translate('+align+',-125%)';
  };
}
