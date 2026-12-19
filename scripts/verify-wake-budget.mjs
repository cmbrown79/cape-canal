// Visible wake atlas only. Motor tracks continue at fixed simulation ticks.
import assert from 'node:assert/strict';
import {createWakeSurface} from '../app/wake-surface.js';
import {recordRaceWakes} from '../app/race-wake.js';
const boat=x=>({x,s:0,speed:70,lean:0,heading:0});
for(const stride of [2,3,4,8]){
  const p=boat(0),atlas=createWakeSurface({interleave:true});
  p.rival=boat(4);
  let before,changes=[0,0],both=0;
  for(let i=0;i<=480;i++){
    p.waveTime=i/120;
    p.s=p.rival.s=i*.25;
    recordRaceWakes(p);
    if(i%stride)continue;
    atlas.update(p);
    const origins=atlas.uniforms.wakeDomain.value.map(d=>d.y);
    if(before && i>120){
      const moved=origins.map((v,j)=>v!==before[j]);
      moved.forEach((v,j)=>{if(v)changes[j]++});
      if(moved.every(Boolean))both++;
    }
    before=origins;
  }
  if(stride<=3)assert(both<5,'Both wake fields still rebuilt in one frame: '+both);
  assert(Math.abs(changes[0]-changes[1])<=1 && Math.min(...changes)>=44);
  p.waveTime=0;
  atlas.update({...boat(0),waveTime:0,rival:boat(4)});
  assert(atlas.uniforms.wakeDomain.value.every(d=>!d.z));
  console.log({stride,changes,both});
}

// An origin can stand still until the next motor knot. Compare the packed
// optical fields themselves as well, across missed vsyncs and long pauses.
const mixed=createWakeSurface({interleave:true}),leader=boat(0);
leader.rival=boat(4);
const cadence=[2,4,4,3,2,8];
const {data,width}=mixed.texture.image,previous=data.slice();
let due=0,frame=0,held=-1;
for(let tick=0;tick<720;tick++){
  leader.waveTime=tick/120;
  leader.s=leader.rival.s=tick*.25;
  recordRaceWakes(leader);
  if(tick!==due)continue;
  mixed.update(leader);
  if(tick>120){
    const changed=[false,false];
    for(let i=0;i<data.length;i++){
      if(previous[i]!==data[i])changed[Number(i%(4*width)>=2*width)]=true;
    }
    if(cadence[(frame-1)%cadence.length]===8){
      assert(changed.every(Boolean),'Refresh both after a long interruption');
      held=-1;
    }else{
      assert.equal(changed.filter(Boolean).length,1,'One paint for a 16–33 ms callback');
      const skipped=changed.indexOf(false);
      assert.notEqual(skipped,held,'Never hold either hull for two consecutive frames');
      held=skipped;
    }
  }
  previous.set(data);
  due+=cadence[frame++%cadence.length];
}
