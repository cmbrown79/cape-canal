// Exercise ordinary digital steering from the two visible signs. The camera
// projection changes the arrow's position, but its rotation is hull-relative.
import raw from '../data/rides/eureka-demo.json' with {type:'json'};
import {createRace,FIXED_STEP} from '../app/race.js';
import {decorateEurekaDemo} from '../app/eureka-encounters.js';
import {lanePointer,demoInstruction} from '../app/eureka-guidance.js';
import {PerspectiveCamera} from '../vendor/three.module.js';
import assert from 'node:assert/strict';
const course=decorateEurekaDemo(raw);
const camera=new PerspectiveCamera(75,390/844,.1,1800);
function run(interval){
  const race=createRace(course,'mick'),s=race.state,arrow={style:{}},point=lanePointer(course,arrow);
  race.idle(3);
  let input,held=0,longest=0;
  const calls=[],separation=[];
  for(let i=0;i<120*300&&!s.finished;i++){
    if(i%interval===0){
      point(camera,s,true);
      const cue=demoInstruction(course,s);
      const degrees=arrow.hidden?0:Number(arrow.style.transform.match(/rotate\((-?[\d.]+)deg\)/)[1]);
      const carve=cue.title.startsWith('Carve ') && +cue.detail.match(/\d+/)[0]<=20;
      input={throttle:true,steer:carve?(cue.title.endsWith('left')?-1:1):Math.sign(degrees),carve};
      held=carve?held+interval:0;
      longest=Math.max(longest,held);
      if(calls.at(-1)?.[1]!==cue.title)calls.push([s.time,cue.title,s.atlasCursor.routeM,s.heading]);
    }
    race.step(FIXED_STEP,input);
    if(i%60===0 && s.demoDuel.rangeM>20)separation.push([s.time,s.atlasCursor.routeM,s.demoDuel.gapM,s.speed,s.rival.speed].map(n=>+n.toFixed(2)));
  }
  return {interval,separation,finish:s.finishTime,gates:s.loop.passed,missed:s.demoDuel.missed,alone:s.demoDuel.longestAlone,
    slings:s.demoDuel.boosted.size,longestCarve:longest/120,calls};
}
const results=[12,14,16,18,21,24].map(run);
console.log(JSON.stringify(results,null,1));
for(const r of results){
  assert.ok(r.finish && r.gates===course.circuit.gates.length && !r.missed);
  assert.ok(r.longestCarve<1.5);
  assert.equal(r.slings,course.atlas.turns.length);
  assert.deepEqual(r.calls.map(c=>c[1]).filter(t=>t.startsWith('Carve ')),course.atlas.turns.map(t=>'Carve '+t.direction));
}
