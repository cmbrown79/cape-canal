import raw from '../data/rides/eureka-demo.json' with {type:'json'};
import {createRaceInput} from '../app/ride-controls.js';
import {power} from '../app/power-rules.js';
import {powerGuide} from '../app/power-guide.js';
import assert from 'node:assert/strict';
import {createRace,FIXED_STEP} from '../app/race.js';
import {passGlide,newRampControls,scoreLanding} from '../app/ramp-ride.js';
const channel={length:5000,waterType:'SALT',sections:[{s:0,left:-30,right:30},{s:5000,left:-30,right:30}]};
function drive(id,action){
  const race=createRace(channel,id),s=race.state;
  Object.assign(s,{s:110,x:0,speed:42,heading:0});
  Object.assign(s.rival,{s:220,x:10,heading:0});
  if(action==='super')s.charge=1;
  else s.held=action;
  race.step(FIXED_STEP,{[action==='super'?'super':'item']:true});
  assert.equal(s.held,null);
  return s;
}
const measured={};
for(const rider of ['mick','cafecito','chains']){
  const cloud=drive(rider,'stink'),bomb=cloud.objects.find(o=>o.deployed);
  measured[rider]={
    cafecito:drive(rider,'cafecito').cafeTime,
    doble:drive(rider,'doble').cafeTime,
    citrus:drive(rider,'citrus').charge*100,
    stink:bomb.expires-cloud.time,
    super:drive(rider,'super').superTime
  };
}
const glide=delay=>passGlide({},Object.assign(newRampControls(),{released:1-delay}),{},1,()=>{});
measured.glide=[glide(1),glide(.2)];
measured.landing=[0,1,2].map(completed=>scoreLanding({trick:{completed}},newRampControls(),true,0).bonus);

const diffs=[];
const compare=(key,amount,unit,entry)=>{
  const expected=Number(amount.toFixed(3))+(unit==='%'?'':' ')+unit;
  assert(entry.includes(expected),key+' '+expected+' in '+entry);
  diffs.push({key,actual:amount,display:expected});
};
for(const rider of ['mick','cafecito','chains']){
  const rows=powerGuide(rider,true,false);
  for(const [key,n] of Object.entries(measured[rider])){
    const row=rows.find(r=>r.id===key);
    assert.ok(row && row.use.length>10);
    compare(rider+'/'+key,n,key==='citrus'?'%':'s',row.value);
  }
  assert.match(rows.find(r=>r.id==='stink').use,/aim/i);
  assert.doesNotMatch(powerGuide(rider,false,false).find(r=>r.id==='stink').use,/aim/i);
}
const ordinary=powerGuide('mick',false,false);
for(const amount of measured.glide)compare('glide',amount,'s',ordinary.find(r=>r.id==='glide').value);
assert(!powerGuide('mick',false,true).some(r=>r.id==='super' || r.id==='citrus'));
assert(powerGuide('king-carlos',false,true).some(r=>r.id==='pulse'));
assert(!powerGuide('king-carlos',false,false).some(r=>r.id==='stink'));
const demo=powerGuide('mick',true,false);
const field=(id,rows=demo)=>rows.find(r=>r.id===id);
assert.equal(demo.length,14);
compare('stream',1.28,'s',field('stream').value);
for(const id of ['sling','shoulder','exit','skim','trim','showboat'])compare(id,power[id],'s',field(id).value);
for(const time of power.carve.slice(1))compare('carve',time,'s',field('carve').value);
compare('glide entry',power.release,'s',field('glide').use);
compare('aim range',power.aim,'m',field('stink').use);
compare('landing',measured.landing[0],'s',field('landing',ordinary).value);
for(const [i,duration] of measured.landing.entries()){
  if(i)compare('trick',duration-measured.landing[i-1],'s',field('landing',ordinary).use);
}
compare('pulse',power.pulse,'m',field('pulse',powerGuide('king-carlos',false,true)).value);

function mobileTrim(scheme,steer){
  const race=createRace(raw,'mick'),s=race.state;
  const input=createRaceInput(null,scheme);
  input.setTilt({steer:0,throttle:1});
  for(let i=0;i<480&&!s.demoDuel.green;i++)race.step(FIXED_STEP,input.read(0));
  assert(s.demoDuel.green);
  input.setTilt({steer,throttle:1});
  input.press('hop','TOUCH','jump',1,0);
  const controls=input.read(0);
  race.step(FIXED_STEP,controls);
  const trim=s.events.find(e=>e.kind==='demo-trim');
  return {scheme,steer,controls,clean:!!trim?.clean};
}
const trimInputs=['TOUCH','TILT'].flatMap(id=>[0,.25,1].map(turn=>mobileTrim(id,turn)));
for(const t of trimInputs)assert.equal(t.clean,t.steer===.25);
const phone=powerGuide('mick',true,false,true);
assert.match(field('trim',phone).use,/slightly.*chevrons/);
assert.doesNotMatch(field('trim',phone).use,/key|bumper/);
console.log(JSON.stringify({measured,diffs,trimInputs},null,2));
