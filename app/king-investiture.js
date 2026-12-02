import {lowerBody,assembleRecipient,observer,positionCourtCamera} from './accession-court.js';
// A performance of the designation recounted by Rogel. Carlos's game model
// plays the elder. The source identifies the recipient as the young Felipe.
import * as T from '../vendor/three.module.js';
import {Batch, v} from './cast-mesh.js';

function stringOfBeads(b,points,radius){
  b.line(points,.65,.7,'#655138');
  points.forEach(([x,y,z],i)=>{
    b.loft([[y-radius,.48*radius,.48*radius,z,x],[y-.3*radius,radius,radius,z,x],
      [y+.44*radius,.95*radius,.95*radius,z,x],[y+radius,.43*radius,.43*radius,z,x]],
      i%4===1?'#ab946e':'#d8caae',.45);
  });
}
function makeHeir(){
  const root=new T.Group(),head=new T.Group(),body=new Batch(),face=new Batch();
  root.name='Young recipient';head.name='Recipient head';
  const skin='#ad7c56',shade='#825939',light='#c79a71',hair='#362b21',hide='#aa845c';
  // Measured artist's stand-in for a child. The age comes from the account;
  // facial shape, wrap and stance are interpretive.
  const legs=lowerBody(skin,stringOfBeads);
  body.loft([[61,12.8,10.2],[72,13.9,10.75],[90,15.6,11.7],
    [100.4,16.2,9.95],[104,9.4,7.6],[111.4,5.8,5.85]],skin,.34);
  body.loft([[48.7,16.4,12.5],[55,16.6,12.5],[67.7,14.8,11.55],[71.4,13.7,10.85]],hide,.31);
  body.loft([[66.3,15.2,11.8],[70,14.55,11.65]],'#775d41',.31);
  for(const s of [-1,1]){
    const shoulder=[s*15.2,98.5,0],elbow=[s*18.6,80.3,1.15],wrist=[s*11.1,76,15.0];
    body.limb(shoulder,elbow,[[-.04,4.7,5.2],[.23,5.4,5.5],[1,3.9,4.2]],skin);
    body.limb(elbow,wrist,[[-.05,4,4.3],[.22,4.6,4.9],[1,3.2,3.2]],skin);
    body.limb(wrist,[s*6.25,75,17.4],[[0,2.9,3.0],[.45,3.2,3.2],[1,2.5,1.55]],skin);
    for(let i=0;i<3;i++)body.rod([s*7,73.9+i*1.4,17.5],[s*4.15,74.1+i*1.4,18.0],1.2,1.25,light);
  }
  head.position.set(0,1.067,.008);
  face.loft([[0,6.4,6.7,1.4],[3,9.75,9.9,1.5],[9,12.8,11.9,.8],[17,14.1,12.55],
    [24,14.25,12.5],[29.3,12.9,11.3,-.3],[33.0,8.9,8,-.5]],skin,.33);
  for(const s of [-1,1]){
    face.loft([[12,1.7,2.4,.2,s*14],[14.5,2.4,2.9,.5,s*14.25],[20,2.3,2.8,.3,s*14.2]],skin,.4);
    face.box(s*6.75,17.5,12.75,6.2,2.9,1.25,'#d4c1a4');
    face.box(s*6.7+.6,17.6,13.52,3,2.7,.43,hair);
    face.rod([s*3.75,20.6,12.65],[s*10,20.35,12.3],1.3,1.1,hair);
  }
  face.loft([[10.5,2,1.4,13],[12,2.9,2.1,13.3],[15.8,2,2.2,13.4],[18.7,1.5,1.6,12.5]],skin);
  face.rod([-4.55,7.5,12.5],[4.55,7.6,12.5],1.15,.85,shade);
  face.loft([[19,12,8.8,-4.4],[26.8,14.7,13.1,-.7],[32.2,13.1,11.9,-1.2],[35.8,8.6,8,-1.6]],hair,.35);
  for(const s of [-1,1]){
    const arc=Array.from({length:11},(_,i)=>{
      const a=.23+i*.239;return [s*14.45*Math.sin(a),24.9+1.7*Math.sin(a),-.7+13.25*Math.cos(a)];
    });
    stringOfBeads(face,arc,.93);
  }
  assembleRecipient(root,head,body.mesh('Recipient, torso and plain wrap'),legs);
  head.add(face.mesh('Recipient face and head strand'));
  const brow=new T.Group();brow.name='Recipient forehead';brow.position.set(0,.270,.140);brow.rotation.x=-.18;head.add(brow);
  return {root,head,brow};
}

