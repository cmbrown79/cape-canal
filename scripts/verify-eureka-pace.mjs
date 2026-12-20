// Matched motor trials. Same line, driver and 120 Hz clock on both builds.
// Retire the opponents in these controls so a random fight can't mask the pace change.
import {isolateRace} from './race-fixture.mjs';
import assert from 'node:assert/strict';
import raw from '../data/rides/eureka-demo.json' with {type:'json'};
import {createRace,FIXED_STEP as dt} from '../app/race.js';
import {createAtlasNavigation} from '../app/atlas-navigation.js';
import {angleDifference} from '../app/loop.js';

const nav=createAtlasNavigation(raw),street=nav.connectors.find(c=>c.id==='eureka-street');
const round=n=>+n.toFixed(3);
function run(fireM=Infinity,cargo="cafecito"){
  const race=createRace(raw,'cafecito'),p=race.state;
  race.prepareLaunch(3,{throttle:false},3);race.idle(3);
  isolateRace(race,0);
  let fired=false,launch,landing,apex=0,flatPeak=0;
  const trace=[],splits=[];
  for(let tick=0;tick<120*300&&!p.finished;tick++){
    const m=p.atlasCursor.routeM,aim=nav.sample(m+15);
    const steer=Math.max(-1,Math.min(1,2.6*angleDifference(Math.atan2(aim.x-p.x,aim.s-p.s),p.heading)));
    const brake=Math.abs(angleDifference(nav.sample(m+27).heading,p.heading))>.57&&p.speed>45;
    const item=!fired&&m>=fireM;
    if(item){p.held=cargo;fired=true;} // same stocked slot, same station
    race.step(dt,{throttle:!brake,brake,steer,item});
    if(m>340&&m<445)flatPeak=Math.max(flatPeak,p.speed);
    if(m>=200*(splits.length+1))splits.push(round(p.time));
    const along=nav.local(street,p.x,p.s).along;
    if(!launch&&p.airborne&&p.atlasCursor.flightId===street.id&&along>=0)launch={time:p.time,mph:p.speed};
    if(launch&&!landing) {
      apex=Math.max(apex,p.y);
      if(!p.airborne)landing={time:p.time,along};
    }
    if(along>=-36 && along<112 && tick%3===0)
      trace.push([p.time,along,p.y,p.speed,p.pitch,p.cafeHeat,p.x,p.s,p.heading].map(round));
  }
  assert.ok(launch&&landing&&p.finished);
  assert.deepEqual(p.atlasCursor.clearedConnectors,nav.connectors.map(c=>c.id));
  assert.equal(p.events.filter(e=>e.kind==='item'&&e.actor==='player').length,Number(fired));
  return {finish:round(p.finishTime),splits,flatPeak:round(flatPeak),launch:round(launch.time),
    mph:round(launch.mph),air:round(landing.time-launch.time),apex:round(apex),distance:round(landing.along),trace};
}
const clean=run(),burst=run(street.entryM-19),flat=run(350);
const double=run(street.entryM-19,'doble'),late=run(street.entryM+1,'doble');
for(const sample of [flat,double,late])delete sample.trace;
console.log(JSON.stringify({rider:'cafecito',length:raw.atlas.distanceM,clean,burst,flat,double,late},null,2));
assert.ok(clean.flatPeak>69&&clean.flatPeak<74,'modest base pace');
assert.ok(flat.flatPeak>clean.flatPeak*1.2,'flat coffee surge');
assert.ok(clean.distance>street.span+8 && clean.apex>5,'powered clean jump');
for(const sample of [burst,double,late])assert.ok(sample.distance<clean.distance*1.15,'bounded burst carry');
