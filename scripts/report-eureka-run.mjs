// Summarize same-origin browser receipts without discarding failures or rounding.
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const path=process.argv[2]||'cook/captures/r168';
const rows=readdirSync(path).filter(f=>f.endsWith('.json')).sort();
const runs=rows.map(file=>[file,JSON.parse(readFileSync(path+'/'+file,'utf8'))]).filter(([,r])=>r.windows);
const table=(heads,body)=>['| '+heads.join(' | ')+' |','|'+heads.map(()=>'---').join('|')+'|',...body.map(r=>'| '+r.join(' | ')+' |')].join('\n');
const link=file=>'['+file.slice(0,-5)+']('+file+')';
console.log('## Whole races on Intel Iris Plus 655\n');
console.log(table(['Replay','Viewport','Frames','Mean fps','1% low','Low 1 s','Low 5 s','Game s','Wall s','Drift %'],runs.map(([file,r])=>{
  assert.equal(r.course,'eureka-demo');
  assert.equal(r.lowEffects,false);
  assert.equal(r.frames,r.renderCount);
  // Browser-to-JSON number conversion can move the last decimal by one ULP.
  assert.ok(Math.abs(r.fps-r.frames/r.wall)<1e-10);
  assert.ok(Math.abs(r.driftPct-100*(r.game/r.wall-1))<1e-10);
  assert.equal(r.minSecond,Math.min(...r.windows));
  assert.equal(r.minFive,Math.min(...r.windows.slice(4).map((_,i)=>r.windows.slice(i,i+5).reduce((a,b)=>a+b)/5)));
  if(r.intervals){
    assert.equal(r.intervals.length,r.frames-1);
    assert(r.intervals.every(i=>Number.isFinite(i)&&i>0));
    const slow=r.intervals.slice().sort((a,b)=>b-a).slice(0,Math.ceil(r.intervals.length/100));
    assert(Math.abs(r.low1-1000*slow.length/slow.reduce((sum,n)=>sum+n,0))<1e-9);
  }
  return [link(file),r.viewport.join('×'),r.frames,r.fps,r.low1??'unmeasured',r.minSecond,r.minFive,r.game,r.wall,r.driftPct];
})));
console.log('\n## Prompt-driven strike attempts and race continuity\n');
console.log(table(['Replay','First prompt','Strike result at game s','Gates','Miss','Max range m','Longest over 24 m in s','Longest beat gap s'],runs.map(([file,r])=>{
  const strike=r.events.find(e=>e[1]==='bash');
  return [link(file),r.lessons.find(([,v])=>v.includes('Strike'))?.[1]||'none',
    strike?(strike[3]?'hit ':'miss ')+strike[0]:'none',r.gates.at(-1)[1]+'/4',r.missed,r.maxRange,r.longestAlone,r.longestGap];
})));