// Two bones reach the plate in figure-local space. The wrist stays parallel
// to the plate while the elbow bends down and outside the chair's side rail.
function supportedArm(figure,side=-1,pole=v(-1,.22,.1)){
  const arm=figure.getObjectByName('Shoulder '+side),elbow=figure.getObjectByName('Elbow '+side),wrist=figure.getObjectByName('Wrist '+side);
  const upper=elbow.position.clone(),fore=wrist.position.clone(),a=upper.length(),b=fore.length();
  upper.normalize();fore.normalize();
  const goal=v(),axis=v(),bend=v(),turn=new T.Quaternion();
  return (position,orientation)=>{
    goal.copy(position);figure.localToWorld(goal);arm.parent.worldToLocal(goal).sub(arm.position);
    const d=T.MathUtils.clamp(goal.length(),Math.abs(a-b)+1e-5,a+b-1e-5);
    axis.copy(goal).normalize();goal.copy(axis).multiplyScalar(d);
    const along=(a*a+d*d-b*b)/(2*d);
    bend.copy(pole);bend.addScaledVector(axis,-bend.dot(axis)).normalize()
      .multiplyScalar(Math.sqrt(Math.max(0,a*a-along*along))).addScaledVector(axis,along);
    arm.quaternion.setFromUnitVectors(upper,bend.clone().normalize());
    goal.sub(bend).applyQuaternion(turn.copy(arm.quaternion).invert()).normalize();
    elbow.quaternion.setFromUnitVectors(fore,goal);
    wrist.parent.getWorldQuaternion(turn);wrist.quaternion.copy(turn).invert().multiply(orientation);
  };
}

export function stageHeirDesignation(figure){
  const neck=figure.getObjectByName('Neck');
  const plate=figure.getObjectByName('Forehead chaguala'),wrist=figure.getObjectByName('Wrist -1');
  const heir=makeHeir();heir.root.position.set(-.943,0,.56);heir.root.rotation.y=1.84;figure.add(heir.root,observer());
  figure.rotation.y=.33;
  const moving=new T.Group();moving.name='Inherited forehead ornament';figure.add(moving);
  // The single issued plate moves. It retains its mesh, pigment, finish and
  // original world dimensions; the centred pivot is used for the handover.
  figure.updateMatrixWorld(true);plate.geometry.computeBoundingBox();
  const center=plate.geometry.boundingBox.getCenter(v());
  const scale=plate.getWorldScale(v()).divide(figure.getWorldScale(v()));
  moving.add(plate);plate.scale.copy(scale);plate.rotation.set(0,0,0);
  plate.position.copy(center).multiply(scale).negate();

  const originalPalm=figure.getObjectByName('Hand -1');originalPalm.visible=false;
  const skin=figure.userData.paint.skin,hand=new Batch();
  hand.limb([0,0,0],[-5.0,-.6,2.1],[[0,3.25,3.45],[.45,3.9,3.6],[1,4,2.1]],skin[0]);
  // Index and thumb hold opposite faces of the rim at the three-o'clock edge.
  for(let i=0;i<4;i++){
    const y=2.55-i*1.55;
    hand.line([[-4.2,y,2.4],[-6.6-i*.09,y-.35,3.55],[-7.2+i*.22,y-.65,2.75]],1.65,1.6,skin[0]);
  }
  hand.line([[-2.25,-3.4,1.4],[-5.55,-4.5,.55],[-7.1,-3.1,1.05]],2.35,2.15,skin[1]);
  const fingers=hand.mesh('Hand placing the inherited plate');
  const handScale=originalPalm.children[0].scale.x;
  fingers.scale.setScalar(handScale);wrist.add(fingers);
  const reach=supportedArm(figure),q=new T.Quaternion(),target=v(),brow=v();
  const waist=figure.getObjectByName('Waist');
  const bracedWrist=figure.getObjectByName('Wrist 1'),bracedElbow=figure.getObjectByName('Elbow 1');
  figure.userData.animate(0);
  const restPoint=figure.worldToLocal(bracedWrist.getWorldPosition(v()));
  const restOrientation=bracedWrist.getWorldQuaternion(new T.Quaternion());
  const restPole=waist.worldToLocal(bracedElbow.getWorldPosition(v())).sub(figure.getObjectByName('Shoulder 1').position);
  const brace=supportedArm(figure,1,restPole);
  function pose(time){
    const put=T.MathUtils.smoothstep(time,.12,1.72),release=T.MathUtils.smoothstep(time,2.3,3.65);
    waist.rotation.set(.17,.03,.14);
    brace(restPoint,restOrientation);
    neck.rotation.set(.40,-.46,.04);
    heir.head.rotation.set(.09+.12*(1-release),-.47,-.055);
    heir.brow.getWorldPosition(brow);figure.worldToLocal(brow);
    heir.brow.getWorldQuaternion(q);
    moving.quaternion.copy(figure.getWorldQuaternion(new T.Quaternion()).invert()).multiply(q);
    moving.position.copy(brow).add(v(.018*(1-put),.275*(1-put),.026*(1-put)));
    target.copy(v(.122,.014,-.021)).multiplyScalar(handScale).applyQuaternion(moving.quaternion).add(moving.position);
    target.add(v(.015*release,.235*release,-.065*release));
    reach(target,q);
    return {riseM:.275*(1-put),released:release,forehead:brow.clone()};
  }
  pose(2);
  return {pose,heir:heir.root,plate:moving,hand:fingers};
}

