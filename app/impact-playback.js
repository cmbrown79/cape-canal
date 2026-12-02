// Wall-clock combat beats affect only what the camera presents. Simulation,
// controls and the race clock continue to run while the contact frame holds.
export function impactPlayback() {
  let latest=null, until=-Infinity, repeatPending=false;
  function reset(){latest=null;until=-Infinity;repeatPending=false;}
  return {
    reset,
    contact(event,ms,low){
      const holdMs=low?0:event.kind==='kick'?43:28;
      latest={...event,holdMs,ms,heldFrames:0,firstHeldMs:null,resumedMs:null};
      repeatPending=!low;
      until=ms+holdMs;
    },
    holding(ms,low){
      if(low){repeatPending=false;until=-Infinity;return false;}
      if(!latest||!latest.holdMs)return false;
      // Even a frame interval longer than the nominal beat gets one repeat.
      // Later frames use the original deadline and the actual display clock.
      if(repeatPending||(ms<until && latest.heldFrames<(latest.kind==='kick'?2:1))){
        repeatPending=false;
        latest.firstHeldMs??=ms;
        latest.heldFrames++;
        return true;
      }
      latest.resumedMs??=ms;
      return false;
    },
    recoil(ms,low){
      if(!latest||low||!latest.holdMs)return 0;
      const age=Math.max(0,ms-until)*.001;
      return age<.32?latest.side*(latest.kind==='kick'?.22:.15)*Math.exp(-age*14)*Math.cos(age*24):0;
    },
    get latest(){return latest;}
  };
}
