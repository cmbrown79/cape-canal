// Raw, calibrated pitch, positive when the top rises. Only orientation
// events supply velocity. A poll may qualify a held brake, never a jump.
export function createPitchGesture(){
  const recent=[];
  let brakeSince=null,peak=null,flickAt=0;
  function sample(pitch,time,racing){
    if(racing && pitch>2)brakeSince??=time;
    else brakeSince=null;
    if(peak!==null){
      peak=Math.max(peak,pitch);
      if(peak-pitch>=5 || (Math.abs(pitch)<=2 && time-flickAt>=160))peak=null;
    }
    while(recent.length && time-recent[0].time>70)recent.shift();
    // Measure the upstroke from the rider's recent grip, even under gas.
    // Fire on the snap. The return rearms it instead of delaying the hop.
    const jump=racing && peak===null && !braking(time) && recent.some(start=>{
      const rise=pitch-start.pitch,ms=time-start.time;
      return ms>0 && rise>=10 && rise>=.18*ms;
    });
    if(jump){
      peak=pitch;
      flickAt=time;
      if(brakeSince!==null)brakeSince=time;
      recent.length=0;
    }
    recent.push({time,pitch});
    return jump;
  }
  function braking(time){return brakeSince!==null && time-brakeSince>=160;}
  return {sample,braking};
}

// Only the water takes gestures. Menu and RE-CENTRE are sibling targets,
// so a touch starting on either never enters the hold or tap recognizer.
const holdMs=180;
export function installTiltTouches(canvas,{active,timeOf,advance,tap,input,changed}){
  const contacts=new Map();
  const holdId='tilt-hold';
  let pairUntil=null;
  function schedule(point){
    point.primary=true;
    // Let the fixed-step clock split a long frame at the hold threshold.
    input.press(holdId,'TOUCH',point.edge?'carve':'item',1,point.time,point.edge?point.side:0,holdMs);
  }
  function clear(){
    contacts.clear();
    pairUntil=null;
    input.release(holdId,0,false);
  }
  canvas.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='touch' || e.button!==0 || !active())return;
    e.preventDefault();
    if(e.isTrusted)canvas.setPointerCapture(e.pointerId);
    const time=timeOf(e);
    advance(time);
    if(!active())return;
    if(pairUntil!==null || contacts.size>=2){clear();changed();return;}
    const first=contacts.values().next().value;
    const {left,width}=canvas.getBoundingClientRect();
    const x=(e.clientX-left)/width;
    const side=x<.5?-1:1,edge=x<.2 || x>=.8;
    const point={time,side,edge,x:e.clientX,y:e.clientY,primary:false};
    contacts.set(e.pointerId,point);
    if(first){
      // Two overlapping taps are exclusive, even with an empty meter.
      // A second thumb after a committed hold can still strike.
      if(time<first.time+holdMs){
        pairUntil=first.time+holdMs;
        input.release(holdId,time,false);
      }
      return;
    }
    schedule(point);
  });
  function end(e){
    const point=contacts.get(e.pointerId);
    if(!point)return;
    if(!active())return clear();
    const time=timeOf(e);
    const moved=Math.hypot(e.clientX-point.x,e.clientY-point.y)>22;
    if(e.type==='pointermove' && !moved)return;
    advance(time);
    if(!contacts.delete(e.pointerId))return;
    const released=e.type==='pointerup' && !moved;
    if(pairUntil!==null){
      if(!released || time>=pairUntil)return clear();
      if(!contacts.size){pairUntil=null;tap('super');}
      return;
    }
    const held=time>=point.time+holdMs;
    if(point.primary){
      if(released && held)changed();
      input.release(holdId,time,false);
    }
    if(released && !held)tap('bash',point.side);
    else changed();
    if(point.primary && contacts.size)schedule(contacts.values().next().value);
  }
  for(const type of ['pointermove','pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,end);
  return clear;
}
