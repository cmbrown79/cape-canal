// Record Web Audio automation for actual grid and race inputs without a browser.
import assert from 'node:assert/strict';
import {motor} from '../app/sound.js';
import {createRace,FIXED_STEP} from '../app/race.js';
import course from '../data/eureka.json' with {type:'json'};

let clock;
class Param {
  targets=[]; ramps=[];
  setTargetAtTime(value){this.value=value;this.targets.push(value);}
  setValueAtTime(value,t){this.ramps.push([value,t]);}
  exponentialRampToValueAtTime(value,t){this.ramps.push([value,t]);}
  linearRampToValueAtTime(value,t){this.ramps.push([value,t]);}
}
class AudioNode {
  frequency=new Param();gain=new Param();Q=new Param();
  connect(next){this.next=next;return next;}
  start(){} stop(){} setPeriodicWave(){}
}
globalThis.AudioContext=class {
  destination=new AudioNode(); currentTime=0; sampleRate=44100; voices=[];
  constructor(){clock=this;}
  resume(){} createPeriodicWave(){}
  createGain(){return new AudioNode();} createBiquadFilter(){return new AudioNode();}
  createBufferSource(){return new AudioNode();}
  createOscillator(){const node=new AudioNode();this.voices.push(node);return node;}
  createBuffer(ch,size){return {getChannelData:()=>new Float32Array(size)};}
};

function launch(style){
  const race=createRace(course,'cafecito'),sound=motor();
  sound.toggle();
  const staged=clock.voices.find(o=>o.type==='sawtooth'),exhaust=clock.voices[0];
  const gain=staged.next.next.gain,initialVoiceCount=clock.voices.length;
  for(let i=0;i<360;i++){
    const t=i*FIXED_STEP,throttle=style==='bog'||style==='clean'&&t>=1.10;
    race.prepareLaunch(FIXED_STEP,{throttle},3-t);race.idle(FIXED_STEP);
    clock.currentTime=t;sound.update(race.state,false,true);
  }
  assert.equal(race.state.speed,0);
  const stagedHz=staged.frequency.value,stagedGain=gain.value;
  assert.equal(exhaust.frequency.value,32);
  assert.equal(stagedGain>0,style!=='neutral');
  if(style!=='neutral')assert(stagedHz>100);
  race.step(FIXED_STEP,{throttle:true,bash:true});clock.currentTime=3;
  const event=race.state.events.find(e=>e.kind==='drag-launch');
  assert.equal(event.result,style);
  sound.update(race.state,false);
  assert.equal(gain.value,0);
  assert.equal(clock.voices.length-initialVoiceCount,Number(style!=='neutral'));
  const voice=style==='neutral'?null:clock.voices.at(-1);
  const pitch=voice?.frequency.ramps.map(([hz])=>hz)??[];
  const duration=voice?Math.round(1000*(voice.frequency.ramps[1][1]-3)):0;
  assert.deepEqual(pitch,style==='clean'?[104,265]:style==='bog'?[89,33]:[]);
  const count=clock.voices.length;
  sound.update(race.state,false);assert.equal(clock.voices.length,count);
  return {result:event.result,rev:event.rev,stagedHz,stagedGain,launchPitchHz:pitch,launchDurationMs:duration};
}
function impact(){
  const sound=motor(),state={speed:40,events:[]};
  assert.equal(sound.impact('kick',false),false);
  sound.toggle();const initial=clock.voices.length;
  state.events.push({kind:'bash',hit:false},{kind:'kick',hit:true});
  sound.update(state,false);assert.equal(clock.voices.length,initial);
  const profile=[];
  for(const low of [false,true])for(const kind of ['bash','kick']){
    const t=clock.currentTime+=1,count=clock.voices.length;
    assert(sound.impact(kind,low));assert.equal(clock.voices.length-count,2);
    const [thump,knock]=clock.voices.slice(-2);
    assert.equal(thump.frequency.ramps[0][1],t);assert.equal(knock.frequency.ramps[0][1],t);
    const durationMs=Math.round(1000*(thump.frequency.ramps[1][1]-t));
    assert.equal(durationMs,kind==='kick'?180:135);
    const peak=thump.next.gain.ramps[1][0];
    assert.equal(peak,1.45*(low?.57:1));
    profile.push({kind,low,voices:2,durationMs,peakGain:peak});
  }
  const before=clock.voices.length;
  for(const n of [3,2,1,0])sound.countdown(n);
  assert.equal(clock.voices.length-before,4);
  sound.toggle();assert.equal(sound.impact('bash',false),false);
  return {inputTriggeredImpactVoices:0,profile,countdownCalls:4,countdownCues:4};
}
function respawnChime(){
  const race=createRace(course,'cafecito'),s=race.state,sound=motor({quiet:true});
  sound.toggle();
  for(let tick=0;tick<120*32;tick++){
    const cursor=s.events.length,voices=clock.voices.length;
    race.step(FIXED_STEP,{throttle:tick>=4*120});
    clock.currentTime=s.time;sound.update(s,false);
    for(const e of s.events.slice(cursor)){
      if(e.kind!=='pickup-respawn' || e.actor!=='rival')continue;
      const sourceM=Math.hypot(e.x-s.x,e.s-s.s),lastCollectorM=Math.hypot(s.rival.x-s.x,s.rival.s-s.s);
      if(sourceM>=52 || lastCollectorM<33)continue;
      const tones=clock.voices.slice(voices).map(v=>v.frequency.ramps.map(a=>a[0]));
      assert(tones.some(pair=>pair[0]===750 && pair[1]===1060),JSON.stringify({e,sourceM,lastCollectorM,tones}));
      return {time:s.time,sourceM,lastCollectorM,tones};
    }
  }
  assert.fail('Did not reach a player-side respawn collected earlier by the rival');
}
console.log(JSON.stringify({respawn:respawnChime(),measurement:'Web Audio graph and scheduled automation, recorded without audio output',
  launch:['neutral','clean','bog'].map(launch),impact:impact()},null,2));
