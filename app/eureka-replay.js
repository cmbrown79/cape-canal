// Input-only Cook takes. The motor owns every pose, collision, pickup, turn
// and flag. The review page never writes a race record.
import {createAtlasNavigation} from './atlas-navigation.js';
import {angleDifference} from './loop.js';
import {FIXED_STEP} from './race.js';

// A rider's chosen approaches, not a guide or an assist in the live race.
// The split pairs below take just one side. Pass on the other opportunities
// to give the next boat, pontoon or turn room.
const route=[
  [547,9],[916,-10],[1040,-8],[1225,-12],[1900,14],[1995,-12],
  [2185,14],[2270,-13],[2340,-10],[2580,14],[2700,13],[2830,-14],
  [2880,14],[2970,-12],[3122,-14],[3350,13],[3455,-13],[3750,-12],
  [4044,-13],[4100,14],[4200,-12],[4380,13],[4470,-13],[4555,12],
  [4624,-13],[4698,14],[4868,13],[5125,11],[5236,11],[5405,11],
  [5475,-10],[5520,11]
];
export function lineDriver(course,p,from=0){
  const nav=createAtlasNavigation(course);
  const marks=p.boostMarks.filter(q=>q.firstM>=from &&
    route.some(([m,lane])=>m===q.firstM && lane===q.lane) && q.m!==3535);
  let input;
  return tick=>{
    if(tick%6 && input)return input;
    const m=p.atlasCursor.routeM,look=8+p.speed*.12,aim=nav.sample(m+look);
    const z=course.demoEncounters.find(z=>m>=z.m-37 && m<z.m+6);
    const turn=course.atlas.turns.find(t=>Math.abs(t.m-m)<42);
    const mark=marks.find(q=>m>=q.m-(q.m===547?68:q.m===2700?80:40) && m<q.m+3);
    const lane=mark?mark.lane:z&&!turn?z.line:0;
    const target=Math.atan2(aim.x+Math.cos(aim.heading)*lane-p.x,aim.s-Math.sin(aim.heading)*lane-p.s);
    const steer=Math.min(1,Math.max(-1,3.2*angleDifference(target,p.heading)));
    const brake=!!turn && Math.abs(angleDifference(nav.sample(m+look+10).heading,p.heading))>.55 && p.speed>46;
    const carve=!!turn && turn.m-m<9 && turn.m-m> -3 && steer*(turn.direction==='left'?-1:1)>.15;
    return input={throttle:!brake,brake,steer,carve};
  };
}
export function seekEurekaLine(race,course,take,seconds) {
  if(!['line','streams'].includes(take) || !Number.isFinite(seconds) || seconds<0 || seconds>300)
    throw new RangeError('Eureka replay needs a named take and a time between 0 and 300 seconds');
  const nav=createAtlasNavigation(course),st=race.state;
  const drive=take==='streams' && lineDriver(course,st);
  race.idle(3);
  for(let tick=0;tick<Math.round(seconds/FIXED_STEP) && !st.finished;tick++){
    if(drive){race.step(FIXED_STEP,drive(tick));continue;}
    const pilot=nav.pilot(st),delta=pilot.pace-st.speed;
    race.step(FIXED_STEP,{throttle:delta>=-1,brake:delta< -1?Math.min(1,-delta/5):0,
      steer:pilot.steer,bash:tick%90===0,item:!!st.held});
  }
  return {take,time:st.time,routeM:st.atlasCursor.routeM,passed:st.loop.passed,finished:st.finished,
    marks:st.events.filter(e=>e.actor==='player' && e.kind==='boost-line')};
}
