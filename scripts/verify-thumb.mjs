import assert from 'node:assert/strict';
import {posture,tiltValues,createBindings,createRaceInput,padValues} from '../app/ride-controls.js';
const zero={roll:0,pitch:30};
for(const sign of [1,-1]){
  assert.equal(tiltValues({...zero,roll:sign*2},zero).steer===0,true);
  const v=tiltValues({roll:15*sign,pitch:30-15*sign},zero);
  assert.equal(v.steer,sign);
  assert.equal(v.throttle,Number(sign>0));
  assert.equal(v.brake,Number(sign<0));
}
// The phone can be nearly upright. Lean and pitch must remain independent.
for(const beta of [0,45,75,85]){
  const neutral=posture(beta,4,0);
  for(const side of [-1,1]){
    const lean=delta=>tiltValues(posture(beta,4+delta*side,0),neutral);
    assert(lean(2).steer===0);
    assert.equal(lean(8.5).steer,.5*side);
    assert.equal(lean(15).steer,side);
    assert.equal(lean(15).throttle,0);
    assert.equal(lean(15).brake,0);
    const pitch=tiltValues(posture(beta-15*side,4,0),neutral);
    assert(pitch.steer===0);
    assert.equal(pitch.throttle,Number(side>0));
    assert.equal(pitch.brake,Number(side<0));
  }
}
const b=createBindings(),input=createRaceInput(b);
for(const [button,a] of [[7,'throttle'],[6,'brake'],[2,'bash'],[1,'kick'],[3,'jump'],[0,'item'],[11,'super'],[4,'carve'],[5,'carve'],[14,'left'],[15,'right']])
  assert.equal(input.action('PAD','B'+button),a);
const axis=x=>padValues({axes:[x],buttons:[]})['A0+']||0;
assert.equal(axis(.18),0);
assert.ok(axis(.5)>.12 && axis(.5)<.26);
assert.equal(axis(1),1);
console.log('Tilt, steering and controller map passed');
