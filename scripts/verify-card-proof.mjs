import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const build=readFileSync('ride.html','utf8').match(/data-build="(\w+)"/)[1];
const read=key=>JSON.parse(readFileSync(process.argv[2]+'/'+key+'.json'));
for(const view of ['phone','desktop']){
  const [part,grid,done]=read('card-'+view);
  for(const state of [part,grid,done]){
    assert.equal(state.build,build);
    if(state.visible)assert.equal(state.overflow,0);
    assert(state.fonts && !state.failed);
  }
  assert(part.fill==='34' && part.active>0 && part.visible && part.art);
  assert(grid.fill==='100' && grid.active===0 && grid.visible && grid.art && grid.heading==='GRID OPEN');
  assert(!done.visible && done.active===0);
  const cold=read('boot-'+view).pages[1].card;
  assert(cold.hidden && cold.animations===0 && cold.decoded>0);
  assert.deepEqual(cold.externalArt,[]);
  const levels=cold.levels.map(([n])=>Number(n));
  for(const n of [34,49,62,76,90])assert(levels.includes(n),'Boot coalesced level '+n);
  assert(levels.at(-1)===100 && levels.some(n=>n>0 && n<100));
  assert.deepEqual(levels,[...levels].sort((a,b)=>a-b));
  console.log(view,levels,'decoded',cold.decoded,'paint',cold.paint);
}
const [partial,stopped]=read('stall-phone');
assert(stopped.failed && stopped.heading==='The ride stopped');
assert(stopped.active===0 && stopped.fill===partial.fill && stopped.visible && stopped.art);
const retry=new URL(stopped.retry);
assert(retry.searchParams.get('course')==='eureka-demo' && retry.searchParams.has('retry'));
console.log('Stall, recovery link and motion shutdown verified.');
