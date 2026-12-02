// The local Cook viewer replays input edges through the normal motor. Positions
// in the recording serve only as checks on that playback.
import {FIXED_STEP} from './race.js';

export function checkAtlasReplaySample(state,sample,course) {
  if(!sample)throw Error('The recording has no state sample.');
  const playerError=Math.hypot(state.x-sample[1],state.s-sample[2]);
  const rivalError=Math.hypot(state.rival.x-sample[12],state.rival.s-sample[13]);
  const separation=Math.hypot(sample[1]-sample[12],sample[2]-sample[13]);
  // Check both visible poses to 15 cm. An opponent outside both chase
  // views is verified by ordered gate and reported separately by distance.
  // Full-rate checks in the recording engine include both absolute poses.
  const actualRange=Math.hypot(state.x-state.rival.x,state.s-state.rival.s);
  const rivalInView=Math.min(actualRange,separation)<=800;
  const sampleError={playerM:playerError,rivalM:rivalError,rivalRangeM:separation,
    rivalInView,rivalPoseMatched:rivalError<=.15,playerGates:state.loop.passed,rivalGates:state.rival.loop.passed};
  if(playerError>.15 || (rivalInView && rivalError>.15) || state.loop.passed!==sample[9] || state.rival.loop.passed!==sample[16]){
    throw Error('Recording diverged at tick '+sample[0]+' on '+course.name+
      ' (position errors '+playerError.toFixed(2)+' / '+rivalError.toFixed(2)+' m; gates '+
      state.loop.passed+'/'+sample[9]+' and '+state.rival.loop.passed+'/'+sample[16]+').');
  }
  return sampleError;
}

async function readRecordingFile(url) {
  const response = await fetch(url);
  if (!response.ok) throw Error('Ride recording unavailable');
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
}

export async function loadAtlasRecording(courseId, take) {
  const takes={bikini:['main','cut','miss'],harbour:['main','wide4','retry'],'weir-run':['main'],'gator-endurance':['main'],'gator-gulf':['main']};
  if (!takes[courseId]?.includes(take)) throw Error('Unknown course replay.');
  const file=courseId+'-'+take+'.trace.json.gz';
  const path='data/replays/atlas/'+file;
  const url=new URL('../'+path,import.meta.url);
  const trace=await readRecordingFile(url);
  if(trace.course!==courseId)throw Error('The recording belongs to a different course.');
  // Older recordings address this same chart from different survey folders.
  const chart=trace.geometry.split('/').at(-1);
  const geometry=await readRecordingFile(new URL('geometry/'+encodeURIComponent(chart),url));
  if(geometry.id!==courseId)throw Error('The recording belongs to a different chart.');
  return {file,path,trace,geometry};
}

export async function seekAtlasReplay(race,course,take,seconds,recording) {
  if(!Number.isFinite(seconds) || seconds<0)throw Error('Unknown course replay.');
  const {file,path,trace}=recording ?? await loadAtlasRecording(course.id,take);
  if(trace.rider!==race.state.id || trace.course!==course.id)throw Error('The rider or course does not match the recording');
  const last=Math.min(trace.ticks,Math.round(seconds/FIXED_STEP));
  const offset=trace.inputColumns.slice(1);
  let cursor=0,input={};
  const sample=trace.rows.findLast(row=>row[0]<=last);
  if(!sample)throw Error('The recording has no state sample.');
  let sampleError;
  race.idle(trace.preGridIdle);
  if(sample[0]===0)sampleError=checkAtlasReplaySample(race.state,sample,course);
  for(let tick=1;tick<=last;tick++){
    if(tick%3600===0)await new Promise(resolve=>setTimeout(resolve,0));
    const row=trace.inputs[cursor];
    if(row?.[0]===tick){
      input=Object.fromEntries(offset.map((key,i)=>[key,row[i+1]]));
      cursor++;
    }
    race.step(FIXED_STEP,input);
    if(tick===sample[0])sampleError=checkAtlasReplaySample(race.state,sample,course);
  }
  return {file,path,tick:last,time:race.state.time,checkedSample:true,sampleTick:sample[0],sampleError};
}
