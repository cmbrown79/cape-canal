import {stageShellExchange} from './podium-winner.js';
import * as T from '../vendor/three.module.js';
import {makeRider} from './cast.js';
import {Batch} from './cast-mesh.js';
import {channelAt} from './common.js';
import {groundFeet} from './dock-art.js';
import {morettiJobs} from './moretti-wardrobe.js';
import {shellAward} from './shell-award.js';
import {createWorld} from './world.js';
import canal from '../data/gator.json' with {type:'json'};

// The Motel's prize dock is on the Gator Slough set. Its scene has no race
// motor or progression writer. The winning rider comes from the cup book.
function prizeDock(){
  const b=new Batch(),boards=['#a28666','#ac9275','#9a8066','#b0987c'];
  for(let i=-22;i<=9;i++){
    const landing=i>=-8, depth=landing?212:104;
    b.box(i*20,-7,0,19.6,14,depth,boards[(i+22)%4]);
    for(const s of [-1,1])b.box(i*20,.24,s*(depth/2-7),1.5,.65,1.5,'#61574a');
  }
  for(const x of [-399,-157,173])for(const s of [-1,1]){
    const z=s*(x<-200?45:91);
    b.box(x,-41,z,15,156,15,'#817157');
    b.box(x,-67,z,15.6,35,15.6,'#536c58');
    b.box(x,38,z,17,4,17,'#ddcfac');
  }
  b.box(2,-17,96,365,18,12,'#897359');
  // A green enamel presentation stand with a brass lip and two felt rests.
  b.box(32,5,9,87,10,66,'#635743');
  b.box(32,32,9,80,50,58,'#254b42');
  b.box(32,58,9,88,4,66,'#c09c5a');
  b.box(32,61,9,89,3,66,'#26483a');
  for(const x of [22,42])b.box(x,65,14,4,8,11,'#697464');
  return b.mesh('Moretti Motel awards dock');
}

function card(canvas,w,h){
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const mat=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false});
  return new T.Mesh(new T.PlaneGeometry(w,h),mat);
}

export function openCupPodium(canvas,cupIndex,onLift,recipient=null){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(33,1,.05,1100);
  const world=createWorld(scene,canal,{state:'sunset',billboard:'none'});
  const stage=new T.Group(),station=106;
  stage.position.set(channelAt(canal,station).left+4.3,.89,-station);
  scene.add(stage);
  const deck=prizeDock(),sal=makeRider('moretti',{wardrobe:morettiJobs.podium});
  sal.position.set(-.43,.003,-.04);sal.rotation.y=.20;
  groundFeet(sal);stage.add(deck,sal);

  const face=document.createElement('canvas');face.width=512;face.height=144;
  const ctx=face.getContext('2d');
  ctx.fillStyle='#dcc592';ctx.fillRect(0,0,512,144);
  ctx.strokeStyle='#8a7149';ctx.lineWidth=4;ctx.strokeRect(9,9,494,126);
  ctx.fillStyle='#243c34';ctx.font='bold 58px Georgia';ctx.textAlign='center';
  ctx.fillText('Moretti Motel',256,93);
  const plaque=card(face,.72,.20);plaque.position.set(.32,.33,.389);
  const shellFace=document.createElement('canvas');shellAward(shellFace,true,cupIndex);
  const shell=card(shellFace,.87,.783);shell.name='Earned cup shell';
  stage.add(shell,plaque);
  const exchange=recipient?stageShellExchange(stage,sal,shell,recipient):null;
  const fill=new T.DirectionalLight(0xffead3,1.55);
  fill.position.copy(stage.position).add(new T.Vector3(1.5,3,4));
  fill.target.position.copy(stage.position);scene.add(fill,fill.target);

  const shoulder=sal.getObjectByName('Shoulder 1'),palm=sal.getObjectByName('Hand 1');
  const cradle=new T.Vector3(.32,.94,.13),held=new T.Vector3();
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let previousBeat=0;
  let raised=false,from=0,blend=0,since=0,lastFrame=-Infinity,frame;
  function size(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w || !h)return;
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setSize(w,h,false);
    camera.aspect=w/h;camera.updateProjectionMatrix();
    if(exchange){exchange.frame(camera,camera.aspect);return;}
    const distance=Math.max(3.85,4.7/camera.aspect);
    camera.position.copy(stage.position).add(new T.Vector3(.62,1.72,distance));
    camera.lookAt(stage.position.x,stage.position.y+.89,stage.position.z);
  }
  function render(now){
    frame=requestAnimationFrame(render);
    if(document.hidden || now-lastFrame<1000/30)return;
    lastFrame=now;
    const t=reduced.matches?0:now*.001;
    const f=reduced.matches?1:T.MathUtils.smoothstep(now-since,0,exchange?1250:700);
    blend=T.MathUtils.lerp(from,Number(raised),f);
    if(exchange){
      if(blend!==previousBeat){exchange.pose(blend);previousBeat=blend;}
    }else{
      sal.userData.animate(t);
      shoulder.rotation.z+=.24+1.45*blend;
      shoulder.rotation.x-=.32*blend;
      stage.worldToLocal(palm.getWorldPosition(held));
      // The shell renderer puts the hinge at pixel (79,120) on a 160 × 144 face.
      // Keep that point in the presenting hand after it leaves the two felt rests.
      held.x+=.035;held.y+=(120/144-.5)*.783;held.z-=.045;
      shell.position.lerpVectors(cradle,held,T.MathUtils.smoothstep(blend,.22,1));
      shell.rotation.set(-.12+.06*blend,.10-.20*blend,0);
    }
    world.update(t,camera,renderer);renderer.render(scene,camera);
  }
  const ray=new T.Raycaster(),pointer=new T.Vector2(),pigment=shellFace.getContext('2d');
  function touchShell(event){
    if(raised || event.button!==0)return;
    const rect=canvas.getBoundingClientRect();
    pointer.set(2*(event.clientX-rect.left)/rect.width-1,1-2*(event.clientY-rect.top)/rect.height);
    ray.setFromCamera(pointer,camera);
    const uv=ray.intersectObject(shell,false)[0]?.uv;
    if(uv && pigment.getImageData(Math.floor(uv.x*160),Math.floor((1-uv.y)*144),1,1).data[3]>32)onLift();
  }
  canvas.addEventListener('click',touchShell);
  const observer=new ResizeObserver(size);observer.observe(canvas);size();render(performance.now());
  return {
    lift(){from=blend;raised=true;since=performance.now();},
    dispose(){
      cancelAnimationFrame(frame);observer.disconnect();canvas.removeEventListener('click',touchShell);world.dispose();
      exchange?.dispose();
      deck.geometry.dispose();sal.getObjectByName('Sole contact').geometry.dispose();
      for(const mesh of [shell,plaque]){
        mesh.geometry.dispose();mesh.material.map.dispose();mesh.material.dispose();
      }
      renderer.dispose();renderer.forceContextLoss();
    }
  };
}
