// Shared by the fixed-step simulation and the mounted signature animator.
const contactSeconds = {
  mick:.32, chains:.36, snowbird:.30, gasparilla:.32, cafecito:.38,
  couple:.32, influencer:.34, ipadkid:.31, pickleball:.30, realtor:.36,
  charter:.35, euro:.34, springbreaker:.32
};
export function signatureContactAge(model,kind='bash') {
  return kind==='kick' ? (model==='cafecito'?.19:.30) : (contactSeconds[model] ?? contactSeconds.euro);
}

// All mounted rigs meet at phase 0.5. Leave the limb extended for two
// frames at 30 Hz without stopping water, the chase camera or the race.
const extension=.08, recovery=.44;
export function strikeDuration(model,kind) {
  return signatureContactAge(model,kind)+extension+recovery;
}
export function strikePhase(age,model,kind) {
  const contact=signatureContactAge(model,kind);
  if(age<=contact)return Math.max(0,.5*age/contact);
  return .5+.5*Math.min(1,Math.max(0,(age-contact-extension)/recovery));
}

export function strikeRange(attacker,target) {
  const dx=target.x-attacker.x, ds=target.s-attacker.s;
  const sn=Math.sin(attacker.heading), cs=Math.cos(attacker.heading);
  const across=dx*cs-ds*sn;
  return {side:Math.sign(across)||1, across:Math.abs(across),
    close:!attacker.finished && !target.finished && !attacker.airborne && !target.airborne &&
      Math.hypot(dx,ds)<=3.2 && Math.abs(dx*sn+ds*cs)<2 && Math.abs(target.y-attacker.y)<1.25};
}

export function resetCombat(rider) {
  Object.assign(rider,{strikeImmuneUntil:0,wobbleUntil:0,wobbleDuration:0,wobbleSide:0,shoulderBoostUntil:0});
}

export function takeCombatHit(actor,victim,side,time,stink,arcade=false) {
  const duration=arcade?.48:stink?1.5:1;
  const actorEntryMPH=actor.speed, targetEntryMPH=victim.speed;
  if(!stink)actor.speed*=.92;
  victim.speed*=arcade?.77:.35;
  victim.wobbleUntil=time+duration;
  victim.wobbleDuration=duration;
  victim.wobbleSide=side;
  victim.strikeImmuneUntil=time+1.5;
  return {actorEntryMPH,actorExitMPH:actor.speed,targetEntryMPH,targetExitMPH:victim.speed,
    wobbleSeconds:duration,immunitySeconds:1.5};
}

// A damped alternating yaw deflects both bow and travel while leaving the motor live.
export function combatYaw(rider,time) {
  const remaining=rider.wobbleUntil-time;
  if(remaining<=0)return 0;
  const phase=1-remaining/rider.wobbleDuration;
  return rider.wobbleSide*.66*(1-phase)**1.4*Math.sin(phase*3.5*Math.PI);
}

export function shoulderContact(player,rival,normal,time) {
  if(Math.min(player.speed,rival.speed)<30 || Math.cos(player.heading-rival.heading)<.84)return false;
  if([player,rival].some(r=>r.finished||r.airborne||r.surface==='ramp'||r.wobbleUntil>time))return false;
  const dx=rival.x-player.x,ds=rival.s-player.s;
  return [player,rival].every(r=>{
    const sn=Math.sin(r.heading),cs=Math.cos(r.heading);
    return Math.abs(normal.nx*cs-normal.ns*sn)>.85 && Math.abs(dx*sn+ds*cs)<1.35;
  });
}
