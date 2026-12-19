// Mounted presentation only. strikePhase holds at 1/2 while the existing
// contact pose is sampled. Every accent is zero throughout that hold.
function ramp(f,from,to){
  if(f<=from)return 0;
  if(f>=to)return 1;
  const x=(f-from)/(to-from);
  return x*x*(3-2*x);
}

export const windUp=f=>ramp(f,.09,.26)*(1-ramp(f,.35,.5));
export const overshoot=f=>ramp(f,.5,.58)*(1-ramp(f,.58,.71));
export const followThrough=f=>ramp(f,.56,.69)*(1-ramp(f,.73,.88));
export const rebound=f=>ramp(f,.78,.89)*(1-ramp(f,.89,1));
