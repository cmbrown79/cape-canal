import {boardingDeckY,seawallCapY,drawSeawall} from './canal-levels.js';
import * as T from '../vendor/three.module.js';
import {Model,palmModel,thicketModel,oakModel} from './world.js';
import {gatePins,markBoxes,municipalGates} from './atlas-marks.js';
export {isWeirNineTimingGate} from './atlas-marks.js';
import {atlasRampGeometry} from './atlas-navigation.js';
import {wedgeHeight} from './ramp-ride.js';
import {customShop,hajiShopGeometry} from './haji-shop.js';
import {makeRampModels} from './ramp-models.js';
import {houseSurvey,SurveyedHouseBatch} from './surveyed-house.js';
import {surveyedSabal} from './surveyed-sabal.js';
import {buildBikiniFrontage,hasBikiniParcel} from './bikini-frontage.js';
import {buildFlamingoHomes,onFlamingoHomeParcel} from './yacht-club-homes.js';
import {surveyedDockGeometry} from './surveyed-dock.js';
import {courseDocks} from './atlas-docks.js';
import palacoMouth from '../data/atlas/palaco-mouth.json' with {type:'json'};
import {addPalacoSeawalls} from './palaco-seawall.js';
import {surveyGatorLawn,drawGatorLawn} from './gator-lawn.js';
import {weirNineSurvey,weirCrown} from './weir-nine-canopy.js';

const ground=.74, tau=Math.PI*2;
const frame=(a,b)=>Math.atan2(b[0]-a[0],b[1]-a[1]);
const signAt=i=>Math.sin(i*214.17+79.36)*43758.5453%1;

// Four patches in one mipmapped diffuse map. The roof courses, seam ribs,
// stucco and reflected bank/sky share the four instanced house variants.
// Single indexed, vertex-coloured model per house variant. Local +Z is the
// canal elevation. Doors sit behind the porch posts; end windows face along the bank.
function canalHouse(v,night,fresh=false) {
  const m=new Model(),wall=[0xe8d8ba,0xd8dfce,0xf1dbbd,0xd9e3df][v];
  const roof=(fresh?[0x7c7973,0x70777a,0x817a72,0x737577]:[0xaa7158,0x8c9998,0xae7964,0x808585])[v];
  const cap=(fresh?[0x9a9690,0x8d9493,0x9c938b,0x929794]:[0xc38b72,0xaab4af,0xbd947d,0x9aa4a3])[v];
  const eave=[3.04,3.24,3.10,2.96][v],trim=0xede4ce,soffit=0xa79982;
  const uvs=[],roomLight=[];
  function finish(points,tint,tip,uvAt){
    const first=m.p.length/3;
    m.face(points,tint,tip);
    points.forEach((point,i)=>{uvs[first+i]=uvAt(point);});
  }
  const wingSide=v%2?1:-1,wingWidth=[3.9,3.65,4.15,4.0][v],wingX=wingSide*(5.56-wingWidth/2);
  const wingEnd=[3.77,3.96,3.65,3.85][v],bodyFront=1.73;
  const porchX=-wingSide*(wingWidth/2-.11),porchWidth=11.12-wingWidth-.18;
  const slider={x:porchX,z:bodyFront,normal:0,w:porchWidth-.8,lo:.24,hi:eave-.49,n:v===1?2:3};
  const bay={x:wingX,z:wingEnd,normal:0,w:wingWidth-1.05,lo:.90,hi:eave-.70,n:2};
  const ends=[-1,1].map(side=>({x:side*5.56,z:-1.05,normal:side*Math.PI/2,w:v===2?2.75:2.32,lo:.94,hi:eave-.58,n:2}));
  function shell(x,z,w,d,h,cuts) {
    const ring=[[x-w/2,z+d/2],[x+w/2,z+d/2],[x+w/2,z-d/2],[x-w/2,z-d/2]];
    for(let i=0;i<4;i++){
      const [a,b]=ring[i],[c,dz]=ring[(i+1)%4],len=Math.hypot(c-a,dz-b),ux=(c-a)/len,uz=(dz-b)/len;
      const pt=(u,y)=>[a+ux*u,y,b+uz*u],cut=cuts[i];
      const center=cut?(cut.x-a)*ux+(cut.z-b)*uz:0;
      function strip(left,right,lo,hi,bottom,top,stucco=false){
        if(right<=left||hi<=lo)return;
        const face=[pt(left,lo),pt(right,lo),pt(right,hi),pt(left,hi)];
        if(stucco)finish(face,bottom,top,([xx,y,zz])=>[.02+((xx-a)*ux+(zz-b)*uz)/len*.46,.53+y*.102]);
        else m.face(face,bottom,top);
      }
      strip(0,len,-.21,.23,0x99917f,0xc3b9a2);
      const under=h-.30;
      if(cut){
        const l=center-cut.w/2,r=center+cut.w/2;
        strip(0,l,.23,under,wall,wall,true);strip(r,len,.23,under,wall,wall,true);
        strip(l,r,.23,cut.lo,wall,wall,true);strip(l,r,cut.hi,under,wall,wall,true);
      }else strip(0,len,.23,under,wall,wall,true);
      strip(0,len,under,h,wall,0x88847a);
    }
  }
  function roofForm(x,z,wx,dz,y,rise,cross,gable) {
    // Rotate the ridge of the projecting wing a quarter turn.
    const at=(a,b,h)=>[x+(cross?b:a),h,z+(cross?-a:b)];
    const end=gable?wx:Math.max(.48,wx-dz*.83);
    const front=[at(-wx,dz,y),at(wx,dz,y)],back=[at(wx,-dz,y),at(-wx,-dz,y)];
    const ridge=[at(-end,0,y+rise),at(end,0,y+rise)];
    function slope(a,b,crest){
      const dx=b[0]-a[0],dz=b[2]-a[2],span=Math.hypot(dx,dz);
      const u0=v%2?.505:.005;
      finish([a,b,...crest],roof,roof,([x,h,z])=>[
        u0+((x-a[0])*dx+(z-a[2])*dz)/span/29.5,.016+(h-y)/rise*.411]);
    }
    slope(...front,[ridge[1],ridge[0]]);slope(...back,[ridge[0],ridge[1]]);
    if(gable){m.face([front[1],back[0],ridge[1]],wall);m.face([back[1],front[0],ridge[0]],wall);}
    else {slope(front[1],back[0],[ridge[1]]);slope(back[1],front[0],[ridge[0]]);}
    if(gable&&!cross){
      // Louver shadow and stepped blades on the two large gable ends.
      for(const side of [-1,1]){
        const x=side*(wx+.014),bottom=y+.13;
        m.face([at(x,-.79,bottom),at(x,.79,bottom),at(x,.52,bottom+.43),at(x,-.52,bottom+.43)],0x777b71);
        for(let j=0;j<3;j++){
          const k=.72-.08*j,h=bottom+.07+.13*j;
          m.face([at(x+side*.018,-k,h),at(x+side*.018,k,h),at(x+side*.018,k-.025,h+.055),at(x+side*.018,-k+.025,h+.055)],trim);
        }
      }
    }
    const ring=[...front,...back];
    // The underside meets the fascia at its bottom edge. Overlapping box
    // sides at the fascia plane caused a dotted line on oblique views.
    m.face(ring.map(([x,,z])=>[x,y-.20,z]).reverse(),0x716a5d);
    for(let i=0;i<4;i++){
      const a=ring[i],b=ring[(i+1)%4];
      const edge=(p,h)=>[p[0],h,p[2]];
      m.face([edge(a,y-.20),edge(b,y-.20),edge(b,y-.13),edge(a,y-.13)],0x6e6759);
      m.face([edge(a,y-.13),edge(b,y-.13),b,a],0xb9ae94,trim);
    }
    const top=y+rise+.05;
    for(const side of [-1,1])m.face([at(-end,0,top),at(end,0,top),
      at(end,side*.15,top-.13),at(-end,side*.15,top-.13)],cap);
  }
  shell(0,-.96,11.12,5.38,eave,[slider,ends[1],null,ends[0]]);
  roofForm(0,-.96,6.12,3.28,eave+.15,(fresh?[1.52,1.42,1.66,1.38]:[1.94,1.68,2.28,1.73])[v],false,v===3);
  shell(wingX,wingEnd/2,wingWidth,wingEnd,eave-.28,[bay]);
  roofForm(wingX,wingEnd/2,wingEnd/2+.39,wingWidth/2+.33,eave-.10,v===3?.80:1.20,true,v===0||v===2);
  // The glazing sits behind an actual opening. Side reveals, the frame and the tracks
  // occlude it differently from the two directions along the canal.
  function windowBay({x,z,normal,w,lo,hi,n},patio=false){
    const sn=Math.sin(normal),cs=Math.cos(normal),d=patio?-.31:-.19;
    const pt=(u,h,out)=>[x+cs*u+sn*out,h,z-sn*u+cs*out];
    const quad=(l,r,b,t,out,c,tip=c)=>m.face([pt(l,b,out),pt(r,b,out),pt(r,t,out),pt(l,t,out)],c,tip);
    const half=w/2,frame=v===2?0x5e665e:v===1?0xdbddd0:0xc8c7b5,lit=night&&(patio?v!==1:(normal>=0)!==(v===1));
    for(const side of [-1,1]){
      const u=side*half;
      m.face([pt(u,lo,.04),pt(u,lo,d),pt(u,hi,d),pt(u,hi,.04)],0x89857b);
      quad(Math.min(u,u-side*.075),Math.max(u,u-side*.075),lo,hi,d+.035,frame);
    }
    m.face([pt(-half,hi,.08),pt(half,hi,.08),pt(half,hi,d),pt(-half,hi,d)],0x79766e);
    m.face([pt(-half,lo,d),pt(half,lo,d),pt(half,lo,.14),pt(-half,lo,.14)],trim);
    quad(-half-.08,half+.08,hi,hi+.10,.08,trim);quad(-half-.11,half+.11,lo-.08,lo,.14,soffit);
    for(let i=0;i<n;i++){
      const l=-half+w*i/n,r=l+w/n,pane=[pt(l,lo,d),pt(r,lo,d),pt(r,hi,d),pt(l,hi,d)];
      // The active room is set back an additional 28 cm. The adjacent pane
      // reflects the canal. A partition and a table lamp break up the silhouette.
      const room=patio?i===Math.floor(n/2):i===0&&normal===0;
      if(lit || room && !night){
        const first=m.p.length/3,depth=room?d-.28:d;
        const base=night?0x6d5142:0x736f62,ceiling=night?0xbda38a:0xb1a88e;
        m.face([pt(l,lo,depth),pt(r,lo,depth),pt(r,hi,depth),pt(l,hi,depth)],base,ceiling);
        if(lit)for(let k=0;k<4;k++)roomLight[first+k]=(k<2?.13:.39)*(room?1:.65);
        if(room){
          const den=r-l,u=l+den*.64,scale=Math.min(.64,den*.33);
          // Return wall blocks the oblique sightline at its far edge.
          m.face([pt(r,lo,d),pt(r,lo,depth),pt(r,hi,depth),pt(r,hi,d)],0x615e56);
          quad(l,l+den*.21,lo,hi,depth+.035,0x7b776c,0xc0b59c);
          const top=lo+(hi-lo)*.41;
          quad(l+den*.42,r-.08,top-.11,top,d-.09,0x5e5248);
          quad(u-.025,u+.025,top,top+scale*.66,d-.065,0x63564a);
          const f=m.p.length/3;
          m.face([pt(u-scale*.48,top+scale*.57,d-.07),pt(u+scale*.48,top+scale*.57,d-.07),
            pt(u+scale*.24,top+scale*1.04,d-.07),pt(u-scale*.24,top+scale*1.04,d-.07)],0xc8b38d,0xeee1b6);
          if(lit)for(let k=0;k<4;k++)roomLight[f+k]=.70;
        }
      }else if(night)m.face(pane,0x373e40,0x5e6665);
      else finish(pane,patio?0xb5c8c5:0xd2dfd9,0xf1eee6,([a,y,b])=>[.52+.045*v+(((a-x)*cs-(b-z)*sn)/w+.5)*.25,.53+(y-lo)/(hi-lo)*.39]);
      if(i>0)quad(l-.043,l+.043,lo,hi,d+.055,frame);
      if((i===0 && !patio) || (patio && i===n-1)){
        // A partly drawn shade and its shaded folds leave a clear section of glass.
        const edge=patio?l+(r-l)*.29:r,base=patio?lo+.09:hi-(hi-lo)*(.22+.08*v);
        quad(l,edge,base,hi,d+.017,lit?0xae8b65:0xb2ac93,0xd9d0b8);
        for(let j=1;j<=3;j++){
          const a=l+(edge-l)*j/4;
          if(patio)quad(a-.018,a+.018,base,hi,d+.022,0x978f79);
          else quad(l,edge,base+(hi-base)*j/4,base+(hi-base)*j/4+.025,d+.022,0x938f80);
        }
      }
      if(patio&&i===1)quad(l+.08,l+.13,lo+.82,lo+1.10,d+.12,0x474f4d);
    }
  }
  const wingFace=wingEnd;
  windowBay(bay);ends.forEach(opening=>windowBay(opening));windowBay(slider,true);
  const front=4.25,edge=eave-.53;
  m.box(porchX,.105,2.93,porchWidth+.12,.21,2.93,0xbdb49d);
  // Low sloped lanai cover tucks under the main eave.
  const x0=porchX-porchWidth/2-.12,x1=porchX+porchWidth/2+.12;
  const screen=v===1||v===2,frame=screen?0x505c58:trim;
  // Two shallow-pitched aluminum screen cages. On the open verandas, the roof
  // instead remains solid and the seating sits in the eave shadow.
  function rail(a,b,width,color){
    const along=new T.Vector3(...b).sub(new T.Vector3(...a)).normalize();
    const up=Math.abs(along.y)>.9?new T.Vector3(0,0,1):new T.Vector3(0,1,0);
    const side=along.clone().cross(up).normalize().multiplyScalar(width/2);
    const top=side.clone().cross(along).normalize().multiplyScalar(width/2);
    for(const offset of [side,top]){
      const plus=p=>[p[0]+offset.x,p[1]+offset.y,p[2]+offset.z];
      const minus=p=>[p[0]-offset.x,p[1]-offset.y,p[2]-offset.z];
      m.face([minus(a),minus(b),plus(b),plus(a)],color);
    }
  }
  const bays=screen?3:2,crest=edge+.70;
  if(screen){
    const peakZ=front-.73;
    for(let i=0;i<=bays;i++){
      const x=x0+.09+(x1-x0-.18)*i/bays;
      rail([x,edge,front],[x,crest,peakZ],.095,frame);
      rail([x,crest,peakZ],[x,eave+.05,1.68],.09,frame);
    }
    rail([x0,crest,peakZ],[x1,crest,peakZ],.13,frame);
    for(const x of [x0,x1])rail([x,1.03,front],[x,1.03,bodyFront],.09,frame);
    rail([x0+.06,.26,front],[x0+(x1-x0)/3,edge,front],.045,frame);
  }else{
    m.face([[x0,edge,front],[x1,edge,front],[x1,eave+.06,1.58],[x0,eave+.06,1.58]],v%2?cap:roof);
    m.face([[x0,edge-.13,front],[x0,eave-.1,1.58],[x1,eave-.1,1.58],[x1,edge-.13,front]],0x736e62);
  }
  m.face([[x0,.217,front],[x1,.217,front],[x1,.217,bodyFront],[x0,.217,bodyFront]],0xd3c9ad,0x827969);
  m.box(porchX,edge-.07,front,porchWidth+.24,screen?.13:.22,.17,frame);
  for(let i=0;i<=bays;i++){
    const x=x0+.13+i*(x1-x0-.26)/bays;
    if(screen)rail([x,.19,front],[x,edge,front],.115,frame);
    else{
      m.box(x,edge/2,front-.12,.20,edge,.20,trim);
      m.box(x,.48,front-.12,.36,.60,.34,wall);
    }
  }
  if(screen)rail([x0,1.03,front],[x1,1.03,front],.085,frame);
  // Fixed bench and chair backs are inside the roof footprint; the outdoor room
  // reads through the open or screened wall without transparent draw passes.
  const seat=porchX+(v%2?-.65:.65),z=3.08;
  m.box(seat,.47,z,1.28,.22,.48,0x816e55);
  m.box(seat,.76,z-.23,1.28,.40,.085,v%2?0x849b93:0xb68167);
  for(const side of [-1,1])m.box(seat+side*.48,.31,z,.055,.25,.37,0x595d53);
  if(v===0||v===2){
    const w=.63,y=eave+.36,z=wingEnd+.39;
    m.face([[wingX-w,y,z+.01],[wingX+w,y,z+.01],[wingX,y+.39,z+.01]],soffit);
    for(let j=0;j<3;j++){const h=y+j*.093,k=w*(1-j*.24);m.face([[wingX-k,h,z+.022],[wingX+k,h,z+.022],[wingX+k*.91,h+.04,z+.022],[wingX-k*.91,h+.04,z+.022]],trim);}
  }
  // Small foundation beds occupy the ends of the patio, tucked into the
  // plinth. Broad shaded facets read at speed without alpha sorting.
  for(let j=0;j<3;j++){
    const x=wingX+(j-1)*.88,z=wingFace+.29,h=.57+.19*((v+j)%3);
    const low=[],high=[];
    for(let k=0;k<5;k++){
      const a=k*tau/5+j*.51,cs=Math.cos(a),sn=Math.sin(a);
      low.push([x+.79*cs,.07,z+.53*sn]);high.push([x+.65*cs,h*.71,z+.45*sn]);
    }
    const foliage=[0x59754c,0x768349,0x506e50][(v+j)%3];
    for(let k=0;k<5;k++){
      const n=(k+1)%5;
      m.face([low[n],low[k],high[k],high[n]],0x435941,foliage);
      m.face([high[n],high[k],[x+.13,h,z]],foliage);
    }
  }
  const geometry=m.geometry(),uv=new Float32Array(geometry.attributes.position.count*2);
  for(let i=0;i<uv.length/2;i++)uv.set(uvs[i]??[.98,.987],2*i);
  geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
  if(night)geometry.setAttribute('roomLight',new T.Float32BufferAttribute(Array.from({length:uv.length/2},(_,i)=>roomLight[i]??0),1));
  return geometry;
}

