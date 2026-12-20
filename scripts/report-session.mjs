// One row per production race. Keep cold failures in the table.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
console.log('| Race | Build | Mean fps | 1% low | Max ms | 44–46.5 s max ms | Game s | Wall s | Drift % | Gates |');
console.log('|---|---|---:|---:|---:|---:|---:|---:|---:|---:|');
for(const path of process.argv.slice(2)){
  const file=path.split('/').at(-1),r=JSON.parse(readFileSync(path));
  assert(!r.profile && r.entry.path==='/ride.html' && r.adaptive && !r.lowEffects && r.entry.picker[2].includes('course=eureka-demo'));
  assert.equal(r.frames,r.renderCount);
  assert.equal(r.frames,r.intervals.length+1);
  const slow=[...r.intervals].sort((a,b)=>b-a).slice(0,Math.ceil(r.intervals.length/100));
  assert(Math.abs(1000*slow.length/slow.reduce((a,b)=>a+b)-r.low1)<1e-8);
  let elapsed=r.firstCallbackMs??0,late=0;
  for(const ms of r.intervals){
    if(elapsed<46500 && elapsed+ms>=44000)late=Math.max(late,ms);
    elapsed+=ms;
  }
  console.log('| '+['['+file+']('+file+')',r.entry.build,r.fps,r.low1,slow[0],late,r.game,r.wall,r.driftPct,r.gates.at(-1)[1]+'/'+(r.entry.gateCount??4)+(r.missed||!r.finished?' check route':'')].join(' | ')+' |');
}
