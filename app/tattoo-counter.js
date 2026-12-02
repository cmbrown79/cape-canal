import * as T from '../vendor/three.module.js';
import {makeRider,makeSki} from './cast.js';
import {applyFinish,finishesForRider,readFinish,saveFinish} from './tattoo-finish.js';

// One counter and one saved work order per model, including the two Euro variants.
export function openCounter(host,choice,store,onDone){
  const id=choice.modelId, finish=readFinish(store,id);
  const section=document.createElement('div');
  section.className='tattoo-counter';
  section.innerHTML='<figure><canvas aria-label="Live preview of rider ink and ski livery"></canvas><figcaption></figcaption></figure><form><label>Ski livery<select name="livery"></select></label><label>Forearm ink<select name="ink"></select></label><div class="views"><button type="button" data-view="ski">Whole ski</button><button type="button" data-view="ink">Forearm</button><button type="button" data-turn>Turn ↻</button></div><button class="save" type="submit">Save finish</button><output role="status"></output></form>';
  host.replaceChildren(section);
  const form=section.querySelector('form'),canvas=section.querySelector('canvas'),caption=section.querySelector('figcaption');
  const pretty=choice.person.variants?.find(v=>v.id===choice.variant)?.name??choice.person.name;
  caption.textContent=pretty+' / '+choice.person.ski;
  for(const [key,options] of Object.entries(finishesForRider(id))){
    for(const [value,{name}] of Object.entries(options))form.elements[key].add(new Option(name,value,false,value===finish[key]));
  }
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(36,1,.01,100),group=new T.Group();
  scene.background=new T.Color('#233937');
  scene.add(new T.HemisphereLight(0xfff0da,0x78938d,1.95),group);
  const lamp=new T.DirectionalLight(0xffdfbb,2.4);lamp.position.set(3,5,3);scene.add(lamp);
  const rim=new T.DirectionalLight(0xbad8ed,2.1);rim.position.set(-3,3,-4);scene.add(rim);
  const ski=makeSki(id),rider=makeRider(id,{riding:true});rider.position.y=ski.userData.riderFeetY??.32;group.add(ski,rider);
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  const bounds=new T.Box3().setFromObject(group,true);
  const centre=bounds.getCenter(new T.Vector3());
  let undo=applyFinish(ski,rider,finish),close=false,angle=0;
  function draw(){
    const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();group.rotation.y=angle;
    scene.updateMatrixWorld(true);
    const target=centre.clone().applyAxisAngle(new T.Vector3(0,1,0),angle);
    const offset=new T.Vector3(2.5,1.15,2.15).normalize();
    const vertical=Math.tan(T.MathUtils.degToRad(camera.fov/2)),right=new T.Vector3(offset.z,0,-offset.x).normalize();
    const up=new T.Vector3().crossVectors(offset,right),corner=new T.Vector3();
    let distance=0;
    for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z]){
      corner.set(x,y,z).applyMatrix4(group.matrixWorld).sub(target);
      const projected=Math.max(Math.abs(corner.dot(up))/vertical,Math.abs(corner.dot(right))/(vertical*camera.aspect));
      distance=Math.max(distance,corner.dot(offset)+projected*1.05);
    }
    offset.multiplyScalar(distance);
    if(close){
      const elbow=rider.getObjectByName('Elbow 1'),wrist=rider.getObjectByName('Wrist 1');
      elbow.getWorldPosition(target).lerp(wrist.getWorldPosition(new T.Vector3()),.5);
      offset.set(.40,.08,.05).applyAxisAngle(new T.Vector3(0,1,0),angle);
    }
    camera.position.copy(target).add(offset);camera.lookAt(target);renderer.render(scene,camera);
    for(const btn of form.querySelectorAll('[data-view]'))btn.setAttribute('aria-pressed',String((btn.dataset.view==='ink')===close));
  }
  const observer=new ResizeObserver(draw);observer.observe(canvas);
  form.onchange=e=>{
    const key=e.target.name;finish[key]=e.target.value;close=key==='ink';
    undo();undo=applyFinish(ski,rider,finish);form.querySelector('output').textContent='';draw();
  };
  form.onclick=e=>{
    const btn=e.target.closest('button');if(!btn)return;
    if(btn.dataset.view){close=btn.dataset.view==='ink';angle=0;draw();}
    if(btn.hasAttribute('data-turn')){if(close){close=false;}angle+=Math.PI/3;draw();}
  };
  form.onsubmit=e=>{
    e.preventDefault();
    try{saveFinish(store,id,finish);form.querySelector('output').textContent='Saved for '+pretty+'.';onDone?.(finish);}
    catch{form.querySelector('output').textContent='This browser could not save the finish.';}
  };
  draw();
  return ()=>{observer.disconnect();undo();renderer.dispose();renderer.forceContextLoss();section.remove();};
}
