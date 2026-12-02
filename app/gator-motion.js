// The race owns the animal's plan view. Terrain and swell supply vertical
// support in the renderer, so the dock does not need to load the race meshes.
import {gatorSlide} from './gator-slide.js';

const mix=(a,b,f)=>a+(b-a)*f;
function smooth(x,a,b) {
  const f=Math.max(0,Math.min(1,(x-a)/(b-a)));
  return f*f*(3-2*f);
}

// Spine stations from the tapered tail to the lower jaw, in model metres.
// A curved tail cannot use the same rectangle as the torso at full windup.
const spine=[[-2.96,-.43],[-2.43,-.47],[-1.95,-.35],[-1.34,-.13],[-.71,-.02],[.69,0],[1.31,0],[2.32,0]];
const beam=[.14,.27,.44,.71,.91,.80,.56];
const legStations=[-.82,.64];

// The same offsets build the render morph targets and bend the contact spine.
export function gatorFlex(x) {
  const f=smooth(-x,.52,2.96);
  return {curlX:1.04*f*f,curlY:.48*Math.sin(Math.PI*f),
    curlZ:.93*f*f-.31*Math.sin(Math.PI*f),wave:smooth(-x,.22,2.96)};
}
const flex=spine.map(([x])=>gatorFlex(x));

export function mountGator(course,animal,swimX) {
  const bank=gatorSlide(course,animal);
  animal.homeX=animal.x;
  animal.gatorMotion={
    station:animal.s,bank:bank??{x:animal.x,z:-animal.s,yaw:0,dx:1,dz:0},swimX,
    firstPass:course.circuit?{player:-Infinity,rival:-Infinity}:null,
    points:spine.map(()=>({x:0,s:0})),
    parts:[...beam.map((_,i)=>({x:0,s:0,width:0,length:0,yaw:0,tailTip:spine[i+1][0]<=-1.34})),
      ...legStations.map(()=>({x:0,s:0,width:.22,length:1.71,yaw:0}))]
  };
  advanceGator(animal,-Infinity,-Infinity,0);
}

export function advanceGator(animal,playerS,rivalS,time) {
  const pose=animal.gatorMotion,bank=pose.bank;
  // The north mark turns both skis back toward the animal they just passed.
  // Each ski clears the encounter once. Its return leg cannot unwind the dive.
  if(pose.firstPass){
    playerS=pose.firstPass.player=Math.max(pose.firstPass.player,playerS);
    rivalS=pose.firstPass.rival=Math.max(pose.firstPass.rival,rivalS);
  }
  pose.leadStation=Math.max(playerS,rivalS);
  const range=pose.station-pose.leadStation;
  const push=1-smooth(range+5.2,7,26),release=1-smooth(range,0,15.5);
  const advance=smooth(55-range,0,55);
  const warning=smooth(Math.sqrt(advance),.012,.19)*(1-smooth(push,.62,.91))*(1-smooth(release,.025,.30));
  // The leader wakes the animal. Both hulls must clear it before it dives.
  const dive=smooth(Math.min(playerS,rivalS)-pose.station,4,15);
  const along=-2.15+3.33*push;
  const x=mix(bank.x+bank.dx*along,mix(animal.homeX,pose.swimX,advance),release);
  const z=mix(bank.z+bank.dz*along,-pose.station,release);
  const yaw=mix(bank.yaw,.08,release),cs=Math.cos(yaw),sn=Math.sin(yaw);
  const coil=warning*(1-release)+.94*push*Math.sin(Math.PI*release);
  const stroke=time*4.6+pose.station*.11,amplitude=.025+.58*release+.12*Math.sin(push*Math.PI);
  Object.assign(pose,{x,z,yaw,push,release,warning,dive,coil,stroke,amplitude});
  animal.x=x;animal.s=-z;animal.yaw=-yaw;animal.active=dive<1;
  for(let i=0;i<spine.length;i++) {
    const [ax,az]=spine[i];
    const {curlX,curlZ,wave}=flex[i];
    const localX=ax+curlX*coil;
    const localZ=az+curlZ*coil+.57*wave*amplitude*Math.sin(ax*1.65+stroke);
    const point=pose.points[i];
    point.x=x+localX*cs+localZ*sn;point.s=-z+localX*sn-localZ*cs;
    if(i===0)continue;
    const prev=pose.points[i-1],dx=point.x-prev.x,ds=point.s-prev.s;
    const part=pose.parts[i-1];
    part.x=(prev.x+point.x)*.5;part.s=(prev.s+point.s)*.5;
    part.width=Math.hypot(dx,ds);part.length=beam[i-1]*(animal.length/1.35);
    part.yaw=-Math.atan2(ds,dx);
  }
  // Each braced pair of feet is wider than the intervening belly. Giving
  // the whole torso that beam would register a hit in the water between them.
  for(let i=0;i<legStations.length;i++){
    const localX=legStations[i]+.075,leg=pose.parts[beam.length+i];
    leg.x=x+localX*cs;leg.s=-z+localX*sn;leg.yaw=-yaw;
  }
}
