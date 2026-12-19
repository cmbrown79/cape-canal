// Composed after buoyancy so the pump never changes lane/gate authority.
// A short weight transfer loads the bow. Jet thrust adds lift with speed.
const dip=.10, air=.66;
export const hopTime=dip+air;
export function loadHop(helm,state,input){
  helm.hopAt=state.time;
  helm.hitDeck=null;
  const speed=Math.min(1,Math.abs(state.speed)/38);
  helm.lift=.62+.52*speed+.14*Number(!!input.throttle);
}
export function composeHop(helm,state){
  const age=state.time-helm.hopAt;
  if(age>=hopTime){
    state.carveHopHeight=state.hopPitch=0;
    return;
  }
  if(age<dip){
    const load=Math.sin(Math.PI*age/dip);
    state.carveHopHeight=-.11*load;
    state.hopPitch=-.19*load;
  }else{
    const t=(age-dip)/air;
    state.carveHopHeight=4*helm.lift*t*(1-t);
    state.hopPitch=.21*Math.sin(2*Math.PI*t)*(1-.45*t);
  }
  state.y+=state.carveHopHeight;
  state.pitch+=state.hopPitch;
}
export function showboat(rider,side,now){
  const tr=rider.trick;
  if(!tr?.atLip || tr.showboat || now-tr.lipTime>.15+1e-9)return false;
  Object.assign(tr,{showboat:true,armed:true,kind:'whip',duration:.64,
    side:Math.sign(side)||1,started:now,progress:0});
  return true;
}