// Local +Z faces the water. The sloping hips, verandas and stepped balconies
// remain recognizable from the channel without separate meshes per window.
function waterfrontBuilding(kind,variant,night,fresh=false) {
  if(kind==='house')return canalHouse(variant,night,fresh);
  const m=new Model(),marina=kind==='marina',fish=kind==='fish',floors=marina?6:fish?2:1;
  const w=marina?23:fish?7:12,d=marina?15:8,level=marina?3:3.3;
  const wall=[0xe6d7bc,0xaacdc1,0xe8b3a2,0xd4d7bf][variant],trim=0xf1e7d1,
    roof=[0xa4583b,0x6e8e8c,0x905943,0xb97c62][variant],glass=night?0xd3a46c:0x466c72;
  m.box(0,.19,0,w+.5,.38,d+.4,0xc2b59a);
  for(let j=0;j<floors;j++){
    const y=.38+j*level;
    m.box(0,y+level/2,0,w,level,d,wall);
    const bays=marina?7:3;
    for(let i=0;i<bays;i++) {
      const x=w*((i+.5)/bays-.5);
      m.box(x,y+1.52,d*.5+.03,w/bays*.67,1.86,.15,trim);
      m.box(x,y+1.53,d*.5+.12,w/bays*.59,1.66,.09,glass);
      m.box(x,y+1.53,d*.5+.18,.10,1.67,.1,trim);
    }
    const front=d*.5+.85;
    m.box(0,y+.14,front,w+.35,.23,1.85,trim);
    for(let k=0;k<=4;k++)m.box(w*(k/4-.5),y+level/2,front+.77,.18,level,.18,trim);
    if(j>0)m.box(0,y+1.04,front+.78,w,.19,.17,trim);
  }
  const y=.38+floors*level,wx=w*.54,dz=d*.6,ridge=w*.31;
  m.box(0,y,0,2*wx,.28,2*dz,trim);
  const crown=y+(marina?2.8:2.1);
  m.face([[-wx,y,dz],[wx,y,dz],[ridge,crown,0],[-ridge,crown,0]],roof);
  m.face([[wx,y,-dz],[-wx,y,-dz],[-ridge,crown,0],[ridge,crown,0]],roof);
  m.face([[wx,y,dz],[wx,y,-dz],[ridge,crown,0]],roof);
  m.face([[-wx,y,-dz],[-wx,y,dz],[-ridge,crown,0]],roof);
  return m.geometry();
}

function launchDock() {
  const m=new Model();
  m.box(0,.54,2.8,1.55,.3,6.4,0x70563d);
  for(let k=0;k<14;k++)m.box(0,boardingDeckY-.08,k*.45,1.85,.16,.428,k%3?0xae8a68:0x98764f);
  for(let j=0;j<3;j++){
    const y=boardingDeckY+(seawallCapY-boardingDeckY)*(j+1)/3;
    m.box(0,y-.08,.86-j*.27,1.22,.16,.27,0xb49d80);
  }
  for(const x of [-.83,.83])for(const z of [.1,5.9]) {
    m.box(x,.54,z,.25,2.12,.26,0x826448);m.box(x,1.58,z,.28,.16,.29,0xcbbba0);
  }
  return m.geometry();
}
function berthBoat(variant=0) {
  const m=new Model(),white=0xf4f1e5,glass=0x375b69,band=variant?0x324d69:0x397773;
  const sections=[[-3.1,.83,.65],[-2.7,1.06,.71],[-.4,1.12,.76],[1.7,.94,.84],[2.8,.53,.93],[3.6,.04,1.06]];
  for(let i=1;i<sections.length;i++){
    const [z0,w0,h0]=sections[i-1],[z1,w1,h1]=sections[i];
    for(const k of [-1,1]) {
      m.face([[k*w0*.65,-.05,z0],[k*w1*.65,-.05,z1],[k*w1,h1-.13,z1],[k*w0,h0-.13,z0]],white);
      m.face([[k*w0,h0-.13,z0],[k*w1,h1-.13,z1],[k*w1,h1,z1],[k*w0,h0,z0]],band);
    }
    m.face([[-w0,h0,z0],[w0,h0,z0],[w1,h1,z1],[-w1,h1,z1]],white);
  }
  m.box(0,.39,-3.1,1.68,.54,.12,white);
  m.box(0,1.06,-.35,1.66,.66,2.9,white);
  for(const k of [-1,1]){
    m.face([[k*.84,1.27,-1.68],[k*.84,1.27,.98],[k*.65,1.99,.52],[k*.65,1.99,-1.54]],glass);
    m.box(k*.81,1.43,-.52,.09,.66,.12,white);
  }
  m.face([[-.84,1.27,.98],[.84,1.27,.98],[.65,1.99,.52],[-.65,1.99,.52]],glass);
  m.box(0,2.00,-.51,1.66,.19,2.45,white);
  m.box(0,2.19,-.87,.68,.27,.69,variant?band:white);
  for(const k of [-1,1])m.box(k*.68,1.46,-2.46,.067,1.40,.07,white);
  m.box(0,2.1,-1.92,1.62,.12,1.36,variant?0x567788:0xe6dfca);
  return m.geometry();
}
// Timber wales follow both faces of the bent guide, including its flared ends.
// The survey supplies the horizontal trace and width. Heights are above water.
// A temporary race sail clamped to the terminal pile. Its two bowed faces
// follow the first timber run, keeping the full mouth clear even at the flare.
function fenderRacePennant(model,x,s,head,ux,us,width,light) {
  const tip=5.26,ink=0x282442,ivory=0xfff3d7,amber=0xff9c26;
  model.box(x,(head+tip)/2,-s,.105,tip-head,.105,ink);
  model.box(x,head+.08,-s,.17,.19,.17,ivory);
  const at=(along,across,y)=>[x+ux*along+us*across,y,-s-us*along+ux*across];
  const hem=(y,length,belly)=>[at(-.04,0,y),at(.28,-width*belly,y),at(length,0,y),at(.28,width*belly,y)];
  let lower=hem(2.45,.52,.18);
  model.face(lower.slice().reverse(),ink);
  for(const [y,length,belly,color] of [[3.10,1.04,.30,amber],[3.42,1.32,.34,ink],
    [3.67,1.48,.34,ivory],[4.70,2.02,.34,amber],[5.04,1.73,.31,amber],[5.17,.67,.19,amber]]){
    const upper=hem(y,length,belly);
    for(let j=0;j<4;j++){
      const k=(j+1)%4;
      model.face([lower[j],lower[k],upper[k],upper[j]],color);
    }
    lower=upper;
  }
  model.face(lower,amber);
  // A steady lamp on the event hardware, with the same color on both sails.
  light?.(x,tip+.10,s,0,.24,.23,.24,0xffcf84);
}

function channelFender({line,width,name},obstructions,light) {
  const model=new Model();
  const legs=line.slice(1).map(([x,s],i)=>{
    const dx=x-line[i][0],ds=s-line[i][1],length=Math.hypot(dx,ds);
    return {length,nx:ds/length,ns:-dx/length};
  });
  // The compiler snaps the solid ribbon and centerline separately to cm.
  // Match its square end so the two same-named guides use their own edges.
  const footprint=obstructions?.find(o=>{
    const ring=o.rings[0];
    if(o.name!==name || ring.length!==2*line.length)return false;
    const a=ring[0],b=ring.at(-1);
    return Math.hypot((a[0]+b[0])/2-line[0][0],(a[1]+b[1])/2-line[0][1])<.02;
  })?.rings[0];
  const sections=line.map(([x,s],i)=>{
    if(footprint){
      const a=footprint[i],b=footprint[footprint.length-1-i];
      return {x:(a[0]+b[0])/2,s:(a[1]+b[1])/2,rx:(a[0]-b[0])/2,rs:(a[1]-b[1])/2};
    }
    const a=legs[Math.max(0,i-1)],b=legs[Math.min(i,legs.length-1)];
    // Miter the corners using the same segment normals as the solid ribbon.
    const scale=.5*width/Math.max(.3,1+a.nx*b.nx+a.ns*b.ns);
    return {x,s,rx:(a.nx+b.nx)*scale,rs:(a.ns+b.ns)*scale};
  });
  function wale(left,right,bottom,top,sideTint,topTint) {
    let previous;
    for(const {x,s,rx,rs} of sections){
      const at=(side,y)=>[x+side*rx,y,-s-side*rs];
      const end=[at(left,bottom),at(right,bottom),at(right,top),at(left,top)];
      if(!previous)model.face(end,sideTint);
      else for(let j=0;j<4;j++){
        const k=(j+1)%4;
        model.face([previous[j],end[j],end[k],previous[k]],j===2?topTint:sideTint);
      }
      previous=end;
    }
    model.face(previous.slice().reverse(),sideTint);
  }
  wale(-1,1,-.30,.43,0x5d503d,0x88765a);
  wale(-1,-.57,.71,1.00,0x857356,0xae9e80);
  wale(.57,1,.71,1.00,0x857356,0xae9e80);
  const radius=width*.31;
  for(let i=0;i<legs.length;i++){
    const a=line[i],b=line[i+1],length=legs[i].length;
    const start=i===0?Math.min(radius+.02,length/2):0;
    const end=i===legs.length-1?Math.max(start,length-radius-.02):length;
    const bays=Math.max(1,Math.ceil((end-start)/3.5));
    // A pile at each bend joins adjoining runs. The terminal piles sit
    // inside the ribbon's square ends.
    for(let j=i===0?0:1;j<=bays;j++){
      const f=(start+(end-start)*j/bays)/length;
      const x=a[0]+(b[0]-a[0])*f,s=a[1]+(b[1]-a[1])*f;
      const head=1.37+.07*Math.cos(2.4*i+1.8*j);
      const rim=Array.from({length:8},(_,k)=>[x+radius*Math.cos(k*tau/8),-s+radius*Math.sin(k*tau/8)]);
      for(let k=0;k<rim.length;k++){
        const [ax,az]=rim[k],[bx,bz]=rim[(k+1)%rim.length];
        model.face([[ax,-.48,az],[ax,head,az],[bx,head,bz],[bx,-.48,bz]],k%3===0?0x87775d:0x786951);
        model.face([[ax,head,az],[x,head,-s],[bx,head,bz]],0xb6a98d);
      }
      // The archived surveys run from the north (race entry) to the south.
      if(i===0 && j===0)fenderRacePennant(model,x,s,head,(b[0]-a[0])/length,(b[1]-a[1])/length,width,light);
    }
  }
  return model.geometry();
}

