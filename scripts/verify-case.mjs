import assert from 'node:assert/strict';
import {reelFace,reelLock} from '../app/item-reel.js';

for(const held of ['cafecito','doble','citrus','stink']){
  const frames=[];
  for(let ms=0;ms<=800;ms++){
    const face=reelFace(held,ms/1000);
    if(frames.at(-1)?.face!==face)frames.push({face,ms});
  }
  const gaps=frames.slice(1).map((f,i)=>f.ms-frames[i].ms);
  assert.equal(frames.at(-1).face,held);
  assert(reelLock<=.7 && 1000*reelLock-frames.at(-1).ms>=150);
  assert(new Set(frames.map(f=>f.face)).size>=3);
  assert(gaps.length>=4 && gaps.every((d,i)=>!i||d>gaps[i-1]));
  assert.equal(reelFace(held,0,true),held);
  assert.equal(reelFace(null,.11),'empty');
  console.log(held,frames);
}
