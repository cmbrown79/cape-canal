// Deterministic fixed-step two-hull workload, separate from browser timings.
import {createHash} from 'node:crypto';
import {createWakeSurface} from '../app/wake-surface.js';
import {recordRaceWakes} from '../app/race-wake.js';
const stride=Number(process.argv[2]??4), interleave=process.argv.includes('--demo');
if(!Number.isInteger(stride)||stride<1||stride>8)throw Error('Use 1 to 8 ticks per frame');
const atlas=createWakeSurface({interleave}),samples=[],hash=createHash('sha256');
const paints=[0,0,0];
let last;
const boat=x=>({x,s:0,speed:72,lean:0,heading:0});
const p=boat(0);
p.rival=boat(5);
for(let i=0;i<=2400;i++){
  const t=p.waveTime=p.time=i/120;
  for(const ski of [p,p.rival]){
    ski.heading=Math.sin(t*.64)*1.35;
    ski.lean=.6*Math.cos(t*.64);
    ski.x+=Math.sin(ski.heading)*.26;
    ski.s+=Math.cos(ski.heading)*.26;
    ski.airborne=t>8&&t<8.6;
  }
  recordRaceWakes(p);
  if(i%stride)continue;
  const at=performance.now();
  atlas.update(p);
  if(i>480)samples.push(performance.now()-at);
  const origins=atlas.uniforms.wakeDomain.value.map(d=>d.z?d.y:null);
  if(i>480)paints[origins.filter((v,j)=>v!==last[j]).length]++;
  last=origins;
  if(i%24===0)hash.update(atlas.texture.image.data);
}
samples.sort((a,b)=>a-b);
console.log(JSON.stringify({stride,interleave,paints,frames:samples.length,mean:samples.reduce((a,b)=>a+b)/samples.length,p99:samples[Math.ceil(.99*samples.length)-1],digest:hash.digest('hex')}));