function mark(port,branch,finish,night) {
  const m=new Model(),jacket=branch?0xe8ab29:port?0xcf4b3d:0x2a9b7a,cream=0xf3eed4;
  const h=finish?3.8:3.95;
  const colors=[jacket,cream,jacket,cream,0x645e4e,night?0xffdf88:cream];
  const boxes=markBoxes(finish);
  boxes.slice(0,-1).forEach(([y,width,height,length],i)=>m.box(0,y,0,width,height,length,colors[i]));
  // Pennant apex points down-course. Checkers are confined to the timing spars.
  m.face([[0,h+.25,.16],[0,h-.52,.16],[0,h-.32,-1.0]],branch?0xffbe49:cream);
  if(!finish) {
    const k=port?1:-1;
    const [y,width,height,length]=boxes.at(-1);
    m.box(0,y,0,width,height,length,jacket);
    m.face([[-k*.59,h-.62,.086],[k*.70,h-.23,.086],[-k*.59,h+.17,.086]],branch?0xffbe49:cream);
  }
  if(finish){
    const [y,width,height,length,z]=boxes.at(-1),w=width/4,h=height/2;
    for(let x=0;x<4;x++)for(let row=0;row<2;row++)
      m.box((x-1.5)*w,y+(row-.5)*h,z,w,h,length,(x+row)%2?cream:0x25313b);
  }else if(!port)m.face([[-.30,1.45,.3],[.30,1.45,.3],[0,1.99,0]],jacket);
  return m.geometry();
}

function bankDirectionFlag(post,tip,edge,floorY) {
  // These are authored race furnishings. The survey supplies a dry foundation.
  const model=new Model(), cream=0xfff3d6, green=0x19765b;
  const top=8.55, low=5.70;
  const center=y=>edge+(tip-edge)*y/low-post;
  const p=(u,y,z=0)=>[center(y)+u,y-floorY,z];
  const box=(x,y,z,w,h,d,c)=>model.box(x,y-floorY,z,w,h,d,c);
  box(0,floorY+.07,0,.62,.38,.62,0x8c8068);
  box(0,(floorY+top)/2,0,.18,top-floorY,.18,0x887250);
  for(const y of [2.4,4.25,6.1,7.95])box(0,y,0,.185,.46,.185,cream);
  const left=center(top)-.86;
  box(left/2,top+.05,0,.18-left,.10,.12,0x726047);
  const face=(points,color)=>model.face(points,color);
  // The hem and arrow share an axis whose extension meets the scored water.
  face([p(0,low),p(1.02,7.08),p(-.72,7.08)],green);
  face([p(-.72,7.08),p(1.02,7.08),[0,top-floorY,0],p(-.86,top)],green);
  face([p(0,low+.035,.014),p(.85,7.01,.014),p(-.66,7.01,.014)],cream);
  face([p(-.25,7.0,.014),p(.25,7.0,.014),p(.25,top,.014),p(-.25,top,.014)],cream);
  return model.geometry();
}

function inOutline(x,s,ring) {
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [ax,as]=ring[i],[bx,bs]=ring[j];
    if((as>s)!==(bs>s) && x<ax+(bx-ax)*(s-as)/(bs-as))inside=!inside;
  }
  return inside;
}

// Registered roof eaves govern the footprint, axis and total height. Balcony
// and storefront treatment follows the faces looking toward actual basin water.
function marinaLandmark(st,shore,night) {
  const src=st.outline,ring=src.filter(([x,s],i)=>i===0 || x!==src[i-1][0] || s!==src[i-1][1]);
  if(ring.length>1 && ring[0][0]===ring.at(-1)[0] && ring[0][1]===ring.at(-1)[1])ring.pop();
  if(ring.length<3)return null;
  const area=ring.reduce((sum,[x,s],i)=>sum+x*ring[(i+1)%ring.length][1]-s*ring[(i+1)%ring.length][0],0);
  if(area<0)ring.reverse();
  const m=new Model(),height=st.heightM,roofBase=Math.max(2,height-Math.min(1.9,height*.13));
  const floors=Math.max(1,Math.floor(st.stories??st.floors??roofBase/3.15));
  const tall=floors>=4,podium=Math.min(4.1,roofBase/floors*1.2),levels=[0,podium];
  for(let i=1;i<floors;i++)levels.push(podium+(roofBase-podium)*i/(floors-1));
  if(floors===1)levels[1]=roofBase;
  const fish=/funky fish/i.test(st.buildingClass??st.name),index=Number(st.name.match(/\d+$/)?.[0]??0);
  const wall=tall?0xe6d5b9:fish?[0xf1dbc5,0xd4dace,0xe9c7a7,0xc8d9d5][index%4]:0xe7ddc9;
  const trim=0xf2e3c7,roof=fish?[0xbdb7aa,0xcfcec0,0xa6b1b0][index%3]:0xb88868,glass=night?0xd5ac76:0x577778;
  const hip=/hip|pitched|tile|gable/i.test(st.roofType??'hip'),top=ground+height;
  const inset=hip?Math.min(2.8,height*.20):2.15;
  const cap=ring.map(([x,s],i)=>{
    const a=ring[(i+ring.length-1)%ring.length],b=ring[(i+1)%ring.length];
    const la=Math.hypot(x-a[0],s-a[1]),lb=Math.hypot(b[0]-x,b[1]-s);
    const nx1=(a[1]-s)/la,ns1=(x-a[0])/la,nx2=(s-b[1])/lb,ns2=(b[0]-x)/lb;
    const k=Math.min(inset/Math.max(.25,1+nx1*nx2+ns1*ns2),.30*Math.min(la,lb));
    const q=[x+(nx1+nx2)*k,s+(ns1+ns2)*k];
    return inOutline(q[0],q[1],ring)?q:[x,s];
  });
  const full=cap.map(([x,s])=>new T.Vector2(x,s));
  for(const tri of T.ShapeUtils.triangulateShape(full,[]))
    m.face(tri.map(i=>[cap[i][0],top,-cap[i][1]]),hip?roof:0xcfc8b9);
  for(let i=0;i<ring.length;i++){
    const [x,s]=ring[i],[bx,bs]=ring[(i+1)%ring.length],len=Math.hypot(bx-x,bs-s);
    if(len<.08)continue;
    const ux=(bx-x)/len,us=(bs-s)/len,nx=us,ns=-ux,cx=(x+bx)/2,cs=(s+bs)/2;
    const facesWater=[7,17,35,55,80].some(d=>shore.wetAt(cx+nx*d,cs+ns*d));
    const point=(t,y,d=0)=>[x+ux*t+nx*d,ground+y,-s-us*t-ns*d];
    function face(a,b,y0,y1,d,tint) {
      m.face([point(a,y0,d),point(b,y0,d),point(b,y1,d),point(a,y1,d)],tint);
    }
    face(0,len,0,roofBase,0,wall);
    const j=(i+1)%ring.length;
    const y=hip?top:ground+roofBase+.24;
    m.face([point(0,roofBase,0),point(len,roofBase,0),
      [cap[j][0],y,-cap[j][1]],[cap[i][0],y,-cap[i][1]]],hip?roof:trim);
    if(!hip)m.face([[cap[i][0],y,-cap[i][1]],[cap[j][0],y,-cap[j][1]],
      [cap[j][0],top,-cap[j][1]],[cap[i][0],top,-cap[i][1]]],wall);
    face(0,len,roofBase-.09,roofBase+.18,.10,trim);
    const bays=Math.max(1,Math.round(len/(facesWater?4.4:5.4))),bay=len/bays;
    if(bay<2.1)continue;
    for(let j=0;j<floors;j++){
      const low=levels[j],high=levels[j+1];
      const balcony=facesWater&&j>0,depth=balcony?.52:.11;
      face(0,len,low+.06,low+(balcony?.34:.18),depth,trim);
      if(balcony){
        m.face([point(0,low+.34,0),point(len,low+.34,0),point(len,low+.34,depth),point(0,low+.34,depth)],trim);
        face(0,len,low+1.03,low+1.15,depth,trim);
      }
      for(let k=0;k<bays;k++){
        const l=k*bay+bay*.14,r=(k+1)*bay-bay*.14;
        const sill=j===0?.39:low+.58,head=high-.44;
        face(l,r,sill,head,.035,glass);
        face((l+r)/2-.05,(l+r)/2+.05,sill,head,.067,trim);
        face(k*bay+.08,k*bay+(j===0?.40:.25),low+.16,high-.07,depth,trim);
        if(balcony)face((l+r)/2-.04,(l+r)/2+.04,low+.30,low+1.05,depth,trim);
      }
    }
  }
  return m.geometry();
}

// Two pale revetments visible at the west abutment in R28 loops/causeway-aerial.jpg.
// Constrain the 3D armour to these registered sample windows and the actual dry tip.
function armourCauseway(atlas,shore,add) {
  const west=-81.9338259734,north=26.56353718792,[lon,lat]=atlas.originWGS84;
  const x0=(west-lon)*99577.668394,s0=(north-lat)*110797.727083;
  const masks=[[[281,292],[340,306],[379,318],[400,342],[405,367],[369,376],[358,344],[309,316]],
    [[239,447],[312,452],[371,471],[359,496],[337,513],[291,505],[239,485]]];
  let n=0;
  for(const ring of masks){
    const xs=ring.map(p=>p[0]),ys=ring.map(p=>p[1]);
    for(let v=Math.min(...ys);v<=Math.max(...ys);v+=3.4)for(let u=Math.min(...xs);u<=Math.max(...xs);u+=3.4){
      const k=n++,px=u+signAt(k+5)*1.3,py=v+signAt(k+209)*1.3;
      if(!inOutline(px,py,ring))continue;
      const x=x0+px*.29951,s=s0-py*.29807;
      if(shore.wetAt(x,s))continue;
      add(x,s,{kind:'armour',index:k,base:shore.dryHeight(x,s)});
    }
  }
  const fringe=[[[3,220],[59,231],[100,247],[159,259],[215,276],[270,290],[310,300]],
    [[6,453],[61,463],[115,468],[171,481],[222,487]]];
  for(const line of fringe)for(let j=1;j<line.length;j++){
    const p=line[j-1],q=line[j];
    for(let k=0;k<3;k++){
      const index=j*13+k*151,x=x0+(p[0]+(q[0]-p[0])*k/3)*.29951;
      const s=s0-(p[1]+(q[1]-p[1])*k/3+signAt(index)*2)*.29807;
      if(!shore.wetAt(x,s))add(x,s,{kind:'abutmentScrub',index,base:shore.dryHeight(x,s)});
    }
  }
}

const styleOf=text=>{
  const v=(text??'').toLowerCase();
  const landUse=v.split('.')[0];
  const surveyed={'residential-lots':'lots','wooded-park-parcel':'woods','wooded-residential':'woodedHomes',
    'managed-scrub':'scrub','wooded-acreage':'woods','municipal-park':'park','residential-waterfront':'homes',
    'tidal-preserve':'preserve','open-platted-land':'lotsOpen','mixed-working-waterfront':'working','open-pass':'open',
    'surveyed-developed':'open','unsurveyed-bank':'open'};
  if(surveyed[landUse])return surveyed[landUse];
  if(/promenade|shopping frontage/.test(v))return 'marina';
  if(/fish houses/.test(v))return 'fish';
  if(/open berth|vacant commercial/.test(v))return 'cleared';
  if(/roadside strip|verge|across the road/.test(v))return 'verge';
  if(/wooded tract ends/.test(v))return 'homes';
  if(/substantial wooded|preserve|mangrove|wetland|state.park|tidal islands|tidal pass|tidal tree/.test(v))return 'preserve';
  if(/gulf|open bay|river water|open caloosahatchee/.test(v))return 'open';
  if(/wooded canal edge|control corridor|scattered homes|freshwater lots/.test(v))return 'sparse';
  if(/residential|houses|homes|lots|docks|seawall|developed|housing/.test(v))return 'homes';
  return 'woods';
};

