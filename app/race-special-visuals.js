import * as T from '../vendor/three.module.js';
import {createRoyalSpirit} from './royal-spirit.js';
import {createRootCurrent} from './root-current.js';
import {oldWaterPresence,tideWidth} from './old-water-race.js';

function football() {
  const geo=new T.IcosahedronGeometry(.225,2),p=geo.attributes.position;
  const colors=[],panel=new T.Color(),centre=new T.Vector3(),v=new T.Vector3();
  const corners=new T.IcosahedronGeometry(1,0),points=corners.attributes.position;
  for(let i=0;i<p.count;i+=3) {
    centre.set(0,0,0);
    for(let j=0;j<3;j++)centre.add(v.fromBufferAttribute(p,i+j));
    centre.normalize();
    let dot=-1;
    for(let j=0;j<points.count;j++)dot=Math.max(dot,centre.dot(v.fromBufferAttribute(points,j)));
    panel.setHex(dot>.936?0x20242b:0xf5f1dd);
    for(let j=0;j<3;j++)colors.push(panel.r,panel.g,panel.b);
  }
  corners.dispose();geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return geo;
}

export function raceSpecialVisuals(root,initial,course) {
  // The normal cast shares a scene with these effects. Allocate the geometry
  // only for a rider or final which can actually use it.
  if(!initial || !(initial.cleanDuel || ['coach-beard','king-carlos','lokolou'].includes(initial.id)))return null;
  const group=new T.Group();group.name='Rider and tide effects';root.add(group);
  const assets=[],own=o=>(assets.push(o),o),dummy=new T.Object3D();
  const paint=(color,opacity=1)=>own(new T.MeshBasicMaterial({color,transparent:opacity<1,opacity,depthWrite:false,side:T.DoubleSide}));
  function mesh(name,geo,mat){
    const m=new T.Mesh(geo,mat);m.name=name;m.visible=false;group.add(m);return m;
  }
  let roots,shoal,positions,ballShape,ballPaint,pulse,rescue,whistle;
  const ballMeshes=[];
  const current=initial.cleanDuel?createRootCurrent(group,course):null;
  if(initial.id==='coach-beard'){
    ballShape=own(football());ballPaint=own(new T.MeshStandardMaterial({vertexColors:true,roughness:.86}));
    whistle=new T.Group();whistle.name='Whistle foul signal';group.add(whistle);
    const mat=paint(0xffe48e);
    for(let j=0;j<3;j++){
      const ray=new T.Mesh(own(new T.CylinderGeometry(.024,.038,.38,5)),mat);
      ray.rotation.z=(j-1)*.68;ray.position.set((j-1)*.26,.03-Math.abs(j-1)*.09,0);whistle.add(ray);
    }
  }
  if(initial.id==='king-carlos' || initial.cleanDuel){
    const ripple=own(new T.RingGeometry(.94,1,80));
    pulse=mesh('Palm-out water pulse',ripple,paint(0xb9efdd,.72));
    rescue=mesh('Water lifting the hull from roots',ripple,paint(0xe5dbac,.72));
    pulse.rotation.x=rescue.rotation.x=-Math.PI/2;
  }
  if(initial.tide) {
    let count=0;
    const indices=[];
    for(const z of initial.tide.zones)for(const side of ['left','right']){
      let previous=null;
      for(const p of z.points){
        if(p[side]==null){previous=null;continue;}
        const k=2*count++;
        if(previous!==null)indices.push(previous,previous+1,k,k,previous+1,k+1);
        previous=k;
      }
    }
    roots=new T.InstancedMesh(own(new T.ConeGeometry(.13,1,5)),own(new T.MeshStandardMaterial({color:0x594735,roughness:1})),count);
    roots.name='Exposed root tips at the tide edge';roots.frustumCulled=false;group.add(roots);
    const ribbon=own(new T.BufferGeometry());
    positions=new T.Float32BufferAttribute(new Float32Array(count*6),3);
    ribbon.setAttribute('position',positions);
    ribbon.setIndex(indices);
    shoal=mesh('Receding tide over the root shelf',ribbon,paint(0x877951,.43));
    shoal.visible=true;shoal.frustumCulled=false;
  }
  function tideEdges(tide,time) {
    let i=0;
    for(const z of tide.zones)for(const side of [-1,1])for(const p of z.points){
      const bank=side<0?p.left:p.right;
      if(bank==null)continue;
      const w=tideWidth(tide,z,p,side,time),width=bank-w;
      const x=p.x+side*w*p.nx,s=p.s+side*w*p.ns;
      positions.setXYZ(i*2,x,.18,-s);
      positions.setXYZ(i*2+1,p.x+side*bank*p.nx,.16,-p.s-side*bank*p.ns);
      const h=Math.min(.78,width*.16)*(.7+.3*Math.sin(i*3.1)**2);
      dummy.position.set(x,.08+h*.35,-s);dummy.rotation.set(.12*Math.sin(i),0,side*.28);
      dummy.scale.set(Math.min(1,width),h,Math.min(1,width));dummy.updateMatrix();roots.setMatrixAt(i++,dummy.matrix);
    }
    positions.needsUpdate=true;roots.instanceMatrix.needsUpdate=true;
  }
  const rests=new Map();
  function restore(){for(const [joint,rotation] of rests)joint.rotation.copy(rotation);rests.clear();}
  function palm(actor,amount) {
    const arm=actor.rider.getObjectByName('Shoulder -1'),fore=actor.rider.getObjectByName('Elbow -1');
    if(arm && fore){rests.set(arm,arm.rotation.clone());rests.set(fore,fore.rotation.clone());arm.rotation.x-=amount*1.1;arm.rotation.z-=amount*.34;fore.rotation.x+=amount*.30;}
  }
  let castingRider,castingJoints;
  const palmPosition=new T.Vector3(),target=new T.Vector3();
  const manifestation={mode:'idle',age:0,target:null,contact:0};
  let spirit,mount,recipient,shoulder;
  function releaseMount(rider){
    if(!spirit || rider!==mount)return;
    spirit.dispose();spirit=null;mount=null;
  }
  function manifest(st,king,actor,rr,patient,time,royalChase){
    if(mount!==actor.rider){
      releaseMount(mount);
      mount=actor.rider;
      spirit=createRoyalSpirit(mount);
    }
    const extraction=rr?.rootRescue,superPulse=st.waterPulse;
    manifestation.mode=extraction?'extraction':superPulse?'super':'idle';
    manifestation.age=time-(extraction?.started??superPulse?.started??0);
    manifestation.presence=oldWaterPresence(course,king,time);
    if(rr)manifestation.presence=Math.min(manifestation.presence,oldWaterPresence(course,rr,time));
    manifestation.target=null;
    manifestation.contact=0;
    if(extraction){
      if(recipient!==patient.rider){
        recipient=patient.rider;shoulder=recipient.getObjectByName('Shoulder 1');
      }
      shoulder.getWorldPosition(target);
      const age=manifestation.age;
      manifestation.contact=T.MathUtils.smoothstep(age,0,.65)*(1-T.MathUtils.smoothstep(age,extraction.duration-.55,extraction.duration));
      manifestation.target=target;
    }else if(superPulse){
      target.set(king.x+Math.sin(king.heading)*6,king.y+1.2,-king.s-Math.cos(king.heading)*6);
      manifestation.target=target;
    }
    manifestation.portMetres=royalChase?3.05*(1-manifestation.contact):0;
    spirit.update(st.waveTime??time,manifestation);
  }
  function faceRescue(actor,king,rider,time,lowEffects) {
    if(castingRider!==actor.rider){
      castingRider=actor.rider;
      castingJoints=['Neck','Shoulder -1','Wrist -1'].map(name=>castingRider.getObjectByName(name));
    }
    const event=rider.rootRescue,age=time-event.started;
    const weight=T.MathUtils.smoothstep(age,0,.32)*(1-T.MathUtils.smoothstep(age,event.duration-.4,event.duration))*(lowEffects ? .55 : 1);
    const dx=rider.x-king.x,ds=rider.s-king.s,sn=Math.sin(king.heading),cs=Math.cos(king.heading);
    // +Z is forward in the cast rig. Keep the steering hand on its grip.
    const yaw=T.MathUtils.clamp(Math.atan2(ds*sn-dx*cs,dx*sn+ds*cs),-.85,.85)*weight;
    const [neck,shoulder,wrist]=castingJoints;
    for(const joint of castingJoints)if(joint)rests.set(joint,joint.rotation.clone());
    if(neck)neck.rotation.y+=yaw;
    if(shoulder){shoulder.rotation.y+=yaw*.75;shoulder.rotation.z-=.32*weight;}
    if(wrist)wrist.rotation.y+=yaw*.26;
  }
  function update(st,lead,other,lowEffects,royalChase=false) {
    const time=st.raceTime??st.time;
    if(st.tide)tideEdges(st.tide,time);
    if(whistle){
      const balls=st.balls??[];
      while(ballMeshes.length<balls.length)ballMeshes.push(mesh('Coach soccer ball in flight',ballShape,ballPaint));
      ballMeshes.forEach((m,i)=>{m.visible=i<balls.length;if(m.visible){const b=balls[i];
        m.position.set(b.x,b.y,-b.s);m.rotation.set(time*9,2*time,0);}});
      const age=time-st.whistleAt;whistle.visible=age>=0 && age<.95;
      if(whistle.visible){whistle.position.set(st.x,st.y+2.55,-st.s);whistle.rotation.y=-st.heading;whistle.scale.setScalar(.75+.25*Math.sin(age*15)**2);palm(lead,.45);}
    }
    if(pulse){
      const p=st.waterPulse,rr=st.rootRescue?st:st.rival?.rootRescue?st.rival:null;
      // Waterless cast studies still have a marker for the motor radius.
      // On a race course the displaced wet surface carries the entire pulse.
      pulse.visible=!!p && !root.parent?.userData.raceWakeSurface?.uniforms?.royalPulse;
      if(pulse.visible){pulse.position.set(p.x,.31,-p.s);pulse.scale.setScalar(Math.max(.18,p.radius));
        pulse.material.opacity=.75*(1-p.radius/29);}
      if(current){
        const playerCasts=st.id==='king-carlos',king=playerCasts?st:st.rival;
        const casting=king?.id==='king-carlos' && rr && rr.id!=='king-carlos';
        if(casting)faceRescue(playerCasts?lead:other,king,rr,time,lowEffects);
        const actor=playerCasts?lead:other;
        manifest(st,king,actor,rr,rr===st?lead:other,time,royalChase);
        const palm=spirit.getPalmWorldPosition(palmPosition);
        current.update(king,rr,time,lowEffects,palm);
      }
      rescue.visible=!!rr && (!current || rr.id==='king-carlos');
      if(rescue.visible){const age=time-rr.rootRescue.started;rescue.position.set(rr.x,rr.y+.18,-rr.s);
        rescue.scale.setScalar(1.0+1.85*(1-age%1));}
    }
    if(st.id==='lokolou' && st.tauntTime>0)palm(lead,.58+.32*Math.sin(st.tauntTime*12));
  }
  return {update,restore,releaseMount,get royalSpirit(){return spirit;},dispose(){releaseMount(mount);current?.dispose();group.removeFromParent();for(const a of assets)a.dispose();}};
}
