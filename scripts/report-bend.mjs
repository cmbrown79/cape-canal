// Same window for all races. Time zero here is the first racing callback,
// within one GO frame. Keep the global maximum as well as the approach.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
console.log('| Receipt | Mean fps | 1% low | Longest 3–5 s (ms) | Longest (ms) | Game s | Wall s | Drift % | Gates |');
console.log('|---|---|---|---|---|---|---|---|---|');
for(const path of process.argv.slice(2)){
  const r=JSON.parse(readFileSync(path));
  assert.equal(r.frames,r.renderCount);
  assert.equal(r.intervals.length,r.frames-1);
  assert.ok(r.finished && r.adaptive && !r.lowEffects);
  const worst=[...r.intervals].sort((a,b)=>b-a).slice(0,Math.ceil(r.intervals.length/100));
  assert(Math.abs(r.low1-1000*worst.length/worst.reduce((s,v)=>s+v,0))<1e-9);
  let t=0,peak=0;
  for(const dt of r.intervals){
    assert(Number.isFinite(dt)&&dt>0);
    if(t<5000 && t+dt>3000)peak=Math.max(peak,dt);
    t+=dt;
  }
  const name=path.split('/').slice(-2).join('/');
  console.log('| '+['['+name+'](../'+name+')',r.fps,r.low1,peak,worst[0],r.game,r.wall,r.driftPct,r.gates.at(-1)[1]+'/4'].join(' | ')+' |');
}
