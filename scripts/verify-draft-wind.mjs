// Inspect the submitted, indexed geometry in world metres on both sides of both skis.
import assert from 'node:assert/strict';
import {Group} from '../vendor/three.module.js';
import {draftWind} from '../app/draft-wind.js';
import {hullWake,recordRaceWakes,wakeLifetime,wakeShoulder} from '../app/race-wake.js';

const hull=()=>({x:0,s:0,y:.45,heading:0,speed:78,surface:'water',finished:false,airborne:false});
const race={...hull(),rival:hull()};
for(let tick=0;tick<300;tick++){
  race.waveTime=tick/120;
  for(const [i,ski] of [race,race.rival].entries()){
    ski.s=race.waveTime*24;ski.x=race.waveTime*12+i*4;
  }
  recordRaceWakes(race);
}
const mist=draftWind(new Group()),out=[];
for(const ski of [race,race.rival]){
  const track=hullWake(ski),rows=track.points;
  const i=Array.from({length:track.size},(_,j)=>j).find(j=>{
    const p=rows[(track.head-j+rows.length)%rows.length];
    return Math.hypot(ski.x-p.x,ski.s-p.s)>=29;
  });
  const p=rows[(track.head-i+rows.length)%rows.length],dist=Math.hypot(ski.x-p.x,ski.s-p.s);
  const opacity=[];
  for(const charge of [0,1]){
    mist.update(ski,charge,1,true,undefined,1);
    assert(mist.mesh.visible);
    const geo=mist.mesh.geometry,pos=geo.getAttribute('position'),color=geo.getAttribute('color');
    const left=i*9+1,right=i*9+4,dx=pos.getX(right)-pos.getX(left),ds=pos.getZ(left)-pos.getZ(right);
    assert(Math.abs((dx*12+ds*24)/Math.hypot(dx,ds)/Math.hypot(12,24))<.00001);
    for(const n of [left,right]){
      assert(Math.abs(Math.hypot(pos.getX(n)-p.x,-pos.getZ(n)-p.s)-wakeShoulder(dist))<.2);
      assert.equal(color.getW(n-1),0);assert.equal(color.getW(n+1),0);
    }
    opacity.push([color.getW(left),color.getW(right),color.getW(i*9+7)]);
  }
  assert.equal(opacity[0][0],opacity[1][0]);assert.equal(opacity[0][2],opacity[1][2]);
  assert(opacity[1][1]>opacity[0][1]*2.7);
  out.push({distance:dist,opacity});
}
mist.dispose();

// A curved trail approaches the road in each direction, leaves the water,
// lands and stops. Check every rendered triangle, including the old wet wake.
const road=[45,49],course={length:100,sections:[{s:0,left:-8,right:8},{s:100,left:-8,right:8}],crossing:{gapS:road}};
const crossing=[];
for(const direction of [1,-1]){
  const field=draftWind(new Group(),course),state={...hull(),rival:hull()};
  let triangles=0,dryObserved=false;
  for(let i=0;i<195;i++){
    state.waveTime=i/60;
    const distance=i*.4,station=direction>0?10+distance:90-distance;
    for(const [j,ski] of [state,state.rival].entries()){
      ski.s=station;ski.x=3*Math.sin(distance*.13)+j*2;
      ski.heading=Math.atan2(.39*Math.cos(distance*.13),direction);
      ski.airborne=station>=road[0]-1 && station<=road[1]+1;
      ski.surface=ski.airborne?'air':'water';
    }
    recordRaceWakes(state);
    if(i%8)continue;
    for(const ski of [state,state.rival]){
      field.update(ski,.5,1,true);const g=field.mesh.geometry,v=g.attributes.position;
      if(ski.airborne)assert.equal(field.active,false);
      if(!field.mesh.visible)continue;
      for(let k=0;k<g.drawRange.count;k+=3){
        const face=Array.from(g.index.array.subarray(k,k+3)),s=face.map(n=>-v.getZ(n));
        assert(Math.max(...s)<=road[0] || Math.min(...s)>=road[1]);
        assert(face.every(n=>Math.abs(v.getX(n))<=8));triangles++;
      }
      dryObserved||=ski.airborne;
    }
  }
  assert(triangles>0&&dryObserved);
  for(const ski of [state,state.rival]){ski.speed=0;ski.surface='recovery'}
  state.waveTime+=wakeLifetime+.1;recordRaceWakes(state);
  for(const ski of [state,state.rival]){
    field.update(ski,.5,1,true);assert.equal(field.mesh.visible,false);
  }
  crossing.push({direction,triangles,dryObserved});field.dispose();
}
console.log(JSON.stringify({twoSlidingHulls:out,roadAndBanks:crossing},null,2));