export function openAccession(figure,render,renderer,scene,key){
  document.body.dataset.accession='';
  document.querySelector('#sheet-rider').hidden=true;
  document.querySelector('#accession-link').hidden=true;
  document.querySelector('#strike').textContent='In Rogel’s account, Felipe’s uncle designates him heir. The game casts Carlos as the uncle and stages Felipe on one knee with a seated observer.';
  document.querySelector('h1').textContent='Felipe receives the chaguala';
  document.title='Felipe receives the chaguala · Cape Canal';
  const template=document.querySelector('#accession-controls');
  template.after(template.content.cloneNode(true));
  const stage=stageHeirDesignation(figure);
  const beat=document.querySelector('#beat'),play=document.querySelector('#play');
  let frame=0;
  function draw(time){
    figure.userData.animate?.(0);
    stage.pose(time);
    render();
  }
  beat.onchange=()=>{
    cancelAnimationFrame(frame);
    play.disabled=false;
    draw(Number(beat.value));
  };
  play.onclick=()=>{
    play.disabled=true;
    const start=performance.now();
    function step(now){
      const time=Math.min(3.8,(now-start)/1000);
      draw(time);
      if(time<3.8)frame=requestAnimationFrame(step);
      else{
        play.disabled=false;
        beat.value='3.8';
      }
    }
    frame=requestAnimationFrame(step);
  };
  // The court uses the native sheet lighting with a receiving floor to register
  // the kneeling child, the seated observer, and the feet of the chair.
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  key.castShadow=true;
  Object.assign(key.shadow.camera,{left:-3.5,right:3.5,bottom:-3.5,top:3.5,near:.1,far:16});
  key.shadow.mapSize.set(1536,1536);
  key.shadow.normalBias=.004;key.shadow.bias=-.00015;
  const floor=new T.Mesh(new T.PlaneGeometry(100,100),new T.ShadowMaterial({opacity:.22}));
  floor.rotation.x=-Math.PI/2;floor.position.y=-.001;floor.receiveShadow=true;scene.add(floor);

  const url=new URL(location.href);
  let angle=url.searchParams.get('camera')==='side'?'side':'wide';
  const footer=document.querySelector('footer');
  footer.replaceChildren(document.querySelector('#court-angles').content.cloneNode(true));
  const buttons=[...footer.querySelectorAll('button')];
  function selectAngle(next){
    angle=next;
    for(const button of buttons)button.setAttribute('aria-pressed',String(button.value===angle));
  }
  selectAngle(angle);
  for(const button of buttons)button.onclick=()=>{
    selectAngle(button.value);url.searchParams.set('camera',angle);
    history.replaceState(null,'',url);render();
  };

  const camera=new T.OrthographicCamera(-1,1,1,-1,.01,40);
  let lastAngle,lastWidth,lastHeight;
  function renderCourt(width,height){
    if(lastAngle!==angle||lastWidth!==width||lastHeight!==height){
      positionCourtCamera(camera,figure,angle,width,height);
      lastAngle=angle;lastWidth=width;lastHeight=height;
    }
    renderer.setViewport(0,0,width,height);renderer.setScissor(0,0,width,height);
    renderer.render(scene,camera);
  }
  return {...stage,renderCourt};
}
