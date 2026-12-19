// Fixed inputs for the local Cook saddle captures. The live motor owns every
// pose, collision, pickup, turn and finish. A capture never writes a race record.
import {createAtlasNavigation} from './atlas-navigation.js';
import {FIXED_STEP} from './race.js';

export function seekEurekaLine(race,course,take,seconds) {
  if(take!=='line' || !Number.isFinite(seconds) || seconds<0 || seconds>120)
    throw new RangeError('Eureka replay needs the line take and a time between 0 and 120 seconds');
  const nav=createAtlasNavigation(course),st=race.state;
  race.idle(3);
  for(let tick=0;tick<Math.round(seconds/FIXED_STEP) && !st.finished;tick++){
    const pilot=nav.pilot(st),delta=pilot.pace-st.speed;
    race.step(FIXED_STEP,{throttle:delta>=-1,brake:delta< -1?Math.min(1,-delta/5):0,
      steer:pilot.steer,bash:tick%90===0,item:!!st.held});
  }
  return {take,time:st.time,routeM:st.atlasCursor.routeM,passed:st.loop.passed,finished:st.finished};
}
