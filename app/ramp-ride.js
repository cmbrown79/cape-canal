import {power} from './power-rules.js';
// Distances in metres, input windows and remaining boost times in simulation seconds.
const unit = n => Math.min(1, Math.max(0, n));
const lipWindow = .15, releaseWindow = power.release;
export const glidePower = .12;
const moveTime = {whip:.38, 'can-can':.44, 'one-hander':.36, superman:.82};

// Ease into the face at the waterline and roll the lip back to the surveyed
// takeoff gradient. The outer chine bevel stays inside the full authored width.
function bevel(deck, x) {
  const margin = deck.width / 2 - Math.abs(x - deck.x);
  return 1 - .09 * unit(1 - margin / Math.min(.54, deck.width * .11)) ** 2;
}
export function wedgeHeight(deck, s, x) {
  const u = unit((s - deck.s) / deck.length);
  return deck.height * u * (1 - .32 * (1-u)**2) * bevel(deck, x);
}
export function wedgeSlope(deck, s, x) {
  const u = unit((s - deck.s) / deck.length);
  return deck.height / deck.length * (1 - .32 * (1-u) * (1-3*u)) * bevel(deck, x);
}

export function glidePanels(course, waterAt) {
  const panels = [];
  function place(id,x,s,nx,ns,width=4.4,length=5.6) {
    // The whole strip, including its four corners, must fit on wet canal.
    for(const along of [-length/2,0,length/2]) for(const across of [-width/2,width/2]) {
      const row=waterAt(course,s+along*ns-across*nx), px=x+along*nx+across*ns;
      if(!row || px<row.left || px>row.right)return;
    }
    panels.push({kind:'glide',id:'glide-'+id,x,s,nx,ns,width,length});
  }
  if(course.circuit) {
    const gates=course.circuit.gates;
    gates.forEach((gate,i)=>{
      if(!/ exit$/i.test(gate.name)) return;
      const next=gates[(i+1)%gates.length], dx=next.x-gate.x, ds=next.s-gate.s;
      const length=Math.hypot(dx,ds), nx=dx/length, ns=ds/length;
      place(gate.name.toLowerCase().replaceAll(' ','-'),gate.x+nx*10,gate.s+ns*10,nx,ns);
    });
  } else {
    for(const ramp of course.raceDressing?.objects??[]) {
      if(ramp.kind!=='ramp' || (!ramp.required && course.crossing?.gapS))continue;
      const s=Number.isFinite(ramp.glideS)?ramp.glideS:ramp.landingEnd+8;
      const water=waterAt(course,s), entry=waterAt(course,ramp.s);
      if(!water || !entry)continue;
      const next=ramp.required && course.raceDressing.objects.find(o=>o.kind==='buoy' && o.s>s);
      // Exit onto the legal side of the next buoy. The centreline jump still
      // clears the road; reading the receiving water earns the optional boost.
      const offset=next?(next.side==='left'?-1:1)*Math.min(10,ramp.landingWidth*.35):ramp.x-entry.center;
      place(ramp.id,water.center+offset,s,0,1,next?6.8:4.4,next?8.2:5.6);
    }
  }
  return panels;
}

// Directed entry edge. A hull already cruising on the strip cannot re-trigger it.
export function crossedPanel(p, oldX, oldS, rider) {
  const dx=oldX-p.x, ds=oldS-p.s;
  const a=dx*p.nx+ds*p.ns+p.length/2;
  const b=(rider.x-p.x)*p.nx+(rider.s-p.s)*p.ns+p.length/2;
  if(a>0 || b<=0 || b<=a)return false;
  const t=-a/(b-a);
  return Math.abs((dx+t*(rider.x-oldX))*p.ns-(ds+t*(rider.s-oldS))*p.nx)<=p.width/2;
}

export function newRampControls() {
  return {lipPress:-Infinity, lipGesture:null, released:-Infinity, throttle:false, steer:0,
    glideEnd:0, wobbleEnd:0};
}