// County road centreline survey (r28/loops/lee-roads.geojson), simplified
// in Bikini's compiled metres. Both residential streets have 50 ft of ROW.
const basinStreets=[
  [[715,1113],[716,1039],[717,1032],[722,1026],[729,1022],[736,1021],
    [843,1022],[858,1026],[885,1037],[892,1041],[898,1048],[901,1056],[900,1103]],
  [[469,817],[515,840],[545,853],[670,890],[693,895],[729,898],[876,905],[903,908],[918,913],
    [925,908],[932,911],[933,917],[929,922],[922,923],[916,940]]
];
function basinRoadClear(x,s,radius){
  for(const street of basinStreets)for(let i=1;i<street.length;i++){
    const [a,b]=street[i-1],dx=street[i][0]-a,ds=street[i][1]-b;
    const t=Math.max(0,Math.min(1,((x-a)*dx+(s-b)*ds)/(dx*dx+ds*ds)));
    if((x-a-t*dx)**2+(s-b-t*ds)**2<(8.6+radius)**2)return false;
  }
  return true;
}

// The local 125716 inventory identifies the crossing but gives no girder
// schedule. Render a cast-concrete finish within the existing slab, parapet
// and two bank-support envelopes. The lowest beam face keeps the original lip.
function elDoradoConcrete(model,x,s,h,length,width,clearance) {
  const w=width/2,L=length/2,sn=Math.sin(h),cs=Math.cos(h);
  const top=clearance+.58,low=top-.84,soffit=low+.48;
  const pt=(r,l,y)=>[x+cs*r+sn*l,y,-s+sn*r-cs*l];
  const run=(a,b,l0,l1,color,tip=color)=>model.face([
    pt(a[0],l0,a[1]),pt(a[0],l1,a[1]),pt(b[0],l1,b[1]),pt(b[0],l0,b[1])],color,tip);
  // One continuous section gives the two exterior beams and three interior
  // stems their own bottom, bevel, web and recessed concrete soffit.
  const profile=[[-w,top],[-w,low+.12],[-w+.09,low],[-w+.53,low],[-w+.68,low+.11],[-w+.71,soffit]];
  for(const r of [-2.0,0,2.0])profile.push([r-.35,soffit],[r-.23,low+.09],[r-.15,low],
    [r+.15,low],[r+.23,low+.09],[r+.35,soffit]);
  profile.push([w-.71,soffit],[w-.68,low+.11],[w-.53,low],[w-.09,low],[w,low+.12],[w,top]);
  for(let i=1;i<profile.length;i++){
    const a=profile[i-1],b=profile[i];
    if(a[1]===soffit && b[1]===soffit){
      // Transverse form joints provide a vanishing direction around the ski.
      const n=Math.round(length/3.65);
      for(let j=0;j<n;j++){
        const start=-L+length*j/n,end=-L+length*(j+1)/n;
        run(a,b,start,end-.047,j%4===1?0xc4ccc7:0xd6d9cd,0xa5b0a8);
        run(a,b,end-.047,end,0x7f8981);
      }
    }else{
      const outer=Math.abs(a[0])===w && a[0]===b[0],flat=a[1]===b[1];
      run(a,b,-L,L,outer?0xcac5b7:flat?0xaeb6af:a[1]>b[1]?0x7c8886:0x9ca39e,
        outer?0xacaa9d:flat?0xc0c3b7:0x566361);
    }
  }
  // Close both deck ends and its top; the retained asphalt overlays the top.
  for(const l of [-L,L])for(let i=1;i<profile.length;i++){
    const [r0,y0]=profile[i-1],[r1,y1]=profile[i];if(r1===r0)continue;
    model.face([pt(r0,l,y0),pt(r1,l,y1),pt(r1,l,top),pt(r0,l,top)],0xb8baac);
  }
  run([-w,top],[w,top],-L,L,0xb5b0a1);
  for(const side of [-1,1]){
    const r=side*(w-.22),outer=r+side*.16,inner=r-side*.16;
    run([inner,top],[inner,top+.68],-L,L,0xb7b7a8);
    run([inner,top+.68],[outer,top+.68],-L,L,0xe3dccb);
    run([outer,top+.68],[outer,top+.55],-L,L,0xe0dbce,0xbcbfb8);
    run([outer,top+.12],[outer,top],-L,L,0xa3a59b,0x757d76);
    const n=12;
    for(let j=0;j<n;j++){
      const start=-L+j*length/n,end=-L+(j+1)*length/n,a=[outer,top+.55],b=[outer,top+.12];
      run(a,b,start,end-.055,j%3===1?0xc5c6ba:0xcfcfc1,0xbcbfb3);
      run(a,b,end-.055,end,0x989e95);
    }
    for(const l of [-L,L])model.face([pt(inner,l,top),pt(outer,l,top),pt(outer,l,top+.68),pt(inner,l,top+.68)],0xb6b9ad);
  }
  // These bands align with the original box supports, including their
  // submerged foot and bearing width. The centre of the canal stays open.
  for(let d=-L+3;d<L;d+=26){
    if(Math.abs(d)<16)continue;
    const u=width*.34,half=.825,ring=[[-u,d-half],[u,d-half],[u,d+half],[-u,d+half]];
    for(let j=0;j<4;j++){
      const [a,b]=ring[j],[c,e]=ring[(j+1)%4];
      const band=(lo,hi,color,tip)=>model.face([pt(a,b,lo),pt(c,e,lo),pt(c,e,hi),pt(a,b,hi)],color,tip);
      band(-.5,.43,0x707f72,0xa8ac95);
      band(.43,low-.34,0xc5c3b4,0xa6ada5);
      band(low-.34,low-.10,0x818a82,0xb0b5a9);
      band(low-.10,low+.10,0x515d58,0x747e71);
      band(low+.10,clearance+.5,0xb7b9aa,0xa1a799);
    }
    for(const y of [-.5,clearance+.5])model.face(ring.map(([r,l])=>pt(r,l,y)),0xb1b3a5);
    // The end diaphragm connects the visible ribs above the bank bearing.
    run([-w+.65,low+.11],[w-.65,low+.11],d-.49,d+.49,0x8c968d);
    for(const l of [d-.49,d+.49])model.face([pt(-w+.65,l,low+.11),pt(w-.65,l,low+.11),
      pt(w-.65,l,soffit),pt(-w+.65,l,soffit)],0x89938a,0x68776e);
  }
}

// Roof centres, eave spans (metres) and inland bearings read from the
// north-up 2025 county plates in r28/gator/shores. Apply these windows in
// geographic space so the long and short starts share the same lots.
function surveyedSloughHomes(atlas,add) {
  const [lon,lat]=atlas.originWGS84,windows=[];
  function plate(west,north,dy,extent,roofs) {
    const x0=(west-lon)*99577.668394,s0=(north-lat)*110797.727083,dx=1.118152;
    windows.push([x0+extent[0]*dx,s0-extent[3]*dy,x0+extent[2]*dx,s0-extent[1]*dy]);
    for(const [u,v,w,d,deg,variant] of roofs){
      add(x0+u*dx,s0-v*dy,{kind:'surveyedHome',w,d,heading:deg*Math.PI/180,variant,freshRoof:true});
    }
  }
  // km03 includes the two detached roofs across the southern grassy lots.
  plate(-81.961959957,26.729092803,1.111228,[551,151,803,278],[
    [586,168,15,23,-25,3],[569,241,13,20,-24,1],
    [726,248,19,20,155,3],[784,215,17,23,153,1]]);
  // km11 straddles El Dorado. The block next to the bridge has open lots,
  // with the built row set back along the first cross street.
  plate(-82.031871557,26.700589565,1.111497,[515,34,849,182],[
    [529,62,14,22,-4,1],[548,67,14,18,3,0],[677,68,18,22,-2,3],
    [704,68,17,20,-6,0],[763,44,21,19,0,3],[533,154,19,22,180,2],
    [557,154,14,18,185,1],[578,155,15,21,179,1],[623,154,17,23,178,0],
    [671,154,20,20,181,3],[729,162,18,18,158,0],[761,175,18,18,179,3]]);
  return (x,s)=>windows.some(([west,south,east,north])=>x>=west&&x<=east&&s>=south&&s<=north);
}

// R28 harbour-survey/aerial-0000-0445.jpg, registered 860 × 728 NAIP.
// These are centres of roofs and crowns behind the partly graded frontage.
// Pixel axes are east and south. The scale uses the compiler's local datum.
function harbourBackshore(atlas,add) {
  const x0=(-82.01320303337-atlas.originWGS84[0])*99577.668394;
  const s0=(26.54677103558-atlas.originWGS84[1])*110797.727083;
  const point=([x,y])=>[x0+x*.715617132,s0-y*.71182682];
  const roofs=[
    [20,197,17,29],[53,189,14,17],[84,183,18,18],[113,173,17,19],[151,159,14,24],[192,145,14,19],
    [19,127,16,27],[52,107,16,24],[93,96,18,25],[128,91,17,27],[163,75,17,26],[200,66,16,26],[236,58,15,24],
    [315,154,18,20],[296,190,17,19],[275,228,16,21],[215,329,17,23],[192,354,17,22],
    [13,378,16,23],[51,375,17,19],[90,372,19,21],[125,370,17,19],[158,365,15,23],
    [30,461,17,25],[68,459,16,22],[110,451,19,23],[146,441,17,24],[180,435,17,22]
  ];
  roofs.forEach(([px,py,w,d],i)=>add(...point([px,py]),{kind:'backHouse',variant:i%4,w:w*.7156,d:d*.712,
    heading:(i<13?-14:i<18?27:3)*Math.PI/180}));
  const crowns=[[12,215],[37,156],[64,150],[104,138],[141,124],[169,115],[209,108],[246,97],
    [268,90],[288,82],[318,85],[331,102],[338,121],[322,179],[303,215],[289,242],[267,298],
    [258,325],[232,359],[211,395],[214,424],[177,393],[130,406],[74,414],[25,420],[347,59],
    [328,33],[299,23],[273,36],[239,39],[74,130],[222,46],[7,73],[115,50],[204,24]];
  crowns.forEach(([px,py],i)=>add(...point([px,py]),{kind:'backTree',tree:i%3?'palm':'oak',index:i}));
  const road=[[345,0],[354,29],[348,79],[350,116],[343,156],[329,193],[303,250],[274,305],[240,363],[221,402],
    [196,409],[156,407],[115,410],[67,415],[10,419]];
  for(let i=1;i<road.length;i++){
    const a=point(road[i-1]),b=point(road[i]);
    add((a[0]+b[0])/2,(a[1]+b[1])/2,{kind:'localRoad',heading:frame(a,b),length:Math.hypot(a[0]-b[0],a[1]-b[1])});
  }
  const parcel=[[376,25],[452,4],[562,3],[626,9],[513,80],[507,123],[466,184],[424,188],[406,211],[352,181],[367,141],[369,86]].map(point);
  add(...point([440,103]),{kind:'gradedParcel',parcel});
  // The southwest exit looks across the South Spreader to a continuous
  // preserve fringe. Follow the measured aerial edge, including its indentation.
  for(let i=0;i<53;i++){
    const px=i*15,edge=px<345?556:px<560?542:535;
    for(let j=0;j<3;j++)add(...point([px+4*j,edge+15*j+8*signAt(i)]),
      {kind:'backTree',tree:j===1?'oak':'brush',index:i+j,wetland:true});
  }
}

// Lee County's 2025 Matlacha plate, top-left origin in source pixels.
// Only two complete pitched roof silhouettes are legible on the west approach.
function matlachaYards(atlas,add) {
  const west=(-82.069317162515-atlas.originWGS84[0])*99577.668394;
  const north=(26.633740261551-atlas.originWGS84[1])*110797.727083;
  const point=([u,v])=>[west+u*.250173872,north-v*.248828229];
  const lots=[];
  function yard(lot,apron,eaves,peak,eaveM,peakM,roofColor,soilColor) {
    const outline=lot.map(point),roof=eaves.map(point),top=point(peak);
    lots.push(outline);
    add(...top,{kind:'matlachaYard',apron:apron.map(point),roof,top,eaveM,peakM,roofColor,soilColor});
  }
  yard([[62,785],[144,699],[175,679],[242,727],[291,785],[184,926],[71,937],[30,900]],
    [[165,707],[181,700],[231,738],[276,785],[235,843],[184,854],[165,838],[177,823],[166,781],[131,768]],
    [[119,782],[100,806],[134,834],[154,808]],[130,809],2.4,4.1,0xeae8dd,0xd0c9b7);
  yard([[349,850],[389,882],[411,911],[419,936],[346,1010],[285,981],[273,961]],
    [[354,881],[383,899],[397,930],[342,986],[302,965],[340,921]],
    [[373,898],[359,915],[382,933],[397,916]],[385,910],2.2,3.4,0xbcb9a9,0xd9d2c1);
  const [minX,maxS]=point([30,679]),[maxX,minS]=point([419,1010]);
  return (x,s)=>x>=minX && x<=maxX && s>=minS && s<=maxS && lots.some(ring=>inOutline(x,s,ring));
}

