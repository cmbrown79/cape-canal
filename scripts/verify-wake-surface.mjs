// Inspect the same wake textures used by the GIS water and leaf vertices.
import {isolateRace} from './race-fixture.mjs';
import assert from 'node:assert/strict';
import c from '../data/eureka.json' with {type:'json'};
import {createRace,FIXED_STEP as dt} from '../app/race.js';
import {createWakeSurface} from '../app/wake-surface.js';
import {hullWake,otherHullWakeHeight,recordRaceWakes,wakeLifetime,wakeShoulder} from '../app/race-wake.js';

const race=createRace(c,'cafecito'),r=race.state,field=createWakeSurface();
field.update(r);
assert.equal(field.sample(r.x,-r.s),0);
const rows=[];
function measure(label) {
  field.update(r);
  let crest=0,trough=0,offWater=0,wakeCells=0;
  for(let station=r.s-75;station<r.s+10;station+=.6) for(let x=-18;x<18;x+=.54) {
    const y=field.sample(x,-station);
    crest=Math.max(crest,y);trough=Math.min(trough,y);
    if(Math.abs(y)>.015)wakeCells++;
    if(station>r.s+6)offWater=Math.max(offWater,Math.abs(y));
  }
  return {label,station:r.s,mph:r.speed,crest,trough,wakeCells,aheadOfPlayer:offWater};
}
for(let i=0;i<1350;i++) {
  race.step(dt,{throttle:true,steer:i>840 && i<958?.67:i>=958 && i<1068?-.43:0,carve:i>840 && i<1068});
  if([115,650,1010,1200].includes(i))rows.push(measure(i<150?'launch':i<700?'cruise':i<1100?'carve':'release'));
}
assert.ok(rows[0].crest>0 && rows[1].crest>.09 && rows[1].trough<-.04);
assert.ok(rows[2].wakeCells>rows[0].wakeCells && rows[3].crest>.08);
const beforeStop=measure('before stop'),track=hullWake(r);
assert.ok(track.size>8 && wakeLifetime>3);
for(let i=0;i<1700;i++)race.step(dt,{brake:true});
const stopped=measure('stopped');
assert.equal(stopped.crest,0);assert.equal(stopped.trough,0);
race.reset();field.update(r);
assert.equal(field.sample(0,-beforeStop.station),0);
// Same stationary ski, wind phases, water and controls. Only the neighbouring
// motor differs. Wait for its shoulder to reach the stationary bow and stern.
const tank={name:'Wake measurement',mode:'drag',length:500,waterType:'FRESH',
  sections:[{s:0,left:-30,right:30},{s:500,left:-30,right:30}]};