export function sampleRampControls(rider, ctl, input, edges, now, deck) {
  const throttle=Number(input.throttle??0)>.05;
  if(ctl.throttle && !throttle)ctl.released=now;
  if(throttle)ctl.released=-Infinity;
  ctl.throttle=throttle;
  if(edges.has('carve'))ctl.lipPress=now;
  // Hysteresis keeps a held stick or a noisy return to centre from queuing tricks.
  const axis=Number(input.steer)||0;
  const steer=Math.abs(axis)>.48?Math.sign(axis):Math.abs(axis)<.24?0:ctl.steer;
  const tap=steer!==ctl.steer?steer:0;
  ctl.steer=steer;
  const bash=edges.has('bash'), kick=edges.has('kick');
  const tr=rider.trick;
  if(!tr){
    // Buffer a chord pressed at the painted lip, before the physics tick leaves it.
    const atLip=deck && deck.lipS-rider.s<=rider.speed*.44704*lipWindow && armedAtLip(ctl,now);
    if(!atLip)ctl.lipGesture=null;
    else if(tap || bash || kick) {
      const prior=ctl.lipGesture;
      ctl.lipGesture={tap:tap||prior?.tap,steer,bash:bash||prior?.bash,kick:kick||prior?.kick};
    }
    return;
  }
  if(tr.atLip && edges.has('carve') && now-tr.lipTime<=lipWindow+1e-9)tr.armed=true;
  if(tr.armed && (tap || bash || kick))beginMove(tr,now,tap,steer,bash,kick);
}

function beginMove(tr,now,tap,steer,bash,kick) {
  const secondStrike=now-tr.started<=.085 &&
    ((tr.kind==='one-hander' && kick) || (tr.kind==='can-can' && bash));
  const chord=(bash && kick) || secondStrike;
  const big=chord && tr.tier==='big';
  if(tr.kind && !(big && tr.kind!=='superman'))return;
  const kind=big?'superman':kick?'can-can':bash?'one-hander':'whip';
  Object.assign(tr,{kind,side:tap || steer || tr.side,started:now,duration:moveTime[kind],progress:0});
}
export function armedAtLip(ctl, now) {
  return now-ctl.lipPress<=lipWindow+1e-9;
}
export function startAerial(deck, ctl, now, expectedAir, atLip) {
  const tr={objectId:deck.id,atLip,lipTime:now,armed:atLip && armedAtLip(ctl,now),
    tier:deck.required && expectedAir>=1.08?'big':'quick',
    kind:null,side:1,started:now,duration:0,progress:0,completed:0};
  const g=ctl.lipGesture;
  if(tr.armed && g)beginMove(tr,now,g.tap,g.steer,g.bash,g.kick);
  ctl.lipGesture=null;
  return tr;
}
export function advanceAerial(rider, now) {
  const tr=rider.trick;
  if(!tr?.kind)return;
  tr.progress=unit((now-tr.started+1e-10)/tr.duration);
  if(tr.progress<1)return;
  tr.completed++;
  tr.kind=null;
}
export function scoreLanding(rider, ctl, clean, now) {
  const tr=rider.trick, partial=tr?.kind??null, completed=tr?.completed??0;
  const bonus=clean && !partial ? power.landing+power.trick*completed : 0;
  if(partial){rider.wobbleTime=.55;ctl.wobbleEnd=now+.55;}
  rider.trick=null;
  return {partial,completed,bonus};
}
export function passGlide(rider, ctl, panel, now, event) {
  const glass=now-ctl.released<=releaseWindow+1e-9;
  const duration=glass?power.glass:power.glide;
  ctl.released=-Infinity;
  ctl.glideEnd=now+duration;
  rider.glideTime=duration;
  rider.glassGlide=glass;
  event('glide',rider,{objectId:panel.id,glass,duration});
  return duration;
}
export function advanceRampTimers(rider,ctl,now) {
  rider.glideTime=Math.max(0,ctl.glideEnd-now);
  if(!rider.glideTime)rider.glassGlide=false;
  rider.wobbleTime=Math.max(0,ctl.wobbleEnd-now);
}
