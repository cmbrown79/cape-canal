import * as T from '../vendor/three.module.js';
import {makeRider} from './cast.js';
import {Batch} from './cast-mesh.js';
import {morettiJobs} from './moretti-wardrobe.js';

// A small press window on the Motel porch, independent of the race scene and clock.
export function stagePresser(canvas,reducedMotion,office=false){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(33,1,.05,18);
  scene.background=new T.Color(0xa9c9bd);
  const set=new Batch();
  set.box(0,-7,0,640,14,440,'#9d886d');
  // The two banks of louvres reflect warm porch light behind the white shirt.
  set.box(0,113,-101,620,250,12,'#567c72');
  for(const x of [-228,-79,70,219]){
    for(let i=0;i<14;i++)set.box(x,14+i*17,-92,142,14,8,i%2?'#66897b':'#709184',-.16);
    set.box(x-73,111,-86,5,244,8,'#c2b393');
  }
  set.box(0,230,-83,620,10,12,'#ddd0aa');
  set.box(0,6,-83,620,10,12,'#bfab87');
  if(office){
    // Register counter with carbon copies, brass desk bell and the room keys.
    set.box(0,37,63,284,74,36,'#76593f');
    set.box(0,76,64,293,5,49,'#aa8964');
    set.box(0,79,63,298,2,52,'#3e5145');
    set.box(44,81,64,39,2,26,'#897853');
    for(let i=0;i<4;i++) set.box(43+i*.7,82+i*.45,65,34,.45,22,i%2?'#efdfbc':'#d4c395');
    set.box(-56,81.8,64,14,4,14,'#493d32');
    set.loft([[84,7,7,64,-56],[88,6,6,64,-56],[90,2,2,64,-56]],'#b6974c',.4);
    set.box(98,133,-82,72,67,6,'#815e40');
    for(const x of [76,96,116])for(const y of [117,144]){
      set.box(x,y,-74,7,10,2,'#c5a366');set.rod([x,y-5,-74],[x,y-12,-74],1,1,'#e2c675');
    }
  }else{
    set.box(5,35,32,102,70,36,'#294a40');
    set.box(5,72,32,109,4,40,'#a9824e');
    set.box(5,75,32,111,3,41,'#36473b');
    set.box(39,78,34,12,3,10,'#302f2a');
    set.rod([39,80,34],[38,110,30],2,2,'#b8afa0');
    set.rod([38,110,30],[29,125,25],2,2,'#a79f90');
    set.rod([31,122,26],[26,129,24],5.5,6,'#252c29');
  }
  const booth=set.mesh(office?'Moretti Motel office counter':'Moretti Motel press lectern');
  const sal=makeRider('moretti',{wardrobe:morettiJobs[office?'motel-office':'press-conference']});
  canvas.dataset.wardrobe=sal.userData.wardrobe;
  scene.add(booth,sal,new T.HemisphereLight(0xfff2df,0xafb6a3,1.7));
  const key=new T.DirectionalLight(0xffe4bd,2.05);
  key.position.set(-2,3,3);scene.add(key);
  const rim=new T.DirectionalLight(0xd5f2ff,1.05);rim.position.set(2,2,-1);scene.add(rim);
  const head=sal.getObjectByName('Neck');
  const start=performance.now();let frame;
  function paint(time){
    const beat=reducedMotion?1:Math.min(1,(time-start)/1250);
    sal.userData.animate(beat*.85);
    if(head)head.rotation.x+=.065*Math.sin(Math.PI*beat);
    renderer.render(scene,camera);
    if(beat<1)frame=requestAnimationFrame(paint);
  }
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w || !h)return;
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
    camera.position.set(.42,1.42,2.48);camera.lookAt(0,1.23,.08);
    cancelAnimationFrame(frame);paint(performance.now());
  }
  const observer=new ResizeObserver(resize);observer.observe(canvas);resize();
  return ()=>{
    cancelAnimationFrame(frame);observer.disconnect();
    booth.geometry.dispose();
    renderer.dispose();renderer.forceContextLoss();
  };
}