const pass=createRace(tank,'cafecito'),calm=createRace(tank,'cafecito');
for(const run of [pass,calm]) Object.assign(run.state,{x:5.2,s:60});
isolateRace(pass);
isolateRace(calm,0);
let closest=Infinity,maxLift=0,maxPitch=0,leaderDistance=0;
for(let i=0;i<1200;i++) {
  pass.step(dt);calm.step(dt);
  const p=pass.state,r=p.rival;
  closest=Math.min(closest,Math.hypot(p.x-r.x,p.s-r.s));
  const lift=p.y-calm.state.y;
  if(lift>maxLift){maxLift=lift;leaderDistance=r.s-p.s;}
  maxPitch=Math.max(maxPitch,Math.abs(p.pitch-calm.state.pitch));
  assert.equal(p.s,60);assert.equal(p.x,5.2);assert.equal(p.speed,0);
}
assert(closest>4 && maxLift>.07 && maxPitch>.01 && leaderDistance>20);
// A compass turn must carry the live shoulder with the leader. The older
// east-centred texture clipped it at 25 m and the hull probes at 42 m.
for(const degrees of [0,22.5,45,67.5,90,135,180,225,270,315]){
  const heading=degrees*Math.PI/180,dx=Math.sin(heading),ds=Math.cos(heading);
  const moving={x:0,s:0,heading,speed:72,surface:'water',rival:{x:0,s:0,speed:0}};
  const previous=[];
  for(let tick=0;tick<=576;tick++){
    moving.waveTime=tick*dt;
    moving.x=dx*moving.waveTime*72*.44704;
    moving.s=ds*moving.waveTime*72*.44704;
    recordRaceWakes(moving);
    if(tick<480 || tick%4)continue;
    field.update(moving);
    const x=moving.x-70*dx,s=moving.s-70*ds,offset=wakeShoulder(70);
    for(const side of [-1,1]){
      const sx=x+side*offset*ds,ss=s-side*offset*dx;
      const crest=field.sample(sx,-ss),physical=otherHullWakeHeight(moving,sx,ss);
      assert(physical>.05 && Math.abs(crest-physical)<.008,'Shoulder height at '+degrees+' degrees');
      const i=side<0?0:1;
      if(previous[i]!=null)assert(Math.abs(crest-previous[i])<.002,'Moving crest jumped at '+degrees+' degrees');
      previous[i]=crest;
    }
    assert(field.airAt(0,x,-s)>.08);
  }
}
// Directly inspect the packed aeration of each GPU layer. Change the course
// direction and the hull length independently; the old pressure probe alone
// could pass with an almost invisible (or swapped) rival texture.
const wetHull=(x,heading)=>({x,s:0,heading,speed:64,lean:0,surface:'water'});
const pair={...wetHull(-8,0),rival:wetHull(9,Math.PI),waveTime:0};
const atlas=createWakeSurface(),cuts=[];
atlas.setStern(0,1.6);atlas.setStern(1,2.4);
for(let i=0;i<300;i++){
  pair.waveTime=i*dt;pair.s=i*.23;pair.rival.s=135-i*.23;recordRaceWakes(pair);
}
atlas.update(pair);
function alpha(layer,x,z){
  const {data,width,height}=atlas.texture.image,d=atlas.uniforms.wakeDomain.value[layer];
  const a=atlas.uniforms.wakeAcross.value[layer],dx=x-d.x,dz=z-d.y;
  const col=Math.floor((dx*a.x+dz*a.y)*d.z*width/2),row=Math.floor((dz*a.x-dx*a.y)*d.w*height);
  if(!d.z||col<0||col>=width/2||row<0||row>=height)return 0;
  return data[4*(row*width+col+layer*width/2)+3]/255;
}
for(const [layer,ski,direction,stern] of [[0,pair,1,1.6],[1,pair.rival,-1,2.4]]){
  const slice=aft=>-ski.s+aft*direction;
  const wetRoot=alpha(layer,ski.x,slice(stern+1));
  assert(wetRoot>.48);
  for(const aft of [25,30,35]){
    const z=slice(aft),shoulder=wakeShoulder(aft);
    const rim=[-1,1].map(side=>alpha(layer,ski.x+side*shoulder,z));
    const core=alpha(layer,ski.x,z);
    const pocket=alpha(layer,ski.x+.56*shoulder,z);
    assert(core>.22 && rim.every(a=>a>.22));
    assert(pocket<core*.55 && pocket<Math.min(...rim)*.65);
    assert.equal(alpha(1-layer,ski.x,z),0);
    cuts.push({layer,aft,wetRoot,core,pocket,rim});
  }
}
for(const ski of [pair,pair.rival]){ski.speed=0;ski.surface='recovery'}
pair.waveTime+=2;recordRaceWakes(pair);atlas.update(pair);
const fading=alpha(0,pair.x,-pair.s+25);
assert(fading<cuts[0].core);
pair.waveTime+=wakeLifetime;recordRaceWakes(pair);atlas.update(pair);
assert.equal(alpha(0,pair.x,-pair.s+25),0);
assert.equal(alpha(1,pair.rival.x,-pair.rival.s-25),0);
atlas.texture.dispose();
console.log(JSON.stringify({packedAeration:cuts,fading,peakAndTroughMetres:rows,stopped,trackLifetimeSeconds:wakeLifetime,
  stationaryReceiver:{passingClearanceM:closest,extraHeaveM:maxLift,extraPitchDegrees:maxPitch*180/Math.PI,
    leaderDistanceAtPeakM:leaderDistance}},null,2));
field.texture.dispose();
