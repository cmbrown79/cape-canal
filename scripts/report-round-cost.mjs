// Compare production receipts, never instrumented races. Keep every startup
// observation in the table, even when the median is far better.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const [round,before,after,...boots]=process.argv.slice(2);
const load=(base,device)=>JSON.parse(readFileSync('cook/captures/'+base+'-'+device+'.json'));
const samples=(base,device)=>{
  const r=load(base,device);
  assert(!r.profile && r.adaptive && !r.lowEffects && r.entry.path==='/ride.html');
  assert(r.frames===r.renderCount && r.finished && !r.missed && r.gates.at(-1)[1]===(r.entry?.gateCount??4));
  const worst=[...r.intervals].sort((a,b)=>b-a).slice(0,Math.ceil(.01*r.intervals.length));
  assert(Math.abs(1000*worst.length/worst.reduce((a,b)=>a+b)-r.low1)<1e-8);
  return r;
};
console.log('\n### '+round+' · cost, Chromium harness only\n');
console.log('| View | Before mean / 1% low fps | After mean / 1% low fps | Low change | Drift % | Worst ms |');
console.log('|---|---|---|---|---|---|');
for(const device of ['phone','landscape','desktop']){
  const a=samples(before,device),b=samples(after,device);
  const pair=(name,r)=>'['+r.fps+' / '+r.low1+'](../'+name+'-'+device+'.json)';
  console.log('| '+[device,pair(before,a),pair(after,b),b.low1-a.low1,b.driftPct,Math.max(...b.intervals)].join(' | ')+' |');
}
if(boots.length)console.log('\n| Cold profile | Build | First draw ms | GRID OPEN ms | Ready ms | Estimated peak bytes |\n|---|---|---|---|---|---|');
for(const prefix of boots)for(const device of ['phone','desktop']){
  const r=load(prefix,device);
  assert(!r.errors.length && !r.lost && r.pages[1].visibleGrid==='GRID OPEN');
  const p=r.pages[1],timings=Object.fromEntries(p.checkpoints);
  console.log('| '+['['+prefix+' '+device+'](../'+prefix+'-'+device+'.json)',r.build,timings['first draw'],timings['GRID OPEN'],timings.ride,p.peak].join(' | ')+' |');
}
