// Pass the extracted baseline checkout to measure the identical fixed-step run.
import {isolateRace} from './race-fixture.mjs';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {padValues} from '../app/ride-controls.js';

const base=process.argv[2]?pathToFileURL(resolve(process.argv[2])+'/'):new URL('../',import.meta.url);
const {createRace,FIXED_STEP}=await import(new URL('app/race.js',base));
const course=JSON.parse(readFileSync(new URL('data/eureka.json',base)));
const readings=[];
for(const rt of [0,.25,.5,1]) {
  const raw={axes:[.5],buttons:Array.from({length:8},(_,i)=>({value:i===7?rt:0}))};
  const pad=padValues(raw);
  const race=createRace(course,'mick');
  isolateRace(race,0);
  for(let i=0;i<120;i++) race.step(FIXED_STEP,{throttle:pad.B7||0});
  const speed=race.state.speed;
  race.step(.125,{throttle:pad.B7||0,steer:pad['A0+']});
  readings.push({rt,throttle:pad.B7||0,steer:pad['A0+'],speedMPHAt1s:speed,headingRadAt1125ms:race.state.heading});
}
const coast=createRace(course,'mick');
isolateRace(coast,0);
const brakeReadings=[.25,.5,1].map(brake=>{
  const race=createRace(course,'mick');isolateRace(race,0);
  race.state.speed=35;race.step(.25,{brake});
  return {brake,mphAfter250ms:race.state.speed};
});
coast.step(2,{throttle:1});
coast.step(2,{brake:1});
const before=coast.state.s;
coast.step(1,{brake:1,reverse:1});
const reverseDisplacementM=coast.state.s-before;
if(!process.argv[2]) {
  assert(readings.slice(1).every((m,i)=>m.speedMPHAt1s>readings[i].speedMPHAt1s));
  assert(brakeReadings[0].mphAfter250ms>brakeReadings[1].mphAfter250ms && brakeReadings[1].mphAfter250ms>brakeReadings[2].mphAfter250ms);
  assert(reverseDisplacementM<-.5);
}
console.log(JSON.stringify({course:'Eureka',rider:'mick',source:process.argv[2]?'161041e':'working tree',fixedStep:FIXED_STEP,readings,brakeReadings,reverseDisplacementM},null,2));
