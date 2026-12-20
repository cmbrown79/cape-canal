import {power} from './power-rules.js';
// Speeds are MPH, positions metres, times seconds. The racing surface uses
// the same historical hull track as the visible wake, in either lead order.
import {sampleWakeAt,wakeShoulder} from './race-wake.js';
import {raceMeters} from './loop.js';
export {wakeShoulder} from './race-wake.js';

const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const dry=r=>r.finished || r.airborne || ['air','tow','ramp','recovery'].includes(r.surface);

function opposingLegs(a,b) {
  if(a.index===b.index)return false;
  const dx=a.next.x-a.lastGate.x,ds=a.next.s-a.lastGate.s;
  return dx*(b.next.x-b.lastGate.x)+ds*(b.next.s-b.lastGate.s)<0;
}

function followerState() {
  return {draft:0,side:0,trimmed:false,armed:false,exitTime:0,cutTime:0,slingTime:0,spent:0};
}

export function createDrag(circuit=null, demo=false) {
  const player=followerState(), followers=new WeakMap();
  let rival=followerState();
  function followerFor(r) {
    if(!followers.has(r))followers.set(r,followerState());
    return followers.get(r);
  }
  const wake={zone:'clear',leader:'rival',x:0,s:0,heading:0,speed:0,trailX:0,trailS:0,
    shoulderM:0,side:0,intensity:0,normalX:1,normalS:0,offsetM:0};
  const state={rev:0,window:[.62,.82],launch:'neutral',gapM:0,wake,draft:0,slingReady:false,
    slingTime:0,get rivalSlingTime(){return rival.slingTime;},
    get releaseSide() {
      if (!player.armed || player.exitTime<=0 || wake.leader!=='rival' || wake.side!==player.side) return 0;
      const onReleaseLine = wake.zone==='shoulder' || (wake.zone==='clear' && outsideShoulder(player));
      return onReleaseLine ? player.side : 0;
    },
    rivalDraft:0,rivalAction:'race',stagedLaunch:'neutral'};
  let committed=false, pressedAt=null;
  function prepare(dt,input,remaining) {
    if(committed || !(dt>0 && Number.isFinite(dt)) || !(remaining>0)) return;
    const pressed=Number(input.throttle)>.12;
    if(!pressed) pressedAt=null;
    else if(pressedAt===null) pressedAt=remaining;
    const afterTwo=pressed && pressedAt<=2.001 && pressedAt>=1.47;
    state.stagedLaunch=!pressed?'neutral':pressedAt>2.001?'bog':afterTwo?'clean':'neutral';
    const target=pressed ? (afterTwo?.75:state.stagedLaunch==='bog'?1:.52) : 0;
    const change=Math.min(dt,remaining)*(pressed?2.5:1.65);
    state.rev+=clamp(target-state.rev,-change,change);
  }
  function currentWake(race) {
    rival=followerFor(race.rival);
    state.gapM=raceMeters(race.rival,circuit)-raceMeters(race,circuit);
    const lead=state.gapM>=0?race.rival:race, follower=lead===race?race.rival:race;
    Object.assign(wake,{leader:lead===race?'player':'rival',x:lead.x,s:lead.s,heading:lead.heading,
      speed:lead.speed,trailX:lead.x,trailS:lead.s,normalX:Math.cos(lead.heading),
      normalS:-Math.sin(lead.heading),zone:'clear',intensity:0,side:0,shoulderM:0,offsetM:0});
    const gap=Math.abs(state.gapM);
    if(gap<2.4 || gap>74 || dry(follower) || dry(lead) || lead.speed<20) return;
    if(circuit && (lead.loop.returning || follower.loop.returning || opposingLegs(lead.loop,follower.loop) ||
        Math.cos(lead.heading-follower.heading)<=0))return;
    const hit=sampleWakeAt(lead,follower.x,follower.s);
    if(!hit || hit.age>3.45 || hit.speed<18) return;
    if(circuit && Math.cos(follower.heading-hit.heading)<=0)return;
    const nx=Math.cos(hit.heading),ns=-Math.sin(hit.heading);
    const dx=follower.x-hit.x,ds=follower.s-hit.s;
    if(Math.abs(-dx*ns+ds*nx)>2.1) return; // off the end of a wet segment
    const offset=dx*nx+ds*ns, dist=Math.abs(offset);
    const width=wakeShoulder(gap), band=.92+.38*gap/74;
    const inner=width-band,outer=width+band;
    const zone=dist<inner?'rough':dist<=outer?'shoulder':'clear';
    const strength=(lead.wakeScale??1)*clamp((hit.speed-18)/38,0,1)*clamp((75-gap)/17,0,1);
    Object.assign(wake,{trailX:hit.x,trailS:hit.s,normalX:nx,normalS:ns,offsetM:offset,
      shoulderM:width,side:Math.sign(offset),zone,intensity:zone==='rough'?
        strength*(1-.35*dist/inner):zone==='shoulder'?strength*(1-.36*Math.abs(dist-width)/band):0});
  }
  function begin(race,event) {
    // Recovery can bypass a rider's drive function for several ticks. A tow
    // or takeoff breaks contact with the crest immediately.
    if(dry(race) && (player.draft || player.slingTime || player.armed)) {
      Object.assign(player,followerState());
      state.draft=state.slingTime=0;state.slingReady=false;
    }
    if(dry(race.rival) && (rival.draft || rival.slingTime || rival.armed)) {
      Object.assign(rival,followerState());state.rivalDraft=0;
    }
    if((!circuit || demo) && !committed) {
      committed=true;
      state.launch=state.stagedLaunch || 'neutral';
      event('drag-launch',race,{result:state.launch,rev:state.rev},
        state.launch==='clean'?'Clean launch':state.launch==='bog'?'Bogged launch':'');
    }
  }
  function outsideShoulder(follower) {
    return wake.shoulderM>0 && wake.side===follower.side && Math.abs(wake.offsetM)>wake.shoulderM;
  }
  function response(race,rider,input,dt,event) {
    const human=rider===race, f=human?player:followerFor(rider);
    f.slingTime=Math.max(0,f.slingTime-dt); f.spent=Math.max(0,f.spent-dt);
    const follows=human?wake.leader==='rival':rider===race.rival && wake.leader==='player';
    const zone=follows?wake.zone:'clear',wet=!dry(rider);
    const powered=input.throttle && !input.brake && wet;
    f.cutTime=Math.max(0,f.cutTime-dt);
    // Hold one shoulder for a full second. The short release window begins
    // when the ski actually leaves its outer edge, steering away from the wash.
    if(powered && zone==='shoulder' && wake.intensity>.27 && !f.spent) {
      if(f.side!==wake.side) {f.draft=0;f.armed=false;f.cutTime=0;}
      if(!f.draft)f.trimmed=false;
      if(Math.abs(input.steer)>.13)f.trimmed=true;
      f.side=wake.side;
      f.draft=Math.min(1,f.draft+dt*(.74+.34*wake.intensity));
      f.armed ||= f.draft>=1;
      if(f.armed && input.steer*f.side>.13)f.cutTime=.18;
      f.exitTime=.30;
    } else {
      // The bow can already be unwinding as momentum crosses the outer crest.
      // Remember the deliberate outward tap for that short physical slide.
      const slidingOut=Math.sin((rider.velocityHeading??rider.heading)-wake.heading)*f.side>.03;
      const outward=follows && outsideShoulder(f) && (input.steer*f.side>.13 || (f.cutTime>0 && slidingOut));
      if(powered && zone==='clear' && f.armed && f.exitTime>0 && outward) {
        f.slingTime=power.sling;f.spent=2.55;f.armed=false;f.draft=0;
        event('slingshot',rider,{side:f.side,duration:f.slingTime},human?'Slingshot':'');
      }
      f.exitTime=Math.max(0,f.exitTime-dt);
      if(!follows || zone==='rough' || !powered || !f.exitTime) f.armed=false;
      f.draft=Math.max(0,f.draft-dt*(zone==='rough'?2.4:1.5));
    }
    if(human) {state.draft=f.draft;state.slingReady=f.armed;state.slingTime=f.slingTime;}
    else if(rider===race.rival)state.rivalDraft=f.draft;
    const rough=zone==='rough'?wake.intensity:0;
    const shoulder=zone==='shoulder'?wake.intensity:0;
    // Pump aeration along the churn costs thrust. The shoulder lets the ski
    // plane, and a timed release restores thrust through the exit manoeuvre.
    // The caller applies its existing motor, item and rental speed ceilings.
    const launch=human && race.time<(state.launch==='bog'?1.005:1.40)?state.launch:'neutral';
    const treePlume=launch==='clean'?1.45:launch==='bog'?(demo?1.9:.16):.54;
    rider.launchPlume=(!circuit || demo) && powered && race.time<1.15 ? treePlume*(1-race.time/1.15)**.6 : 0;
    const thrust=(launch==='bog'?.28:launch==='clean'?1.61:1)*(1-.42*rough);
    // Steering onto the crest and holding it builds planing speed even at
    // cruise. A ski swept by the wake on untouched bars gets thrust only.
    // Exiting outward releases the stronger, timed slingshot.
    const carry=powered && f.trimmed ? .12*shoulder*f.draft : 0;
    const slingPower = Math.max(carry,.22 * clamp(f.slingTime / .5, 0, 1));
    return {thrust, efficiency:1-.175*rough, slingPower, extra:shoulder*8+(f.slingTime>0?28:0)};
  }
  function rivalPlan(race,banks,deck,r=race.rival) {
    const rival=followerFor(r),progress=r.s-race.startS;
    // Mistakes are attached to stretches of water. Both riders encounter
    // precisely the same open line regardless of when the player starts.
    const cell=Math.floor((progress+87)/213),phase=(progress+87)%213;
    const show=cell%2===0,action=!deck && phase>=152 && phase<(show?197:185)?
      (show?'showboat':'wide'):'race';
    const width=banks.width, drift=Math.sin(progress*.019)*.53;
    let lane=banks.center+.58+drift+(r.lineOffset??0),efficiency=1;
    if(action!=='race') {
      const t=(phase-152)/(show?45:33);
      lane+=Math.sin(Math.PI*t)*Math.min(width*.19,show?4.4:6.1)*(show?1:-1);
      efficiency=show?.70:.79;
    } else if(wake.leader==='player' && wake.shoulderM>0) {
      const side=rival.side || (r.x<wake.trailX?-1:1);
      lane=wake.trailX+side*(wake.shoulderM+(rival.armed?2.9:.03))*wake.normalX;
    }
    // Sight the moving gator and fixed obstructions. Hold the outside line
    // until the stern clears. Showboating leaves less time to change lanes.
    if(!deck) {
      const hazard=race.objects.find(o=>o.active && (o.kind==='gator'||o.kind==='obstacle') &&
        o.s-r.s>=-o.length/2-2 && o.s-r.s<(action==='showboat'?15:27) &&
        Math.abs(lane-o.x)<o.width/2+1.9);
      if(hazard) {
        const away=Math.sign(banks.center-hazard.x)||1;
        lane=hazard.x+away*(hazard.width/2+2.5);
      }
    }
    return {action,lane:clamp(lane,banks.left+.85,banks.right-.85),efficiency};
  }
  return {state,prepare,begin,response,rivalPlan,currentWake};
}
