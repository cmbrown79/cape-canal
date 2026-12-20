import {nearbyObjects} from './race-nearby.js';
import {courseLines} from './course-lines.js';
import {crossStream,attackLines} from './boost-lines.js';
import {fieldClock,fieldIds,closestRacer,fieldPace,standardClass} from './race-field.js';
import {cruiseScale,ratedMPH} from './race-pace.js';
import {power as powerRules,cupSeconds,barGain} from './power-rules.js';
import {boardingDeckY} from './canal-levels.js';
import {loadHop,composeHop,hopTime,showboat} from './eureka-hop.js';
import {stepEurekaTrim,advanceDemoWildlife,decorateEurekaDemo,demoOpponent,demoRivalInput,newDemoDuel,updateDemoDuel} from './eureka-encounters.js';
import {createAtlasNavigation,shortStackWater} from './atlas-navigation.js';
import {indexGatePins} from './atlas-marks.js';
import {oldWaterPresence,oldWaterRules,makeTide,tideContact,tideWidth} from './old-water-race.js';
import {launchBall,stepBall} from './race-specials.js';
import book from '../data/book.json' with {type:'json'};
import {signatureContactAge,strikeRange,resetCombat,takeCombatHit,combatYaw,shoulderContact} from './race-combat.js';
import {expandPickupLines,resetPickups,stepPickups,spillDoubloons,purseFactor} from './race-pickups.js';
import {commercialGrade,permanentWaterSolids,settleWaterStructureContact} from './wet-structures.js';
import {sweepHull} from './solid-contact.js';
import {markedSprintFinish, circuitFinishRibbon, circuitFinishLane, canCrossFinishRibbon, planFinishCoast, coastWinner, yieldWinner} from './finish-coast.js';
import {mountGator,advanceGator} from './gator-motion.js';
import {crossingStructure} from './crossing-collision.js';
import {guidedHullX} from './ramp-guide-contact.js';
import {wedgeHeight, wedgeSlope, glidePanels, crossedPanel, glidePower, newRampControls,
  sampleRampControls, armedAtLip, startAerial, advanceAerial, scoreLanding, passGlide, advanceRampTimers} from './ramp-ride.js';
import {waveHeight} from './waves.js';
import {otherHullWakeHeight,recordRaceWakes,resetRaceWakes,sampleWakeAt,wakeShoulder} from './race-wake.js';
import {newLap, checkGate, circuitPilot, turnHull, returnBow, angleDifference} from './loop.js';
import {newSteering, updateSteering, pedal, hopHeight, hopHeightM, hopDuration, hopSnap} from './steering.js';
import {createDrag} from './drag.js';
import {roster, resolveRider, festivalGuest} from './roster.js';

// Stations and world X/Y use metres. A positive heading steers toward +X from -Z.
// step() and idle() take seconds. Waves also run on the grid before the race clock starts.
export const FIXED_STEP = 1 / 120;
const H = FIXED_STEP;
const MPH = 0.44704;
const HALF_HULL = 0.72;
const SKI_LENGTH = 3.2;
const GRAVITY = 12;
const SHORT_LANDING_SETTLE = 1.8;
const EUREKA_GLIDE_POWER = .34;
const EUREKA_GLIDE_THRUST = 48; // MPH per second during the panel window
const ACTIONS = ['bash', 'kick', 'item', 'super', 'carve', 'jump'];

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const mix = (a, b, t) => a + (b - a) * t;
const follow = (value, target, rate) => mix(value, target, 1 - Math.exp(-rate * H));
const approach = (value, target, amount) => value + clamp(target - value, -amount, amount);
const wet = r => Number.isFinite(r.left) && Number.isFinite(r.right);

function interpolate(rows, s) {
  let l = 0, r = rows.length - 1;
  while (r - l > 1) {
    const m = (l + r) >> 1;
    if (rows[m].s <= s) l = m;
    else r = m;
  }
  const a = rows[l], b = rows[r];
  const t = clamp((s - a.s) / (b.s - a.s || 1), 0, 1);
  if ((t < 1 && !wet(a)) || (t > 0 && !wet(b))) return null;
  const left = mix(a.left, b.left, t), right = mix(a.right, b.right, t);
  return { left, right, center: (left + right) / 2, width: right - left };
}

// Water footprint from the GIS sections. A dry station has no banks or water width.
export function raceChannelAt(course, s) {
  const gap = course.crossing?.gapS;
  if (s < 0 || s > course.length || (gap && s > gap[0] && s < gap[1])) return null;
  return interpolate(course.sections, s);
}

export function courseTimingStation(course) {
  return markedSprintFinish(course)?.s ?? course.length;
}

export function raceProgress(course, s, startS = 0, finishS = courseTimingStation(course)) {
  return clamp((s - startS) / (finishS - startS), 0, 1);
}

// Instantiate mutable race state from the course's fixed placements on each reset.
export function createRaceObjects(course) {
  const all=course.raceDressing?.objects ?? [];
  const placements=oldWaterRules(course)?all.filter(o=>['post','obstacle','ramp','glide'].includes(o.kind)):all;
  if (course.atlas) return placements.map(o=>({...o,...(o.group && {baseKind:o.baseKind??o.kind}),active:true}));
  return expandPickupLines(placements,s=>raceChannelAt(course,s)).concat(glidePanels(course,raceChannelAt)).map(placement => {
    const obj = { ...placement, active: true };
    if (obj.kind === 'ramp') {
      obj.lipS = obj.s + obj.length;
      obj.laneOffset = obj.x - raceChannelAt(course, obj.s).center;
    }
    if (obj.kind === 'gator') mountGator(course,obj,(raceChannelAt(course,obj.s)?.center??obj.x)-2.5);
    return obj;
  }).sort((a, b) => a.s - b.s);
}

function hullWave(x, s, t, fresh) {
  if (fresh) return waveHeight(x, -s, t);
  return 0.22 * Math.sin(5.2 * t - 0.045 * s + 0.13 * x)
    + 0.045 * Math.sin(6.9 * t + 0.083 * s - 0.20 * x);
}

function waterSupport(depth, stiffness, entryVelocity, damping) {
  return depth > 0 ? Math.max(0, stiffness * depth + damping * entryVelocity) : 0;
}

function contains(o, s, x) {
  return Math.abs(s - o.s) <= o.length / 2 && Math.abs(o.x - x) <= o.width / 2 + HALF_HULL;
}

function crosses(s, next, line) {
  return s <= line && next >= line && next > s;
}

function raceChoice(id, variant) {
  const choice = resolveRider(id, variant);
  if (choice.person.id === id && choice.person.role === 'racer') return choice;
  for (const slot of roster) {
    const model = slot.variants?.find(v => v.modelId === id);
    if (model && slot.role === 'racer') return resolveRider(slot.id, model.id);
  }
  return resolveRider('mick');
}

// Tool length limits lateral reach. The one-ski-length envelope still applies
// to every swing, including the extended stick and cast rod.
function strikeMotion(id, kind='bash') {
  if(kind==='kick')return {reach:SKI_LENGTH,recovery:id==='cafecito'?.60:.75,push:id==='cafecito'?6.5:5.5};
  const motion = { reach: 2.8, recovery: 0.47, push: 4 };
  switch (id) {
    case 'charter': case 'influencer': case 'euro':
      return { ...motion, reach: SKI_LENGTH, recovery: 0.58 };
    case 'chains': case 'realtor':
      return { ...motion, reach: 3.05, recovery: 0.70, push: 6 };
    case 'snowbird': case 'pickleball':
      return { ...motion, reach: 2.55, recovery: 0.32 };
    case 'cafecito': case 'ipadkid': case 'springbreaker':
      return { ...motion, reach: 2.35, push: id === 'cafecito' ? 5 : 3 };
    case 'couple':
      return { ...motion, reach: SKI_LENGTH, push: 2.8 };
    default: return motion;
  }
}

