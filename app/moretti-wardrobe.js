import * as T from '../vendor/three.module.js';
import {Batch,v} from './cast-mesh.js';

// This maps jobs, including planned jobs, without scheduling any of them.
export const morettiJobs=Object.freeze({
  grid:'ceremonial','boundary-start':'ceremonial','dock-greeting':'ceremonial',
  'public-book':'ceremonial',podium:'ceremonial',ceremony:'ceremonial','press-conference':'ceremonial',
  tow:'tactical','pool-extraction':'tactical','lanai-extraction':'tactical',bust:'tactical','high-heat':'tactical',
  moored:'duty','wrong-way':'duty','final-stretch':'duty',patrol:'duty','free-roam':'duty',
  courier:'duty','motel-office':'duty','night-presence':'duty'
});
const shirt={ceremonial:'#f0eee2',tactical:'#45523d',duty:'#576a48'};
const gold='#e7b94f',bright='#ffe297',bronze='#977332',belt='#272c27';

function star(b,x,y,z,r){
  const points=[];
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6,size=i%2?r*.47:r;
    points.push(v(x+Math.sin(a)*size,y+Math.cos(a)*size,z));
  }
  const seal=v(x,y,z+1.05);
  for(let i=0;i<12;i++)b.face([seal,points[(i+1)%12],points[i]],i%2?gold:bright);
  b.box(x,y,z+1.12,r*.44,r*.45,.43,bronze);
}
const letters={
  S:['111','100','111','001','111'],H:['101','101','111','101','101'],
  E:['111','100','110','100','111'],R:['110','101','110','101','101'],
  I:['111','010','010','010','111'],F:['111','100','110','100','100']
};
function sheriffPatch(b,y,z){
  b.box(0,y,z,35,8.2,1.4,'#141916');
  const word='SHERIFF',step=1.12;
  [...word].forEach((letter,i)=>letters[letter].forEach((line,row)=>[...line].forEach((pixel,col)=>{
    if(pixel==='1')b.box((i*4+col-13)*step,y+(2-row)*step,z+.85,step,step,.36,'#f4efe0');
  })));
}

export function morettiTorso(b,kit,skin){
  const cloth=shirt[kit],tactical=kit==='tactical',white=kit==='ceremonial';
  b.loft([[-2,16.6,10.4],[4,19.1,12.1],[15,19.6,13.4],[30,23,14.4],[38,23.5,13.5,-.4],[43,18.6,11.3,-.5],[46,10.1,8.8]],cloth,.21);
  b.loft([[41,8.7,8.2],[48,8.2,7.6],[55,9.2,8,1]],skin);
  if(tactical){
    b.loft([[4,20.5,13.6],[10,22,15.1],[30,23.9,16.4],[37,21.8,15.8],[41,17.4,12.8]],'#222722',.22);
    for(const s of [-1,1]){
      b.box(s*13,39,9.7,7.8,9.5,6.6,'#323832',-.25,0,-s*.16);
      b.box(s*10.1,13.7,16,13.3,10.5,4.7,'#353c34');
      b.box(s*10.1,16.7,18.6,13.5,3.3,1.6,'#191e19');
    }
    sheriffPatch(b,25.7,17.1);
    star(b,10,35,16.2,5.2);
  }else{
    const seam=white?'#d5d3c3':'#44583d';
    for(const s of [-1,1]){
      b.box(s*12,24.1,14.4,11.4,9,1.8,seam);
      b.box(s*12,28.1,15.4,12.2,2.7,1.6,cloth);
      b.box(s*12,27.5,16.4,1.3,1.4,.85,gold);
      b.box(s*7.2,41.2,12.8,7.3,7,2.2,seam,-.30,0,-s*.52);
      b.box(s*18.1,41.3,-.5,8,2.2,8,'#384938',0,0,-s*.14);
      b.box(s*15.4,42.7,.4,2,1,2,gold);
    }
    const tie=white?'#263d30':'#27442c';
    b.loft([[14,1.2,.7,14.7],[17,3.1,.8,15.4],[35,1.8,.9,15.6],[39,2.4,1,14.4]],tie,.18);
    b.box(0,39.8,14.4,4.5,4.4,2.3,tie,0,0,.12);
    star(b,11.2,34.7,14.6,5.3);
    if(white){
      const rack=['#9d3e35','#d3b764','#527d69','#c77b3f','#714a42','#e1d59f'];
      rack.forEach((color,i)=>b.box(-15.4+(i%3)*3.2,34.1+Math.floor(i/3)*2.4,14.95,3.05,2.15,1,color));
    }else b.box(-12,33.9,14.9,10,2.1,1.2,bronze);
  }
  b.loft([[-1.2,19.8,12.7],[4,20.1,13.2]],belt);
  b.box(0,2,13.4,5.8,4.6,1.9,gold);b.box(0,2,14.45,3.2,2.3,.7,belt);
  for(const side of [-1,1])b.box(side*17.5,1,6.8,6.3,8.5,7.1,belt);
}

// The original joints carry the same hands, face, instruments and animation
// through a change. Immutable clothing geometries are shared by cast instances.
const torsos=new Map(), sleeves=new WeakMap();
function sleeve(original,kit){
  if(kit==='ceremonial')return original;
  let colors=sleeves.get(original);
  if(!colors){colors=new Map();sleeves.set(original,colors);}
  if(colors.has(kit))return colors.get(kit);
  const g=original.clone(),attr=g.attributes.color,from=new T.Color(shirt.ceremonial),to=new T.Color(shirt[kit]);
  for(let i=0;i<attr.count;i++)if(Math.abs(attr.getX(i)-from.r)+Math.abs(attr.getY(i)-from.g)+Math.abs(attr.getZ(i)-from.b)<.0001)
    attr.setXYZ(i,to.r,to.g,to.b);
  colors.set(kit,g);return g;
}
export function fitMoretti(rider,initial='ceremonial'){
  const body=rider.getObjectByName('Jacket and insignia'),base=body.geometry;
  const arms=['Right arm','Left arm','Right forearm','Left forearm'].map(name=>rider.getObjectByName(name));
  const originals=arms.map(m=>m.geometry);
  rider.userData.setWardrobe=kit=>{
    if(!Object.hasOwn(shirt,kit))throw Error('Unknown Moretti wardrobe '+kit);
    if(rider.userData.wardrobe===kit)return;
    if(kit==='ceremonial')body.geometry=base;
    else{
      if(!torsos.has(kit)){
        const b=new Batch();morettiTorso(b,kit,rider.userData.paint.skin[0]);
        torsos.set(kit,b.mesh('Moretti shirt').geometry);
      }
      body.geometry=torsos.get(kit);
    }
    arms.forEach((m,i)=>{m.geometry=sleeve(originals[i],kit);});
    rider.userData.wardrobe=kit;
    rider.userData.paint.jersey=shirt[kit];
  };
  rider.userData.setWardrobe(initial);
  return rider;
}
