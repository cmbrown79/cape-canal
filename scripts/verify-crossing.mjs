// Reproduce the owner's off-ramp path at 120 Hz and audit every submerged
// wall contact for both skis. The archived seven-metre deck is a regression
// fixture for alternate or older course data still consumed by createRace.
import assert from 'node:assert/strict';
import course from '../data/eureka.json' with {type:'json'};
import {createRace, FIXED_STEP as h} from '../app/race.js';
import {crossingStructure} from '../app/crossing-collision.js';

const road=crossingStructure(course), gate=course.raceDressing.objects.find(o=>o.required);
const oldDeck={...gate,s:course.crossing.gapS[0]-11,length:11,height:1.85,width:7.2,required:false,guide:null};
function test(name,offset,braking,legacy=false) {
  const layout=legacy?{...course,raceDressing:{objects:course.raceDressing.objects.map(o=>o.required?oldDeck:o)}}:course;
  const race=createRace(layout,'cafecito'), p=race.state;
  // Seed a reproducible approach on water. Ordinary step drives all later travel.
  p.s=535;p.x=offset;p.speed=78; p.rival.s=529;p.rival.x=11;p.rival.speed=75;
  const previous=[p.s,p.rival.s], maxStep=[0,0]; let minimum=Infinity,hit,recovered,passed;
  for(let i=0;i<120*24;i++) {
    let throttle=true,brake=false,steer=0;
    if(braking && p.s>576 && p.s<617 && !recovered){brake=p.speed>22; throttle=!brake;}
    if(recovered)steer=Math.max(-.75,Math.min(.75,(gate.x-p.x)*.15-p.heading*.8));
    race.step(h,{throttle,brake,steer});
    for(const [j,r] of [p,p.rival].entries()) {
      maxStep[j]=Math.max(maxStep[j],r.s-previous[j]);
      assert.ok(Math.abs(r.s-previous[j])<.66,name+' unphysical station discontinuity '+(r.s-previous[j]));
      previous[j]=r.s;
      const top=road.hullTop(r);
      if(Number.isFinite(top)) {
        minimum=Math.min(minimum,r.y-top);
        assert.ok(r.y>=top+.1299,name+' struck solid at '+r.s+' / '+r.x+' / '+(r.y-top));
      }
    }
    hit ||= p.events.find(e=>e.actor==='player'&&e.obstacle==='crossing'&&e.kind==='head-on');
    recovered ||= p.events.find(e=>e.actor==='player'&&e.obstacle==='crossing'&&e.kind==='recovery');
    if(p.s>650 && p.rival.s>650){passed=true;break;}
  }
  if(legacy || braking) {
    assert.ok(hit && recovered && recovered.s<gate.s,name+' needs recovery on approach');
  } else assert.ok(!hit,name+' normal crossing should clear');
  assert.ok(passed,name+' should progress on retry');
  return {name,hitS:hit?.s,recoveredS:recovered?.s,minClearance:minimum,maxStep};
}
const cases=[...[-16,-12,-8,-4,0,4,8,12,16].map(x=>test('wide '+x,x,false)),
  test('short under power',0,true),test('legacy west miss',-14,false,true),test('legacy east miss',14,false,true)];
console.log(JSON.stringify(cases,null,2));