// Each race owns its clock, objects and input latches. reset() keeps the state
// reference and starts a fresh event history. Consumers can track events by index.
// Hull Y includes wave motion. Pitch is positive nose-up, angles are radians.
export function createRace(course, riderId = 'mick', {start, variant: requestedVariant, rivalOnCamera, festivalRival, fieldClass=standardClass,bandStrength} = {}) {
  if (!course?.sections?.length || !(course.length > 0)) throw new TypeError('Race needs surveyed course sections and a positive length');
  if(course.id==='eureka-demo')course=decorateEurekaDemo(course);
  const { person, variant, modelId, strike:playerStrike } = raceChoice(riderId, requestedVariant);
  const id = person.id;
  const swing = strikeMotion(id);
  const kick = strikeMotion(id,'kick');
  const demo=course.id==='eureka-demo';
  const rules=oldWaterRules(course);
  const kingsId='king-carlos';
  const king=id===kingsId, coach=id==='coach-beard';
  const guest=id!=='euro' && course.mode==='drag' && course.source?.objectId===2113 && !rules && festivalGuest(festivalRival);
  // The ordinary Eureka sprint has one optional glide strip on the port landing line.
  const eurekaGlide=course.mode==='drag' && course.source?.objectId===2113 && !guest && !rules && !start;
  const rivalId = rules&&!king?kingsId:guest?'euro':demo?demoOpponent(id):id === 'gasparilla' ? 'mick' : 'gasparilla';
  const ids=fieldIds(id,rivalId);
  const rivalPerson = raceChoice(rivalId).person;
  const nav = course.atlas && createAtlasNavigation(course);
  const gateContact=nav && !rules && indexGatePins(course);
  const finishMark = markedSprintFinish(course);
  const finishS = finishMark?.s ?? course.length;
  const finishRibbon = circuitFinishRibbon(course);
  const finishWater = nav || ((finishMark || finishRibbon) && shortStackWater(course));
  let clearRibbonLane;
  const harbourBanks=nav && course.id==='harbour' && rivalId==='gasparilla' && !king && !rules ? new Map() : null;
  const tide=rules && nav ? makeTide(course,nav,rules) : null;
  const fresh = course.waterType === 'FRESH';
  const baseCap = ratedMPH(null,fresh);
  const governor = id === 'springbreaker' ? baseCap * 0.90 : Infinity;
  const topSpeed = ratedMPH(id,fresh);
  const cafeDuration = cupSeconds(id);
  let burnDuration = cafeDuration, burnStrength = 1;
  const pushResponse = id === 'couple' ? 0.30 : 1;
  const gap = course.crossing?.gapS;
  const crossing = crossingStructure(course);
  // The rendered commercial pool decks share these world X/Z rectangles.
  const pools = (course.commercial?.layout?.pools ?? []).map(([x,z,width,length],i) =>
    ({id:course.id+'-pool-'+(i+1), x, s:-z, width, length, waterY:commercialGrade+.245}));
  // End-cap vertices pinch to one point at each side of the road. Use the
  // adjacent full-width reaches for steering in flight. These rows never define water.
  const rideRows = course.sections.filter(row => wet(row) && row.right - row.left > 2 * HALF_HULL);
  if (!rideRows.length) throw new TypeError('Course has no rideable sections');
  const banks = s => interpolate(rideRows, s);
  const north = start === 'crossing' && course.approaches?.find(a => a.side === 'north');
  // Leave water under the stern and the chase camera beyond the surveyed road cap.
  const circuit = course.mode === 'loop' ? course.circuit : null;
  const startS = circuit ? circuit.start.s : north ? north.wetRangeS[0] + 8 : 0;
  function tangent(s) {
    const lo = Math.max(0, s - 14), hi = Math.min(course.length, s + 14);
    return Math.atan2(banks(hi).center - banks(lo).center, hi - lo);
  }

  function freshAt(rider) {
    return nav ? rider.atlasCursor.waterType==='FRESH' : fresh;
  }
  function atlasTopSpeed(rider) {
    return ratedMPH(rider.id,freshAt(rider));
  }
  // A jet can carry a small surplus off the lip. Cap it before computing
  // lift and throughout flight, including a burst spent just after takeoff.
  // Leave item clocks alone so any remaining thrust returns on the water.
  function capFlight(rider) {
    const cruise=ratedMPH(rider.id,freshAt(rider))*purseFactor(rider);
    rider.speed=Math.min(rider.speed,cruise*1.06);
  }
  const state = {};
  let drag,slipstream;
  let westernPickups,demoWildlife;
  let ticks, waveTicks, started, remainder, heldActions, edges, helm, pendingCarveDirection;
  const strikeSides={bash:0,kick:0};
  let player, rivalHull, solids, ramps, requiredRamp, panels, rampLines, gators, impacts, strikeReady, bankSide, boosts;
  let previousCarve, messageUntil, cloudSerial, cafeEndTick, nextFlavor, flavorCount;
  const boostMarks=courseLines(course,nav);
  let racers, opponents, starts, updateBand, localSolids, localMarks, zones, hazards, indexedObjects;
  const hulls=new Map();
  function focusOpponent(){
    // Royal visual effects use the King as their caster throughout.
    state.rival=rules && !king?state.rivals[0]:closestRacer(state.rivals,state) ??
      state.rivals.reduce((a,b)=>a.finishTime<=b.finishTime?a:b);
    rivalHull=hulls.get(state.rival);
  }
  function wildlife(){
    let front=state.atlasCursor.routeM,back=front;
    for(const r of state.rivals){
      front=Math.max(front,r.atlasCursor.routeM);
      back=Math.min(back,r.atlasCursor.routeM);
    }
    advanceDemoWildlife(demoWildlife,front,back);
  }
  function newHull() {
    return { streams:new Map(), hp: 3, vy: 0, pitchRate: 0, bowWater: null, sternWater: null,
      rampControls: newRampControls(), lastSolid: null, deck: null, launch: null, crossingPath: [], tow: null, airtime: 0, launchPitch: 0,
      invincible: 0, recover: 0, panelMomentum:false, push: 0, pushS:0, pendingStrike: null, combatYaw: 0 };
  }
  function reset() {
    drag=course.mode==='drag'?createDrag():null;
    slipstream=drag ?? (circuit ? createDrag(circuit,demo) : null);
    const grid = banks(startS);
    const rivalS = Math.min(startS + 1.1, course.length);
    Object.assign(state, { id, variant, modelId, fieldClass, turnRateMultiplier: person.turnRateMultiplier,
      cleanDuel:!!rules,tide,rootRescue:null,waterPulse:null,balls:[],wakeScale:king ? .10 : 1,whistleAt:-100,
      startS, finishS, s: startS, x: grid.center, y: 0, speed: 0, reverseSpeed:0, topSpeed,
      heading: tangent(startS), lean: 0, pitch: 0, airborne: false, charge: 0, superTime: 0,
      carveTier: 0, boostTime: 0, held: null, rings: 3, score: 0, time: 0, waveTime: 0,
      cafeHeat: 0, cafeTime: 0, filmedWipeouts: 0, shortcutHint: null, tauntTime: 0,
      inReach: false, actionReady: { strike: false, kick: false, item: false, super: false },
      finished: false, finishTime: null, finishPose: undefined, place: null, progress: 0, width: grid.width, surface: 'water',
      boostMarks, objects: createRaceObjects(course), events: [], message: '', extraction: null,
      rival: { id: rivalId, ...(guest && {variant:guest.id,modelId:guest.modelId}), wakeScale:rules ? .10 : 1,rootRescue:null, turnRateMultiplier: rivalPerson.turnRateMultiplier,
        s: rivalS, x: banks(rivalS).center + Math.min(2.2, grid.width / 4),
        y: 0, speed: 0, heading: tangent(startS), lean: 0, pitch: 0, airborne: false, rings: 3, finished: false, finishTime: null } });
    state.rivals=ids.map((key,slot)=>{
      const r=slot?{...state.rival,id:key,turnRateMultiplier:raceChoice(key).person.turnRateMultiplier}:state.rival;
      if(slot && guest){delete r.variant;delete r.modelId;}
      r.paceFactor=fieldPace(fieldClass,key);
      r.lineOffset=[0,-2.35,4.7][slot];
      if(demo)r.attacks=attackLines(boostMarks,slot);
      if(slot)r.x=banks(rivalS).center+(slot===1?-2.2:4.4);
      return r;
    });
    racers=[state,...state.rivals];
    if (circuit) {
      state.x = circuit.start.x;
      state.rivals.forEach((r,i)=>r.x=state.x+[2.15,-2.15,4.3][i]);
      for (const rider of racers) {
        rider.heading = circuit.start.heading;
        rider.loop = newLap(circuit);
        rider.loop.distance = Math.hypot(rider.x-rider.loop.next.x,rider.s-rider.loop.next.s);
      }
    }
    if(nav) {
      nav.setDressing(state.objects);
      for(const [i,r] of racers.entries()){
        nav.init(r,i!==0,racers.slice(0,i));
        r.topSpeed=atlasTopSpeed(r);
      }
      state.startS=state.s;
      state.width=nav.spanAt(state.x,state.s,state.heading);
    }
    state.y = hullWave(state.x, state.s, 0, freshAt(state));
    for(const r of state.rivals)r.y=hullWave(r.x,r.s,0,freshAt(r));
    updateBand=fieldClock(racers,circuit,bandStrength);
    started = false;
    ticks = waveTicks = remainder = 0;
    helm = newSteering(state.heading, H);
    Object.assign(state, {steeringLock:0, hullLean:0, velocityHeading:state.heading, carveSide:0,
      carveCharge:0, carveHopHeight:0, hopPitch:0, carveBoostTime:0});
    strikeReady = messageUntil = cloudSerial = bankSide = cafeEndTick = flavorCount = 0;
    nextFlavor = 3;
    for(const r of racers)resetCombat(r);
    boosts = new Map();
    previousCarve = false;
    heldActions = new Set();
    edges = new Set();
    pendingCarveDirection=0;
    player = newHull();
    hulls.clear();
    hulls.set(state,player);
    opponents=state.rivals.map(r=>{
      const hull={...newHull(),aiStrikeReady:5,nextAiStrike:'bash',alongsideSince:null};
      hulls.set(r,hull);
      return {r,hull,from:{}};
    });
    starts=opponents.map(o=>o.from);
    rivalHull=opponents[0].hull;
    solids = [...state.objects.filter(o=>['post','obstacle','gator'].includes(o.kind)), ...(course.residentialSolids||[]), ...(nav?[]:permanentWaterSolids(course)), ...(circuit ? course.circuitSolids??[] : [])];
    for(const rider of racers)Object.assign(rider,{trick:null,wobbleTime:0,glideTime:0,glassGlide:false,streamTime:0,streamCount:0,streamChain:0,streamPower:0});
    panels = state.objects.filter(o => o.kind === 'glide');
    westernPickups = rivalId==='gasparilla' && ['north-spreader','shamrock-chain'].includes(course.id)
      ? state.objects.filter(o=>['cafecito','citrus','stink'].includes(o.kind)) : null;
    ramps = nav ? [] : state.objects.filter(o => o.kind === 'ramp');
    requiredRamp = ramps.find(o=>o.required);
    for(const ramp of ramps) solids.push({id:ramp.id,kind:'ramp',ramp,x:ramp.x,s:ramp.s+ramp.length/2,
      width:ramp.width,length:ramp.length,topY:ramp.height});
    rampLines = (id === 'charter' || coach) ? ramps.map(navigableLine).filter(Boolean) : [];
    // Include a whole hull, wildlife travel and a full fixed step at
    // overspeed. Fall back to all solids for a long recovery sweep.
    localSolids=demo?nearbyObjects(solids,8):()=>solids;
    localMarks=nearbyObjects(boostMarks,5);
    indexedObjects=0;zones=[];hazards=[];
    indexObjects();
    clearRibbonLane = finishRibbon && circuitFinishLane(finishRibbon, finishWater, solids, gateContact);
    gators = state.objects.filter(o => o.kind === 'gator');
    impacts = new Set();
    state.drag=drag?.state??null;
    state.slipstream=slipstream?.state??null;
    state.launchPlume=0;
    resetPickups(state,course,s=>raceChannelAt(course,s),nav?.wetAt);
    for(const r of state.rivals)Object.assign(r,{launchPlume:0,assist:0,cafeHeat:0,cafeTime:0,charge:0,superTime:0});
    burnDuration=cafeDuration;burnStrength=1;
    if(demo){
      state.demoDuel=newDemoDuel(rivalId);
      demoWildlife=state.objects.filter(o=>o.wildlife);
      wildlife();
    }
    updateActions();
    resetRaceWakes(state);
    slipstream?.currentWake(state);
    return state;
  }
  function event(kind, rider, data = {}, message = '') {
    state.events.push({ kind, time: state.time, s: rider.s, x: rider.x, y: rider.y,
      actor: rider === state ? 'player' : 'rival', actorId:rider.id, ...data });
    const strike=kind==='ball-hit'?data.action:kind;
    if (data.hit && ['bash','kick','stink-hit'].includes(strike)) {
      spillDoubloons(state,data.target==='player'?state:state.rivals.find(r=>r.id===data.targetId)??state.rival,event,strike==='bash'?2:3);
    }
    if (message) {
      state.message = message;
      messageUntil = state.time + 1.65;
    }
  }
  function charge(amount) {
    if ((!rules || king) && !state.superTime) state.charge = Math.min(1, state.charge + barGain(id,amount));
  }
  function boost(seconds, power) {
    boosts.set(power, Math.max(boosts.get(power) || 0, state.time + seconds));
    state.boostTime = Math.max(state.boostTime, seconds);
  }
  function breakCarve() {
    state.carveCharge = state.carveSide = state.carveTier = 0;
  }
  function damage(rider, hull, amount, hitGrace = 0.8, hitLabel = '') {
    if (hull.invincible > 0 || hull.recover > 0) return false;
    hull.hp = Math.max(0, hull.hp - amount * (rider.id === 'snowbird' ? 0.75 : 1));
    rider.rings = Math.ceil(hull.hp);
    hull.invincible = hitGrace;
    if (!rider.rings) {
      hull.recover = demo ? .24 : 1.1;
      const rivalName=guest && rider.id==='euro'?guest.name:raceChoice(rider.id).person.name;
      const lastRing = hitLabel && hitLabel + ' · ' + (rider === state ? 'Your last ring' : rivalName + '’s last ring');
      event('beached', rider, hitLabel ? {cause:hitLabel} : {},
        lastRing || (rider === state ? 'Tow back to the race' : rivalName + ' beached'));
      if (id === 'influencer' && rider !== state) {
        state.filmedWipeouts++;
        event('filmed-wipeout', state, { target: 'rival', targetId: rider.id, count: state.filmedWipeouts },
          lastRing ? 'Filmed · ' + lastRing : 'Livestream saved · ' + rivalName + ' wiped out');
      }
      return true;
    }
    return false;
  }
  function tickHull(rider, hull) {
    rider.streamTime=Math.max(0,rider.streamTime-H);
    if(!rider.streamTime)rider.streamPower=0;
    rider.heading-=hull.combatYaw;
    hull.combatYaw=rider.finished || hull.tow ? 0 : combatYaw(rider,state.time)*(rider===state?pushResponse:1);
    hull.invincible = Math.max(0, hull.invincible - H);
    hull.push = follow(hull.push, 0, 4.5);
    if(nav) hull.pushS=follow(hull.pushS,0,4.5);
    if (hull.recover > 0) {
      hull.recover = Math.max(0, hull.recover - H);
      if (!hull.recover) {
        hull.hp = rider.rings = 3;
        hull.invincible = 1.5;
        event('recovery', rider, {}, rider === state ? 'Back on the water' : '');
      }
    }
  }
  function demoJump(input) {
    const controls=player.rampControls;
    if(edges.has('jump')){
      if(player.deck || state.airborne)controls.jumpAt=state.time;
      else controls.bufferUntil=state.time+.12;
    }
    if(state.airborne || player.deck || player.tow || player.recover)return;
    if(controls.bufferUntil>=state.time && state.time-helm.hopAt>=hopTime) {
      controls.bufferUntil=-Infinity;
      loadHop(helm,state,input);
      event('jump',state,{duration:hopTime,heightM:helm.lift});
    }
  }
  function carve(input, steer) {
    let snap = 0;
    if (!input.carve) {
      const tier = state.carveTier;
      if (previousCarve && tier) {
        const duration = powerRules.carve[tier];
        state.carveBoostTime = Math.max(state.carveBoostTime, duration);
        boost(duration, [0, .08, .12, .15][tier]);
        event('carve-boost', state, { tier }, 'Carve boost ' + tier);
        state.score += 50 * tier;
      }
      breakCarve();
    } else if (player.recover) {
      breakCarve();
    } else if (!state.airborne && !player.deck) {
      // A held carve preserves the entry side through neutral and counter-steer.
      const entry=input.carveDirection || steer;
      if (!state.carveSide && !previousCarve && (demo || state.time - helm.hopAt >= hopDuration) && state.speed >= 15 && Math.abs(entry) >= .12) {
        state.carveSide = Math.sign(entry);
        if(demo){
          if(state.time-helm.hopAt>=hopTime)loadHop(helm,state,input);
        }else helm.hopAt = state.time;
        snap = state.carveSide * hopSnap;
        state.speed *= .985;
        event('carve-hop', state, {side:state.carveSide, heading:state.heading, heightM:demo?helm.lift:hopHeightM, duration:demo?hopTime:hopDuration, snapRad:snap});
      }
      if (state.carveSide && !pedal(input.brake) && state.speed >= 15) {
        const rate = .50 + .75 * Math.max(0, state.carveSide * steer);
        state.carveCharge = Math.min(2.7, state.carveCharge + H * rate * (demo && state.time-helm.hopAt<hopTime?1.4:1));
        const tier = Math.floor((state.carveCharge + 1e-9) / .9);
        if (tier > state.carveTier) event('carve-tier', state, {tier, side:state.carveSide});
        state.carveTier = tier;
      }
    }
    previousCarve = !!input.carve && (previousCarve || state.carveSide !== 0);
    return snap;
  }
  function updateActions() {
    const rival = state.rival, ready = state.actionReady;
    const range=strikeRange(state,rival);
    state.inReach=!rules && range.close;
    const canAct = !rules && !state.finished && !player.recover;
    const canHit = !king && canAct && (!demo || state.speed>=18) && !state.airborne && range.close && !player.pendingStrike && state.time >= strikeReady &&
      !player.tow && !rivalHull.tow && !rivalHull.invincible && !rivalHull.recover &&
      state.wobbleUntil<=state.time && rival.strikeImmuneUntil<=state.time;
    const ballReady=coach && canAct && state.time>=strikeReady && !player.pendingStrike &&
      !state.airborne && !player.tow && state.wobbleUntil<=state.time;
    ready.strike = ballReady || (canHit && range.across <= swing.reach);
    ready.kick = ballReady || (canHit && range.across <= kick.reach);
    ready.item = !king && canAct && !!state.held;
    const royalDuelPulse = !!rules && king && !state.finished && !player.recover && !state.rootRescue;
    ready.super = (canAct || royalDuelPulse) && state.charge >= 1 && !state.superTime;
  }
  function windUp(actor,hull,target,kind) {
    const model=actor.modelId??actor.id;
    const rosterEntry=actor===state?person:raceChoice(actor.id).person;
    const signature=actor===state?playerStrike:guest && actor.id==='euro'?guest.strike:rosterEntry.strike;
    const side=(actor===state && strikeSides[kind]) || strikeRange(actor,target).side;
    hull.pendingStrike={action:kind,side,aimSide:actor===state?strikeSides[kind]:0,startedAt:state.time,contactAt:state.time+signatureContactAge(model,kind),
      actorId:actor.id,modelId:model,targetId:target.id,target:target===state?'player':'rival',
      label:kind==='kick'?rosterEntry.kick:signature,signature};
    event('strike-windup',actor,hull.pendingStrike);
  }
  function contactPose(rider) {
    const {x,s,y,heading,lean,pitch}=rider;
    return {x,s,y,heading,lean,pitch};
  }
  function sideImpulse(hull,amount,heading) {
    hull.push+=amount*Math.cos(heading);
    if(nav)hull.pushS-=amount*Math.sin(heading);
  }
  function resolveStrike(actor,hull,target,targetHull) {
    const swing=hull.pendingStrike;
    if(!swing || state.time+1e-9<swing.contactAt)return;
    hull.pendingStrike=null;
    const {action:kind,...data}=swing;
    if(coach && actor===state) {
      if(!actor.airborne && !hull.tow && !hull.recover && actor.wobbleUntil<=state.time) {
        const ball=launchBall(actor,target,kind,state.time,ticks,swing.aimSide);
        ball.targetId=target.id;
        state.balls.push(ball);
        event('ball-release',actor,{objectId:ball.id,action:kind,label:swing.label});
      }
      return;
    }
    const range=strikeRange(actor,target),motion=strikeMotion(actor.id,kind);
    const immune=target.strikeImmuneUntil>state.time+1e-9 || targetHull.invincible>0 || targetHull.recover>0;
    const hit=!actor.finished && !target.finished && !actor.airborne && !target.airborne && range.close && range.across<=motion.reach && range.side===swing.side && !immune &&
      !hull.tow && !targetHull.tow && !hull.recover && actor.wobbleUntil<=state.time;
    if(!hit){event(kind,actor,{...data,hit:false,reason:immune?'immune':'miss'});return;}
    if(coach && target===state && kind==='bash' && state.time>=(targetHull.whistleUntil??0)) {
      targetHull.whistleUntil=state.time+16;
      target.whistleAt=state.time;
      event('whistle',target,{attacker:actor.id},'Coach calls a foul');
      hull.nextAiStrike='kick';
      return;
    }
    const speeds=takeCombatHit(actor,target,swing.side,state.time,false,demo);
    data.actorPose=contactPose(actor);
    data.targetPose=contactPose(target);
    event(kind,actor,{...data,hit:true,...speeds},swing.label+' landed');
    const power=actor.id==='gasparilla'?1.25:1;
    sideImpulse(targetHull,swing.side*motion.push*power*(target===state?pushResponse:1),actor.heading);
    damage(target,targetHull,power,0,swing.label);
    if(actor!==state)hull.nextAiStrike=kind==='bash'?'kick':'bash';
    if(actor===state){
      state.score+=kind==='kick'?250:225;
      charge(.09);
    }
  }
  function stepSpecials() {
    for(let i=state.balls.length-1;i>=0;i--) {
      const ball=state.balls[i],target=state.rivals.find(r=>r.id===ball.targetId)??state.rival;
      const targetHull=hulls.get(target),touch=stepBall(ball,target,H);
      const b=nav?null:raceChannelAt(course,ball.s);
      const dry=nav?!nav.wetAt(ball.x,ball.s):!b || ball.x<b.left || ball.x>b.right;
      if(!touch && !dry && ball.y>-.15 && state.time-ball.started<1.4)continue;
      state.balls.splice(i,1);
      const hit=touch && !dry && target.strikeImmuneUntil<=state.time && !targetHull.tow && !targetHull.recover;
      if(hit){
        const side=strikeRange(state,target).side;
        const speeds=takeCombatHit(state,target,side,state.time,false);
        const wiped=damage(target,targetHull,1,0,'Soccer ball');
        charge(.09);state.score+=225;
        event('ball-hit',state,{hit:true,objectId:ball.id,action:ball.kind,target:'rival',targetId:target.id,targetPose:contactPose(target),side,...speeds},wiped?'':'Ball on target');
      }else event('ball-down',state,{objectId:ball.id,action:ball.kind});
    }
    const p=state.waterPulse;
    if(!p)return;
    const previous=p.radius;
    p.radius=Math.min(powerRules.pulse,powerRules.pulseRate*(state.time-p.started));
    for(const target of state.rivals){
      const distance=Math.hypot(target.x-p.x,target.s-p.s),hull=hulls.get(target);
      if(hull.lastPulse===p || target.finished || target.airborne || hull.tow ||
         distance<previous-2 || distance>p.radius+1.6)continue;
      hull.lastPulse=p;
      p.hit=true;target.speed*=.76;
      const side=strikeRange(state,target).side;
      sideImpulse(hull,side*3,target.heading);
      event('pulse-hit',state,{target:'rival',targetId:target.id,radiusM:p.radius},'The swell reaches the other ski');
    }
    if(p.radius>=powerRules.pulse)state.waterPulse=null;
  }

  function checkRoots(r,hull) {
    const bank=hull.rootContact;
    hull.rootContact=false;
    if(r.finished || r.rootRescue || r.airborne || state.time<(hull.rootGrace??0))return;
    if(!bank && !tideContact(tide,r,state.time))return;
    const q=nav.sample(r.atlasCursor.routeM,r.atlasCursor.branch);
    const dx=q.x-r.x,ds=q.s-r.s,d=Math.hypot(dx,ds),f=Math.min(1,4/Math.max(.01,d));
    r.rootRescue={started:state.time,fromX:r.x,fromS:r.s,toX:r.x+dx*f,toS:r.s+ds*f,heading:q.heading,
      entryHeading:r.heading,duration:2.6,by:kingsId,source:bank?'bank':'tide'};
    r.speed=r.reverseSpeed=0;r.surface='roots';hull.push=hull.pushS=0;
    if(r===state)breakCarve();
    const spectral=oldWaterPresence(course,king?state:state.rival,state.time)>0 && oldWaterPresence(course,r,state.time)>0;
    event('root-extraction',r,{by:kingsId,duration:2.6,source:r.rootRescue.source},
      r===state?(spectral?'The King’s spirit draws you free of the roots':'The current draws you free of the roots'):'');
  }

  function pullFromRoots(r,hull) {
    const a=r.rootRescue;
    if(!a)return false;
    const age=state.time-a.started,u=clamp((age-.65)/(a.duration-.65),0,1);
    const ease=u*u*(3-2*u),x=mix(a.fromX,a.toX,ease),s=mix(a.fromS,a.toS,ease);
    const h=a.entryHeading+angleDifference(a.heading,a.entryHeading)*ease;
    if(nav.fits(x,s,h)){r.x=x;r.s=s;r.heading=h;}
    r.speed=0;r.pitch=0;r.y=hullWave(r.x,r.s,state.waveTime,freshAt(r));
    if(age>=a.duration){
      r.rootRescue=null;r.surface='water';hull.rootGrace=state.time+1.5;
      if(r===state){helm=newSteering(r.heading,H);r.velocityHeading=r.heading;}
      event('root-release',r,{by:kingsId,elapsed:age});
    }
    return true;
  }

  function canThrowAt(rider,other) {
    const dx=other.x-rider.x,ds=other.s-rider.s,range=Math.hypot(dx,ds);
    const forward=dx*Math.sin(rider.heading)+ds*Math.cos(rider.heading);
    return demo && range<powerRules.aim && forward>1 && forward>range*.81 && !other.finished &&
      (rider!==state || rivalOnCamera?.(other)!==false) && nav.fits((rider.x+other.x)/2,(rider.s+other.s)/2,rider.heading);
  }

  function spendItem(rider) {
    const item=rider.held, human=rider===state;
    let targetedThrow=false;
    const other=human?state.rival:closestRacer(racers,rider)??state;
    rider.held=null;
    if(item==='cafecito' || item==='doble') {
      const duration=(human?cafeDuration:powerRules.cup)*(item==='doble'?powerRules.doble:1);
      if(human) {
        burnDuration=duration;
        burnStrength=item==='doble'?1.55:1;
        cafeEndTick=ticks+Math.round(duration/H);
        state.boostTime=Math.max(state.boostTime,duration);
      } else {
        rider.burnDuration=duration;
        rider.burnStrength=item==='doble'?1.55:1;
      }
      rider.cafeTime=duration;
      rider.cafeHeat=1;
    } else if(item==='citrus') {
      if(human) charge(powerRules.citrus);
      else rider.charge=Math.min(1,rider.charge+powerRules.citrus);
    } else if(item==='stink') {
      const sn=Math.sin(rider.heading),cs=Math.cos(rider.heading);
      const range=Math.hypot(other.x-rider.x,other.s-rider.s);
      targetedThrow=canThrowAt(rider,other);
      const cloud={id:'cloud-'+cloudSerial++,kind:'stink',deployed:true,ownerId:rider.id,owner:human?'player':'rival',
        x:rider.x-5.5*sn,s:nav?rider.s-5.5*cs:Math.max(0,rider.s-5.5*cs),
        width:6,length:7,active:true,expires:state.time+powerRules.stink};
      if(targetedThrow) {
        // Aim once. The opponent can cut away while the stink bomb is in flight.
        const flight=clamp(range/32,.24,.66),velocity=other.speed*MPH;
        const endX=other.x+Math.sin(other.heading)*velocity*flight;
        const endS=other.s+Math.cos(other.heading)*velocity*flight;
        cloud.x=rider.x+2*sn;cloud.s=rider.s+2*cs;
        cloud.throw={vx:(endX-cloud.x)/flight,vs:(endS-cloud.s)/flight,start:state.time,flight};
        cloud.targetId=other.id;
      }
      state.objects.push(cloud);
    }
    const itemMode=item==='stink'?(targetedThrow?'aimed-throw':'rear-trap'):'self';
    event('item',rider,{item,...(demo && {itemMode}),...(targetedThrow && {targetId:other.id})},targetedThrow?
      (human?'Stink for '+state.demoDuel.name:raceChoice(rider.id).person.name+' threw stink!'):human?{cafecito:'Cafecito boost',doble:'Cafecito doble',citrus:'Citrus charge',stink:'Stink bomb away'}[item]:'');
  }
  function useActions() {
    if(rules && !king)return;
    updateActions();
    const ready = state.actionReady;
    if (edges.has('super') && ready.super) {
      state.charge = 0;
      if(king) {
        state.waterPulse={x:state.x,s:state.s,started:state.time,radius:0,hit:false};
        event('water-pulse',state,{radiusM:powerRules.pulse},'Water pulse');
      } else {
        state.superTime=powerRules.super;
        event('super',state,{duration:powerRules.super},'SUPER');
      }
    }
    if (edges.has('item') && ready.item) spendItem(state);
    const strike = edges.has('bash') ? 'bash' : edges.has('kick') ? 'kick' : null;
    if (!strike || king || (demo && state.speed<18) || state.time<strikeReady || player.pendingStrike || player.recover || player.tow ||
        state.airborne || player.rampControls.lipGesture || state.wobbleUntil>state.time) return;
    strikeReady=state.time+(coach?(strike==='kick'?1.25:1.05):strikeMotion(id,strike).recovery);
    windUp(state,player,closestRacer(state.rivals,state,strikeSides[strike])??state.rival,strike);
  }

  function checkGlides(rider,hull,oldX,oldS) {
    if(rider.airborne || rider.finished || hull.tow || hull.recover || hull.deck)return;
    if(crossStream(localMarks(rider),rider,hull,oldX,oldS,state.time,event) && rider===state){
      boost(rider.streamTime,rider.streamPower);
      if(!demo){
        state.message=rider.streamChain>1?'Slipstream ×'+rider.streamChain:'Slipstream';
        messageUntil=state.time+.85;
      }
    }
    for(const panel of panels) {
      if(!crossedPanel(panel,oldX,oldS,rider))continue;
      const duration=passGlide(rider,hull.rampControls,panel,state.time,event);
      hull.panelMomentum=eurekaGlide;
      if(rider===state)boost(duration,eurekaGlide ? EUREKA_GLIDE_POWER : glidePower);
    }
  }

  // After the chevron stops pushing, shed earned overspeed at the ordinary
  // throttle-off water drag. A brake, recovery or another power source ends this coast.
  function coastingFromPanel(rider,hull,limit,interrupted) {
    if(!hull.panelMomentum || rider.glideTime>0)return false;
    if(interrupted || rider.speed<=limit || rider.airborne || hull.tow || hull.recover)hull.panelMomentum=false;
    return hull.panelMomentum;
  }
  function waterDrag(speed) {return 2.3+speed*.065;}

  function applyLanding(rider, hull, short) {
    const deck = hull.launch;
    const flat = Math.abs(rider.pitch) < 0.018 || rider.pitch > 0 || rider.pitch < -Math.PI / 12;
    const landingX = banks(rider.s).center + deck.laneOffset;
    const aligned = Math.abs(rider.x - landingX) <= deck.landingWidth / 2 && rider.s <= deck.landingEnd;
    const award = scoreLanding(rider, hull.rampControls, !short && !flat && aligned, state.time);
    const clean = award.bonus > 0;
    const result = award.partial ? 'wobble' : clean ? 'clean' : short ? 'short' : 'flat';
    rider.airborne = false;
    rider.speed *= award.partial ? .84 : clean ? .99 : .70;
    rider.y = hullWave(rider.x, rider.s, state.waveTime, fresh);
    hull.launch = null;
    // Water entry sheds most impact momentum. The remaining impulse compresses the hull springs.
    hull.vy = fresh ? hull.vy * 0.30 : 0;
    if (rider === state && clean) {
      boost(award.bonus, .10);
      charge(0.10);
      state.score += 175;
    }
    event('landing', rider, { result, clean, objectId: deck.id, ...award }, rider === state ? result[0].toUpperCase() + result.slice(1) + ' landing' : '');
  }

  const mountableToeHeight = .28;

  function supportOnDeck(rider, hull, deck) {
    hull.deck = deck;
    hull.bowWater = hull.sternWater = null;
    hull.pitchRate = 0;
    const slope = wedgeSlope(deck, rider.s, rider.x);
    rider.y = wedgeHeight(deck, rider.s, rider.x);
    rider.pitch = Math.atan(slope);
    rider.surface = 'ramp';
    return slope;
  }

  function rideHeight(rider, hull, oldS, input) {
    rider.surface = 'water';
    if (rider.airborne && hull.launch) {
      hull.airtime += H;
      advanceAerial(rider, state.time);
      rider.y += hull.vy * H - 0.5 * GRAVITY * H * H;
      hull.vy -= GRAVITY * H;
      const target = input.brake ? 0.10 : input.carve && !rider.trick?.armed ? 0 : -0.14;
      rider.pitch = mix(hull.launchPitch, target, clamp(-hull.vy / 4.2, 0, 1));
      const road = crossing && crossing.hullTop(rider)>-Infinity;
      const surface = hullWave(rider.x, rider.s, state.waveTime, fresh);
      if (!road && hull.vy < 0 && rider.y <= surface) applyLanding(rider, hull, rider.s < hull.launch.landingStart);
      if (rider.airborne) rider.surface = 'air';
      return;
    }
    if (hull.deck && rider.s < hull.deck.s) hull.deck = null;
    if (!hull.deck && rider.s > oldS) {
      for (const deck of ramps) {
        if (rider.s >= deck.s && rider.s < deck.lipS && Math.abs(rider.x - deck.x) <= deck.width / 2
          && (crosses(oldS, rider.s, deck.s) || wedgeHeight(deck, rider.s, rider.x) <= mountableToeHeight)) {
          hull.deck = deck;
          break;
        }
      }
    }
    const deck = hull.deck;
    if (deck) {
      const slope = supportOnDeck(rider, hull, deck);
      if (rider.s >= deck.lipS || Math.abs(rider.x - deck.x) > deck.width / 2 + 0.2) {
        hull.deck = null;
        hull.launch = deck;
        hull.airtime = 0;
        hull.launchPitch = rider.pitch = input.brake ? 0.32 : input.carve ? 0.17 : 0.26;
        const trim = input.brake ? 1.35 : input.carve && !armedAtLip(hull.rampControls,state.time) ? .72 : 1.02;
        capFlight(rider);
        hull.vy = rider.speed * MPH * slope * trim;
        const expectedAir = (hull.vy + Math.sqrt(hull.vy ** 2 + 2 * GRAVITY * rider.y)) / GRAVITY;
        rider.trick = startAerial(deck, hull.rampControls, state.time, expectedAir, rider.s >= deck.lipS);
        rider.airborne = true;
        event('launch', rider, { objectId: deck.id });
      }
      rider.surface = rider.airborne ? 'air' : 'ramp';
      return;
    }
    floatHull(rider, hull, input);
  }

  function glanceGatePin(rider,hull,oldX,oldS,oldHeading,deck) {
    const hit=gateContact({x:oldX,s:oldS},rider);
    if(!hit)return;
    const pose={x:hit.x,s:hit.s,y:rider.y,heading:rider.heading};
    // Let the bow glance sideways. A square SAT face would otherwise
    // cancel a centred bow's entire step and hold it under continuous gas.
    const tx=hit.ns,ts=-hit.nx;
    const dxIn=rider.x-oldX,dsIn=rider.s-oldS;
    const blocked=Math.max(0,-dxIn*hit.nx-dsIn*hit.ns)*(1-hit.fraction);
    const tangent=(dxIn*tx+dsIn*ts)*(1-hit.fraction);
    const offset=(pose.x-hit.pin.x)*tx+(pose.s-hit.pin.s)*ts;
    const slip=Math.max(0,.50*blocked-Math.abs(tangent));
    const side=Math.sign(Math.abs(tangent)>.22*blocked?tangent:offset) || 1;
    pose.x+=side*slip*tx;pose.s+=side*slip*ts;
    const onWater=!rider.airborne && rider.surface!=='ramp';
    // A second pin, a wet bank or a ramp flank can take up the slide.
    // Retain the previous navigable pose if the full bow cannot turn here.
    if(gateContact(pose,pose) || (onWater && !nav.fits(pose.x,pose.s,pose.heading)) ||
        nav.rampWall(pose,oldX,oldS,deck)){
      pose.x=oldX;pose.s=oldS;
      if(gateContact(pose,pose) || (onWater && !nav.fits(oldX,oldS,pose.heading)))pose.heading=oldHeading;
    }
    rider.x=pose.x;rider.s=pose.s;rider.heading=pose.heading;
    if(onWater)Object.assign(rider.atlasCursor.lastWet,{x:pose.x,s:pose.s,heading:pose.heading});
    const dx=pose.x-oldX,ds=pose.s-oldS;
    const travel=Math.hypot(dx,ds);
    if(!rider.reverseSpeed && travel>.001 && (dx*Math.sin(rider.heading)+ds*Math.cos(rider.heading))>0){
      rider.velocityHeading=Math.atan2(dx,ds);
      if(rider===state)helm.velocity=rider.velocityHeading;
    }
    if(hull.lastPin!==hit.pin.id || state.time-hull.pinTime>.18){
      rider.speed*=1-.06*Math.max(0,Math.min(1,hit.incidence));
      event('glance',rider,{obstacle:'buoy',objectId:hit.pin.id});
    }
    hull.lastPin=hit.pin.id;hull.pinTime=state.time;
  }

  function atlasBank(rider,hull,oldX,oldS,oldHeading) {
    const deck=hull.deck??hull.launch;
    const intendedX=rider.x,intendedS=rider.s;
    const clipped=nav.contain(rider,oldX,oldS,deck?.placement && deck);
    if(gateContact)glanceGatePin(rider,hull,oldX,oldS,oldHeading,deck);
    if(hull.deck?.placement) {
      // A shoulder contact or bank slide can move the ski after it mounted.
      const face=hull.deck.placement;
      rider.y=wedgeHeight(face,rider.s,rider.x);
      rider.pitch=Math.atan(wedgeSlope(face,rider.s,rider.x));
    }
    const objectId=rider.atlasCursor.rampWallId;
    // A wet bank uses true as its latch key. Each raised wedge has its own ID.
    const contact=clipped && (objectId??true);
    if(clipped) {
      const dx=rider.x-oldX,ds=rider.s-oldS,travel=Math.hypot(dx,ds);
      // A separating correction can nudge a stopped bow backwards. Only
      // forward travel along the bank carries propulsion into the next tick.
      const forward=dx*Math.sin(rider.heading)+ds*Math.cos(rider.heading);
      if(demo && !objectId && !rider.airborne){
        // A ski arriving outside the lip can reach the closed road face. Use
        // the normal wet-side retry and let the course scorer see no crossing.
        const m=rider.atlasCursor.routeM;
        const missedLip=travel<.025 && nav.connectors.find(d=>!rider.atlasCursor.clearedConnectors.includes(d.id) &&
          m>d.entryM-3 && m<d.entryM+d.span && !hull.deck && !hull.launch);
        if(missedLip && state.time-(hull.blockedLipAt??=state.time)>.30){
          const pose=nav.retryPose(missedLip,rider.speed,false);
          if(pose){
            Object.assign(rider,pose);rider.speed=Math.min(48,rider.speed*.8);
            hull.relocatedAt=state.time;nav.locateOnConnector(rider,missedLip);
            Object.assign(rider.atlasCursor.lastWet,pose);
            if(rider===state)helm.velocity=rider.velocityHeading=rider.heading;
            event('recovery',rider,{site:'road',objectId:missedLip.id},rider===state?'Back on the jump line':'');
            hull.blockedLipAt=null;return;
          }
        }
        if(!missedLip)hull.blockedLipAt=null;
        const aim=nav.sample(m+16);
        const nx=rider.x-intendedX,ns=rider.s-intendedS,norm=Math.hypot(nx,ns);
        const fx=Math.sin(oldHeading),fs=Math.cos(oldHeading);
        const inward=norm>.001?(fx*nx+fs*ns)/norm:0;
        const atMouth=course.atlas.turns.some(turn=>Math.abs(m-turn.m)<31);
        if(!hull.atlasContact && atMouth && inward<-.70){
          // Bounce off the actual far wall. A head-on arrival carries no
          // information about which branch the rider intended to choose.
          const reflected=Math.atan2(fx-2*inward*nx/norm,fs-2*inward*ns/norm);
          const x=rider.x+.32*nx/norm,s=rider.s+.32*ns/norm;
          if(nav.fits(x,s,reflected))Object.assign(rider,{x,s,heading:reflected});
          else rider.heading=angleDifference(oldHeading+Math.PI,0);
          Object.assign(rider.atlasCursor.lastWet,{x:rider.x,s:rider.s,heading:rider.heading});
        }else{
          const error=angleDifference(Math.atan2(aim.x-rider.x,aim.s-rider.s),rider.heading);
          const heading=rider.heading+clamp(error,-2.4*H,2.4*H);
          if(nav.fits(rider.x,rider.s,heading))rider.heading=rider.atlasCursor.lastWet.heading=heading;
        }
        if(rider===state)helm.velocity=rider.velocityHeading=rider.heading;
        // Contact can flicker as the bow rotates against a surveyed edge.
        if(!hull.atlasContact && !(hull.bankUntil>state.time))rider.speed*=.83;
        hull.bankUntil=state.time+.25;
      }else rider.speed=forward>travel*.05?Math.min(rider.speed,travel/(MPH*H)):0;
      if(rider.speed>.05 && (!demo || objectId)) {
        rider.velocityHeading=Math.atan2(dx,ds);
        if(rider===state && !state.reverseSpeed)helm.velocity=rider.velocityHeading;
      }
      if(contact!==hull.atlasContact)
        event('glance',rider,objectId==null?{obstacle:'bank'}:{obstacle:'ramp',objectId});
    }
    if(demo && !clipped)hull.blockedLipAt=null;
    if(tide && clipped && !objectId && !rider.rootRescue)hull.rootContact=true;
    hull.atlasContact=contact;
  }

  // A dock head and stem can cancel both components of the slide. At a
  // concave bank the last wet pose can likewise veto translation AND yaw.
  // Measure the final displacement, not the pump speed. Kick the water
  // track out through a clear side and let the bow catch up under power.
  function releaseShore(oldX,oldS) {
    const contact=player.atlasContact===true || player.solidAt===state.time;
    const travel=Math.hypot(state.x-oldX,state.s-oldS);
    const blocked=contact && !state.airborne && !player.deck && !player.blockedLipAt &&
      state.speed>0 && travel<state.speed*MPH*H*.18;
    player.pinned=blocked?(player.pinned??0)+1:0;
    if(player.pinned<12)return;
    player.pinned=0;
    const aim=nav.sample(state.atlasCursor.routeM+(player.atlasContact?16:4));
    const toward=Math.atan2(aim.x-state.x,aim.s-state.s);
    const step=state.speed*MPH*H;
    const yaw=state.heading+clamp(angleDifference(toward,state.heading),-5*H,5*H);
    for(let i=0;i<24;i++){
      const angle=toward+Math.ceil(i/2)*(i%2?1:-1)*Math.PI/12;
      const dx=Math.sin(angle),ds=Math.cos(angle);
      const pose={x:state.x+dx,s:state.s+ds,heading:state.heading};
      // A wet metre ahead may still straddle a dry corner on the first tick.
      if(!nav.fits(state.x+step*dx,state.s+step*ds,yaw) || !nav.fits(pose.x,pose.s,pose.heading) ||
        solids.some(o=>o.active!==false && sweepHull(o,state,pose)))continue;
      // Hold the outgoing track for one hull length. Re-aligning it to
      // the bow on the very next contact puts the ski back in the notch.
      player.deflect={angle,toward,slide:SKI_LENGTH,until:state.time+.5};
      break;
    }
  }

  function landingThrust(hull) {
    if(!(hull.settleUntil>state.time))return 1;
    // The pump reloads progressively after the short landing. Steering and
    // reverse remain live, and holding gas continues to build launch speed.
    return 1-.80*(hull.settleUntil-state.time)/SHORT_LANDING_SETTLE;
  }

  // Connector endpoints bracket the surveyed crossing. The wedge rises on the
  // wet approach. Speed and direction at its lip determine the ballistic range.
  function atlasRideHeight(rider,hull,oldX,oldS,input) {
    const cursor=rider.atlasCursor;
    let deck=hull.launch??hull.deck;
    if(!deck) {
      for(const d of nav.decks) {
        if(d.placement?.active===false)continue;
        const p=nav.local(d,rider.x,rider.s);
        if(p.along < -d.deckLength || p.along>=0)continue;
        const old=nav.local(d,oldX,oldS),forward=p.along-old.along;
        const yaw=rider.heading-d.heading,half=d.width/2;
        if(forward<=0 || Math.cos(yaw)<.35)continue;
        if(Math.abs(p.across)>half){
          // The inboard chine can meet the low face a moment before the keel.
          // It must be moving onto the deck and on course to cross the real lip.
          const reach=HALF_HULL*Math.abs(Math.cos(yaw))+SKI_LENGTH/2*Math.abs(Math.sin(yaw));
          const atLip=p.across-p.along*(p.across-old.across)/forward;
          if(Math.abs(p.across)>half+reach || Math.abs(atLip)>half)continue;
        }
        if(old.along> -d.deckLength && wedgeHeight(d.profile,p.along,p.across)>Math.max(0,rider.y)+HALF_HULL)continue;
        hull.deck=deck=d;
        if(!d.placement && cursor.branch!==d.branch)nav.locateOnConnector(rider,d);
        break;
      }
    }
    if(!deck) {
      rider.surface='water';
      floatHull(rider,hull,input);
      return;
    }
    const p=nav.local(deck,rider.x,rider.s);
    if(hull.launch) {
      advanceAerial(rider,state.time);
      rider.y+=hull.vy*H-.5*GRAVITY*H*H;
      hull.vy-=GRAVITY*H;
      rider.pitch=clamp(Math.atan2(hull.vy,Math.max(6,rider.speed*MPH))*.6,-.24,.38);
      rider.surface='air';
      if(hull.vy>=0 || rider.y>hullWave(rider.x,rider.s,state.waveTime,freshAt(rider))) return;
      const wet=deck.placement;
      const short=wet && rider.s<(wet.landingStart??-Infinity);
      const inZone=wet ? rider.trick?.atLip && !short && rider.s<=(wet.landingEnd??Infinity)
        && Math.abs(p.across)<=(wet.landingWidth??Infinity)/2 : p.along>=deck.span;
      const cleanWater=inZone && nav.fits(rider.x,rider.s,rider.heading);
      const demoPlayer=demo && rider===state;
      const styled=demoPlayer && !!rider.trick?.showboat;
      const balanced=!styled || (Math.abs(angleDifference(rider.heading,deck.heading))<.21 && pedal(input.brake)<.4);
      const award=scoreLanding(rider,hull.rampControls,cleanWater && balanced,state.time);
      if(demoPlayer){
        // One small reward per connector. An ordinary jump carries momentum.
        const clean=styled && balanced && cleanWater && award.completed && !award.partial;
        const pay=clean && !hull.paidLips?.has(deck.id);
        if(pay)(hull.paidLips??=new Set()).add(deck.id);
        Object.assign(award,{showboat:styled,bonus:pay ? powerRules.showboat : 0,power:pay ? .055 : 0});
        if(!balanced){
          rider.wobbleTime=.55;hull.rampControls.wobbleEnd=state.time+.55;
        }
      }
      if(cleanWater) {
        if(!wet && !cursor.clearedConnectors.includes(deck.id))cursor.clearedConnectors.push(deck.id);
        if(rider===state && award.bonus){
          boost(award.bonus,award.power??.10);
          if(!demoPlayer)charge(.10);
          state.score+=demoPlayer?60:175;
        }
        rider.speed*=(award.partial || !balanced)?.84:.99;
      } else if(wet) {
        rider.speed*=award.partial?.84:.70;
      } else {
        // A short jump costs speed and puts the bow back on its actual wet
        // approach. It cannot count a connector or advance any skipped gate.
        // A missed optional cut loses more momentum. Give that retry a longer
        // surveyed run-up so holding gas can still clear the receiving bank.
        const optional=deck.branch==='shortcut' && !deck.required;
        rider.speed*=optional?.54:.72;
        Object.assign(rider,nav.retryPose(deck,rider.speed,optional)??cursor.lastWet);
        if(optional)hull.settleUntil=state.time+SHORT_LANDING_SETTLE;
        hull.relocatedAt=state.time;
        nav.locateOnConnector(rider,deck);
        if(rider===state) helm.velocity=rider.velocityHeading=rider.heading;
        event('recovery',rider,{site:'connector',objectId:deck.id});
      }
      if(!wet) {
        cursor.flightId=null;
        if(!cleanWater)cursor.pendingGates=[];
      }
      rider.airborne=false;rider.surface='water';rider.pitch=0;
      rider.y=hullWave(rider.x,rider.s,state.waveTime,freshAt(rider));
      hull.vy=hull.pitchRate=0;hull.bowWater=hull.sternWater=hull.launch=null;
      let result='short';
      if((award.partial || !balanced) && (wet || cleanWater))result='wobble';
      else if(cleanWater)result='clean';
      else if(wet && !short)result='flat';
      const notice={clean:'Clean landing',flat:'Flat landing',wobble:'Wobbly landing',
        short:wet?'Short landing':'Short jump · take another run'}[result];
      event('landing',rider,{objectId:deck.id,clean:result==='clean',result,...award},rider===state ? notice : '');
      return;
    }
    const old=nav.local(deck,oldX,oldS),half=deck.width/2;
    const travel=p.along-old.along;
    const across=p.along>=0 && travel>0
      ? old.across-old.along*(p.across-old.across)/travel : p.across;
    const enteringSide=p.along<0 && Math.abs(old.across)>half &&
      Math.abs(p.across)<Math.abs(old.across);
    const leftSide=Math.abs(across)>half && !enteringSide;
    if(deck.placement && leftSide && Math.abs(old.across)<=half && rider.y>mountableToeHeight) {
      // Run off a raised side: fall from the last supported height, without
      // a lip impulse, armed trick or crossing credit.
      hull.deck=null;hull.launch=deck;hull.vy=0;rider.airborne=true;rider.surface='air';
      return;
    }
    const behindToe=p.along < -deck.deckLength-(deck.placement?0:.1);
    if(leftSide || behindToe || deck.placement?.active===false) {
      hull.deck=null;rider.surface='water';floatHull(rider,hull,input);return;
    }
    rider.surface='ramp';
    rider.y=wedgeHeight(deck.profile,p.along,p.across);
    rider.pitch=Math.atan(wedgeSlope(deck.profile,p.along,p.across));
    hull.bowWater=hull.sternWater=null;hull.pitchRate=0;
    if(p.along<0)return;
    hull.deck=null;hull.launch=deck;rider.airborne=true;rider.surface='air';
    if(!deck.placement)cursor.flightId=deck.id;
    capFlight(rider);
    const forward=Math.max(0,rider.speed*MPH*Math.cos(rider.heading-deck.heading));
    hull.vy=forward*Math.tan(rider.pitch);
    // The road kicker supplies enough lift to clear the actual far bank on a
    // powered approach. A stationary or reversing ski cannot trigger the lip.
    if(demo && !deck.placement && forward>5){
      const airtime=(deck.span+3)/forward;
      hull.vy=Math.max(hull.vy,Math.min(15,GRAVITY*airtime*.5-rider.y/airtime));
    }
    const duration=(hull.vy+Math.sqrt(hull.vy**2+2*GRAVITY*rider.y))/GRAVITY;
    rider.trick=startAerial(deck,hull.rampControls,state.time,duration,true);
    if(demo && rider===state && state.time-hull.rampControls.jumpAt<=.15+1e-9 && showboat(rider,input.steer,state.time))
      event('showboat',state,{objectId:deck.id});
    event('launch',rider,deck.placement?{objectId:deck.id}:{objectId:deck.id,branch:deck.branch});
  }

  function floatHull(rider, hull, input) {
    const t = state.waveTime;
    const other=rider===state?state.rival:closestRacer(racers,rider)??state;
    const ridesWake=drag || circuit;
    if (!freshAt(rider)) {
      hull.bowWater=hull.sternWater=null;
      const damp = input.carve ? 0.5 : 1;
      const wave = hullWave(rider.x, rider.s, t, false);
      rider.y = wave * damp;
      const dx=nav?1.4*Math.sin(rider.heading):0, ds=nav?1.4*Math.cos(rider.heading):1.4;
      rider.pitch = damp * (hullWave(rider.x+dx, rider.s+ds, t, false) - wave) / 1.4;
      if(ridesWake){
        const wx=1.4*Math.sin(rider.heading),ws=1.4*Math.cos(rider.heading);
        const bow=otherHullWakeHeight(other,rider.x+wx,rider.s+ws);
        const stern=otherHullWakeHeight(other,rider.x-wx,rider.s-ws);
        rider.y+=damp*(bow+stern)/2;
        rider.pitch+=damp*(bow-stern)/2.8;
      }
      return;
    }

    const arm = SKI_LENGTH * 0.36;
    const dx = arm * Math.sin(rider.heading), ds = arm * Math.cos(rider.heading);
    const bow = waveHeight(rider.x + dx, -rider.s - ds, t)+(ridesWake?otherHullWakeHeight(other,rider.x+dx,rider.s+ds):0);
    const stern = waveHeight(rider.x - dx, -rider.s + ds, t)+(ridesWake?otherHullWakeHeight(other,rider.x-dx,rider.s-ds):0);
    const bowVelocity = hull.bowWater === null ? 0 : (bow - hull.bowWater) / H;
    const sternVelocity = hull.sternWater === null ? 0 : (stern - hull.sternWater) / H;
    hull.bowWater = bow;
    hull.sternWater = stern;

    const crouch = !!input.carve;
    const plane = clamp(rider.speed / (nav?78:baseCap), 0, 1);
    const thrust = (input.throttle || rider !== state) ? plane : 0;
    const stiffness = crouch ? 46 : 108 + 26 * thrust;
    const damping = crouch ? 20 : 13;
    const draft = crouch ? -0.082 : -0.029;
    const trim = 0.027 * thrust - (crouch ? 0.015 : 0);
    const equilibrium = draft + 0.018 * thrust;
    // The two submerged patches support weight independently. A dry patch
    // cannot pull down on the ski. Pitch comes from their difference in force.
    const lever = arm * Math.cos(rider.pitch);
    const tilt = arm * Math.sin(rider.pitch);
    const stillDepth = GRAVITY / stiffness + equilibrium - rider.y;
    const pitchError = arm * (trim+(rider.demoDuel?.porpoise??0)) - tilt;
    const pitchVelocity = lever * hull.pitchRate;
    const entrainment = crouch ? 0.42 : 0.65;
    const front = waterSupport(stillDepth + bow + pitchError, stiffness,
      entrainment * bowVelocity - hull.vy - pitchVelocity, damping);
    const rear = waterSupport(stillDepth + stern - pitchError, stiffness,
      entrainment * sternVelocity - hull.vy + pitchVelocity, damping);
    hull.vy += ((front + rear) * 0.5 - GRAVITY) * H;
    hull.pitchRate += (front - rear) * 0.5 * lever / (arm * arm * 0.82) * H;
    rider.y += hull.vy * H;
    rider.pitch += hull.pitchRate * H;
  }

  function steerPlayer(input, controls) {
    if (state.loop?.returning && !state.reverseSpeed) {
      const angle = returnBow(state,input,H);
      helm.velocity = state.velocityHeading = angle;
      return angle;
    }
    return updateSteering(state, helm, controls, circuit ? 0 : tangent(state.s), freshAt(state), !!circuit, H);
  }

  function bankLimit(rider) {
    const cs=Math.cos(rider.heading),sn=Math.sin(rider.heading);
    let left=-Infinity,right=Infinity;
    for(const ahead of [-SKI_LENGTH/2,SKI_LENGTH/2]) for(const lateral of [-HALF_HULL,HALF_HULL]) {
      const dx=ahead*sn+lateral*cs,ds=ahead*cs-lateral*sn;
      const bank=banks(clamp(rider.s+ds,0,course.length));
      left=Math.max(left,bank.left-dx);right=Math.min(right,bank.right-dx);
    }
    return clamp(rider.x,left+.001,right-.001);
  }
  // A two-ski shove or a solid-face correction can move either ski again
  // after its ordinary drive has already constrained it to the guide.
  function contactLimit(rider) {
    if(nav) return rider.x; // Vector containment runs on the final swept X/S pose.
    return guidedHullX(requiredRamp,rider,HALF_HULL,SKI_LENGTH/2,bankLimit(rider));
  }
  // A missed stripe leaves the rider in the runout. Keep the hull afloat
  // at the real north cap while the rider turns back for another approach.
  function containRunout(rider,oldX,oldS,oldHeading) {
    if(rider.finished || rider.airborne || rider.s<finishS || finishWater.fits(rider.x,rider.s,rider.heading))return;
    Object.assign(rider,{x:oldX,s:oldS,heading:oldHeading,speed:0,reverseSpeed:0});
  }
  function bankContact(angle) {
    const b=banks(state.s);
    const limit=bankLimit(state);
    const side = Math.sign(state.x - limit);
    if (side && enterPoolFlight(state,player,angle)) return;
    if (side && side !== bankSide && !state.airborne) {
      const incident = circuit ? Math.asin(Math.abs(Math.sin(angle-tangent(state.s)))) : Math.abs(angle - tangent(state.s));
      const kind = incident > Math.PI / 6 ? 'head-on' : incident > 0.18 ? 'glance' : 'scrape';
      const retained=kind==='head-on'?.82:kind==='glance'?.90:.95;
      // Reeds absorb the inward impulse. The loaded chine rises on the
      // existing buoyancy springs while the longitudinal track stays open.
      if (fresh) player.vy+=Math.min(2.4,state.speed*MPH*Math.sin(incident)*.13);
      state.speed*=retained;
      if (kind==='head-on') breakCarve();
      event(kind,state,{obstacle:'bank',side,retained},kind==='head-on'?'Bank slide':'');
    }
    if (side) {
      state.x = limit;
      if (!circuit && side * helm.travelYaw > 0) helm.travelYaw *= .55;
    }
    // Hysteresis prevents repeated contact taxes while riding the same bank.
    if (side || Math.min(state.x - b.left, b.right - state.x) > HALF_HULL + 0.35) bankSide = side;
  }

  // Keep the last wet launch pose for a pool miss. At the road retain the
  // R13 safe run-up and every traversable pose from there through the jump.
  function rememberCrossing(rider,hull) {
    const path=hull.crossingPath;
    const nearRoad=crossing && rider.s>=crossing.near && rider.s<=crossing.far;
    if (!nearRoad && !pools.length) { path.length=0; return; }
    if (!nearRoad && !rider.airborne && !hull.deck) path.length=0;
    const last=path.at(-1);
    if (!last || Math.hypot(rider.s-last.s,rider.x-last.x)>.05 || (rider.airborne && Math.abs(rider.y-last.y)>.05)) {
      path.push({s:rider.s,x:rider.x,y:rider.y,pitch:rider.pitch,heading:rider.heading,airborne:rider.airborne});
    }
  }

  function enterPoolFlight(rider,hull,angle) {
    if (!rider.airborne || !hull.launch || !pools.length) return false;
    const vx=rider.speed*MPH*Math.sin(angle)+hull.push, vs=rider.speed*MPH*Math.cos(angle);
    // bankContact follows horizontal advancement. rideHeight will advance the
    // vertical coordinate this tick before the next coast step.
    const y=rider.y+hull.vy*H-.5*GRAVITY*H*H, vy=hull.vy-GRAVITY*H;
    for (const pool of pools) {
      if (y<pool.waterY || Math.abs(rider.s-pool.s)>65) continue;
      const time=(vy+Math.sqrt(vy*vy+2*GRAVITY*(y-pool.waterY)))/GRAVITY;
      const x=rider.x+vx*time, s=rider.s+vs*time;
      if (Math.abs(x-pool.x)>pool.width/2 || Math.abs(s-pool.s)>pool.length/2) continue;
      // The ski has cleared the bank and its current ballistic arc ends in
      // this particular pool. Carry its existing momentum through to impact.
      hull.poolFlight={pool,vx,vs};
      return true;
    }
    return false;
  }

  function beginExtraction(rider,hull,site,objectId) {
    const path=hull.crossingPath;
    if (site==='road') {
      const ramp=ramps.find(o=>o.required)||ramps.find(o=>o.s<gap[0] && o.landingStart>=gap[1]);
      const safeRunUp=(ramp?.s??gap[0]-16)-45;
      const index=path.findLastIndex(p=>!p.airborne && p.s<=safeRunUp);
      if (index>0) path.splice(0,index);
    }
    const safe=path[0]??rider;
    let length=0, from=rider;
    for(let i=path.length-1;i>=0;i--) {
      const to=path[i];
      length+=Math.hypot(to.s-from.s,to.x-from.x,to.y-from.y);
      from=to;
    }
    const exempt=rider.id===kingsId;
    const item=exempt?null:rider.held??null;
    const superTaken=exempt?0:Math.min(rider.charge??0,book.courtesy.superFractionOfFullBar);
    const tab=!exempt && !item && !superTaken ? book.courtesy.emptyTabEntries : 0;
    rider.held=null;
    if (superTaken) rider.charge-=superTaken;
    const incident=(hull.citations??0)+1;
    hull.citations=incident;
    rider.extraction={incident,site,objectId,item,superTaken,tab,exempt,started:state.time,safeS:safe.s,safeX:safe.x};
    // A half-second presser, then a distance-normalized retrace even at a slow approach speed.
    hull.tow={speed:length/1.68, hold:.52};
    hull.deck=hull.launch=hull.poolFlight=null;
    rider.speed=0; rider.surface='tow';
    // The extraction owns this recovery even when it costs the last ring.
    damage(rider,hull,1);
    if (!rider.rings) hull.recover=0;
    rider.trick=null;
    if(rider===state) {
      state.reverseSpeed=0;
      breakCarve();
    }
    event('head-on',rider,{obstacle:site==='road'?'crossing':'pool',objectId});
    event('official-citation',rider,{...rider.extraction});
  }

  function towCrossing(rider,hull) {
    if(hull.poolFlight) {
      const {pool,vx,vs}=hull.poolFlight;
      rememberCrossing(rider,hull);
      const step=Math.min(H,(hull.vy+Math.sqrt(hull.vy*hull.vy+2*GRAVITY*Math.max(0,rider.y-pool.waterY)))/GRAVITY);
      rider.x+=vx*step; rider.s+=vs*step;
      rider.y+=hull.vy*step-.5*GRAVITY*step*step;
      hull.vy-=GRAVITY*step;
      if (step<H || rider.y<=pool.waterY) {
        rider.y=pool.waterY;
        beginExtraction(rider,hull,'pool',pool.id);
      }
      return true;
    }
    const tow=hull.tow;
    if(!tow) return false;
    rider.surface='tow'; rider.speed=0;
    if((tow.hold-=H)>0) return true;
    const path=hull.crossingPath;
    let distance=tow.speed*H;
    while(path.length) {
      const p=path.at(-1), length=Math.hypot(p.s-rider.s,p.x-rider.x,p.y-rider.y);
      const t=length===0?1:Math.min(1,distance/length);
      for(const key of ['s','x','y','pitch','heading']) rider[key]=mix(rider[key],p[key],t);
      rider.airborne=p.airborne;
      distance=Math.max(0,distance-length*t);
      if(t<1) break;
      path.pop();
    }
    if(!path.length) {
      const citation=rider.extraction;
      if (!rider.rings) hull.hp=rider.rings=3;
      hull.tow=rider.extraction=null; hull.invincible=.65;
      hull.vy=hull.pitchRate=hull.push=0; hull.bowWater=hull.sternWater=null;
      rider.airborne=false; rider.surface='water'; rider.pitch=0;
      rider.heading=tangent(rider.s); rider.speed=23;
      rider.y=hullWave(rider.x,rider.s,state.waveTime,fresh);
      if(rider===state) {
        helm=newSteering(rider.heading,H);
        state.carveHopHeight=state.hullLean=state.lean=0;
        state.velocityHeading=rider.heading;
      }
      event('recovery',rider,{obstacle:citation.site==='road'?'crossing':'pool',site:citation.site,
        incident:citation.incident,safeS:citation.safeS,heading:rider.heading,speed:rider.speed,
        elapsed:state.time-citation.started},rider===state?'Moretti · Back in the canal':'');
    }
    return true;
  }
  function crossingContact(rider,hull,oldS) {
    if(!crossing || hull.tow || rider.y-.13>=crossing.hullTop(rider)) return;
    const previous=hull.crossingPath.at(-1);
    if(previous) Object.assign(rider,previous);
    else rider.s=oldS;
    beginExtraction(rider,hull,'road','crossing');
  }
  function guideRamp(rider) {
    const edge=guidedHullX(requiredRamp,rider,HALF_HULL,SKI_LENGTH/2);
    if(edge!==rider.x) {
      const side=Math.sign(rider.x-edge);
      if(rider===state && !circuit && side*helm.travelYaw>0) helm.travelYaw*=.75;
      rider.x=edge;
    }
  }

  function advance(rider, distance) {
    if (circuit) { rider.s += distance; return; }
    const remaining = finishS - rider.s;
    if (!finishMark && distance > 0 && distance >= remaining && rider.finishTime === null) {
      rider.finishTime = state.time - H + H * remaining / distance;
    }
    rider.s = Math.min(course.length, rider.s + distance);
  }

  function solidContact(rider,hull,oldX,oldS) {
    if(hull.tow) return;
    const from={x:oldX,s:oldS};
    let touched=null;
    const nearby=Math.abs(oldX-rider.x)+Math.abs(oldS-rider.s)<3?localSolids(rider):solids;
    for(const o of nearby) {
      if(o.active===false || (rider.airborne && rider.y-.25>(o.topY??(o.kind==='lift'?3.45:o.kind==='dock'?1.23:.70)))) continue;
      if(o.ramp) {
        const deck=o.ramp;
        if(hull.deck===deck || hull.launch===deck) continue;
        const nearX=clamp(deck.x,Math.min(oldX,rider.x)-HALF_HULL,Math.max(oldX,rider.x)+HALF_HULL);
        const upper=wedgeHeight(deck,Math.max(oldS,rider.s)+1.6,nearX);
        // The low leading edge accepts a ski climbing from the water. Above
        // it the solid flank and tall back cannot admit an unmounted hull.
        if(upper<.33 || rider.y-.12>=upper) continue;
        // A turning bow can straddle the low toe before the keel reaches
        // the side. Sample that edge along the actual tick of travel.
        const half=deck.width/2, outside=Math.abs(oldX-deck.x)-half;
        if(!rider.airborne && !hull.deck && outside>0 && rider.s>oldS && rider.s<deck.lipS) {
          const side=Math.sign(oldX-deck.x), inward=(oldX-rider.x)*side;
          if(inward>0) {
            const fraction=Math.min(1,outside/inward);
            const edgeS=mix(oldS,rider.s,fraction);
            if(wedgeHeight(deck,edgeS,deck.x+side*half)<=mountableToeHeight) {
              if(inward>=outside && rider.s>=deck.s) supportOnDeck(rider,hull,deck);
              continue;
            }
          }
        }
      }
      const hit=sweepHull(o,from,rider);
      if(demo && rider===state && (o.feature==='dock' || o.lowDock)) {
        // Count only once the stern is out. Dropping onto the deck mid-hop
        // resolves the normal impact without a false clearance event.
        if(!hit){
          if(helm.overDeck?.delete(o))event('hop-clear',rider,{objectId:o.id});
          continue;
        }
        if(rider.carveHopHeight>0 && rider.y-.18>(o.topY??boardingDeckY)){
          if(helm.hitDeck!==o)(helm.overDeck??=new Set()).add(o);
          continue;
        }
        helm.hitDeck=o;
        helm.overDeck?.delete(o);
      }
      if(!hit) continue;
      if(o.kind==='post') {
        o.active=false; rider.speed*=.85;
        if(rider===state) state.score+=75;
        event('post',rider,{objectId:o.id},rider===state?'Post broken':'');
        continue;
      }
      if(demo && (o.feature || o.fixtureId)){
        const assembly=o.assembly??o.fixtureId??o.id;
        const route=o.fixtureId?nav.sample(rider.atlasCursor.routeM):null;
        const yaw=route?.heading??o.yaw,ux=Math.cos(yaw),us=-Math.sin(yaw);
        const occupied=o.side??Math.sign((o.x-route.x)*ux+(o.s-route.s)*us);
        const open=-occupied;
        // Hitting the end of a pier pushes the ski into its open lane. Project
        // onto the solid every tick; charge the momentum tax once per impact.
        const forward=hit.incidence>.42;
        const slide=forward ? H*Math.max(6,rider.speed*MPH*.62)*open : 0;
        rider.x=hit.x+slide*ux;rider.s=hit.s+slide*us;
        if(rider===state)state.demoDuel.touched.add(assembly);
        // Deflect the bow as well as the hull. A rider holding gas square to
        // the back of a pier otherwise keeps driving into the same piling.
        const alongX=Math.sin(yaw),alongS=Math.cos(yaw);
        let outX=alongX+open*ux*.8,outS=alongS+open*us*.8;
        const inward=Math.min(0,outX*hit.nx+outS*hit.ns);
        outX+=(.48-inward)*hit.nx;outS+=(.48-inward)*hit.ns;
        const change=angleDifference(Math.atan2(outX,outS),rider.heading);
        const newImpact=hull.lastSolid!==assembly || hull.solidUntil<=state.time;
        const limit=newImpact?.28:3.6*H;
        rider.heading+=clamp(change,-limit,limit);
        if(rider===state)helm.velocity=rider.velocityHeading=rider.heading;
        if(newImpact){
          const entryMPH=rider.speed;
          rider.speed*=forward?.82:.94;
          const text=o.feature==='manatee'||o.feature==='gator'?'Give wildlife room':'Fender bounce';
          event(forward?'head-on':'glance',rider,{obstacle:o.feature??o.kind,objectId:o.id,entryMPH,exitMPH:rider.speed},rider===state?text:'');
        }
        touched=assembly;continue;
      }
      const b=nav?null:banks(hit.s);
      const away=Math.sign(rider.x-o.x)||(nav?1:Math.sign(b.center-o.x))||1;
      // At a head-on contact the chine sheds thrust along the face. The
      // contact normal removes inward travel, even while damage is cooling.
      const tangent=!hit.tailTip && (o.kind==='gator'||o.kind==='obstacle') && Math.abs(hit.ns)>.55?Math.sign(hit.ns)*away*
        Math.min(4.4,.14*rider.speed)*H:0;
      rider.x=nav?hit.x+tangent*hit.ns:clamp(hit.x+tangent*hit.ns,b.left+HALF_HULL,b.right-HALF_HULL);
      rider.s=hit.s-tangent*hit.nx;
      // Hysteresis applies to damage only. The hull is pushed out on every
      // contact tick, including when a rival or temporary immunity shoves it.
      if(hull.lastSolid===o.id && hull.solidUntil>state.time) {touched=o.id;continue;}
      const glance=hit.incidence<.50 || hit.tailTip===true, side=Math.sign(rider.x-o.x)||Math.sign(-o.x)||1;
      rider.speed*=glance?.84:.62;
      // The narrow flexible tail deflects the chine at the swept normal.
      // The rigid shoulder and head also impart a lateral impact impulse.
      if(!hit.tailTip)hull.push+=side*(glance?3:5)*(o.kind==='gator'?.64:1)*(rider===state?pushResponse:1);
      if(!glance) {damage(rider,hull,1);if(rider===state)breakCarve();}
      event(glance?'glance':'head-on',rider,{obstacle:o.kind,objectId:o.id},
        rider===state?(glance?'Glancing hit':'Hull hit'):'');
      touched=o.id;
    }
    if(touched) {
      hull.solidAt=state.time;
      // A swept correction can clear the last piling while pushing an angled
      // bow over the bank. Refit all four corners at the corrected station,
      // then resolve any fixture the bank has brought back into contact.
      rider.x=contactLimit(rider);
      settleWaterStructureContact(solids,rider,contactLimit);
      hull.lastSolid=touched;hull.solidUntil=state.time+.25;
    }
  }
  function drivePlayer(input) {
    state.carveBoostTime = Math.max(0, state.carveBoostTime - H);
    const previous={oldS:state.s,oldX:state.x};
    if(pullFromRoots(state,player) || towCrossing(state,player)) return previous;
    rememberCrossing(state,player);
    const steer = clamp(Number(input.steer) || 0, -1, 1);
    const zone = !state.airborne && zones.find(o => o.active && contains(o, state.s, state.x));
    const brake = pedal(input.brake);
    const snap = carve(input, steer);
    const reverse=pedal(input.reverse);
    const hardOver = !state.airborne && !player.deck && !player.recover && brake >= .80 && Math.abs(steer) >= .95;
    if (!hardOver) helm.pivotStartedAt=null;
    else helm.pivotStartedAt ??= state.time;
    // Give the hard-over turn its first quarter turn. Continued braking then
    // reaches reverse even when the rider keeps the bars at full lock.
    const brakingToReverse = reverse && !pedal(input.throttle);
    const pivot = hardOver && !(brakingToReverse && (state.speed < 5 || state.time-helm.pivotStartedAt >= 1));
    const ordinaryBoost = Math.max(state.superTime > 0 ? 0.10 : 0, ...boosts.keys());
    const heat = state.cafeHeat * burnStrength;
    const power = Math.max(ordinaryBoost, heat * (id === 'cafecito' ? 0.48 : 0.32));
    const waterLine=slipstream?.response(state,state,input,H,event);
    if(demo)stepEurekaTrim(course,state,input,waterLine,H,event,boost,charge);
    const ratedSpeed=nav?state.topSpeed:topSpeed;
    const rentalLimit=nav && id==='springbreaker'?ratedSpeed:governor;
    const cap = purseFactor(state) * Math.min(rentalLimit, ratedSpeed * (1 + Math.max(power, waterLine?.slingPower ?? 0))) * (zone?.kind === 'weeds' ? 0.95 : 1)*(waterLine?.efficiency??1);
    const throttle = Math.max(pedal(input.throttle), power > 0 ? 1 : 0);
    // Steering drag costs 1.5%/s at full lock. Accumulate its effect on the
    // attainable speed, so a correction still leaves the pump and boosts live.
    const scrub = !state.carveSide && !state.airborne && state.speed > .80 * ratedSpeed ?
      clamp((Math.abs(steer) - .78) / .22, 0, 1) : 0;
    const friction = state.speed * .015 * scrub;
    helm.scrubMPH = clamp(helm.scrubMPH + H * (friction - 8 * (1 - scrub)), 0, ratedSpeed * .08);
    const limit=cap-helm.scrubMPH;
    const panelCoast=coastingFromPanel(state,player,limit,brake || power>0 || state.reverseSpeed);
    if (!pivot) helm.pivotSpeed = null;
    if (pivot) {
      helm.pivotSpeed ??= state.speed;
      state.speed = approach(state.speed, Math.min(state.speed, .45 * helm.pivotSpeed), H * helm.pivotSpeed);
    } else if (brake || player.recover) state.speed = approach(state.speed, player.recover ? Math.min(24, state.speed) : 0, H * 36 * (player.recover ? 1 : brake));
    else if (throttle && !state.reverseSpeed) {
      const launch = id === 'couple' ? 0.62 + 0.38 * clamp(state.speed / 50, 0, 1) : 1;
      const thrust = Math.max(6, 24.3 - 0.225 * state.speed) * launch * (zone?.kind === 'weeds' ? 0.80 : 1);
      const panelThrust=eurekaGlide && state.glideTime>0 ? EUREKA_GLIDE_THRUST : 0;
      const extraThrust = Math.max(state.streamPower*155,panelThrust,65 * ordinaryBoost, heat * (id === 'cafecito' ? 108 : 68));
      const pull = (thrust * (waterLine?.thrust ?? 1) + extraThrust + (waterLine?.extra ?? 0))*landingThrust(player);
      const decel = panelCoast ? waterDrag(state.speed)+friction : heat ? 24 : 12;
      const accel = state.speed > limit ? decel : Math.max(0, throttle * pull - friction);
      state.speed = approach(state.speed, limit, H * accel);
    } else state.speed = approach(state.speed, 0, H * (waterDrag(state.speed) + friction));
    if(player.launch)capFlight(state);
    // Brake to a stop before dropping the reversing bucket. Both directions use the same hull sweeps.
    const astern = !state.speed && !player.recover && !state.airborne && !pivot && !pedal(input.throttle) ? 6*reverse : 0;
    state.reverseSpeed = state.speed || player.recover || state.airborne ? 0 : approach(state.reverseSpeed,astern,H*(astern ? 9 : 18));
    if(player.deflect){
      const turn=angleDifference(player.deflect.toward,state.heading);
      if(state.time>=player.deflect.until || !state.speed || state.airborne || player.deck ||
         (player.deflect.slide<=0 && Math.abs(turn)<.05))
        player.deflect=null;
      else state.heading+=clamp(turn,-5*H,5*H);
    }
    let angle = steerPlayer(input, {steer, keySteer:input.keySteer, snap, pivot, grip:zone?.kind === 'slick' ? .60 : 1}) + player.combatYaw;
    if(player.deflect && (player.deflect.slide>0 || Math.abs(angleDifference(player.deflect.toward,state.heading))>1.2)){
      angle=helm.velocity=state.velocityHeading=player.deflect.angle;
      player.deflect.slide-=state.speed*MPH*H;
    }
    state.heading+=player.combatYaw;
    let oldS = state.s, oldX = state.x;
    const travelSpeed = state.speed - state.reverseSpeed;
    const northStep = H * (travelSpeed * MPH * Math.cos(angle)+player.pushS);
    advance(state, nav ? northStep : Math.max(-state.s,northStep));
    state.x += H * (travelSpeed * MPH * Math.sin(angle) + player.push);
    if(!nav) bankContact(angle);
    guideRamp(state);
    // Integrate the normal buoyant support under the hop. The composed Y
    // enters all the existing swept contacts and never sets ramp airborne.
    state.y -= state.carveHopHeight;
    state.pitch -= state.hopPitch;
    if(nav) atlasRideHeight(state,player,oldX,oldS,input);
    else rideHeight(state, player, oldS, input);
    if(player.relocatedAt===state.time){oldX=state.x;oldS=state.s;}
    if (player.deck || state.airborne) helm.hopAt = -Infinity;
    if(demo)composeHop(helm,state);
    else {
      state.carveHopHeight = hopHeight(state.time - helm.hopAt);
      state.y += state.carveHopHeight;
    }
    state.surface = state.airborne ? 'air' : player.deck ? 'ramp' : zone?.kind || 'water';
    solidContact(state,player,oldX,oldS);
    crossingContact(state,player,oldS);
    const dx = state.x - oldX, ds = state.s - oldS;
    if (!player.tow && Math.hypot(dx, ds) > .0001) state.velocityHeading = Math.atan2(dx, ds);
    return { oldS, oldX };
  }

  function separateSkis(first,player,oldX,oldS,oldHeading,{r,hull:rivalHull,from}) {
    const {x:rivalX,s:rivalS,heading:rivalHeading}=from;
    const human=first===state;
    if(first.rootRescue || r.rootRescue)return;
    if(r.finished){
      const coast=rivalHull.finishCoast;
      if(!rivalHull.solidFinish || Math.abs(r.y-first.y)>.76 || player.tow)return;
      const shape={x:r.x,s:r.s,yaw:r.heading,width:HALF_HULL*2,length:SKI_LENGTH};
      const hit=sweepHull(shape,{x:oldX+r.x-rivalX,s:oldS+r.s-rivalS},first);
      if(!hit)return;
      const winnerStep=Math.hypot(r.x-rivalX,r.s-rivalS);
      const incomingStep=Math.hypot(first.x-oldX,first.s-oldS)+1.76*Math.abs(angleDifference(first.heading,oldHeading));
      if(coast && yieldWinner(r,coast,hit,winnerStep,incomingStep))return;
      const from={x:oldX,s:oldS}, to={x:hit.x,s:hit.s,heading:first.heading,y:first.y,airborne:first.airborne};
      if(clearFinishMove(from,to)){
        first.x=to.x;first.s=to.s;
      }else{
        // Both proposed moves were obstructed. Retry from the wet poses.
        Object.assign(first,{x:oldX,s:oldS,heading:oldHeading});
        Object.assign(r,{x:rivalX,s:rivalS,heading:rivalHeading});
        if(coast)coast.travel=Math.max(0,coast.travel-winnerStep);
      }
      return;
    }
    // The contact solver separates each tick by 2 mm. Rearm only after daylight
    // between the hulls, so rubbing the same shoulder cannot renew the boost.
    if(human && rivalHull.shoulderLatched && !sweepHull({x:r.x,s:r.s,yaw:r.heading,width:1.72,length:3.5},first,first))rivalHull.shoulderLatched=false;
    if(Math.abs(r.s-first.s)>5 || Math.abs(r.x-first.x)>4 || Math.abs(r.y-first.y)>.76 ||
       player.tow || rivalHull.tow) return;
    const shape={x:r.x,s:r.s,yaw:r.heading,width:HALF_HULL*2,length:SKI_LENGTH};
    const relativeStart={x:oldX+r.x-rivalX,s:oldS+r.s-rivalS};
    const contact=sweepHull(shape,relativeStart,first);
    if(!contact) return;
    if(human && !rules && !rivalHull.shoulderLatched && !player.pendingStrike && !rivalHull.pendingStrike &&
        !player.recover && !rivalHull.recover && shoulderContact(first,r,contact,state.time)) {
      first.shoulderBoostUntil=r.shoulderBoostUntil=state.time+powerRules.shoulder;
      boost(powerRules.shoulder,.09);
      event('shoulder-boost',first,{target:'rival',duration:powerRules.shoulder});
    }
    if(human)rivalHull.shoulderLatched=true;
    const weight=first.id==='couple'?.23:.50;
    const dx=contact.x-first.x,ds=contact.s-first.s;
    // The Fontana grid is south of Eureka's local origin. Clamping a
    // shoulder tap to zero would sweep both skis through 1.4 km of banks.
    const [south,north]=nav?circuit.limits:[0,course.length];
    first.s=clamp(first.s+ds*weight,south,north);
    r.s=clamp(r.s-ds*(1-weight),south,north);
    first.x+=dx*weight;r.x-=dx*(1-weight);
    // The bank can take up one hull's share. Transfer the rest to the hull
    // with open water so that a parallel collision cannot push either ashore.
    const px=first.x,rx=r.x;
    first.x=contactLimit(first); r.x=contactLimit(r);
    const pClip=px-first.x,rClip=rx-r.x;
    if(pClip){r.x-=pClip;r.x=contactLimit(r);}
    if(rClip){first.x-=rClip;first.x=contactLimit(first);}
    if(ds<-.003 && first.speed>r.speed+1) first.speed=approach(first.speed,r.speed,H*38);
    if(ds>.003 && r.speed>first.speed+1) r.speed=approach(r.speed,first.speed,H*38);
    solidContact(first,player,oldX,oldS);
    solidContact(r,rivalHull,rivalX,rivalS);
    crossingContact(first,player,oldS);
    crossingContact(r,rivalHull,rivalS);
    if(player.tow || rivalHull.tow) return;
    // A dock or a pylon can absorb the front boat's share of the impulse.
    // Transfer any remaining separation to the boat with room behind it.
    // Recheck each move against the bank and solid faces before accepting it.
    const playerBehind=(first.s-r.s)*Math.cos(first.heading)+(first.x-r.x)*Math.sin(first.heading)<0;
    for(let attempt=0;attempt<4;attempt++) {
      shape.x=r.x;shape.s=r.s;
      const overlap=sweepHull(shape,first,first);
      if(!overlap) return;
      const movePlayer=(attempt%2===0)===playerBehind;
      const boat=movePlayer?first:r,hull=movePlayer?player:rivalHull;
      const fromX=boat.x,fromS=boat.s;
      const sign=movePlayer?1:-1;
      boat.x+=sign*(overlap.x-first.x);
      boat.s=clamp(boat.s+sign*(overlap.s-first.s),south,north);
      boat.x=contactLimit(boat);
      solidContact(boat,hull,fromX,fromS);
      crossingContact(boat,hull,fromS);
      if(hull.tow) return;
    }
    shape.x=r.x;shape.s=r.s;
    if(sweepHull(shape,first,first)) {
      // Neither can advance or rotate into the gap this tick. Retain the
      // last traversable poses so pushing in a corner cannot phase the hulls.
      Object.assign(first,{x:oldX,s:oldS,heading:oldHeading});
      Object.assign(r,{x:rivalX,s:rivalS,heading:rivalHeading});
    }
  }

  // Hold a water-side lane until the stern clears. Keep the approach bearing
  // through the maneuver, including on the southbound leg of the circuit.
  function passBlockingHull(r, axis, hull) {
    const oncoming=circuit && Math.cos(state.heading-r.heading)<-.65;
    if (state.finished || r.airborne || state.airborne || player.tow || (!hull.passing && state.speed > 14 && !oncoming)) {
      hull.passing = null;
      return null;
    }
    const bearing = hull.passing?.bearing ?? (circuit ? r.heading : axis);
    const fx = Math.sin(bearing), fs = Math.cos(bearing);
    const dx = state.x-r.x, ds = state.s-r.s;
    const ahead = dx*fx + ds*fs, across = dx*fs - ds*fx;
    const closingSpeed=r.speed+(oncoming?state.speed:0);
    const reach = SKI_LENGTH + .95*closingSpeed*MPH;
    if (ahead < (hull.passing ? -SKI_LENGTH-1 : .5) || ahead > reach + (hull.passing ? 6 : 0) ||
        Math.abs(across) > (hull.passing ? 8 : 2.7)) {
      hull.passing = null;
      return null;
    }
    const skew = state.heading-bearing;
    const laneWidth = HALF_HULL*(1+Math.abs(Math.cos(skew))) +
      SKI_LENGTH/2*Math.abs(Math.sin(skew)) + 1.05;
    if (!hull.passing) {
      const preferred = Math.sign(-across) || Math.sign(nav?-state.atlasCursor.lateralM:(banks(state.s).center-state.x)*fs) || 1;
      for (const side of [preferred,-preferred]) {
        const x = state.x + side*laneWidth*fs, s = state.s - side*laneWidth*fx;
        const entry = {x:x-SKI_LENGTH*fx,s:s-SKI_LENGTH*fs};
        const exit = {x:x+SKI_LENGTH*fx,s:s+SKI_LENGTH*fs,heading:bearing};
        const beam = HALF_HULL*Math.abs(fs) + SKI_LENGTH/2*Math.abs(fx) + .35;
        if (![entry,exit].every(p => {
          if(nav) return nav.fits(p.x,p.s,bearing);
          const bank = raceChannelAt(course,p.s);
          return bank && p.x-beam >= bank.left && p.x+beam <= bank.right;
        })) continue;
        if (solids.some(o => o.active!==false && sweepHull(o,entry,exit))) continue;
        hull.passing = {bearing,side};
        break;
      }
      if (!hull.passing) return null;
    }
    const lateral = across + hull.passing.side*laneWidth;
    const look = clamp(ahead-SKI_LENGTH,2,9);
    return clamp(angleDifference(bearing+Math.atan2(lateral,look),r.heading)*1.9,-1,1);
  }

  // These lake and waterway races put supply wings off the glide-panel line.
  // When empty-handed the pirate can trade the centre panel for a visible cup.
  function seekWesternPickup(r,input) {
    if(r.held || r.loop.passed<3 || r.loop.missed || r.airborne || hulls.get(r).recover ||
       slipstream.state.rivalDraft>.25)return false;
    const bearing=nav.sample(r.atlasCursor.routeM+12).heading;
    const fx=Math.sin(bearing),fs=Math.cos(bearing);
    let target,reach=65;
    for(const item of westernPickups){
      if(!item.active || !item.revealed || item.kind!=='cafecito')continue;
      const dx=item.x-r.x,ds=item.s-r.s,ahead=dx*fx+ds*fs;
      if(ahead<2 || ahead>=reach || Math.abs(dx*fs-ds*fx)>16)continue;
      if(!nav.fits(r.x+dx*.5,r.s+ds*.5,Math.atan2(dx,ds)) || !nav.fits(item.x,item.s,bearing))continue;
      target=item;reach=ahead;
    }
    if(!target)return false;
    const error=angleDifference(Math.atan2(target.x-r.x,target.s-r.s),r.heading);
    if(Math.abs(error)>.9)return false;
    input.steer=clamp(error*2.8,-1,1);
    input.carve=Math.abs(error)>.29;
    const cap=freshAt(r)?78:85;
    input.pace=Math.min(input.pace,clamp(cap-48*Math.abs(error),30,cap));
    return true;
  }

  function openEnduranceReach(r) {
    if(course.id!=='gator-endurance' || r.id!=='gasparilla' || r.atlasCursor.clearedConnectors.length<2)return false;
    const m=r.atlasCursor.routeM;
    return !nav.connectors.some(d=>m>d.entryM-95 && m<d.entryM+d.span+55);
  }

  // Sight a point on the player's recorded wet track. The visible wake is
  // longer than the powered shoulder, so the pirate can line up before it.
  function followAtlasWake(r,input) {
    if(slipstream.state.wake.leader!=='player' || state.airborne || r.airborne ||
       r.loop.missed || hulls.get(r).recover || state.speed<20)return false;
    const gap=state.atlasCursor.raceM-r.atlasCursor.raceM;
    const distance=Math.hypot(state.x-r.x,state.s-r.s);
    if(gap<6 || gap>110 || distance>110)return false;
    const look=Math.min(gap-3,12+.21*r.speed);
    const ahead=nav.sample(r.atlasCursor.routeM+look);
    const trail=sampleWakeAt(state,ahead.x,ahead.s);
    if(!trail || trail.speed<20 || Math.hypot(trail.x-ahead.x,trail.s-ahead.s)>11 ||
       Math.abs(angleDifference(trail.heading,ahead.heading))>.7)return false;
    const nx=Math.cos(trail.heading),ns=-Math.sin(trail.heading);
    const lateral=(r.x-trail.x)*nx+(r.s-trail.s)*ns;
    if(!r.wakeSide)r.wakeSide=Math.abs(lateral)>1?Math.sign(lateral):1;
    const offset=r.wakeSide*(wakeShoulder(distance)+(slipstream.state.rivalDraft>=.98?3.4:0));
    const x=trail.x+nx*offset,s=trail.s+ns*offset,dx=x-r.x,ds=s-r.s;
    const bearing=Math.atan2(dx,ds),error=angleDifference(bearing,r.heading),chord=Math.hypot(dx,ds);
    if(chord<3 || Math.abs(error)>.85 || !nav.fits(x,s,bearing) ||
       !nav.fits(r.x+.5*dx,r.s+.5*ds,bearing))return false;
    // When this chord cuts a scoring plane, leave the whole ski inside it.
    const gate=r.loop.next;
    const from=(r.x-gate.x)*gate.nx+(r.s-gate.s)*gate.ns;
    const to=(x-gate.x)*gate.nx+(s-gate.s)*gate.ns;
    if(from<=0 && to>0){
      const f=-from/(to-from);
      const crossing=(r.x+f*dx-gate.x)*gate.ns-(r.s+f*ds-gate.s)*gate.nx;
      if(Math.abs(crossing)>gate.width/2-2)return false;
    }
    input.steer=clamp(2.8*error,-1,1);
    input.carve=Math.abs(error)>.29;
    const curvature=2*Math.abs(Math.sin(error))/chord;
    input.pace=Math.min(freshAt(r)?78:85,1.1/(MPH*Math.max(.001,curvature)));
    return true;
  }

  // The centreline brushes the preserve at the Messina dogleg. Cache hull
  // clearance either side of the chart and sight a little over a second ahead.
  function clearHarbourSide(r) {
    const m=r.atlasCursor.routeM,step=3,margin=SKI_LENGTH/2+HALF_HULL;
    const last=m+14+1.05*r.speed*MPH;
    for(let n=Math.max(0,Math.floor((m-6)/step));n*step<=last;n++){
      if(!harbourBanks.has(n)){
        const q=nav.sample(n*step);
        const dx=margin*Math.cos(q.heading),ds=-margin*Math.sin(q.heading);
        const port=nav.fits(q.x-dx,q.s-ds,q.heading);
        const starboard=nav.fits(q.x+dx,q.s+ds,q.heading);
        harbourBanks.set(n,Number(starboard)-Number(port));
      }
      const side=harbourBanks.get(n);
      if(side)return side;
    }
    return 0;
  }

  function steerHarbourFairway(r,input,clearSide=0) {
    if(r.loop.missed || r.airborne || hulls.get(r).recover)return false;
    const m=r.atlasCursor.routeM,look=8+.18*r.speed;
    if(m+look+20>=course.atlas.distanceM)return false;
    const target=nav.sample(m+look),exit=nav.sample(m+look+20);
    // Hold the preserve side across from the residential docks. Round the
    // inside of a sighted bend, allowing two hull lengths for a pinched bank.
    const turn=angleDifference(exit.heading,target.heading);
    const lane=Math.min(3*SKI_LENGTH,r.loop.next.width*.22);
    const corner=clamp(Math.abs(turn)/.60,0,1);
    const offset=clearSide ? clearSide*2*SKI_LENGTH : mix(-lane,Math.sign(turn)*SKI_LENGTH,corner);
    const x=target.x+offset*Math.cos(target.heading),s=target.s-offset*Math.sin(target.heading);
    const dx=x-r.x,ds=s-r.s,chord=Math.hypot(dx,ds),bearing=Math.atan2(dx,ds);
    const error=angleDifference(bearing,r.heading);
    if(Math.abs(error)>.9 || !nav.fits(x,s,bearing) || !nav.fits(r.x+dx*.5,r.s+ds*.5,bearing))return false;
    const gate=r.loop.next;
    const from=(r.x-gate.x)*gate.nx+(r.s-gate.s)*gate.ns;
    const to=(x-gate.x)*gate.nx+(s-gate.s)*gate.ns;
    if(from<=0 && to>0){
      const f=-from/(to-from);
      const across=(r.x+dx*f-gate.x)*gate.ns-(r.s+ds*f-gate.s)*gate.nx;
      if(Math.abs(across)>gate.width/2-2)return false;
    }
    input.steer=clamp(2.8*error,-1,1);input.carve=Math.abs(error)>.29;
    const curvature=2*Math.abs(Math.sin(error))/Math.max(1,chord);
    input.pace=Math.min(freshAt(r)?78:85,1.1/(MPH*Math.max(.001,curvature)));
    return true;
  }

  // Gasparilla runs wide on open reaches. Set the manoeuvre by chart station,
  // independently of the gap and camera. Sight the entry and rejoin from wet
  // water, and leave the surveyed ramp run-ups and turning gates to the pilot.
  function atlasRivalLine(r,input) {
    if(harbourBanks && r.loop.passed>=4){
      const side=clearHarbourSide(r);
      if(side && steerHarbourFairway(r,input,side))return 'bank-line';
      if(followAtlasWake(r,input))return 'draft';
      r.wakeSide=0;
      if(steerHarbourFairway(r,input))return 'fairway';
    }
    if(openEnduranceReach(r)){
      if(followAtlasWake(r,input))return 'draft';
      r.wakeSide=0;
      return 'race';
    }
    if(westernPickups && seekWesternPickup(r,input))return 'pickup';
    const c=r.atlasCursor,m=c.routeM,cell=Math.floor(m/420);
    const phase=(m-cell*420-90)/110;
    const wake=slipstream.state.wake;
    const draft=wake.leader==='player' && wake.shoulderM>0;
    if((!draft && (phase<=0 || phase>=1)) || c.branch!=='main' || r.loop.missed || r.airborne ||
       nav.connectors.some(d=>m>d.entryM-75 && m<d.entryM+d.span+40))return 'race';
    const look=8+r.speed*.15,target=nav.sample(m+look);
    const exit=nav.sample(m+look+20);
    if(Math.abs(angleDifference(exit.heading,target.heading))>.42)return 'race';
    const arc=Math.sin(Math.PI*phase),side=cell%2?-1:1;
    const crest=(wake.side||1)*(wake.shoulderM+(slipstream.state.rivalDraft>=.98?3.4:0));
    const offset=draft?clamp(c.lateralM+crest-wake.offsetM,-9,9):side*4.6*arc;
    const x=target.x+Math.cos(target.heading)*offset,s=target.s-Math.sin(target.heading)*offset;
    if(nav.docks.length) {
      // A wide wake at a finite dock-flanked gate can strand the ski inside
      // a finger pier. Leave the crest in time to enter on the pilot's line.
      const gate=r.loop.next;
      const ahead=(gate.x-r.x)*gate.nx+(gate.s-r.s)*gate.ns;
      const across=(x-gate.x)*gate.ns-(s-gate.s)*gate.nx;
      if(ahead>=0 && ahead<look+r.speed*MPH && Math.abs(across)>gate.width/2-.4 &&
         nav.docks.some(d=>Math.hypot(d.x-gate.x,d.s-gate.s)<gate.width+SKI_LENGTH))
        return 'race';
    }
    if(!nav.fits(x,s,target.heading))return 'race';
    const heading=Math.atan2(x-r.x,s-r.s),error=angleDifference(heading,r.heading);
    input.steer=clamp(error*2.8,-1,1);
    // Rate the actual chosen line; braking for a fictitious turn back to
    // centre while holding a parallel crest would make the follower drop out.
    const cap=freshAt(r)?78:85;
    const bend=Math.max(Math.abs(error),Math.abs(angleDifference(exit.heading,heading)));
    input.pace=clamp(cap-40*bend,19,cap)*(draft?1:1-.13*arc);
    return draft?'draft':'wide';
  }

  // On the Bikini main line the sampled chart changes tangent abruptly at
  // the gate, while the hull can round it on an arc. Sight both the entry
  // and the exit; 2 sin(bearing error) / chord length is the arc curvature.
  function chartedCornerPace(r,input) {
    const c=r.atlasCursor,atlas=course.atlas;
    const look=clamp(5+r.speed*.13,6,17);
    const rampRejoin=atlas.shortcut?.kind==='wet'?0:(atlas.shortcut?.rejoinM??0);
    if(c.branch!=='main' || c.routeM<rampRejoin+look ||
       c.routeM+look+20>=atlas.distanceM || r.loop.missed || r.airborne || hulls.get(r).recover)return;
    const cap=freshAt(r)?78:85;
    if(input.pace>=cap)return;
    let pace=cap;
    for(const ahead of [look,look+20]) {
      const target=nav.sample(c.routeM+ahead),dx=target.x-r.x,ds=target.s-r.s;
      const chord=Math.hypot(dx,ds),bearing=Math.atan2(dx,ds);
      const error=angleDifference(bearing,r.heading);
      if(chord<1 || Math.abs(error)>=Math.PI/2 ||
         !nav.fits(r.x+dx*.5,r.s+ds*.5,bearing))return;
      // Reserve steering authority: a stock hull can turn over 1.4 rad/s at cap.
      const curvature=2*Math.abs(Math.sin(error))/chord;
      if(curvature>0)pace=Math.min(pace,1.1/(MPH*curvature));
    }
    input.pace=Math.max(input.pace,pace);
  }

  function kingTideLine(r,input) {
    if(r.loop.missed || r.rootRescue || r.airborne)return;
    const m=r.atlasCursor.routeM;
    // Outside the shoals, round the surveyed corners at a speed the rudder can hold.
    const conservative=input.pace;
    chartedCornerPace(r,input);
    // Keep a braking reserve for the next blind turn under the mangrove canopy.
    input.pace=conservative+.52*(input.pace-conservative);
    for(const [i,z] of tide.zones.entries()){
      if(z.branch!==r.atlasCursor.branch || m<z.start-55 || m>z.end+24)continue;
      const look=8+.15*r.speed,q=nav.sample(m+look,z.branch);
      const u=clamp((m+look-z.start+55)/(z.end-z.start+79),0,1);
      const arc=Math.sin(Math.PI*u)**2,side=i%2?-1:1;
      const x=q.x+side*2.8*arc*Math.cos(q.heading),s=q.s-side*2.8*arc*Math.sin(q.heading);
      if(!nav.fits(x,s,q.heading))return;
      // Read the exposed roots on one shoulder of the channel. The opposite
      // line stays open and the inside rider can carry speed through it.
      const error=angleDifference(Math.atan2(x-r.x,s-r.s),r.heading);
      input.steer=clamp(error*2.8,-1,1);input.carve=Math.abs(error)>.29;
      const point=z.points[Math.floor(z.points.length/2)];
      const width=tideWidth(tide,z,point,side,state.time);
      const margin=clamp((z.openHalf-width)/(z.openHalf-z.closedHalf),0,1);
      input.pace=Math.min(input.pace,(freshAt(r)?78:85)-arc*(9+13*margin));
      return;
    }
  }

  function driveRival(r,rivalHull) {
    const field=r.paceFactor*(1+r.band);
    if (r.finished) {
      if(rivalHull.finishCoast){
        coastWinner(r,rivalHull.finishCoast,H);
        floatHull(r,rivalHull,{});
        r.lean=follow(r.lean,0,5);
      }
      return;
    }
    if (pullFromRoots(r,rivalHull) || towCrossing(r,rivalHull)) return;
    rememberCrossing(r,rivalHull);
    r.cafeTime=Math.max(0,r.cafeTime-H);
    r.cafeHeat=r.cafeTime/(r.burnDuration||powerRules.cup);
    r.superTime=Math.max(0,r.superTime-H);
    const readyItemAfter=demo ? .85 : 1.65;
    if (r.held && state.time-r.heldAt>=readyItemAfter && !r.airborne && !rivalHull.recover &&
        (r.held!=='stink' || Math.hypot(state.s-r.s,state.x-r.x)<35)) spendItem(r);
    if(!rules && r.charge>=1 && !r.superTime) {
      r.charge=0;r.superTime=powerRules.super;event('super',r,{duration:powerRules.super});
    }
    const glideExit=eurekaGlide && r.glideTime>0 ? EUREKA_GLIDE_POWER : 0;
    const sling=demo && r.slingUntil>state.time ? .23 : 0;
    const rivalPower=Math.max(r.streamPower,r.cafeHeat*(r.burnStrength||1)*.32,r.superTime>0?.1:0,glideExit,sling);
    let oldS = r.s, oldX=r.x;
    const b = nav?null:banks(r.s), axis=nav?nav.sample(r.atlasCursor.routeM,r.atlasCursor.branch).heading:tangent(r.s);
    const passSteer = passBlockingHull(r,axis,rivalHull);
    const target=closestRacer(racers,r);
    const near=!rules && target && passSteer===null && Math.hypot(target.s-r.s,target.x-r.x)<4.5 && !target.airborne && !r.airborne;
    const liningUp=near && state.time>=rivalHull.aiStrikeReady-1 && target.speed>16 && !rivalHull.recover;
    const shoulder=r.shoulderBoostUntil>state.time?.09:0;
    if (circuit) {
      const input=nav?nav.pilot(r):circuitPilot(r);
      if(nav){
        const following=tide && slipstream.state.wake.leader==='player' && slipstream.state.wake.shoulderM>0 &&
          !tide.zones.some(z=>z.branch===r.atlasCursor.branch && r.atlasCursor.routeM>z.start-55 && r.atlasCursor.routeM<z.end+24);
        const action=demo?'race':(!rules || following) && passSteer===null?atlasRivalLine(r,input):'race';
        if(demo){
          input.pace*=cruiseScale;
          demoRivalInput(course,nav,r,input,state.time);
        }
        if(passSteer===null && action==='race') {
          if(tide)kingTideLine(r,input);
          else if(course.id==='bikini' || openEnduranceReach(r))chartedCornerPace(r,input);
        }
        if((action==='wide' || action==='pickup') && slipstream.state.rivalAction!==action)event('rival-opening',r,{action});
        slipstream.state.rivalAction=action;
      }
      if (passSteer!==null) {
        input.steer=passSteer;
        input.carve=Math.abs(input.steer)>.24;
      }
      const waterLine=slipstream.response(state,r,{throttle:!rivalHull.recover,steer:input.steer},H,event);
      const cap=purseFactor(r)*(1+Math.max(rivalPower,waterLine.slingPower));
      const pace=input.pace*(demo?1:cruiseScale)*(r.glideTime>0?1+glidePower:1)*cap*(1+shoulder)*field
        *waterLine.efficiency*(rivalHull.recover ? .66 : 1);
      const itemThrust=demo?Math.max(65*rivalPower,68*r.cafeHeat*(r.burnStrength||1)):65*rivalPower;
      const thrust=(field*Math.max(6,24.1-r.speed*.225)+65*shoulder+Math.max(itemThrust,155*r.streamPower))*waterLine.thrust+waterLine.extra;
      r.speed=approach(r.speed,pace,H*(r.speed>pace?36:thrust*landingThrust(rivalHull)));
      if(rivalHull.launch)capFlight(r);
      if(r.loop.returning) returnBow(r,input,H);
      else turnHull(r,input.steer,input.carve,H,r.turnRateMultiplier);
      r.heading+=rivalHull.combatYaw;
      r.lean=follow(r.lean,input.steer,12);
      const nextX=r.x+H*(r.speed*MPH*Math.sin(r.heading)+rivalHull.push);
      r.x=nav?nextX:clamp(nextX,b.left+HALF_HULL,b.right-HALF_HULL);
      advance(r,H*(r.speed*MPH*Math.cos(r.heading)+rivalHull.pushS));
    } else {
      const deck = ramps.find(o => r.s >= o.s - 35 && r.s <= o.lipS + 3);
      const lane = b.center + Math.min(2.1, b.width / 4);
      const plan=drag?.rivalPlan(state,b,deck,r);
      const targetX = deck ? deck.x : liningUp ? target.x : plan?.lane??lane;
      if(plan && plan.action!==state.drag.rivalAction) {
        state.drag.rivalAction=plan.action;
        if(plan.action!=='race') event('rival-opening',r,{action:plan.action});
      }
      const waterLine=drag?.response(state,r,{throttle:!rivalHull.recover,steer:passSteer??Math.sign(targetX-r.x)},H,event);
      const dragCap = purseFactor(r) * (1 + Math.max(rivalPower, waterLine?.slingPower ?? 0));
      const pace = rivalHull.recover ? 22 : (r.glideTime>0 && !glideExit?1+glidePower:1) * dragCap*(baseCap + (r.id === 'mick' ? 2.5 : 0) - 1.2)
        * (1+shoulder)*(plan?.efficiency??1)*(waterLine?.efficiency??1)*field;
      const panelCoast=coastingFromPanel(r,rivalHull,pace,rivalPower>0 || shoulder>0);
      const motor=field*Math.max(6,24.1-r.speed*.225)+Math.max(155*r.streamPower,glideExit?EUREKA_GLIDE_THRUST:0,65*(shoulder+rivalPower));
      const decel=panelCoast?waterDrag(r.speed):19;
      r.speed=approach(r.speed,pace,H*(plan && r.speed>pace?decel:motor*(waterLine?.thrust??1)+(waterLine?.extra??0)));
      if(rivalHull.launch)capFlight(r);
      const speed=r.speed*MPH;
      let vx,forward;
      if(passSteer!==null) {
        const heading=turnHull(r,passSteer,Math.abs(passSteer)>.24,H);
        vx=speed*Math.sin(heading);
        forward=speed*Math.cos(heading);
      } else {
        const steeringVelocity=speed*Math.sin(axis)+clamp(2.5*(targetX-r.x),-5,5);
        vx=drag?clamp(steeringVelocity,-.76*speed,.76*speed):steeringVelocity;
        // Lateral travel spends the same available speed on a wide or attacking drag line.
        forward=drag?Math.sqrt(Math.max(0,speed**2-vx**2)):speed*Math.cos(axis);
        r.heading=Math.atan2(vx+rivalHull.push,Math.max(1,forward));
      }
      if(rivalHull.combatYaw){
        const cs=Math.cos(rivalHull.combatYaw),sn=Math.sin(rivalHull.combatYaw);
        [vx,forward]=[vx*cs+forward*sn,forward*cs-vx*sn];
        r.heading+=rivalHull.combatYaw;
      }
      r.x = clamp(r.x + H * (vx+rivalHull.push), b.left + HALF_HULL, b.right - HALF_HULL);
      advance(r, H * forward);
    }
    if(!nav && r.x!==bankLimit(r) && !enterPoolFlight(r,rivalHull,r.heading)) r.x=bankLimit(r);
    guideRamp(r);
    if(nav) atlasRideHeight(r,rivalHull,oldX,oldS,{});
    else rideHeight(r, rivalHull, oldS, {});
    if(rivalHull.relocatedAt===state.time){oldX=r.x;oldS=r.s;}
    solidContact(r,rivalHull,oldX,oldS);
    crossingContact(r,rivalHull,oldS);
    const alongside=liningUp && !rivalHull.pendingStrike && !rivalHull.tow && !hulls.get(target).tow &&
      r.wobbleUntil<=state.time && strikeRange(r,target).close;
    if(!alongside || rivalHull.mark!==target)rivalHull.alongsideSince=null;
    rivalHull.mark=target;
    if(alongside){
      rivalHull.alongsideSince??=state.time;
      if(state.time>=rivalHull.aiStrikeReady && (!slipstream || state.time-rivalHull.alongsideSince>=.30)){
        windUp(r,rivalHull,target,rivalHull.nextAiStrike);
        rivalHull.aiStrikeReady=state.time+.95;
      }
    }
  }

  function clearFinishMove(from,to) {
    if (clearRibbonLane && rivalHull.solidFinish) return clearRibbonLane(from,to);
    // Commercial sprints end at the last surveyed section. Use the same
    // full-hull side limits and station cap as their ordinary drive.
    const wet=finishWater ? finishWater.fits(to.x,to.s,to.heading)
      : to.s>=0 && to.s<=course.length && contactLimit(to)===to.x;
    if(!wet)return false;
    return !solids.some(o=>{
      if(!nav && (o.active===false || (to.airborne && to.y-.25>(o.topY??.70))))return false;
      return sweepHull(o,from,to);
    });
  }

  // The timing plane cuts the resolved step. Pinning only the finisher to
  // that plane can put its stern inside a following bow at the end of the step.
  function placeAtStripe(rider,crossing) {
    const other=rider===state ? state.rival : state;
    const timingHull={x:crossing.x,s:finishS,yaw:crossing.heading,width:2*HALF_HULL,length:SKI_LENGTH};
    const hit=Math.abs(rider.y-other.y)<=.76 && sweepHull(timingHull,other,other);
    if(hit){
      // While the player is racing, keep the two resolved endpoints. At the
      // player's flag, the trailing ski can rest against the scored hull if
      // there is room. Neither placement can advance or cancel a rival flag.
      if(rider!==state || other.finished || other.s>=finishS || hit.s>=finishS)return;
      const to={x:hit.x,s:hit.s,heading:other.heading,y:other.y,airborne:other.airborne};
      if(!clearFinishMove(other,to))return;
      other.x=to.x;
      other.s=to.s;
    }
    rider.x=crossing.x;
    rider.s=crossing.s;
  }

  function crossesFinishMark(rider,hull,oldX,oldS) {
    if(!(oldS < finishS && rider.s >= finishS) || rider.reverseSpeed>0 || Math.cos(rider.heading)<=0 ||
       hull.tow || hull.relocatedAt===state.time)return false;
    const fraction=(finishS-oldS)/(rider.s-oldS);
    const x=mix(oldX,rider.x,fraction);
    if(Math.abs(x-finishMark.x)>finishMark.width/2)return false;
    const crossing={x,s:finishS,heading:rider.heading,airborne:rider.airborne,y:rider.y};
    if(!clearFinishMove(crossing,crossing))return false;
    rider.finishPose=Object.freeze({x,s:finishS});
    placeAtStripe(rider,crossing);
    rider.finishTime=state.time-H+fraction*H;
    return true;
  }

  function onFinishWater(rider,hull) {
    return !rider.airborne && !rider.rootRescue && !hull.deck && !hull.tow && rider.surface !== 'tow';
  }

  function scoreCircuit(rider,hull,oldX,oldS,wasGrounded) {
    const lap = rider.loop;
    if (finishRibbon && lap.next === finishRibbon && lap.lap === circuit.laps) {
      const grounded = wasGrounded && onFinishWater(rider,hull) && hull.relocatedAt !== state.time;
      if (lap.passed !== circuit.gates.length * circuit.laps - 1 ||
          !canCrossFinishRibbon(finishRibbon,clearRibbonLane,rider,oldX,oldS,grounded)) {
        // Keep updating navigation. A zero-length scoring segment cannot earn
        // the gate, and the pilot can turn back for a legal forward approach.
        lap.missed = true;
        oldX = rider.x;
        oldS = rider.s;
      }
    }
    if(nav) {
      const passed=rider.loop.passed;
      nav.score(rider,oldX,oldS,state.time,H,event);
      rider.topSpeed=atlasTopSpeed(rider);
      if(rider===state && rider.loop.passed>passed){charge(.12);state.score+=50;}
      else if(harbourBanks && rider.id===rivalId && !rider.superTime && rider.loop.passed>passed){
        rider.charge=Math.min(1,rider.charge+.12);
      }
      return;
    }
    const [south,north]=circuit.limits;
    if (!rider.loop.returning && (rider.s<south || rider.s>north)) {
      rider.loop.returning=true;
      event('off-course',rider,{gate:rider.loop.next.name},rider===state?'Outside circuit · Turn back':'');
    }
    if (rider.loop.returning) {
      rider.loop.distance=Math.hypot(rider.x-rider.loop.next.x,rider.s-rider.loop.next.s);
      if(rider.s>south+3 && rider.s<north-3) rider.loop.returning=false;
      return;
    }
    const passed=rider.loop.passed;
    checkGate(rider,oldX,oldS,circuit,state.time,H,event);
    if(rider===state && rider.loop.passed>passed) {charge(.12);state.score+=50;}
  }

  function indexObjects(){
    while(indexedObjects<state.objects.length){
      const o=state.objects[indexedObjects++];
      if(o.deployed || o.kind==='buoy')hazards.push(o);
      else if(o.kind==='weeds' || o.kind==='slick')zones.push(o);
    }
  }
  function objects(oldS, oldX) {
    indexObjects();
    for (const o of hazards) {
      if (!o.active) continue;
      if (o.deployed) {
        if (state.time >= o.expires) o.active = false;
        else {
          if(o.throw){
            const flight=o.throw,age=state.time-flight.start;
            const x=o.x+H*flight.vx,s=o.s+H*flight.vs;
            if(!nav.wetAt(x,s)){o.active=false;continue;}
            o.x=x;o.s=s;
            const t=clamp(age/flight.flight,0,1);
            o.heightAboveWater=.3+2.5*4*t*(1-t);
            if(t<1)continue;
            delete o.throw;o.heightAboveWater=0;
          }
          const actor=racers.find(r=>r.id===o.ownerId)??(o.owner==='rival'?state.rival:state);
          const victim=racers.find(r=>r!==actor && !r.finished && !r.airborne && !hulls.get(r).tow && contains(o,r.s,r.x));
          if(!victim)continue;
          const hull=hulls.get(victim);
          if(!victim.finished && !victim.airborne && !hull.tow && contains(o,victim.s,victim.x)){
            o.active=false;
            if(victim.strikeImmuneUntil<=state.time+1e-9 && !hull.invincible && !hull.recover) {
              const side=Math.sign((victim.x-o.x)*Math.cos(victim.heading)-(victim.s-o.s)*Math.sin(victim.heading))||1;
              const speeds=takeCombatHit(actor,victim,side,state.time,true,demo);
              sideImpulse(hull,side*8*(victim===state?pushResponse:1),victim.heading);
              if(actor===state)state.score+=125;
              event('stink-hit',actor,{hit:true,target:victim===state?'player':'rival',targetId:victim.id,actorId:actor.id,
                modelId:actor.modelId??actor.id,signature:'Stink Bomb',label:'Stink Bomb',targetPose:contactPose(victim),side,objectId:o.id,...speeds},'Direct stink hit');
              damage(victim,hull,1,0,'Stink Bomb');
            }
          }
        }
        continue;
      }
      if (o.kind === 'buoy' && crosses(oldS, state.s, o.s) && !impacts.has(o.id)) {
        impacts.add(o.id);
        const x = mix(oldX, state.x, (o.s - oldS) / (state.s - oldS));
        const correct = (o.side === 'left' ? o.x - x : x - o.x) > HALF_HULL;
        if (correct) {
          charge(0.20);
          state.score += 50;
        } else state.charge = Math.max(0, state.charge - 0.20);
        event('buoy', state, { correct, side: o.side, objectId: o.id }, correct ? 'Buoy cleared' : 'Missed buoy');
        continue;
      }

    }
  }

  function navigableLine(deck) {
    // A line must start on the actual deck and finish in its authored landing
    // corridor on surveyed water. The street gap itself is crossed in flight.
    const landingS = (deck.landingStart + deck.landingEnd) / 2;
    if (!(deck.width >= 2 * HALF_HULL && deck.height > 0 && deck.lipS < landingS
      && deck.landingWidth >= 2 * HALF_HULL && landingS <= course.length)) return null;
    const entry = raceChannelAt(course, deck.s), landing = raceChannelAt(course, landingS);
    if (!entry || !landing) return null;
    const landingX = banks(landingS).center + deck.laneOffset;
    if (deck.x - HALF_HULL < entry.left || deck.x + HALF_HULL > entry.right ||
        landingX - HALF_HULL < landing.left || landingX + HALF_HULL > landing.right) return null;
    return { objectId: deck.id, kind: 'ramp', s: deck.s, x: deck.x, landingS, landingX };
  }

  function updateShortcut() {
    const line = !state.finished && !state.airborne && !player.recover &&
      rampLines.find(line => line.s > state.s && line.s - state.s <= 100);
    if (!line) { state.shortcutHint = null; return; }
    const dx = line.x - state.x;
    const side = Math.abs(dx) < 1 ? 'ahead' : dx < 0 ? 'left' : 'right';
    const distance = line.s - state.s;
    const text = 'Ramp ' + side + ' · ' + Math.ceil(distance) + ' m';
    const firstSight = state.shortcutHint?.objectId !== line.objectId;
    state.shortcutHint = { ...line, distance, side, text };
    if (firstSight) event('shortcut-hint', state, { objectId: line.objectId, entryS: line.s,
      entryX: line.x, landingS: line.landingS, landingX: line.landingX, distance, side, text }, text);
  }

  function riderFlavor() {
    if(rules)return;
    if(coach && nav && course.atlas.shortcut) {
      const cut=course.atlas.shortcut,c=state.atlasCursor,distance=cut.forkM-c.routeM;
      if(c.branch==='main' && distance>0 && distance<=130){
        const q=nav.sample(cut.forkM+20,'shortcut'),p=nav.sample(cut.forkM);
        const side=(q.x-p.x)*Math.cos(p.heading)-(q.s-p.s)*Math.sin(p.heading)<0?'left':'right';
        const text='Shortcut '+side+' · '+Math.ceil(distance)+' m';
        if(!state.shortcutHint)event('shortcut-hint',state,{objectId:'atlas-fork',distance,side,text},text);
        state.shortcutHint={objectId:'atlas-fork',distance,side,text,x:q.x,s:q.s};
      }else state.shortcutHint=null;
    }else if(id==='charter' || coach)updateShortcut();
    if (state.finished || player.recover || state.time < nextFlavor || state.speed < 28) return;
    if (id === 'realtor' && !state.rival.finished && !rivalHull.recover &&
        Math.hypot(state.rival.s - state.s, state.rival.x - state.x) <= 12) {
      const lines = ['See that canal lot? I can get you a showing after the finish.',
        'Waterfront frontage! Wave if you want the listing.'];
      const text = lines[flavorCount++ % lines.length];
      event('dialogue', state, { speaker: id, target: 'rival', text }, text);
      nextFlavor = state.time + 14;
    } else if (id==='lokolou' && !state.airborne && Math.abs(state.lean)<.25) {
      state.tauntTime=1.25;
      event('taunt',state,{emote:'rap',duration:1.25},'Fresh cut. Your turn.');
      nextFlavor=state.time+15;
    } else if (id === 'couple' && !state.airborne && !player.deck && Math.abs(state.lean) < 0.18) {
      state.tauntTime = 1.4;
      event('taunt', state, { emote: 'twerk', seat: 'rear', duration: state.tauntTime });
      nextFlavor = state.time + 14;
    }
  }
  function scoreOpponent({r,hull:rivalHull,from,grounded:rivalGrounded}){
    const {x:rivalX,s:rivalS}=from;
    checkGlides(r,rivalHull,rivalX,rivalS);
    if(!r.finished) {
      if(circuit) scoreCircuit(r,rivalHull,rivalX,rivalS,rivalGrounded);
      else if(finishMark ? crossesFinishMark(r,rivalHull,rivalX,rivalS) : r.s>=finishS) {r.finished=true;r.finishTime??=state.time;}
      else r.finishTime=null;
      if(r.finished){
        rivalHull.finishCoast=planFinishCoast(course,finishWater,solids,r,finishMark,clearRibbonLane);
        // A grounded sprint winner remains solid when there is no stopping
        // strip. A commercial winner is already at the physical end cap.
        const groundedSprint=!circuit && (finishMark || course.commercial) && !r.airborne && !rivalHull.deck && !rivalHull.tow;
        if(rivalHull.finishCoast || finishRibbon || groundedSprint){
          rivalHull.solidFinish=true;
          if(!rivalHull.finishCoast)r.speed=0;
          r.finishPose??=Object.freeze({x:r.x,s:r.s});
          rivalHull.combatYaw=0;
          rivalHull.pendingStrike=null;
          if(player.pendingStrike?.targetId===r.id)player.pendingStrike=null;
          for(const o of state.objects)if(o.deployed && o.ownerId===r.id)o.active=false;
        }
      }
    }
  }
  function tick(input) {
    // A tilt hold can cross its threshold and lift between motor ticks.
    // Honor that entry once, then let the normal release path take over.
    if(pendingCarveDirection){
      if(!input.carve)input={...input,carve:true,carveDirection:pendingCarveDirection};
      pendingCarveDirection=0;
    }
    state.time = ++ticks * H;
    indexObjects();
    updateBand(ticks);
    slipstream?.begin(state,event);
    advanceRampTimers(state,player.rampControls,state.time);
    tickHull(state, player);
    for(const {r,hull} of opponents){
      advanceRampTimers(r,hull.rampControls,state.time);
      tickHull(r,hull);
    }
    if (state.time >= messageUntil) state.message = '';
    state.superTime = Math.max(0, state.superTime - H);
    state.tauntTime = Math.max(0, state.tauntTime - H);
    state.cafeTime = Math.max(0, cafeEndTick - ticks) * H;
    state.cafeHeat = clamp(state.cafeTime / burnDuration, 0, 1);
    for (const [power, end] of boosts) if (end <= state.time) boosts.delete(power);
    state.boostTime = Math.max(state.cafeTime, Math.max(state.time, ...boosts.values()) - state.time);
    const controlDeck=nav && player.deck
      ? {lipS:state.s-nav.local(player.deck,state.x,state.s).along}:player.deck;
    if(demo)demoJump(input);
    sampleRampControls(state, player.rampControls, input, edges, state.time, controlDeck);
    if(demo && edges.has('jump') && showboat(state,input.steer,state.time))
      event('showboat',state,{objectId:state.trick.objectId});
    if (rivalHull.solidFinish) { edges.delete('bash'); edges.delete('kick'); }
    if (edges.size) useActions();
    edges.clear();
    if(demo)wildlife();
    for (const animal of gators) advanceGator(animal,state.s,state.rival.s,state.waveTime);
    const oldHeading=state.heading,playerGrounded=finishRibbon && onFinishWater(state,player);
    const {oldS,oldX}=state.finished?{oldX:state.x,oldS:state.s}:drivePlayer(input);
    for(const o of opponents){
      const {r,hull,from}=o;
      from.x=r.x;from.s=r.s;from.heading=r.heading;
      o.grounded=finishRibbon && onFinishWater(r,hull);
      driveRival(r,hull);
      if(hull.relocatedAt===state.time){from.x=r.x;from.s=r.s;}
    }
    for(let i=0;i<opponents.length;i++){
      const o=opponents[i],{r,hull,from}=o;
      if(!state.finished)separateSkis(state,player,oldX,oldS,oldHeading,o);
      for(let j=i+1;j<opponents.length;j++){
        const other=opponents[j];
        if(!r.finished)separateSkis(r,hull,from.x,from.s,from.heading,other);
        else if(!other.r.finished)separateSkis(other.r,other.hull,other.from.x,other.from.s,other.from.heading,o);
      }
    }
    if(nav){
      if(!state.finished){
        atlasBank(state,player,oldX,oldS,oldHeading);
        if(demo)releaseShore(oldX,oldS);
      }
      for(const {r,hull,from} of opponents)if(!r.finished)atlasBank(r,hull,from.x,from.s,from.heading);
    }else if(finishMark){
      containRunout(state,oldX,oldS,oldHeading);
      for(const {r,from} of opponents)containRunout(r,from.x,from.s,from.heading);
    }
    if (state.reverseSpeed) {
      const asternM=(oldX-state.x)*Math.sin(state.heading)+(oldS-state.s)*Math.cos(state.heading);
      if (asternM < .00001) state.reverseSpeed=0;
    }
    if(tide)for(const rider of racers)checkRoots(rider,hulls.get(rider));
    for(const actor of racers){
      const hull=hulls.get(actor);
      if(!hull.pendingStrike)continue;
      const target=racers.find(r=>r!==actor && r.id===hull.pendingStrike.targetId);
      if(target)resolveStrike(actor,hull,target,hulls.get(target));
    }
    if(state.balls.length || state.waterPulse)stepSpecials();
    checkGlides(state,player,oldX,oldS);
    for(const o of opponents)scoreOpponent(o);
    objects(oldS,oldX);
    if(!rules)stepPickups(state,{x:oldX,s:oldS},starts,event);
    if(state.finished){
      recordRaceWakes(state);
      slipstream?.currentWake(state);
      return;
    }
    if (circuit) scoreCircuit(state,player,oldX,oldS,playerGrounded);
    const crossedMark=finishMark && crossesFinishMark(state,player,oldX,oldS);
    state.progress = circuit ? state.loop.progress : raceProgress(course, state.s, startS, finishS);
    if(finishMark && !crossedMark)state.progress=Math.min(.999999,state.progress);
    if(!nav) state.width=raceChannelAt(course,state.s)?.width??0;
    else if(ticks%60===0) {
      const c=state.atlasCursor;
      state.width=nav.wetAt(state.x,state.s)?nav.spanAt(state.x,state.s,nav.sample(c.routeM,c.branch).heading):0;
    }
    if (circuit ? state.finished : finishMark ? crossedMark : state.s >= finishS) {
      state.finished = true;
      state.finishTime??=state.time;
      state.place=1+state.rivals.filter(r=>r.finished && r.finishTime<state.finishTime).length;
      event('finish', state, { place: state.place }, ['','First','Second','Third','Fourth'][state.place]+' across');
    } else if(!circuit) state.finishTime=null;
    focusOpponent();
    updateActions();
    if(rivalHull.solidFinish){state.inReach=false;state.actionReady.strike=state.actionReady.kick=false;}
    riderFlavor();
    if(demo)updateDemoDuel(course,state,input,event,boost,charge,state.held==='stink' && canThrowAt(state,state.rival));
    recordRaceWakes(state);
    slipstream?.currentWake(state);
  }
  function step(dt, input = {}) {
    if (!Number.isFinite(dt) || dt < 0 || state.finished) return state;
    if (!started) {
      started = true;
      remainder = 0; // A fraction of an idle tick is never charged to the race.
    }
    for (const action of ACTIONS) {
      if (input[action]) {
        if (!heldActions.has(action)) {
          // Zero-time presses can arrive between ticks. Aim at the press,
          // even if the phone returns to neutral before the next step.
          if((action==='bash'||action==='kick') && !edges.has(action))
            strikeSides[action]=Math.sign(input.strikeSide)||0;
          if(action==='carve' && input.carveDirection)pendingCarveDirection=input.carveDirection;
          edges.add(action);
        }
        heldActions.add(action);
      } else heldActions.delete(action);
    }
    return integrate(dt, input);
  }
  function idle(dt) {
    if (started || !Number.isFinite(dt) || dt < 0) return state;
    return integrate(dt);
  }
  function integrate(dt, input) {
    remainder += dt;
    // Keep the fractional tick and input edges across render frames. A slow
    // frame advances the same ticks as several short ones, with no discarded time.
    const count = Math.floor((remainder + 1e-12) / H);
    remainder = Math.max(0, remainder - count * H);
    for (let i = 0; i < count && !state.finished; i++) {
      state.waveTime = ++waveTicks * H;
      if (started) tick(input);
      else {
        floatHull(state, player, {});
        for(const {r,hull} of opponents)floatHull(r,hull,{});
      }
    }
    return state;
  }
  reset();
  function prepareLaunch(dt,input={},remaining=0) {
    if(!started && (drag || demo)) slipstream.prepare(dt,input,remaining);
  }
  // A timing replay can keep the other clocks running after a player
  // win. Retire the scored hull, leave the field racing with no band, and
  // never extrapolate finish times from speed or the remaining metres.
  function runOutField(seconds){
    if(!demo || !state.finished || !Number.isFinite(seconds))return;
    for(let i=0;i<seconds/H && opponents.some(o=>!o.r.finished);i++){
      state.waveTime=++waveTicks*H;
      tick({});
    }
  }
  return { state, step, idle, reset, prepareLaunch, runOutField, wakeFootprint:nav?.wakeFootprint };
}
