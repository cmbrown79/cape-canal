import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
for(const file of process.argv.slice(2)){
  const r=JSON.parse(readFileSync(file)),p=r.profile;
  assert.equal(p.disjoint,0);
  assert(p.complete>=p.frames*.98 && p.gpu && !r.lowEffects && r.finished);
  console.log('### '+r.viewport.join('×')+' · '+r.device+' · [receipt]('+file.split('/').at(-1)+')\n');
  console.log('Sampled '+p.frames+' CPU frames with '+p.complete+' complete GPU frames. Disjoint flags '+p.disjoint+'. WebGL readPixels calls '+p.reads+'.\n');
  console.log('| Group | Mean draws | Mean triangles | Mean GPU ms | GPU p99 ms | Mean CPU dispatch ms | Dispatch max ms |');
  console.log('|---|---:|---:|---:|---:|---:|---:|');
  for(const k of p.groups)console.log('| '+[k,p.draws[k].mean,p.triangles[k].mean,p.gpu[k].mean,p.gpu[k].p99,p.dispatch[k].mean,p.dispatch[k].max].join(' | ')+' |');
  console.log('\n| CPU stage | Mean ms | p99 ms | Peak ms |\n|---|---:|---:|---:|');
  for(const [k,v] of Object.entries(p.cpu))console.log('| '+[k,v.mean,v.p99,v.max].join(' | ')+' |');
  console.log('\nPositive heap deltas total '+p.heapUp+' bytes ('+(p.heapUp/p.frames)+' per sample). '+p.drops+' drops total '+p.heapDown+' bytes.\n');
}
