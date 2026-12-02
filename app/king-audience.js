// A present-day reception on the public dock. The great-house audience informs
// the ruler's elevation and the approach of a delegation. These are the dock's
// existing people in their own clothes, with no reconstructed historical rank.
import * as T from '../vendor/three.module.js';
import {Batch} from './cast-mesh.js';
import {porchResident} from './dock-frontage.js';

const king='king-carlos',daisY=.88,daisZ=-1.40;
const marks={
  [king]:[0,daisZ,.07],
  moretti:[-1.43,.96,2.70],
  haji:[2.08,.02,-2.08],
  'coach-beard':[-2.83,-.04,2.02]
};
export function setupKingAudience(landing,floor,angle){
  const scene=new T.Group();
  scene.name='Public audience at Slip E';scene.position.y=floor;landing.add(scene);
  const timber=new Batch();
  // Both trestles bear on the existing 51 cm back landing. The overhang is
  // carried by transverse joists. The original three steps lead up to this one.
  for(const x of [-105,105])for(const z of [-163,-102]){
    timber.box(x,65,z,13,28,13,'#79634d');
  }
  for(const x of [-105,0,105])timber.box(x,76.5,-138,10,9,148,'#81684d');
  for(let i=0;i<12;i++)timber.box(-137.5+i*25,84.5,-140,24.5,7,150,['#ae9575','#a58b6b','#b09b7b'][i%3]);
  timber.box(0,78.5,-62.5,303,11,7,'#735b44');
  timber.box(0,66.5,-67,118,5,32,'#ad9270');
  for(const x of [-49,49])timber.box(x,58.5,-72,8,15,19,'#856c51');
  scene.add(timber.mesh('Dock audience platform'));
  const resident=porchResident(true).root;
  resident.position.set(2.76,0,1.27);resident.rotation.y=-2.20;scene.add(resident);
  const rigs=new Map();
  function arrange(actors){
    for(const a of actors){
      const id=a.person.id,m=marks[id];
      if(!m)continue;
      a.stand.position.set(m[0],floor+(id===king?daisY:0),m[1]);
      a.stand.scale.setScalar(1);
      a.figure.rotation.y=m[2];
      if(!rigs.has(a.figure)){
        const joint=name=>a.figure.getObjectByName(name);
        rigs.set(a.figure,{neck:joint('Neck'),waist:joint('Waist'),arms:[joint('Shoulder -1'),joint('Shoulder 1')],elbows:[joint('Elbow -1'),joint('Elbow 1')]});
      }
      // The race implements and the court hand signals are distinct poses.
      if(id==='haji'||id==='coach-beard')for(const n of ['Liner tattoo machine','Match ball']){
        const prop=a.figure.getObjectByName(n);if(prop)prop.visible=false;
      }
    }
  }
  function pose(fig,id){
    // Called after the public dock's normal animation; the original rider
    // instances stay attached to their own pins, cards and berth equipment.
    const rig=rigs.get(fig);if(!rig)return;
    const {neck,waist,arms,elbows}=rig;
    if(id===king){
      // A restrained acknowledgement directed down at the arriving official.
      neck.rotation.set(.13,-.28,.008);waist.rotation.y=-.065;
      arms[0].rotation.set(-.13,-.18,-.19);
      elbows[0].rotation.set(.14,-.07,-.05);
    }else if(id==='moretti'){
      // A civil officer presents his existing papers from the lower landing.
      neck.rotation.set(-.18,.14,0);waist.rotation.x=.055;
      arms[0].rotation.x=-.38;
      elbows[0].rotation.x=-.32;
    }else if(id==='haji'||id==='coach-beard'){
      neck.rotation.set(-.18,id==='haji'?.12:-.07,0);
      waist.rotation.z=0;
      for(let i=0;i<2;i++){
        const side=2*i-1,arm=arms[i],elbow=elbows[i];
        arm.rotation.set(.24,side*.05,-side*.085);elbow.rotation.x=.20;
      }
    }
  }
  function camera(cam,phone){
    const quay=angle==='quay', aspect=cam.aspect;
    // Keep the face, the delegating officer and the other two witnesses inside
    // the composition, also when the owner opens the dock on a phone.
    const fov=phone?43:33,range=phone?Math.max(8.5,6.6/aspect):7.6;
    const cx=quay?-.49:.08,cz=Math.sqrt(1-cx*cx);
    if(cam.fov!==fov){cam.fov=fov;cam.updateProjectionMatrix();}
    cam.position.set(cx*range,floor+(quay?1.76:2.05),cz*range-.45);
    cam.lookAt(0,floor+(phone?1.64:1.85),-.52);
    return phone;
  }
  function controls(){
    const dock=document.getElementById('dock');dock.dataset.audience=angle;
    const nav=document.createElement('nav');nav.className='court-controls';nav.ariaLabel='Audience views';
    function link(label,other){
      const a=document.createElement('a'),url=new URL(location.href);url.searchParams.set('rider',king);
      if(other)url.searchParams.set('audience',other);else url.searchParams.delete('audience');
      url.hash='dock';a.href=url.href;a.textContent=label;nav.append(a);
    }
    link(angle==='quay'?'View from the landing':'View from the quay',angle==='quay'?'landing':'quay');
    link('Return to Slip E');
    dock.append(nav);
  }
  controls();
  return {arrange,pose,camera};
}
