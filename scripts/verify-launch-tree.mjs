import assert from 'node:assert/strict';
import {createRace,FIXED_STEP} from '../app/race.js';
import course from '../data/eureka.json' with {type:'json'};

const report={unit:'MPH at one race second; plume metres; assist as fraction of nominal AI speed',launch:[],assist:[]};
for(const hz of [30,60,120]){
  for(const [pressAfter,expected] of [[0,'bog'],[1.12,'clean'],[2.15,'neutral']]){
    const r=createRace(course,'cafecito');
    for(let frame=0;frame<3*hz;frame++){
      r.prepareLaunch(1/hz,{throttle:frame/hz>=pressAfter},3-frame/hz);
      r.idle(1/hz);
    }
    assert.equal(r.state.s,0);assert.equal(r.state.time,0);
    let peakPlume=0;
    for(let tick=0;tick<120;tick++){
      r.step(FIXED_STEP,{throttle:true});
      peakPlume=Math.max(peakPlume,r.state.launchPlume);
    }
    const {drag,speed}=r.state;
    assert.equal(drag.launch,expected);
    report.launch.push({hz,pressAfter,grade:drag.launch,mph:+speed.toFixed(2),peakPlume:+peakPlume.toFixed(3)});
  }
}
for(const gap of [-130,-55,0,55,130])for(const visible of [true,false]){
  const r=createRace(course,'cafecito',{rivalOnCamera:()=>visible});
  const p=r.state,opponent=p.rival;
  Object.assign(opponent,{s:310,x:2,speed:65});Object.assign(p,{s:310+gap,x:-4,speed:65});
  for(let tick=0;tick<12;tick++) {
    const prev=opponent.s;
    r.step(FIXED_STEP,{throttle:true});
    assert.ok(Math.abs(opponent.s-prev)<.6);
    assert.ok(Math.abs(opponent.assist)<=.05);
    if(visible)assert.equal(opponent.assist,0);
  }
  if(!visible && Math.abs(gap)>=95)assert.equal(opponent.assist,.05*Math.sign(gap));
  report.assist.push({startingGapM:gap,rivalVisible:visible,after100ms:opponent.assist});
}
console.log(JSON.stringify(report,null,2));