function drawMatlachaYard(model,site) {
  const {apron,roof,top,eaveM,peakM,roofColor,soilColor}=site;
  const at=([x,s],height)=>[x,ground+height,-s];
  const contour=apron.map(([x,s])=>new T.Vector2(x,s));
  for(const triangle of T.ShapeUtils.triangulateShape(contour,[]))
    model.face(triangle.map(i=>at(apron[i],.035)),soilColor);
  // A single unarticulated base under each roof. Elevations are conservative
  // visual estimates; the nadir plate resolves neither openings nor occupancy.
  for(let i=0;i<roof.length;i++){
    const a=roof[i],b=roof[(i+1)%roof.length];
    model.face([at(a,0),at(b,0),at(b,eaveM),at(a,eaveM)],0xa4a098);
    model.face([at(a,eaveM),at(b,eaveM),at(top,peakM)],roofColor);
  }
}

export function createAtlasFurniture(course,shore,night,tileSize,groundPaint) {
  const atlas=course.atlas,sites=new Map(),models=new Map(),paint=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  let homePaint;
  function homeMaterial(){
    if(!homePaint){
      homePaint=paint.clone();
      if(night)homePaint.onBeforeCompile=shader=>{
        shader.vertexShader='attribute float roomLight; varying float windowLight;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nwindowLight=roomLight;');
        shader.fragmentShader='varying float windowLight;\n'+shader.fragmentShader.replace('#include <opaque_fragment>','outgoingLight+=windowLight*vec3(.84,.46,.19);\n#include <opaque_fragment>');
      };
      if(typeof document!=='undefined' && typeof document.createElementNS==='function'){
        const map=new T.TextureLoader().load(new URL('./canal-house-finishes.png',import.meta.url).href);
        map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
        homePaint.map=map;
      }
    }
    return homePaint;
  }
  const jacket=new T.MeshLambertMaterial(),lamp=new T.MeshBasicMaterial();
  const flowTime={value:0},flowPaint=new T.MeshLambertMaterial({side:T.DoubleSide,color:0xbed9cd});
  flowPaint.onBeforeCompile=shader=>{
    shader.uniforms.flowTime=flowTime;
    shader.vertexShader='varying vec2 spillUv;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nspillUv=uv;');
    shader.fragmentShader='varying vec2 spillUv; uniform float flowTime;\n'+shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\nfloat braid=.5+.5*sin(19.*spillUv.x+2.*sin(8.*spillUv.y-flowTime*6.));'+
      'float lace=.5+.5*sin(spillUv.y*16.-flowTime*7.+braid*5.);'+
      'if(spillUv.y>.60 && lace+braid<1.08)discard; diffuseColor.rgb*=mix(.40,1.05,braid*.55+lace*.45);');
  };
  const makeGeometry=(key,make)=>{if(!models.has(key))models.set(key,make());return models.get(key);};
  const keyAt=(x,s)=>Math.floor(x/tileSize)+','+Math.floor(s/tileSize);
  function add(x,s,feature) {
    const key=keyAt(x,s);if(!sites.has(key))sites.set(key,[]);
    sites.get(key).push({...feature,x,s});
  }
  if(course.id===customShop.courseId){
    const cabin=customShop.cabin;
    add(cabin.x,cabin.s,{kind:'hajiShop',heading:cabin.heading});
  }
  if(course.id==='harbour' && atlas.originWGS84)harbourBackshore(atlas,add);
  if(course.id==='bikini' && atlas.originWGS84)armourCauseway(atlas,shore,add);
  const inMatlachaYard=course.id==='gator-gulf' && atlas.originWGS84 ? matlachaYards(atlas,add) : null;
  const inHomeSurvey=atlas.originWGS84 && ['gator-endurance','gator-gulf','weir-run'].includes(course.id)
    ?surveyedSloughHomes(atlas,add):null;
  surveyGatorLawn(course,shore,add);
  const inWeirSurvey=weirNineSurvey(course,shore,add,inOutline);
  for(const dock of courseDocks(course))add(dock.x,dock.s,{...dock,kind:'surveyedDock'});
  for(const home of atlas.shoreHomes??[])add(home.x,home.s,{...home,kind:'surveyedHome'});
  const mouthHomes=course.id===palacoMouth.course?palacoMouth.homes:[];
  if(mouthHomes.length){
    // These two corner buildings exceed the original generic house envelope.
    // Their complete county footprints are dry on the river entrance lots.
    for(const home of mouthHomes)add(home.x,home.s,{...home,kind:'surveyedHome',survey:home});
    palacoMouth.trees.forEach((tree,index)=>add(tree.x,tree.s,{...tree,kind:'backTree',index}));
  }
  const surveyedBuildings=atlas.structures.filter(st=>st.kind==='marinaBuilding' && st.outline?.length>=3);
  const hasFish=surveyedBuildings.some(st=>/funky fish/i.test(st.buildingClass??st.name));
  const reserved=[];
  function reserve(a,b,half,plantedHalf=half) {
    const dx=b[0]-a[0],ds=b[1]-a[1],sq=dx*dx+ds*ds;
    if(sq)reserved.push({x:a[0],s:a[1],dx,ds,sq,half,plantedHalf});
  }
  for(const c of atlas.connectors){
    const h=frame(c.from,c.to),sn=Math.sin(h),cs=Math.cos(h),run=atlasRampGeometry(c).length+38;
    reserve([c.from[0]-sn*run,c.from[1]-cs*run],[c.to[0]+sn*42,c.to[1]+cs*42],c.width/2+5);
  }
  function clear(x,s,radius,surveyed=false) {
    if(inMatlachaYard?.(x,s))return false;
    if(surveyedBuildings.some(st=>inOutline(x,s,st.outline)))return false;
    for(const z of reserved){
      const t=Math.max(0,Math.min(1,((x-z.x)*z.dx+(s-z.s)*z.ds)/z.sq));
      if((x-z.x-t*z.dx)**2+(s-z.s-t*z.ds)**2<(radius+(surveyed?z.plantedHalf:z.half))**2)return false;
    }
    return true;
  }
  // Place lots and vegetation from the travel side of the measured line.
  // A ray has to leave actual water before it can acquire a frontage.
  let station=0,next=9;
  for(let i=1;i<atlas.line.length;i++) {
    const [x,s]=atlas.line[i-1],[ex,es]=atlas.line[i],length=Math.hypot(ex-x,es-s);
    if(!length)continue;
    const nx=(ex-x)/length,ns=(es-s)/length;
    for(;next<station+length;next+=19) {
      const run=atlas.bankRuns.find(r=>next>=r.fromM && next<=r.toM);
      if(!run)continue;
      for(const side of [-1,1]) {
        const style=styleOf(side<0?run.left:run.right);
        if(style==='open' || style==='cleared' || (style==='marina' && surveyedBuildings.length) || (style==='fish' && hasFish))continue;
        const along=next-station;
        add(x+along*nx,s+along*ns,{kind:'frontage',style,side,nx,ns,seawall:/seawall/i.test(side<0?run.left:run.right),freshRoof:next<atlas.freshUntilM,dock:run.dock?.[side<0?0:1],index:Math.floor(next/19)});
      }
    }
    station+=length;
  }
  for(const g of municipalGates(course))add(g.x,g.s,{...g,kind:'gate'});
  for(const c of atlas.connectors){
    const heading=frame(c.from,c.to),{length,height}=atlasRampGeometry(c),from=c.from;
    const toe=[from[0]-Math.sin(heading)*length,from[1]-Math.cos(heading)*length];
    add(...toe,{kind:'ramp',c,heading,length,height});
  }
  for(const st of atlas.structures){
    if(st.kind==='marinaBuilding' && st.outline?.length)for(let j=0;j<st.outline.length;j++)
      reserve(st.outline[j],st.outline[(j+1)%st.outline.length],3);
    if(st.kind==='causeway' || st.kind==='bridge' || st.kind==='boulevard'){
      const sn=Math.sin(st.heading),cs=Math.cos(st.heading);
      const line=st.line??[[st.x-sn*st.length/2,st.s-cs*st.length/2],[st.x+sn*st.length/2,st.s+cs*st.length/2]];
      for(let i=1;i<line.length;i++)reserve(line[i-1],line[i],st.width/2+(st.kind==='causeway'?23:5),st.width/2+.6);
    }
    const pier=st.kind==='bridge' && st.pierMode!=='surveyed' && st.length>=16 && (st.clearanceM??0)>2 &&
      !atlas.line.slice(1).some(([x,s],i)=>{
        const p=atlas.line[i],dx=x-p[0],ds=s-p[1],sq=dx*dx+ds*ds;
        const t=sq?Math.max(0,Math.min(1,((st.x-p[0])*dx+(st.s-p[1])*ds)/sq)):0;
        return Math.hypot(st.x-p[0]-t*dx,st.s-p[1]-t*ds)<20;
      });
    add(st.x,st.s,{kind:'structure',st,pier});
  }
  for(const gap of atlas.drySpans??[]){
    if(!gap.line?.length)continue;
    const a=gap.line[0],b=gap.line.at(-1);
    const x=(a[0]+b[0])/2,s=(a[1]+b[1])/2,h=frame(a,b)+Math.PI/2;
    if(gap.name==='Gator Slough Weir 9' && !gap.road && gap.crestLine?.length>1){
      // The rendered crest is 1.4 m wide and follows the surveyed line.
      // The launch and landing already have their own wider clear corridor.
      for(let j=1;j<gap.crestLine.length;j++)reserve(gap.crestLine[j-1],gap.crestLine[j],4.7);
    } else reserve([x-38*Math.sin(h),s-38*Math.cos(h)],[x+38*Math.sin(h),s+38*Math.cos(h)],Math.hypot(a[0]-b[0],a[1]-b[1])/2+4);
    add(x,s,{kind:'crossing',gap,a,b});
  }
  let brushRadius;
  function crownRadius() {
    if(brushRadius===undefined) {
      const pos=makeGeometry('brush',()=>thicketModel(1,true)).attributes.position;
      brushRadius=0;
      for(let i=0;i<pos.count;i++)brushRadius=Math.max(brushRadius,Math.hypot(pos.getX(i),pos.getZ(i)));
    }
    return brushRadius;
  }
  function* assemble(ix,iz,group,include,ramps,owned,instances) {
    addPalacoSeawalls(course.id,ix,iz,tileSize,group,include,paint,owned,shore.dryHeight);
    const batches=new Map(),roads=new Map(),pavement=new Model();
    let matlacha,basinYards,gatorLawn,surveyedHouses;
    const transform=new T.Object3D();
    function put(key,x,y,s,h,sx=1,sy=1,sz=1,tint=0xffffff) {
      const batch=batches.get(key)??[];batches.set(key,batch);
      transform.position.set(x,y,-s);transform.rotation.set(0,-h,0);transform.scale.set(sx,sy,sz);transform.updateMatrix();
      batch.push([transform.matrix.clone(),tint]);
    }
    function plantBrush(x,y,s,h,sx,sy,sz,exclusion,surveyed=false) {
      if(!clear(x,s,exclusion,surveyed))return;
      const radius=crownRadius()*Math.max(sx,sz);
      const edge=shore.nearestWetBank?.(x,s,radius+.12);
      if(edge) {
        const move=radius+.12-edge.distance,px=x+edge.nx*move,ps=s+edge.ns*move;
        if(!surveyed && clear(px,ps,exclusion) && !shore.wetAt(px,ps) && !shore.nearestWetBank(px,ps,radius+.06)) {
          x=px;s=ps;
        } else {
          // Fit narrow parcels and surveyed abutments at their original root.
          const scale=Math.min(1,Math.max(0,edge.distance-.06)/radius);
          if(scale===0)return;
          sx*=scale;sz*=scale;
        }
      }
      put('brush',x,y,s,h,sx,sy,sz);
    }
    if(course.id==='yacht-club')buildFlamingoHomes(ix,iz,tileSize,group,include,owned,homeMaterial,shore,night);
    if(course.id==='bikini')yield* buildBikiniFrontage(ix,iz,tileSize,group,include,owned,paint,homeMaterial,night,put);
    function furniture(spot) {
      const {nx,ns,index,style,side}=spot,dx=side*ns,ds=-side*nx;
      if(!shore.wetAt(spot.x,spot.s))return;
      const bank=shore.bankRay(spot.x,spot.s,dx,ds,style==='preserve'?180:140);
      if(!bank)return;
      // A generated shoreline lot includes its inland house, planting and waterward dock.
      if(course.id==='bikini' && [1,4,8,16].some(depth=>hasBikiniParcel(bank.x+depth*dx,bank.s+depth*ds)))return;
      const {x,s}=bank,heading=Math.atan2(dx,ds),offset=(depth,lateral)=>[x+dx*depth+nx*lateral,s+ds*depth+ns*lateral];
      function place(key,depth,lateral,y,size=1,angle=heading,stretch=size) {
        const [px,ps]=offset(depth,lateral);
        if(course.id==='yacht-club' && key.startsWith('house') && onFlamingoHomeParcel(px,ps,inOutline))return;
        if(inWeirSurvey?.(px,ps))return;
        if(course.id==='bikini' && hasBikiniParcel(px,ps))return;
        if((key==='palm'||key==='oak'||key==='brush') && mouthHomes.some(home=>inOutline(px,ps,home.parcelOutline)))return;
        if(key.startsWith('house') && inHomeSurvey?.(px,ps))return;
        const radius=key==='dock'?7:key==='boat'?5:key.startsWith('marina')?16:key.startsWith('house')?9:key.startsWith('fish')?7:5;
        if(key==='brush')plantBrush(px,y,ps,angle,size,stretch,size,radius*size);
        else if(clear(px,ps,radius*size))put(key,px,y,ps,angle,size,stretch,size);
      }
      const seed=Math.abs(signAt(index*3+side)),variant=Math.abs(index+side)%4;
      const lowLots=style==='lots'||style==='lotsOpen'||style==='woodedHomes';
      const natural=['woods','preserve','verge','scrub','park'].includes(style);
      if(natural || lowLots || (style==='sparse' && index%4)){
        const density=lowLots?(index%3===0?3:1):style==='verge'?3:style==='preserve'?11:8;
        for(let i=0;i<density;i++) {
          const r=Math.abs(signAt(index*13+i*167+side)),depth=1.8+i*(natural?3.5:4.5)+r*2;
          const lateral=signAt(index*7+i*31)*10;
          if(shore.wetAt(...offset(depth,lateral)))continue;
          const canopy=i>0 && r>.55 && style!=='scrub'?'oak':'brush';
          place(canopy,depth,lateral,ground,canopy==='oak'?.62+r*.48:1.48+r*2.2,
            r*tau+i,canopy==='oak'?.60+r*.47:1.00+r*.92);
        }
        // Open Gator lots retain their grassy setback and thin wild fringe.
        // Only the scattered houses recorded inland receive a roof here.
        if(!lowLots || style==='lotsOpen'||index%5!==1)return;
        const key='house'+variant+(spot.freshRoof?':fresh':''),depth=21+seed*14;
        if(!shore.wetAt(...offset(depth,0))){
          makeGeometry(key,()=>waterfrontBuilding('house',variant,night,spot.freshRoof));place(key,depth,0,ground);
        }
        return;
      }
      const type=style==='marina'?'marina':style==='fish'?'fish':'house';
      if(type==='marina' && index%2)return;
      if(course.id==='bikini' && type==='house' && x>500 && x<960 && s>866 && s<1115){
        // Sandy Circle / Edith Esplanade. Bank sides are the city's actual
        // polygon. Patio depths and side gardens follow the nearby Mikado and
        // El Dorado housing forms; they are approximate within the block.
        const ray=l=>shore.bankRay(spot.x+nx*l,spot.s+ns*l,dx,ds,140);
        const reach=8.9,left=ray(-reach),right=ray(reach);
        if(!left || !right || Math.max(Math.abs(left.distance-bank.distance),Math.abs(right.distance-bank.distance))>8)return;
        const span=Math.hypot(right.x-left.x,right.s-left.s),ux=(right.x-left.x)/span,us=(right.s-left.s)/span;
        const vx=side*us,vs=-side*ux,h=Math.atan2(vx,vs);
        const point=(l,d)=>[x+ux*l+vx*d,s+us*l+vs*d];
        const center=12.4+seed*6.8,lateral=signAt(index+57)*1.25;
        const width=[14.9,11.6,16.5,13.3][variant],depth=[10.1,13.3,10.7,12.3][variant];
        const [hx,hs]=point(lateral,center),r=Math.hypot(width,depth)/2;
        if(!clear(hx,hs,r) || !basinRoadClear(hx,hs,r))return;
        if([-1,1].some(i=>[-1,1].some(j=>shore.wetAt(...point(lateral+i*width/2,center+j*depth/2)))))return;
        const key='house'+variant;makeGeometry(key,()=>canalHouse(variant,night));
        put(key,hx,shore.dryHeight(hx,hs),hs,h,width/12.24,.94+seed*.15,depth/8.55);
        basinYards??=new Model();
        const yard=basinYards,at=(l,d,y)=>{const [x,s]=point(l,d);return [x,y,-s];};
        function terrace(l,r,lo,hi,tint){
          if([l,r].some(k=>[lo,hi].some(d=>shore.wetAt(...point(k,d)))))return;
          yard.face([at(l,lo,ground+.038),at(r,lo,ground+.038),at(r,hi,ground+.038),at(l,hi,ground+.038)],tint);
        }
        const paving=[0xb7a792,0xc2b8a2,0xc7b197,0xb3b5a3][variant],room=center-depth*.47;
        const walk=variant%2?-.33*width:.29*width;
        terrace(-width*.43,width*.43,Math.max(3.1,room-2.1),room+1.1,paving);
        terrace(walk-.61,walk+.61,2.85,Math.max(3.1,room-2.1),paving);
        if(variant!==1){
          const k=variant%2?-1:1,edge=k*(width*.48+.68);
          const lo=Math.max(3.6,room-2.2),hi=center+.6;
          const crown=(l,d,y)=>at(edge+l,d,y+ground);
          // Trimmed side hedge and mulched strip stop at the patio entrance.
          terrace(edge-.69,edge+.69,lo-.32,hi+.30,0x786e55);
          for(const q of [-1,1]){
            const colour=q===1?0x556c47:0x64774d;
            yard.face([crown(q*.46,lo,.06),crown(q*.46,hi,.06),crown(q*.41,hi,1.09),crown(q*.39,lo,.88)],0x3c513c,colour);
          }
          yard.face([crown(-.39,lo,.88),crown(.39,lo,.88),crown(.41,hi,1.09),crown(-.41,hi,1.09)],0x82905b,0x657c51);
          yard.face([crown(-.46,lo,.06),crown(.46,lo,.06),crown(.39,lo,.88),crown(-.39,lo,.88)],0x435a41,0x788953);
        }
        // The right bankRun records seawalls. Three shoreline samples keep
        // the cap on the wet/dry boundary even as the canal mouth bends.
        if(side>0 || (bank.distance>14 && index%3!==0 && shore.wetAt(...offset(-6,.1)))){
          drawSeawall(yard,[left,bank,right].map(b=>({x:b.x,z:-b.s,nx:vx,nz:-vs,
            grade:shore.dryHeight(b.x+2.1*vx,b.s+2.1*vs)})));
        }
        if(variant!==1){
          const size=.69+seed*.31,d=3.8+2.4*seed,l=variant===2?-6.5:6.3;
          // A root projected across the bank has no supported planting site.
          if(!shore.wetAt(...offset(d,l))){
            const key='Bikini yard sabal';
            makeGeometry(key,()=>palmModel(1,false));
            place(key,d,l,ground,size,seed*tau+.58*signAt(index*7+side),
              size*(.93+.17*Math.abs(signAt(index*17+side))));
          }
        }
        if(variant===1 || variant===3){
          const [tx,ts]=point(-width*.37,center+depth*.49+2);
          if(clear(tx,ts,4) && basinRoadClear(tx,ts,3) && !shore.wetAt(tx,ts))put('oak',tx,ground,ts,h,.70,.79,.70);
        }
        if(bank.distance>14 && index%3!==0 && shore.wetAt(...offset(-6,.1))){
          place('dock',.25,-3,0);
          if(index%6===1 && shore.wetAt(...offset(-4,1)))place('boat',-3.7,.4,0,.94,heading+Math.PI/2);
        }
        return;
      }
      const inland=type==='marina'?15:9;
      if(shore.wetAt(...offset(inland,0)) || [-1,1].some(k=>shore.wetAt(...offset(inland-4,k*(type==='marina'?11:5)))))return;
      const hasDock=spot.dock!==false && bank.distance>14 && shore.wetAt(...offset(-6,.1)) && (style==='marina'||index%3!==0);
      if(spot.seawall || hasDock){
        const sides=[-8,8].map(along=>shore.bankRay(spot.x+along*nx,spot.s+along*ns,dx,ds,140));
        // At a junction either lateral ray may see the opposite bank. Leave
        // that mouth open instead of joining unrelated shore segments.
        if(sides.every(end=>end && Math.abs(end.distance-bank.distance)<4)){
          basinYards??=new Model();
          drawSeawall(basinYards,[sides[0],bank,sides[1]].map(b=>({x:b.x,z:-b.s,nx:dx,nz:-ds,
            grade:shore.dryHeight(b.x+2.1*dx,b.s+2.1*ds)})));
        }
      }
      if(!atlas.shoreHomes || type!=='house'){
        const key=type+variant+(type==='house'&&spot.freshRoof?':fresh':'');
        makeGeometry(key,()=>waterfrontBuilding(type,variant,night,spot.freshRoof));
        place(key,inland,0,ground);
      }
      place('palm',3.6,6.8,ground,.68+seed*.36,seed*tau);
      if(hasDock) {
        place('dock',.25,-3,0);
        if((type==='marina'||index%6===1) && shore.wetAt(...offset(-4,1)))place('boat',-3.7,.4,0,.94,heading+Math.PI/2);
      }
    }
    function pins(g) {
      const h=Math.atan2(g.nx,g.ns);
      if(g.finish) {
        const banner=new Model(),count=Math.max(8,Math.ceil(g.width/1.0));
        const point=(u,v)=>[(u-.5)*g.width,3.96-.35*Math.sin(Math.PI*u)-v,0];
        for(let i=0;i<count;i++){
          const u=i/count,v=(i+1)/count;
          banner.face([point(u,0),point(v,0),point(v,.045),point(u,.045)],0x776e55);
          if(i%2===0)banner.face([point(u,.045),point(v,.045),point((u+v)/2,.56)],i%4?0x29373e:0xf4ecd9);
        }
        if (course.id === 'gator-gulf') {
          // High bands mark the post axes above the final citrus pickup.
          for (const side of [-1, 1]) {
            const x = side * g.width / 2;
            const band = (low, high, beam, tint) =>
              banner.box(x, (low + high) / 2, 0, beam, high - low, .16, tint);
            const ink = 0x152b38, pearl = 0xfff6df;
            band(4.46, 8.80, .22, ink);
            band(8.80, 9.60, .46, pearl);
            band(9.60, 10.20, 1.36, side < 0 ? 0xb64435 : 0x126b53);
            band(10.20, 10.75, 1.36, pearl);
            if (side < 0) {
              band(10.75, 11.55, 1.36, ink);
            } else {
              banner.face([[x - .68, 10.75, 0], [x + .68, 10.75, 0], [x, 11.55, 0]], ink);
            }
          }
        }
        const geom=banner.geometry(),mesh=new T.Mesh(geom,paint);
        mesh.name='Timing line pennants';mesh.position.set(g.x,0,-g.s);mesh.rotation.y=-h;
        include(mesh);group.add(mesh);owned.push(geom);
      }
      for(const {side,x,s,dry} of gatePins(course,g)) {
        if(dry) {
          const bank=shore.bankRay(g.x,g.s,g.ns,-g.nx,25);
          const post=bank.distance+2.55, tip=bank.distance+.40;
          const bx=g.x+g.ns*post, bs=g.s-g.nx*post, base=shore.dryHeight(bx,bs);
          const key='Weir 9 bank flag';
          makeGeometry(key,()=>bankDirectionFlag(post,tip,g.width/2-.40,base));
          put(key,bx,base,bs,h);
          if(night)put('lamp',bx,8.60,bs,h,.22,.23,.22,0x64edbc);
          continue;
        }
        const key=['mark',side,!!g.branch,!!g.finish].join('/');
        makeGeometry(key,()=>mark(side<0,g.branch,g.finish,night));
        put(key,x,0,s,h);
        if(night)put('lamp',x,g.finish?3.6:3.68,s,h,.22,.23,.22,g.branch?0xffc34d:side<0?0xff6350:0x64edbc);
      }
    }
    function slips(st) {
      const sn=Math.sin(st.heading),cs=Math.cos(st.heading);
      const at=(l,r)=>[st.x+sn*l+cs*r,st.s+cs*l-sn*r];
      const inside=([x,s])=>{
        let hit=false;
        for(let i=0,j=st.outline.length-1;i<st.outline.length;j=i++){
          const [a,b]=st.outline[i],[c,d]=st.outline[j];
          if((b>s)!==(d>s) && x<(c-a)*(s-b)/(d-b)+a)hit=!hit;
        }
        return hit;
      };
      for(let l=-st.length*.5+2;l<st.length*.5-2;l+=4){
        const [x,s]=at(l,0);
        if(inside(at(l-2,0))&&inside(at(l+2,0)))put('box',x,boardingDeckY-.195,s,st.heading,2.1,.39,4.03,0xae977b);
      }
      for(let l=-st.length*.5+6;l<st.length*.5-6;l+=9)for(const side of [-1,1]){
        const r=side*st.width*.18;
        if(!inside(at(l,side*st.width*.38)))continue;
        const [x,s]=at(l,r);
        put('box',x,boardingDeckY-.15,s,st.heading,2*Math.abs(r),.3,1.38,0xb09a7a);
        const [px,ps]=at(l,2*r);
        put('box',px,.63,ps,st.heading,.32,2.45,.32,0x77684e);
        const [bx,bs]=at(l+3.05,r*1.06);
        if(inside(at(l+4.4,r*1.06+4)) && inside(at(l+1.5,r*1.06-4)))
          {
            const key=(Math.round(l)+side)%3?'berthed cruiser':'berthed express';
            makeGeometry(key,()=>berthBoat(key==='berthed express'?1:0));
            put(key,bx,0,bs,st.heading+side*Math.PI/2,1.52,1.46,1.60);
          }
      }
    }
    function carriageway(st,pier) {
      const h=st.heading,sn=Math.sin(h),cs=Math.cos(h),half=st.width/2,L=st.length/2;
      const clearance=st.clearanceM??(Number.isFinite(st.heightM)?st.heightM-.68:.85);
      const [a,b]=st.endClearanceM??[clearance,clearance];
      const model=roads.get(st.name)??new Model();roads.set(st.name,model);
      const pt=(r,l,y)=>[st.x+cs*r+sn*l,y,-st.s+sn*r-cs*l];
      const height=l=>a+(b-a)*(l+L)/st.length;
      const box=(r0,r1,l0,l1,y0,y1,color)=>{
        const at=(r,l,y)=>pt(r,l,height(l)+y);
        const q=[at(r0,l0,y0),at(r1,l0,y0),at(r1,l1,y0),at(r0,l1,y0)];
        const top=[at(r0,l0,y1),at(r1,l0,y1),at(r1,l1,y1),at(r0,l1,y1)];
        model.face(top,color);model.face(q.slice().reverse(),color);
        for(let i=0;i<4;i++){const j=(i+1)%4;model.face([q[i],q[j],top[j],top[i]],color);}
      };
      box(-half,half,-L-.045,L+.045,0,.65,0xb8b8ab);
      if(st.kind==='causeway'){
        const left=-half+.24,right=half-.24;
        pavement.face([pt(left,-L,a+.67),pt(right,-L,a+.67),pt(right,L,b+.67),pt(left,L,b+.67)],0x67686a);
      } else box(-half+.24,half-.24,-L-.05,L+.05,.65,.67,0x67686a);
      for(const side of [-1,1]) {
        const r=side*(half-.17);
        box(r-.17,r+.17,-L-.048,L+.048,.65,1.22,0xc5c5b7);
        const edge=side*(half-.66);
        box(edge-.065,edge+.065,-L,L,.67,.682,side===1?0xf4ead1:0xd9b66c);
      }
      for(let l=-L+1;l<L-.4;l+=8)box(-.075,.075,l,Math.min(L,l+3.25),.67,.683,0xe0dccd);
      if(pier){
        const base=pt(0,0,0);
        for(const side of [-1,1]){
          const q=pt(side*half*.58,0,0);
          put('box',q[0],clearance*.5-.16,-q[2],h,1.05,clearance+.45,1.6,0xaaa798);
        }
        put('box',base[0],clearance-.38,-base[2],h,st.width-.85,.82,2,0xaba797);
      }

    }
    function spillway(x,s,h,length,width,clearance,flowHeading) {
      const sn=Math.sin(h),cs=Math.cos(h),xyz=[],uv=[],idx=[];
      // Teeth of the apron have to discharge directly into actual mapped
      // water. Test the entire footprint, including the lace below the fall.
      if(!Number.isFinite(flowHeading))return;
      const side=Math.sign(Math.sin(flowHeading-h))||1;
      for(let d=-length*.5;d<length*.5-.2;d+=1.35){
        const end=Math.min(length*.5,d+1.27),top=clearance+.56;
        const point=(l,r)=>[x+sn*l+cs*r*side,s+cs*l-sn*r*side];
        const points=[point(d,width*.5+.03),point(end,width*.5+.03),
          point(end,width*.5+1.48),point(d,width*.5+1.48)];
        if(!shore.wetPatch(points))continue;
        const k=xyz.length/3;
        for(const [r,y,v] of [[.03,top,0],[.33,.08,.56],[1.48,.037,1]])for(const l of [d,end]){
          const [px,ps]=point(l,width*.5+r);xyz.push(px,y,-ps);uv.push(l,v);
        }
        idx.push(k,k+1,k+2,k+1,k+3,k+2,k+2,k+3,k+4,k+3,k+5,k+4);
      }
      if(!idx.length)return;
      const g=new T.BufferGeometry();g.setIndex(idx);g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
      g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();
      const fall=new T.Mesh(g,flowPaint);fall.name='Control crest spill and receiving foam';include(fall);group.add(fall);owned.push(g);
    }
    function groundFace(x,s,h,width,length,y,tint) {
      const sn=Math.sin(h),cs=Math.cos(h);
      const at=(r,l)=>[x+cs*r+sn*l,y,-s+sn*r-cs*l];
      pavement.face([at(-width/2,-length/2),at(width/2,-length/2),at(width/2,length/2),at(-width/2,length/2)],tint);
    }
    function crossing(x,s,h,length,width,clearance,bridge,crest=false,flowHeading,concreteName) {
      const px=Math.sin(h),ps=Math.cos(h),rx=ps,rs=-px;
      const y=clearance+.58;
      if(concreteName){
        const model=roads.get(concreteName)??new Model();roads.set(concreteName,model);
        elDoradoConcrete(model,x,s,h,length,width,clearance);
      }else put('box',x,y-.42,s,h,width,.84,length,crest?0x9e9b86:0xb5b0a1);
      if(crest){spillway(x,s,h,length,width,clearance,flowHeading);return;}
      if(bridge)put('box',x,y+.022,s,h,width-.32,.046,length,0x535757);
      else groundFace(x,s,h,width-.32,length,y+.045,0x535757);
      for(let d=-length/2+2;d<length/2-1;d+=8)
        put('box',x+px*d,y+.05,s+ps*d,h,.16,.02,3.1,0xd7be72);
      if(concreteName)return;
      for(const side of [-1,1]){
        const r=side*(width*.5-.22);
        put('box',x+rx*r,y+.34,s+rs*r,h,.32,.68,length,0xd1cbb9);
      }
      if(bridge)for(let d=-length/2+3;d<length/2;d+=26){
        // Keep the charted center opening free for the through route.
        if(Math.abs(d)<16)continue;
        put('box',x+px*d,clearance/2,s+ps*d,h,width*.68,clearance+1,1.65,0xaca998);
      }
    }
    let siteIndex=0;
    for(const spot of sites.get(ix+','+iz)??[]) {
      if((siteIndex++ & 7)===7)yield;
      if(spot.kind==='abutmentScrub'){
        plantBrush(spot.x,spot.base-.06,spot.s,spot.index,1.06,.48,1.15,1.1,true);continue;
      }
      if(spot.kind==='armour'){
        const r=Math.abs(signAt(spot.index+53)),t=[0xb6ad9b,0xd4c9b4,0xa49f93,0xc8c4b7][spot.index%4];
        put('armour',spot.x,spot.base+.08,spot.s,r*tau,.68+r*.30,.29+r*.25,.57+r*.31,t);continue;
      }
      if(spot.kind==='hajiShop'){
        makeGeometry('Haji Tattoos',()=>hajiShopGeometry(Model,night));
        put('Haji Tattoos',spot.x,shore.dryHeight(spot.x,spot.s),spot.s,spot.heading+Math.PI);
        continue;
      }
      if(spot.kind==='frontage'){furniture(spot);continue;}
      if(spot.kind==='weirCanopy'){
        const {index,radius}=spot,variant=index%3,key='Weir 9 crown '+variant;
        if(!clear(spot.x,spot.s,radius,true))continue;
        makeGeometry(key,()=>weirCrown(Model,variant));
        const height=radius*(1.11+.52*Math.abs(signAt(index+87)));
        put(key,spot.x,spot.base-.10,spot.s,index*2.40,radius,height,radius);
        continue;
      }
      if(spot.kind==='gatorLawn'){
        if(clear(spot.x,spot.s,spot.radius,true)){
          gatorLawn??=new Model();
          drawGatorLawn(gatorLawn,spot);
        }
        continue;
      }
      if(spot.kind==='matlachaYard'){
        matlacha??=new Model();
        drawMatlachaYard(matlacha,spot);continue;
      }
      if(spot.kind==='surveyedDock'){
        const key='Surveyed deck '+spot.id;
        makeGeometry(key,()=>surveyedDockGeometry(spot));
        put(key,spot.x,0,spot.s,0);
        continue;
      }
      if(spot.kind==='surveyedHome'){
        if(shore.wetAt(spot.x,spot.s) || !clear(spot.x,spot.s,Math.min(spot.w,spot.d)/2))continue;
        const record=spot.survey??houseSurvey(course.id,spot.oid);
        if(record){
          yield;
          surveyedHouses??=new SurveyedHouseBatch();
          surveyedHouses.add(spot,record,shore.dryHeight(spot.x,spot.s),night);
          continue;
        }
        const key='house'+spot.variant;
        makeGeometry(key,()=>canalHouse(spot.variant,night,true));
        put(key,spot.x,shore.dryHeight(spot.x,spot.s),spot.s,spot.heading,spot.w/12.24,1,spot.d/8.55);
        continue;
      }
      if(spot.kind==='backHouse'){
        if(shore.wetAt(spot.x,spot.s)||!clear(spot.x,spot.s,10))continue;
        const key='house'+spot.variant;makeGeometry(key,()=>waterfrontBuilding('house',spot.variant,night));
        put(key,spot.x,ground,spot.s,spot.heading,spot.w/12,1,spot.d/8);continue;
      }
      if(spot.kind==='backTree'){
        if(shore.wetAt(spot.x,spot.s))continue;
        // Palm and broadleaf library crowns span 5.2 and 11.9 m at unit scale.
        const size=spot.crownM?spot.crownM/(spot.tree==='palm'?5.2:11.9):.85+Math.abs(signAt(spot.index))*.38;
        const spread=spot.wetland?(spot.tree==='brush'?3.3:1.13):1;
        if(spot.tree==='brush')plantBrush(spot.x,ground,spot.s,spot.index*2.4,size*spread,size*1.7,size*spread,6);
        else if(clear(spot.x,spot.s,6))put(spot.tree,spot.x,ground,spot.s,spot.index*2.4,size*spread,size,size*spread);
        continue;
      }
      if(spot.kind==='localRoad'){
        groundFace(spot.x,spot.s,spot.heading,6.7,spot.length+.38,ground+.06,0x85837c);continue;
      }
      if(spot.kind==='gradedParcel'){
        const a=spot.parcel.map(([x,s])=>new T.Vector2(x,s));
        for(const tri of T.ShapeUtils.triangulateShape(a,[]))
          pavement.face(tri.map(i=>[a[i].x,ground+.025,-a[i].y]),0xb5a489);
        continue;
      }
      if(spot.kind==='gate'){pins(spot);continue;}
      if(spot.kind==='structure'){
        const st=spot.st;
        if(st.kind==='fender'){
          const light=night?(...args)=>put('lamp',...args):undefined;
          const geo=channelFender(st,atlas.obstructions,light),mesh=new T.Mesh(geo,paint);
          mesh.name=st.name;include(mesh);group.add(mesh);owned.push(geo);
        } else if(st.kind==='bridgePier'){
          // All four components stay inside the surveyed rectangle. The cap
          // meets the underside at the inventory's local soffit height.
          const h=st.heightM,w=st.width,l=st.length,sn=Math.sin(st.heading),cs=Math.cos(st.heading);
          const cap=Math.min(.88,h*.22),foot=Math.min(.86,h*.37);
          put('box',st.x,(foot-.45)/2,st.s,st.heading,w,foot+.45,l,0xa49d8f);
          for(const k of [-1,1]){
            const r=k*w*.29;
            put('box',st.x+cs*r,(h-cap+foot)/2,st.s-sn*r,st.heading,w*.19,h-cap-foot,l*.86,0xbcb5a6);
          }
          put('box',st.x,h-cap/2,st.s,st.heading,w,cap,l,0xc2bba9);
        } else if(st.kind==='marinaBuilding' && st.outline?.length && st.heightM>0){
          const geo=marinaLandmark(st,shore,night);if(!geo)continue;
          const mesh=new T.Mesh(geo,paint);mesh.name=st.name;include(mesh);group.add(mesh);owned.push(geo);
        } else if(st.kind==='boulevard'){
          groundFace(st.x,st.s,st.heading,st.width,st.length+.10,ground+.04,0x666865);
          const sn=Math.sin(st.heading),cs=Math.cos(st.heading);
          for(const k of [-1,1]){
            const r=k*(st.width/2-.11);
            groundFace(st.x+cs*r,st.s-sn*r,st.heading,.20,st.length+.08,ground+.066,0xb9b4a0);
          }
        } else if(st.kind==='berth' && st.outline?.length)slips(st);
        else if(st.endClearanceM || st.kind==='causeway')carriageway(st,spot.pier);
        else if(/bridge|causeway|road|weir|crest/i.test(st.kind)){
          const crest=/weir|crest/i.test(st.kind);
          crossing(spot.x,spot.s,st.heading,st.length,st.width,Number.isFinite(st.heightM)?st.heightM-.58:st.clearanceM??st.clearance??(crest?.15:st.kind==='causeway'?.72:/sanibel/i.test(st.name)?16:4),st.kind==='bridge' && st.pierMode!=='surveyed',crest,undefined,
            st.kind==='bridge' && st.name==='El Dorado Boulevard'?st.name:undefined);
        }
        continue;
      }
      if(spot.kind==='crossing') {
        const {gap,a,b}=spot;
        if(gap.road && atlas.structures.some(st=>(st.name===gap.name||st.kind==='boulevard')
          && Math.hypot(st.x-spot.x,st.s-spot.s)<Math.max(40,st.length/2+10)))continue;
        const width=Math.max(1.1,Math.hypot(b[0]-a[0],b[1]-a[1])),crest=!gap.road;
        const connector=crest&&atlas.connectors.find(c=>c.name===gap.name);
        const flowHeading=connector?frame(connector.from,connector.to):undefined;
        const trace=gap.crestLine??(gap.surface==='physical crest trace'?gap.line:null);
        if(trace?.length){
          for(let i=1;i<trace.length;i++){
            const p=trace[i-1],q=trace[i];
            crossing((p[0]+q[0])/2,(p[1]+q[1])/2,frame(p,q),Math.hypot(q[0]-p[0],q[1]-p[1]),1.4,.08,false,true,flowHeading);
          }
        } else crossing(spot.x,spot.s,frame(a,b)+Math.PI/2,76,width,crest?.08:1.28,false,crest,flowHeading);
        continue;
      }
      const {c,heading:h,length}=spot,dx=Math.sin(h),ds=Math.cos(h);
      if(c.branch==='shortcut'){
        // Place two far gold pennants at the first fully wet receiving
        // opening beyond the abutment. The motor's finite gates stay authoritative.
        const half=c.width/2+2;
        for(let d=6;d<=32;d+=2){
          const cx=c.to[0]+dx*d,cs=c.to[1]+ds*d;
          if(![-1,1].every(k=>shore.wetAt(cx+k*half*ds,cs-k*half*dx)))continue;
          for(const side of [-1,1]){
            const x=cx+side*half*ds,s=cs-side*half*dx,key='Landing pennant '+side;
            makeGeometry(key,()=>{
              const m=new Model(),gold=0xffbc32,k=-side;
              m.box(0,.26,0,.77,.54,.77,gold);m.box(0,3.0,0,.14,5.85,.14,0xf4e7c5);
              m.face([[0,5.98,.06],[0,4.88,.06],[k*1.72,5.30,.06]],gold);
              m.face([[k*.24,5.71,.07],[k*.24,5.16,.07],[k*.97,5.39,.07]],0x483824);
              return m.geometry();
            });
            put(key,x,0,s,h);
            if(night)put('lamp',x,5.94,s,h,.18,.22,.18,0xffc550);
          }
          break;
        }
      } else if(c.required && (c.id==='gator-crossing-5' || c.id==='gator-crossing-7')){
        // Read the receiving reach beyond the clean touchdown. Telstar turns
        // west immediately after Chiquita. Tidal Gator bends WSW after Weir 11.
        const chiquita=c.id==='gator-crossing-5';
        const runout=chiquita?44:120;
        let remaining=c.stationM+Math.hypot(c.to[0]-c.from[0],c.to[1]-c.from[1])+runout;
        for(let i=1;i<atlas.line.length;i++){
          const p=atlas.line[i-1],q=atlas.line[i],ex=q[0]-p[0],es=q[1]-p[1],len=Math.hypot(ex,es);
          if(!len)continue;
          if(remaining>len){remaining-=len;continue;}
          const cx=p[0]+ex*remaining/len,cs=p[1]+es*remaining/len,rx=es/len,rs=-ex/len;
          const marks=[-1,1].map(side=>{
            const bank=shore.bankRay(cx,cs,side*rx,side*rs,120);
            const reach=chiquita?20:(side<0?25:29);
            const offset=Math.min(reach,(bank?.distance??120)-3);
            const x=cx+side*offset*rx,s=cs+side*offset*rs;
            // The two kite balloons ride the same crosswind, downwind of their moorings.
            const drift=chiquita?0:5;
            return {side,offset,x,s,anchorX:x+drift*rx,anchorS:s+drift*rs};
          });
          if(!shore.wetAt(cx,cs) || !marks.every(({anchorX:x,anchorS:s,offset})=>offset>=c.width/2+1 &&
              shore.wetPatch([[x-.85,s-.85],[x+.85,s-.85],[x+.85,s+.85],[x-.85,s+.85]])))break;
          const heading=frame(p,q);
          const litFabric=night && !chiquita?new T.MeshBasicMaterial({color:0xffe3a4,side:T.DoubleSide}):null;
          if(litFabric)owned.push(litFabric);
          for(const {x,s,anchorX,anchorS,side} of marks){
            if(!chiquita){
              const altitude=26.8,key='Burnt Store receiving kite';
              const rings=[[-2.4,.12],[-1.45,.77],[-.60,1.04],[.62,1.06],[1.62,.85],[2.35,.19]];
              const skin=([u,r],j,lift=0)=>[u,.10*u+(r+lift)*Math.sin(tau*j/8),(r+lift)*.89*Math.cos(tau*j/8)];
              makeGeometry(key,()=>{
                const m=new Model(),gold=0xe8a642,ivory=0xffedbf;
                // Closed inflated envelope, tapered tail and stabilizing fins.
                for(let j=0;j<8;j++){
                  for(let n=1;n<rings.length;n++)
                    m.face([skin(rings[n-1],j),skin(rings[n],j),skin(rings[n],j+1),skin(rings[n-1],j+1)],
                      n===3?ivory:gold);
                  for(const end of [0,rings.length-1]){
                    const ring=rings[end];
                    m.face([skin(ring,j),skin(ring,j+1),[ring[0],.1*ring[0],0]],gold);
                  }
                }
                for(const sign of [-1,1]){
                  m.face([[-1.22,0,0],[-2.53,sign*1.00-.18,0],[-2.34,-.2,0]],ivory);
                  m.face([[-1.25,0,0],[-2.53,-.18,sign*1.10],[-2.34,-.2,0]],gold);
                }
                // Two narrow crossing ribbons keep the taut rope round in silhouette.
                function cord(a,b,r){
                  for(const [dx,dz] of [[r,0],[0,r]])
                    m.face([[a[0]-dx,a[1],a[2]-dz],[a[0]+dx,a[1],a[2]+dz],
                      [b[0]+dx,b[1],b[2]+dz],[b[0]-dx,b[1],b[2]-dz]],0x9a927d);
                }
                const eye=[.90,-1.86,0];
                cord([-1.36,-.70,0],eye,.016);cord([1.26,-.70,0],eye,.016);
                cord(eye,[5,.71-altitude,0],.022);
                return m.geometry();
              });
              put('float',anchorX,.29,anchorS,heading,.78,.75,.78,0xdca344);
              put('box',anchorX,.69,anchorS,heading,.24,.21,.24,0x665c49);
              put(key,x,altitude,s,heading);
              if(litFabric){
                // The illuminated fabric follows the envelope through grazing views.
                const panel=makeGeometry(key+' sleeve',()=>{
                  const m=new Model();
                  for(let j=0;j<8;j++)for(let n=2;n<=3;n++){
                    m.face([skin(rings[n-1],j,.018),skin(rings[n],j,.018),
                      skin(rings[n],j+1,.018),skin(rings[n-1],j+1,.018)],0xffffff);
                  }
                  return m.geometry();
                });
                const mesh=new T.Mesh(panel,litFabric);mesh.name='Kite balloon lantern sleeve';
                mesh.position.set(x,altitude,-s);mesh.rotation.y=-heading;group.add(mesh);include(mesh);
              }
              continue;
            }
            const top=9.2,key='Weir receiving pennant '+side,k=-side;
            makeGeometry(key,()=>{
              const m=new Model();
              m.face([[0,0,.12],[0,-2.15,.12],[k*3.65,-.83,.12]],0xf4bc51);
              m.face([[k*.18,-.23,.14],[k*.18,-1.76,.14],[k*2.90,-.87,.14]],0xfff2d1);
              return m.geometry();
            });
            put('float',x,.25,s,heading,.68,.55,.68,0xcb913a);
            put('box',x,top/2-.16,s,heading,.21,top+.32,.21,0xe7debb);
            put(key,x,top,s,heading);
            if(night){
              // The warm insert shares the night race marks' unlit material.
              const shift=k*1.28;
              put('lamp',x+rx*shift-ex/len*.16,top-.84,s+rs*shift-es/len*.16,
                heading,2.26,.68,.065,0xffdc87);
            }
          }
          break;
        }
      }
      const wedge=new T.Group();
      wedge.name=c.name+' directed launch';wedge.position.set(spot.x,0,-spot.s);wedge.rotation.y=-h;
      group.add(wedge);
      const models=makeRampModels(wedge,course);
      const state={s:0,objects:[{kind:'ramp',id:c.id,required:c.required,s:0,x:0,width:c.width,length,height:spot.height}]};
      ramps.push({models,state,x:spot.x,s:spot.s});
      models.update(state,0);
      const worldPoint=(x,z)=>[spot.x+ds*x-dx*z,spot.s-dx*x-ds*z];
      // Keep the existing UV-animated toe foam only on measured wet cells.
      const curtain=wedge.children.find(n=>n.name.endsWith('toe foam')),geom=curtain.geometry;
      const xyz=geom.attributes.position,indices=geom.index.array,wet=[];
      for(let k=0;k<indices.length;k+=3){
        if(k && k%192===0)yield;
        const tri=[indices[k],indices[k+1],indices[k+2]];
        if(shore.wetPatch(tri.map(i=>worldPoint(xyz.getX(i),xyz.getZ(i)))))wet.push(...tri);
      }
      geom.setIndex(wet);
      const shell=new Model(),deck=state.objects[0],w=c.width/2;
      for(let j=1;j<=12;j++)for(const side of [-1,1]) {
        const x=side*w,a=(j-1)*length/12,b=j*length/12;
        shell.face([[x,-.08,-a],[x,-.08,-b],[x,wedgeHeight(deck,b,x),-b],[x,wedgeHeight(deck,a,x),-a]],0x25484c,0x608783);
      }
      for(const [a,b] of [[-w,-w+.54],[-w+.54,w-.54],[w-.54,w]])
        shell.face([[a,-.08,-length],[b,-.08,-length],[b,wedgeHeight(deck,length,b),-length],[a,wedgeHeight(deck,length,a),-length]],0x253c42,0x759996);
      const shellGeom=shell.geometry();owned.push(shellGeom);
      const chine=new T.Mesh(shellGeom,paint);chine.name=c.name+' chine and lip';wedge.add(chine);
      wedge.traverse(node=>{if(node.isMesh && !node.material.transparent)include(node);});
      for(let i=0;i<3;i++)for(const side of [-1,1]){
        const along=-7-i*7,across=side*(c.width*.5+i*1.5);
        const x=spot.x+dx*along+ds*across,s=spot.s+ds*along-dx*across;
        if(shore.wetAt(x,s))put('float',x,.17,s,h,.55,.54,.55,c.required?0xffab38:0xf1c75c);
      }
      // Where the atlas records only the shortcut's two banks, the road
      // crosses between them. The physical Gator deck and crest surveys win.
      if(!c.required && !atlas.drySpans?.length && !atlas.structures.some(st=>Math.hypot(st.x-(c.from[0]+c.to[0])/2,st.s-(c.from[1]+c.to[1])/2)<35)) {
        crossing((c.from[0]+c.to[0])/2,(c.from[1]+c.to[1])/2,h+Math.PI/2,74,8,.65,false);
      }
    }
    if(gatorLawn){
      const geo=gatorLawn.geometry(),mesh=new T.Mesh(geo,paint);
      mesh.name='Gator Circle bank foliage';include(mesh);group.add(mesh);owned.push(geo);
    }
    if(surveyedHouses){
      const geo=surveyedHouses.geometry(),mesh=new T.Mesh(geo,homeMaterial());
      mesh.name='East Cape surveyed homes';mesh.userData.homeIds=surveyedHouses.ids;
      include(mesh);group.add(mesh);owned.push(geo);
    }
    if(basinYards){
      const geo=basinYards.geometry(),mesh=new T.Mesh(geo,paint);
      mesh.name=course.id==='bikini'?'Bikini residential seawalls and patios':'Charted residential seawalls';group.add(mesh);include(mesh);owned.push(geo);
    }
    if(matlacha){
      const geo=matlacha.geometry(),mesh=new T.Mesh(geo,paint);
      mesh.name='Matlacha west approach yards';include(mesh);group.add(mesh);owned.push(geo);
    }
    if(pavement.i.length){
      const geo=pavement.geometry(),pos=geo.attributes.position,uv=new Float32Array(pos.count*2);
      for(let i=0;i<pos.count;i++){uv[2*i]=pos.getX(i)/39;uv[2*i+1]=pos.getZ(i)/39;}
      geo.setAttribute('uv',new T.BufferAttribute(uv,2));
      const mesh=new T.Mesh(geo,groundPaint);mesh.name='Atlas graded parcel and pavement';include(mesh);group.add(mesh);owned.push(geo);
    }
    for(const [name,model] of roads) {
      const geo=model.geometry(),mesh=new T.Mesh(geo,paint);mesh.name=name+' road deck';
      include(mesh);group.add(mesh);owned.push(geo);
    }
    for(const [key,batch] of batches) {
      yield;
      const box=key==='box'||key==='lamp',float=key==='float',stone=key==='armour';
      const geom=makeGeometry(box?'box':key,()=>box?new T.BoxGeometry():stone?new T.IcosahedronGeometry(1,0):float?new T.CylinderGeometry(.7,1,1,8):
        key==='Bikini surveyed sabal'?surveyedSabal(Model):key==='palm'?palmModel(1,true):key==='oak'?oakModel(true):key==='brush'?thicketModel(1,true):
        key==='dock'?launchDock():berthBoat());
      const mesh=new T.InstancedMesh(geom,key==='lamp'?lamp:box||float||stone?jacket:key.startsWith('house')?homeMaterial():paint,batch.length);
      mesh.name='Atlas '+key.replace(/:fresh$/,'');
      batch.forEach(([m,color],i)=>{mesh.setMatrixAt(i,m);if(box||float||stone)mesh.setColorAt(i,new T.Color(color));});
      mesh.computeBoundingSphere();include(mesh);group.add(mesh);instances.push(mesh);
    }
  }
  function prepare(ix,iz,group,include) {
    const ramps=[],owned=[],instances=[];
    const steps=assemble(ix,iz,group,include,ramps,owned,instances);
    return {steps,update(t,x,s){flowTime.value=t;for(const r of ramps)if(Math.hypot(r.x-x,r.s-s)<300)r.models.update(r.state,t);},
      dispose(){steps.return();owned.forEach(g=>g.dispose());instances.forEach(m=>m.dispose());ramps.forEach(r=>r.models.dispose());}};
  }
  function build(ix,iz,group,include) {
    const tile=prepare(ix,iz,group,include);
    while(!tile.steps.next().done) { /* Complete a synchronous survey tile. */ }
    return tile;
  }
  return {prepare,build,dispose(){models.forEach(g=>g.dispose());homePaint?.map?.dispose();homePaint?.dispose();paint.dispose();jacket.dispose();lamp.dispose();flowPaint.dispose();}};
}
