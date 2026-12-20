// Inspect actual full race receipts. A 30 fps floor doesn't erase an isolated
// hitch, and a diagnostic race cannot substitute for a production one.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
assert(process.argv.length>2,'Supply one or more full race receipts');
for(const file of process.argv.slice(2)){
  const r=JSON.parse(readFileSync(file)),p=r.profile;
  assert(r.adaptive && !r.lowEffects && r.finished && !r.missed && r.gates.at(-1)[1]===(r.entry?.gateCount??4),file);
  assert.equal(r.renderCount,r.frames);
  assert.equal(r.frames,r.intervals.length+1);
  assert(Math.abs(r.driftPct)<1,file+' clock');
  if(p){
    assert.equal(p.reads,0);
    assert.equal(p.disjoint,0);
    assert(p.complete>=p.frames*.98 && p.gpu?.water.mean>0);
    const pads=p.firstDraws.filter(d=>d.name==='pads');
    assert.deepEqual(pads.map(d=>d.target).sort(),['reflection','screen']);
    assert(!pads.some(d=>d.phase==='racing' && p.links.includes(d.frame)),file+' first pad link');
    assert(!p.stages.some(s=>/roadside|concrete|asphalt/i.test(s.name)),file+' crossing link');
    console.log(file,'diagnostic',p.links.length,'links, stream peak',p.cpu.stream.max,'ms');
  }else{
    assert.equal(r.entry.path,'/ride.html');
    let t=0;
    const gaps=r.intervals.filter(ms=>{
      const onApproach=t<5000 && t+ms>=3000;
      t+=ms;
      return onApproach;
    });
    assert(gaps.length && Math.max(...gaps)<50,file+' first bend exceeds three 60Hz frames');
    const sorted=[...r.intervals].sort((a,b)=>b-a),n=Math.ceil(sorted.length/100);
    const low=1000*n/sorted.slice(0,n).reduce((a,b)=>a+b,0);
    assert(Math.abs(low-r.low1)<1e-9);
    assert(low>=30,file+' below floor '+low);
    console.log(file,'harness',r.low1,'fps low, bend peak',Math.max(...gaps),'ms');
  }
}
