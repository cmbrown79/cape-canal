// Only saved input edges drive the ordinary motor. Both hulls and ordered
// gates must agree with the capture before the reviewer sees a frame.
import {FIXED_STEP} from './race.js';

const sharedTakes = ['line','main','challenge','late','keys'];
const courseTakes = new Map([
  ['kings-approach',[...sharedTakes,'roots','bank']],
  ['kings-tide',[...sharedTakes,'southern-point','fairway-duel']],
  ['kings-watercourt',sharedTakes],
]);

export function playOldWaterTake(race,tape,seconds) {
  if(tape.dt!==FIXED_STEP || !tape.samples.length || !tape.inputs.length)throw Error('Invalid old-water recording');
  if(seconds!=null && (!Number.isFinite(seconds) || seconds<0))throw Error('Invalid recording time');
  const last=tape.samples.at(-1),limit=seconds==null?last[0]:Math.max(1,Math.min(last[0],Math.round(seconds/FIXED_STEP)));
  const sample=tape.samples.findLast(s=>s[0]<=limit)??tape.samples[0];
  race.reset();race.idle(3);
  let edge=0,input={};
  for(let n=1;n<=sample[0];n++){
    if(tape.inputs[edge]?.[0]===n)input=tape.inputs[edge++][1];
    race.step(FIXED_STEP,input);
  }
  const p=race.state,r=p.rival;
  // Older recordings sampled a parked winner. Accept its exact scoring
  // pose only on the classified side of the clock, keeping the live hull.
  let rivalError=Math.hypot(r.x-sample[6],r.s-sample[7]);
  if(r.finished && r.finishPose && sample[1]>=r.finishTime)
    rivalError=Math.min(rivalError,Math.hypot(r.finishPose.x-sample[6],r.finishPose.s-sample[7]));
  const errors=[Math.hypot(p.x-sample[2],p.s-sample[3]),rivalError];
  if(errors.some(e=>!Number.isFinite(e) || e>.015) || p.loop.passed!==sample[10] || r.loop.passed!==sample[11])throw Error('Old-water replay diverged at tick '+sample[0]);
  return {tick:sample[0],seconds:p.time,finish:p.finishTime,place:p.place,playerM:errors[0],rivalM:errors[1],gates:p.loop.passed};
}
export async function seekOldWaterReplay(race,course,take,seconds) {
  if(!race.state.cleanDuel || race.state.id!=='cafecito' || !courseTakes.get(course.id)?.includes(take))
    throw Error('Unknown old-water recording');
  const name='../data/replays/old-water/'+course.id+'/'+take+'.json.gz';
  const response=await fetch(new URL(name,import.meta.url));
  if(!response.ok)throw Error('Missing old-water recording '+name);
  const blob=await response.blob();
  const bytes=new Uint8Array(await blob.slice(0,2).arrayBuffer());
  const stream=bytes[0]===31 && bytes[1]===139?blob.stream().pipeThrough(new DecompressionStream('gzip')):blob.stream();
  return playOldWaterTake(race,await new Response(stream).json(),seconds);
}
