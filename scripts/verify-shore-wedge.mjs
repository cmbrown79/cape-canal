// Fixed approaches to two inside corners on the surveyed Eureka Run.
// Once on the approach, only gas and (in the second pass) countersteer.
import assert from 'node:assert/strict';
import raw from '../data/rides/eureka-demo.json' with {type:'json'};
import {decorateEurekaDemo} from '../app/eureka-encounters.js';
import {createRace,FIXED_STEP as dt} from '../app/race.js';
import {createAtlasNavigation} from '../app/atlas-navigation.js';
import {sweepHull} from '../app/solid-contact.js';

const course=decorateEurekaDemo(raw),nav=createAtlasNavigation(course);
const approaches=[
  {site:'Montezuma T dock',x:-100,s:1462,heading:-1.8,m:course.atlas.turns.at(-1).m+90,away:1},
  {site:'Receiving bank corner',x:10,s:646,heading:2.32,m:nav.connectors.find(d=>d.id==='eureka-street').entryM+30,away:-1},
  {site:'Receiving wall edge',x:10,s:646,heading:2.8,m:nav.connectors.find(d=>d.id==='eureka-street').entryM+30,away:-1},
  {site:'Receiving wall edge, square',x:10,s:646,heading:2.88,m:nav.connectors.find(d=>d.id==='eureka-street').entryM+30,away:-1},
];
const round=v=>Math.round(v*1000)/1000;
function replay({site,x,s,heading,m,away},countersteer){
  const race=createRace(course,'mr-o'),p=race.state;
  assert.ok(nav.fits(x,s,heading));
  Object.assign(p,{x,s,heading});
  Object.assign(p.atlasCursor.lastWet,{x,s,heading});
  p.atlasCursor.routeM=m;
  p.atlasCursor.clearedConnectors=nav.connectors.filter(d=>d.entryM+d.span<m).map(d=>d.id);
  race.step(.75,{}); // let the water track settle on the new bearing
  p.speed=40;
  let first,stalled=0,longest=0,dry=0,overlap=0,maxStep=0;
  const trace=[];
  for(let tick=0;tick<360;tick++){
    const prevX=p.x,prevS=p.s;
    race.step(dt,{throttle:true,steer:countersteer && tick>=84 && tick<114?away:0});
    const step=Math.hypot(p.x-prevX,p.s-prevS);
    maxStep=Math.max(maxStep,step);
    stalled=step<.009?stalled+1:0;
    longest=Math.max(longest,stalled);
    if(!nav.fits(p.x,p.s,p.heading))dry++;
    if(course.residentialSolids.some(o=>sweepHull(o,p,p)))overlap++;
    if(!first){
      const hit=p.events.find(e=>e.actor==='player' && (e.obstacle==='bank'||e.objectId==='lot-548617'));
      if(hit)first={tick,x:p.x,s:p.s,object:hit.objectId??hit.obstacle,mph:round(p.speed)};
    }
    if(tick%60===59)trace.push({seconds:(tick+1)*dt,x:round(p.x),s:round(p.s),mph:round(p.speed)});
  }
  assert.ok(first,site+' missed the contact');
  assert.ok(!p.events.some(e=>e.actor==='player' && ['item','super','recovery'].includes(e.kind)));
  return {site,countersteer,first,longestStallTicks:longest,dry,overlap,maxStepM:round(maxStep),
    awayM:round(Math.hypot(p.x-first.x,p.s-first.s)),trace};
}
const results=approaches.flatMap(site=>[false,true].map(steer=>replay(site,steer)));
console.log(JSON.stringify(results,null,2));
for(const r of results){
  assert.ok(r.longestStallTicks<=24 && r.awayM>6,r.site+' must clear under ordinary power');
  assert.equal(r.dry,0,'whole hull stays wet');
  assert.equal(r.overlap,0,'no passage through dock');
  assert.ok(r.maxStepM<.45,'no warp');
}
