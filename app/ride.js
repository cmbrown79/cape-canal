import {fillFieldPicker} from './field-picker.js';
import {firstRide} from "./first-ride.js";
import {shellAward} from './shell-award.js';
import {customShop} from './haji-shop.js';
import * as T from '../vendor/three.module.js';
import { view, readData, query, resolveLightState } from './common.js';
import { fillCoursePicker, selectCourse, courseURL, riderPageURL, bestTimeKey } from './commercial-courses.js';
import { dressCrossing } from './crossing.js';
import {cups,resolveFieldClass,recordFieldWin,progressStorage,cupItinerary,cupEntry,recordedCupPlace,cupRaceURL,withCupLock,classifyCup,canSelectRider,canFreeRideCourse,onCupProgressChanged} from './cups.js';
import { rideResolution } from './ride-resolution.js';
import { setCrossingCamera, createCrestCamera, eurekaChaseRoom } from './crossing-camera.js';
import {royalRescueCamera} from './royal-rescue-camera.js';
import {oldWaterRules} from './old-water-race.js';
import {atlasGuide} from './atlas-instruments.js';
import { createWorld } from './world.js';
import {createRaceOfficial,bookResults,classifiedBook,motelReceipts,frameOfficialGrid} from './race-official.js';
import { createRace, FIXED_STEP, raceChannelAt } from './race.js';
import {markedSprintFinish} from './finish-coast.js';
import {closeHarbourFlags,showHarbourFinishPhoto} from './harbour-finish-photo.js';
import { advanceToSignatureShot, createRaceVisuals, onWaveClock } from './race-visuals.js';
import { circuitCourse, angleDifference } from './loop.js';
import { placeCircuitMarks, markActiveOpening } from './loop-marks.js';
import { motor } from './sound.js';
import { bindReplayWake } from './race-wake.js';
import { impactPlayback } from './impact-playback.js';
import {flagGap,raceInstruments} from './race-instruments.js';
import { createWipeoutReplays } from './wipeout-replays.js';
import { resolveRider, roster, festivalGuest } from './roster.js';
import { byId, createRideHUD, createRiderPicker, riderName, stamp } from './ride-hud.js';

import { createBindings } from './ride-controls.js';
import { installRideDevices } from './ride-devices.js';

const store=progressStorage();
const fieldClass=resolveFieldClass(query.get('cc'),store);
const originalEureka=['start','shot','action','festival','cup','atlas-review'].some(key=>query.has(key));
const requestedCourse=selectCourse(query.get('course') ?? (originalEureka?'eureka':'eureka-demo'));
const entry=cupEntry(query,query.get('course'),store,{allowPractice:true});
const finalCup=cups.at(-1);
const privateFinal=!entry && !canFreeRideCourse(requestedCourse.id,store);
const selected=privateFinal?selectCourse(null):requestedCourse;
const demo=selected.id==='eureka-demo';
const countdownLength = selected.layout ? 2 : 3;
const requestedShot = query.get('shot');
const shot = selected.id === 'eureka' ? requestedShot : !selected.atlas && !selected.layout && requestedShot === 'site' ? 'site' : null;
const siteShot = selected.id !== 'eureka' && shot === 'site';
const pinned = siteShot || /^E[1-8]$/.test(shot);
const wildChase = ['E3', 'E7', 'E8'].includes(shot);

// Play actual fixed-step inputs until the selected move connects or the pickup
// fires. The frozen frame retains the event, pose and race HUD for inspection.
function seekAction(race, action, age) {
  race.idle(countdownLength);
  const st = race.state;
  if (action !== 'cafecito') {
    // Swing earlier on the slow tandem or before the tablet rider drifts away.
    const runUp = { couple: .10, ipadkid: 1 }[st.id] ?? 1.90;
    race.step(runUp, { throttle: true });
    return advanceToSignatureShot(race, action === 'kick' ? 'kick' : 'bash', query.has('age') ? age : undefined);
  }
  const cup = st.objects.find(o => o.kind === 'cafecito' && o.s > st.s);
  if (!cup) throw new Error('Replay needs a cafecito pickup on the chosen reach');
  while (!st.finished && st.s <= cup.s + cup.length) {
    const before = st.events.length;
    const steer = T.MathUtils.clamp((cup.x - st.x) * .12, -.45, .45);
    race.step(FIXED_STEP, { throttle: true, steer, item: st.held === 'cafecito' });
    const event = st.events.length > before && st.events.slice(before).find(e => e.kind === 'item' && e.item === 'cafecito' && e.actor === 'player');
    if (event) {
      race.step(age, { throttle: true });
      return event;
    }
  }
  throw new Error('Replay missed the cafecito pickup on the chosen reach');
}

const boot=window.rideBoot;
// A single long construction task can collapse all five updates into one
// paint. Yield the main thread at real work boundaries, with no frame wait.
async function showStage(name,message){
  boot.step(name,message);
  if(!demo || !document.getElementById('studio-mark'))return;
  if(globalThis.scheduler?.yield)await scheduler.yield();
  else if(typeof MessageChannel==='function')await new Promise(resolve=>{
    const {port1,port2}=new MessageChannel();
    port1.onmessage=()=>{port1.close();port2.close();resolve()};
    port2.postMessage(null);
  });
}
async function start() {
  if(boot.failed)return;
  if(privateFinal){location.replace(riderPageURL('cups.html?cup='+finalCup.id,location.href));return;}
  boot.step('course data','Opening ' + selected.label + '…');
  const pending=demo ? boot.demoData : null;
  const data=name=>pending?.get(name) ?? readData(name);
  const [gis, config, layout, demoScenery, encounterKit, demoGuidance] = await Promise.all([data(selected.data), data('site'),
    selected.layout ? data(selected.layout) : null, demo ? data('eureka') : null,
    demo ? pending?.get('encounters') ?? import('./eureka-encounters.js') : null,
    demo ? pending?.get('guidance') ?? import('./eureka-guidance.js') : null]);
  pending?.clear();
  if(boot.failed)return;
  if(demo){
    await showStage('lots','Placing the shoreline…');
    if(boot.failed)return;
  }
  const loaded = demo ? encounterKit.decorateEurekaDemo(gis) : layout ? circuitCourse(gis,layout) : gis;
  const oldWater=oldWaterRules(loaded);
  const reviewTake=loaded.atlas && query.get('atlas-review');
  // Reproduce each filed ride on the actual course its inputs were signed against.
  const archive=reviewTake && !oldWater && !demo ? await import('./atlas-replay.js') : null;
  const recordedCourse=archive ? await archive.loadAtlasRecording(loaded.id,reviewTake) : null;
  const course=recordedCourse?.geometry ?? (oldWater && oldWater!==loaded.oldWater?{...loaded,oldWater}:loaded);
  const dragFinish=markedSprintFinish(course);
  if (!oldWater && !course.raceDressing?.objects?.length) throw new Error(course.name + ' has no authored race placements');
  document.title = course.name + ' · Cape Canal';
  byId('track-name').textContent = course.name;
  const waterLabel = course.waterLabel || (course.waterType === 'FRESH' ? 'Freshwater' : 'Saltwater');
  byId('track-water').textContent = (course.canalName && course.canalName!==course.name ? course.canalName + ' · ' : '') + course.basin + ' · ' + waterLabel;
  byId('water').setAttribute('aria-label', 'Ride ' + course.name);
  let choice = resolveRider(query.get('rider'), query.get('variant'));
  if (!canSelectRider(choice.person,store)) choice = resolveRider(roster.find(p => p.role === 'racer').id);
  const crossing = !layout && !!course.crossing && (shot === 'E4' || (!pinned && query.get('start') === 'crossing'));
  boot.step('graphics','Starting graphics…');
  const canvas = byId('water');
  let surface;
  const phone=matchMedia('(any-pointer: coarse)').matches || navigator.maxTouchPoints>0;
  try {surface=view(canvas,demo && phone?1.25:undefined);}
  catch(error){
    boot.fail('Graphics could not start. Close other tabs and retry in a browser with WebGL.',error);
    return;
  }
  const { camera, renderer, scene }=surface;
  const cup=cups.find(c=>c.id===entry?.cup);
  function refreshCupHeat(updateGridLabel=true){
    if(!entry)return;
    const place=recordedCupPlace(cup,entry.run,entry.leg,store);
    if(updateGridLabel)byId('cup-heat').textContent=cup.name+' · '+(entry.leg+1)+'/5'+(place?' · Practice · Recorded P'+place:'');
    byId('restart').textContent=place?'Practice this race':'Ride again';
  }
  refreshCupHeat();
  function updateFrontRoomLinks(){
    for(const link of document.querySelectorAll('[data-dock-link]'))link.href=riderPageURL('./',location.href,choice);
    const book=riderPageURL('cups.html',location.href,choice);
    if(cup)book.searchParams.set('cup',cup.id);
    byId('pit-book').href=book.href;
  }
  updateFrontRoomLinks();
  const light = resolveLightState(cup?cupItinerary(cup,entry.run,store)[entry.leg].light:query.get('state')??oldWater?.light, shot);
  await showStage('water and banks','Building the canal…');
  const worldBuilder = course.atlas && !demo ? (await import('./atlas-world.js')).createAtlasWorld : createWorld;
  if(boot.failed)return;
  if(demo){
    demoScenery.demoLots=loaded.demoLots;
    demoScenery.demoAtlas=loaded.atlas;
  }
  const world = worldBuilder(scene, demoScenery ?? course, { racing: true, state: light, billboard: oldWater ? null : query.get('board') || config.billboard });
  const updateDemoMarks=demo && demoGuidance.placeEurekaGuidance(scene,course);
  const pointLane=demo && demoGuidance.lanePointer(course,byId('demo-line'));
  const frameDemoDuel=demo && demoGuidance.eurekaDuelCamera(byId('demo-player-pin'),course);
  const demoCue=byId('demo-guidance'),wind=byId('demo-wind');
  // The first ↰ forced a cold layout. Replacing only that glyph moved
  // the pause to ⚑. Keep the navigation marks out of font fallback.
  function cueMark(path){
    const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
    icon.setAttribute('viewBox','0 0 32 32');
    icon.style.cssText='display:block;width:100%;height:1em';
    const shape=document.createElementNS(icon.namespaceURI,'path');
    shape.setAttribute('fill','currentColor');
    shape.setAttribute('d',path);
    icon.append(shape);
    return icon;
  }
  const marks=demo && {
    '↰':cueMark('M2 10 13 1v7h12a4 4 0 0 1 4 4v18h-5V13H13v6Z'),
    '↱':cueMark('M30 10 19 1v7H7a4 4 0 0 0-4 4v18h5V13h11v6Z'),
    '⚑':cueMark('M5 30V3h4v1c7-6 12 5 20 0v15c-8 5-13-6-20 0v11Z'),
    '↗':cueMark('M6 29 3 26 20 9H8V4h20v20h-5V12Z'),
    '↶':cueMark('M1 12 12 2v6h6a12 12 0 0 1 0 24v-5a7 7 0 0 0 0-14h-6v7Z')
  };
  if(demo)document.body.classList.add('eureka-demo');
  const updateMarks = layout ? placeCircuitMarks(scene,layout) : course.circuit?.opposedLanes && markActiveOpening(scene);
  const instruments=!demo && raceInstruments(course);
  const showKingAtRescue=oldWater && royalRescueCamera(renderer,scene);
  const quietMix=query.get('mix')==='quiet';
  let storage;
  try { storage=window.localStorage; } catch {}
  const bindings=createBindings(storage);
  let devices;
  const label=(a,all=false)=>bindings.label(devices?.input.scheme || 'KEYS',a,all);
  const teach=firstRide(course,storage,label);
  const destination=course.id===customShop.courseId && query.get('berth')===customShop.id?customShop:null;
  const sound = motor({quiet:quietMix}), hud = createRideHUD(label,course,destination);
  if (pinned) document.body.classList.add('shot');

  const viewFrustum=new T.Frustum(), clipMatrix=new T.Matrix4();
  const racerBounds=new T.Sphere(new T.Vector3(),6);
  let cameraReady=false;
  function rivalOnCamera(rider) {
    if(!cameraReady || pinned || preview) return true;
    racerBounds.center.set(rider.x,rider.y+1,-rider.s);
    return viewFrustum.intersectsSphere(racerBounds);
  }
  const resolutionToggle=byId('adaptive-resolution'),fullRatio=renderer.getPixelRatio();
  let adaptResolution=rideResolution(canvas,renderer,demo);
  try {resolutionToggle.checked=storage.getItem('cape-canal.adaptive-resolution')!=='off';} catch {}
  resolutionToggle.onchange=()=>{
    try {storage.setItem('cape-canal.adaptive-resolution',resolutionToggle.checked?'on':'off');} catch {}
    if(renderer.getPixelRatio()!==fullRatio)renderer.setPixelRatio(fullRatio);
    adaptResolution=rideResolution(canvas,renderer,demo);
  };
  // Each archived input tape was verified with this motor. Current races always
  // use the live physics, even when tuned rivals take a different line.
  const recording=reviewTake && !oldWater && !demo && await import('./atlas-recorded-motor.mjs');
  const rideMotor=recording ? recording.createRace : createRace;
  const openGrid=selected.id==='eureka' && !query.has('cup') && !query.has('shot') && !query.has('action') && !query.has('atlas-review') && !crossing;
  const guest=openGrid && choice.person.id!=='euro' && festivalGuest(query.get('festival'));
  if(guest)byId('track-name').textContent=course.name+' · Race '+guest.name;
  const makeRace = () => rideMotor(course, choice.person.id, { start: crossing ? 'crossing' : null, variant: choice.variant, fieldClass, rivalOnCamera, festivalRival:guest?.id });
  const lightRider=demo && light==='night' && demoGuidance.moonlitRiders();
  function makeVisuals(race){
    const actors=createRaceVisuals(scene,course,race,choice.modelId,store);
    if(lightRider){lightRider(actors.player);for(const group of actors.rivals??[actors.rival])lightRider(group);}
    return actors;
  }
  await showStage('riders','Getting the skis ready…');
  if(boot.failed)return;
  let race = makeRace(), visual = makeVisuals(race);
  if(!oldWater)dressCrossing(scene,demoScenery ?? course,light,world.roadsidePlants);
  // Wakes and events share the wave clock. The results and HUD use race time.
  function visualTimeline() {
    return Object.assign(Object.create(race.state), { events: [] });
  }
  const official = createRaceOfficial(scene,course);
  let visualState = visualTimeline();
  function drawRiders(st, options) {
    if (updateMarks) updateMarks(st.loop);
    scene.userData.raceWakeSurface?.update(st,options.lowEffects);
    if(demo)visualState.stagingJet=phase==='countdown' && !options.lowEffects;
    visualState.time = st.waveTime;
    visualState.raceTime = st.time;
    for (let i = visualState.events.length; i < st.events.length; i++) {
      const event = st.events[i];
      visualState.events.push(onWaveClock(event,st.waveTime-st.time));
    }
    return visual.update(visualState, st.waveTime, options);
  }

  const systemMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const motionToggle = byId('reduced-motion');
  let motionPreference;
  try { motionPreference = localStorage.getItem('cape-canal.camera-motion'); } catch {}
  const reducedMotion = () => motionPreference == null ? systemMotion.matches : motionPreference === 'reduced';
  motionToggle.checked = reducedMotion();
  systemMotion.addEventListener('change', () => { motionToggle.checked = reducedMotion(); });
  motionToggle.onchange = () => {
    motionPreference = motionToggle.checked ? 'reduced' : 'full';
    try { localStorage.setItem('cape-canal.camera-motion', motionPreference); } catch {}
  };

  const impact = impactPlayback(), lowToggle = byId('low-hit-effects');
  try { lowToggle.checked = localStorage.getItem('cape-canal.low-hit-effects') === 'on'; } catch {}
  if (query.has('effects')) lowToggle.checked = query.get('effects') === 'low';
  lowToggle.onchange = () => {
    try { localStorage.setItem('cape-canal.low-hit-effects', lowToggle.checked ? 'on' : 'off'); } catch {}
  };
  const lowEffects = () => reducedMotion() || lowToggle.checked;
  const visualOptions = {sampleContact:false, lowEffects:false};

  const opening=()=> 'idle';
  let phase = pinned ? 'pinned' : opening();
  let remaining = phase === 'countdown' ? countdownLength : 0;
  let finishPhoto;
  let paused = false, last = performance.now(), frames = 0, lastHUD = -Infinity;
  const maxRaceFrame=1/20;
  let frameBudget=maxRaceFrame;
  let hudEventCount=-1, hudScheme='';
  let lag = 0, shake = 0, lastEvent = null, chaseDistance = 6.6, cameraDistance = 6.6;
  let preview = !course.atlas && !layout && !pinned && ['strike','kick','cafecito'].includes(query.get('action')) ? query.get('action') : null;
  let previewEvent = null;
  const pit = byId('pit'), selectDialog = byId('rider-select');
  const presser=byId('finish-presser'),pressButton=byId('visit-presser');
  const officeButton=byId('visit-motel');
  let pressVisit=0,closeStage,visitedOffice=false;
  pressButton.onclick=()=>visitMoretti(false);
  officeButton.onclick=()=>visitMoretti(true);
  async function visitMoretti(office){
    const st=race.state,button=office?officeButton:pressButton;
    if(!pit.open || button.hidden || presser.open || oldWater)return;
    if(!office && (!st.finished || ![1,2,3,4].includes(st.place)))return;
    const citations=office?motelReceipts(st):[];
    if(office && !citations.length)return;
    visitedOffice=office;
    const visit=++pressVisit;
    byId('presser-title').textContent=office?'Moretti Motel office':'Finish-line press';
    byId('press-lines').hidden=office;
    byId('presser-quote').hidden=office;
    const slips=byId('motel-citations');
    slips.hidden=!office;slips.replaceChildren();
    if(office){
      for(const c of citations){
        const row=document.createElement('li'),title=document.createElement('strong');
        title.textContent='Receipt #'+c.number+' · '+(c.site==='pool'?'Pool recovery':'Road recovery')+' · '+stamp(c.time);
        row.append(title,document.createTextNode(c.charge+' · Signed S. Moretti'));
        slips.append(row);
      }
    }else{
      const {pick,winner,quote}=classifiedBook(st);
      byId('presser-pick').textContent=pick.name+' · '+pick.odds+'-1';
      byId('presser-winner').textContent=winner.name;
      byId('presser-quote').textContent=quote;
    }
    byId('presser-return').textContent=st.finished?'Back to results':'Back to pit';
    const previous=byId('presser-stage').querySelector('canvas'),surface=previous.cloneNode(false);
    surface.hidden=false;
    surface.setAttribute('aria-label',office?'Moretti in green duty uniform behind the Motel desk':'Moretti at the microphone in ceremonial dress');
    previous.replaceWith(surface);
    presser.showModal();
    try{
      const {stagePresser}=await import('./moretti-presser.js');
      if(visit===pressVisit && presser.open)closeStage=stagePresser(surface,reducedMotion(),office);
    }catch{surface.hidden=true;}
  }
  function releasePress(){
    pressVisit++;
    closeStage?.();closeStage=null;
  }
  presser.addEventListener('close',()=>{
    if(presser.open)return;
    releasePress();
    if(pit.open)(visitedOffice?officeButton:byId('cup-next').hidden?byId('restart'):byId('cup-next')).focus();
  });
  window.addEventListener('pagehide',()=>{if(presser.open)presser.close();releasePress();});
  let replays;
  function clearReplays() {
    replays?.dispose();
    replays = null;
  }
  addEventListener('pagehide', clearReplays);
  const controls=()=>devices.current();
  const clearInputs=()=>devices.reset();
  let hapticIndex=0;
  devices=installRideDevices({
    canvas,bindings,storage,phase:()=>phase,enabled:()=>!pinned && !preview && !byId('tilt-choice').open,
    menuRoot:()=>presser.open ? presser : byId('tattoo-dialog').open ? byId('tattoo-dialog') : selectDialog.open ? selectDialog : pit.open ? pit : null,
    advance,latch:latchInputs,full:()=>race.state.charge>=1 && !race.state.superTime,
    begin:beginCountdown,pause,resume,
    refresh:()=>{
      hud.bindingsChanged();
      lastHUD=-Infinity;
    }
  });
  let lastCue = '';
  function updateGrid() {
    const beat = hud.grid(phase, remaining, race.state.time, !!preview, race.state.drag, race.state.loop, crossing);
    if (beat && beat !== lastCue && !paused) sound.countdown(beat === 'GO' ? 0 : Number(beat));
    lastCue = beat;
  }

  // Eureka's motor consumes all foreground time in 1/120 s ticks, splitting
  // at input edges. Only legacy races limit simulation work per frame.
  // Pause/resume resets last, so time spent in the pit is never owed.
  function advanceRaceSlice(now,seconds) {
    if(demo){
      devices.input.stepRace(race,now-seconds*1000,now);
      return;
    }
    const elapsed=Math.min(seconds,frameBudget);
    frameBudget=Math.max(0,frameBudget-elapsed);
    devices.input.stepRace(race,now-seconds*1000,now,elapsed*1000);
  }
  function advance(now) {
    const dt = Math.max(0, (now - last) / 1000);
    last = Math.max(now, last);
    if (paused || pinned || preview || reviewTake) return 0;
    if (phase === 'idle') {
      race.idle(dt);
    } else if (phase === 'countdown') {
      // Split the GO frame at the starting gun, even on a slow render.
      const waiting = Math.min(remaining, dt);
      if (race.state.drag || demo) race.prepareLaunch(waiting, controls(), remaining);
      race.idle(waiting);
      remaining = Math.max(0, remaining - waiting);
      if (remaining < 1e-9) {
        phase = 'racing';
        remaining = 0;
        devices.feedback({kind:'go',actor:'player'});
        advanceRaceSlice(now,dt-waiting);
      }
    } else if (phase === 'racing') {
      advanceRaceSlice(now,dt);
    }
    if (race.state.finished && phase !== 'finished') {
      phase = 'finished';
      showPit(true);
    }
    return dt;
  }
  function beginCountdown() {
    if (phase !== 'idle' || paused || pinned || preview) return;
    if(devices.permissionRequest) {devices.permissionRequest.then(beginCountdown);return;}
    advance(performance.now());
    phase = 'countdown';
    devices.stageCalibration();
    canvas.focus({preventScroll:true});
    remaining = countdownLength;
    updateGrid();
  }

  function latchInputs(pulse) {
    if(phase!=='racing' || paused || preview) return;
    const state=controls();
    if(pulse) race.step(0,{...state,super:true});
    race.step(0,state);
  }

  async function showPit(finish) {
    clearInputs();
    paused = true;
    const st = race.state;
    officeButton.hidden=!!oldWater || !!reviewTake || !!preview || pinned || !motelReceipts(st).length;
    pressButton.hidden=!finish || !st.finished || !!oldWater || !!reviewTake || !!preview || pinned || ![1,2,3,4].includes(st.place);
    byId('shop-visit').hidden=finish || !atShop(st);
    const officialTime=st.finishTime??st.time;
    byId('pit-title').textContent = finish ? course.name + ' complete' : 'Menu';
    byId('pit-summary').textContent = finish ? stamp(officialTime) + ' · ' + st.score + ' points · ' + choice.person.ski :
      riderName(choice) + ' · ' + choice.person.ski;
    byId('pit-summary').textContent+=' · '+fieldClass+'cc field';
    const ledger = byId('result');
    ledger.replaceChildren();
    byId('reminder').hidden = finish;
    if (finish) {
      let best = officialTime, earlierBest;
      try {
        const crossingStart=!course.atlas && !layout && !!st.startS;
        const opponent=guest?'.vs-'+guest.modelId:'';
        const key=bestTimeKey(selected.id,choice.person.id,crossingStart,demo?course.atlas.distanceM:dragFinish?.s)+opponent;
        if(dragFinish){
          const previous=Number(localStorage.getItem(bestTimeKey(selected.id,choice.person.id,crossingStart)+opponent));
          if(Number.isFinite(previous) && previous>0)earlierBest=previous;
        }
        best = Math.min(officialTime, Number(localStorage.getItem(key)) || Infinity);
        if(!reviewTake)localStorage.setItem(key, String(best));
      } catch {}
      const hits = st.events.filter(e => e.actor === 'player' && e.hit && (e.kind === 'bash' || e.kind === 'kick' || e.kind==='ball-hit')).length;
      const clean = st.events.filter(e => e.actor === 'player' && e.kind === 'landing' && e.clean).length;
      const stats = [['Place', st.place+' / '+(1+(st.rivals?.length??1))]];
      // Only a real full-course P1 can bank a new class. Replays, partial
      // starts and already classified championship practice never grant it.
      if(st.finished && st.place===1 && !reviewTake && !pinned && !preview && !crossing &&
          (!entry || !recordedCupPlace(cup,entry.run,entry.leg,store))){
        const locked=resolveFieldClass(200,store)!==200;
        const saved=recordFieldWin(st,store);
        if(locked && fieldClass===150){
          stats.push(['200cc',saved?'Unlocked':'Win could not be saved']);
          fillFieldPicker(fields,fields.value,store);
        }
      }
      const margin=flagGap(st,course.circuit);
      if(margin)stats.push(['Finish gap',margin]);
      if(st.boostMarks?.length)stats.push(['Slipstreams',st.streamCount]);
      stats.push(['Best on this ski', stamp(best)]);
      if(dragFinish){
        const from=st.startS??0;
        stats.push(['Race distance',((dragFinish.s-from)/1000).toFixed(2)+' km']);
        if(earlierBest)stats.push(['Earlier '+((course.length-from)/1000).toFixed(2)+' km best',stamp(earlierBest)]);
      }
      if(st.cleanDuel)stats.push(['Gates',st.loop.passed],['Root extractions',st.events.filter(e=>e.kind==='root-extraction' && e.actor==='player').length]);
      else stats.push(['Connected strikes',hits],['Clean landings',clean]);
      if(course.atlas){
        stats.push(['Race distance',(course.atlas.distanceM*course.atlas.laps/1000).toFixed(2)+' km']);
        const chart=atlasGuide(course);
        for(const split of st.atlasCursor.splitTimes)
          stats.push([chart.splitName(split.stationM),stamp(split.time)+' · '+chart.relativeSplit(split,st.rivals??st.rival)]);
      }
      stats.push(...bookResults(st));
      if (st.loop && (!course.atlas || course.atlas.kind==='circuit')) stats.push(['Laps', st.loop.laps], ['Best lap', stamp(st.loop.bestLap)]);
      if (st.id === 'influencer') stats.push(['Wipeouts filmed', st.filmedWipeouts]);
      for (const [label, value] of stats) {
        const dt = document.createElement('dt'), dd = document.createElement('dd');
        dt.textContent = label;
        dd.textContent = value;
        ledger.append(dt, dd);
      }
    }
    updateFrontRoomLinks();
    const shellReceipt=byId('shell-receipt');
    shellReceipt.hidden=true;
    const nextRace=byId('cup-next');
    nextRace.hidden=true;
    if(entry){
      let status,priorPlace=recordedCupPlace(cup,entry.run,entry.leg,store);
      if(finish && st.finished && !reviewTake)try{
        const {place,id,variant}=st;
        status=await withCupLock(cup.id,lock=>{
          priorPlace=recordedCupPlace(cup,entry.run,entry.leg,store);
          return classifyCup(entry,place,store,lock===false?null:{id,variant});
        },store);
        refreshCupChoices();
      }
      catch{byId('pit-summary').textContent+=' · Cup result could not be saved';}
      byId('pit-summary').textContent+=' · '+cup.name+' · Race '+(entry.leg+1)+' of 5';
      if(priorPlace){
        byId('pit-summary').textContent+=' · Practice';
        if(finish){
          const label=document.createElement('dt'),value=document.createElement('dd');
          label.textContent='Recorded cup place';value.textContent='P'+priorPlace;
          ledger.append(label,value);
        }
      }
      if(status){
        const dt=document.createElement('dt'),dd=document.createElement('dd');
        dt.textContent='Cup standings';
        dd.textContent=status.points+' – '+status.opponent;
        ledger.append(dt,dd);
        nextRace.hidden=false;
        if(status.complete){
          if(!priorPlace){
            const shell=entry.leg===cup.races.length-1 && status.places[entry.leg]===1;
            if(shell){
              const book=new URL(byId('pit-book').href);
              book.searchParams.set('present-shell',entry.run);
              byId('pit-book').href=book.href;
              shellReceipt.hidden=false;shellAward(shellReceipt.querySelector('canvas'),true,cups.indexOf(cup));
              shellReceipt.querySelector('figcaption').textContent=cup.name+' shell · In your cabinet';
            }
            byId('pit-summary').textContent+=' · '+(status.won?'Cup won':shell?'Shell earned':'Cup complete');
          }
          nextRace.textContent='Cup book';nextRace.href=byId('pit-book').href;
        } else {
          nextRace.textContent='Race '+(status.next+1)+' of 5 →';
          nextRace.href=cupRaceURL(location.href,{...entry,leg:status.next},choice,store).href;
        }
      }
    }
    byId('resume').hidden = finish;
    if (!pit.open) pit.showModal();
    if(finish){
      const title=byId('pit-title');
      title.tabIndex=-1;
      title.focus({preventScroll:true});
      pit.scrollTop=0;
      if (!entry && !query.has('cup') && !oldWater && !pinned && !preview && !reviewTake &&
          !document.hidden && !reducedMotion() && closeHarbourFlags(course,st)) {
        finishPhoto=showHarbourFinishPhoto(pit,course.circuit.gates.at(-1),camera.aspect,()=>{finishPhoto=null;});
      }
    }
    sound.update(st, true);
  }
  function pause() {
    if (pinned || paused) return;
    advance(performance.now());
    if (!paused) showPit(race.state.finished);
  }
  function resume() {
    if(presser.open){presser.close();return;}
    if (race.state.finished || selectDialog.open) return;
    pit.close();
    clearInputs();
    paused = false;
    last = performance.now();
    canvas.focus({preventScroll:true});
  }
  function reset(next = choice) {
    finishPhoto?.end();
    refreshCupHeat();
    clearReplays();
    if (pit.open) pit.close();
    clearInputs();
    if (choice.modelId !== next.modelId) {
      visual.dispose();
      choice = next;
      updateFrontRoomLinks();
      race = makeRace();
      visual = makeVisuals(race);
    } else {
      race.reset();
    }
    visualState = visualTimeline();
    impact.reset();
    preview = previewEvent = null;
    phase = opening();
    devices.stageCalibration();
    hapticIndex=0;
    remaining = phase === 'idle' ? 0 : countdownLength;
    paused = false;
    lag = shake = 0;
    delete camera.userData.chaseHeading;
    delete camera.userData.gateLead;
    camera.userData.carveBias=0;
    lastEvent = null;
    chaseDistance = 6.6;
    camera.fov = reducedMotion() ? 66 : 61;
    lastCue = '';
    hud.reset(choice);
    updateGrid();
    hud.update(race.state, phase,false,race.wakeFootprint);
    lastHUD = -Infinity;
    last = performance.now();
    beginCountdown();
    canvas.focus({preventScroll:true});
  }
  let pickerFromPit = false;
  const picker = createRiderPicker(next => {
    const url = new URL(location.href);
    url.searchParams.set('rider', next.person.id);
    if (next.variant) url.searchParams.set('variant', next.variant);
    else url.searchParams.delete('variant');
    url.searchParams.delete('action');
    url.searchParams.delete('age');
    history.replaceState(null, '', url);
    reset(next);
  }, () => {
    if (pickerFromPit) pit.showModal();
    else {
      clearInputs();
      paused = false;
      last = performance.now();
      byId('change-rider').focus();
    }
  }, person=>canSelectRider(person,store));
  function openPicker() {
    if (pinned) return;
    advance(performance.now());
    pickerFromPit = pit.open;
    if (pit.open) pit.close();
    clearInputs();
    paused = true;
    sound.update(race.state, true);
    picker.open(choice);
  }
  byId('change-rider').onclick = openPicker;
  byId('pit-riders').onclick = openPicker;
  const shopDialog=byId('tattoo-dialog'),berth=byId('shop-berth');
  const atShop=st=>course.id===customShop.courseId && Math.hypot(st.x-customShop.x,st.s-customShop.s)<=customShop.berthRadiusM;
  berth.onclick=()=>{if(!paused && atShop(race.state)){pause();byId('shop-visit').click();}};
  let closeCounter;
  byId('shop-visit').onclick=async()=>{
    const {openCounter}=await import('./tattoo-counter.js');
    pit.close();shopDialog.showModal();
    closeCounter=openCounter(byId('shop-counter'),choice,store,finish=>visual.applyPlayerFinish(finish));
  };
  shopDialog.addEventListener('close',()=>{closeCounter?.();closeCounter=null;if(!pit.open)pit.showModal();});
  byId('shop-close').onclick=()=>shopDialog.close();
  const courses = byId('course-picker'),fields=byId('ride-class');
  fillFieldPicker(fields,fieldClass,store);
  function refreshCupChoices(){
    fillFieldPicker(fields,fields.value,store);
    refreshCupHeat(phase!=='finished');
    const current=courses.value||selected.id;
    fillCoursePicker(courses,canFreeRideCourse(current,store)?current:'eureka',id=>canFreeRideCourse(id,store));
    picker.refresh();
  }
  fillCoursePicker(courses, selected.id, id=>canFreeRideCourse(id,store));
  onCupProgressChanged(refreshCupChoices);
  byId('enter-course').onclick = () => {
    const url=courseURL(location.href,courses.value,choice);
    url.searchParams.set('cc',resolveFieldClass(fields.value,store));
    location.assign(url);
  };
  pit.addEventListener('cancel', e => { e.preventDefault(); resume(); });
  byId('pause').onclick = pause;
  byId('resume').onclick = resume;
  byId('restart').onclick = () => reset();
  byId('audio').onclick = () => {
    const enabled = sound.toggle();
    byId('audio').setAttribute('aria-pressed', String(enabled));
    byId('audio').textContent = enabled ? (quietMix ? 'Sound low' : 'Sound on') : 'Sound off';
    canvas.focus({preventScroll:true});
  };
  addEventListener('pagehide',pause);
  function lostFocus() {
    if(devices.permissionRequest || byId('tilt-choice').open) clearInputs();else pause();
  }
  addEventListener('blur',lostFocus);
  document.addEventListener('visibilitychange',()=>{if(document.hidden) lostFocus();});

  let frameWildChase, frameJump, frameNight, measuredFrame;
  function surveyShot() {
    if (siteShot) {
      while (!race.state.finished && race.state.s < course.commercial.capture.s)
        race.step(FIXED_STEP, { throttle: true });
      return;
    }
    if (shot === 'E1' || shot === 'E2') return;
    const st = race.state, ramp = st.objects.find(o => o.kind === 'ramp' && (o.required || o.id === 'ramp-0')), gator = st.objects.find(o => o.kind === 'gator');
    const jump = shot === 'E5' && ramp;
    const jumpView = jump ? query.get('bank') || 'crossing' : '';
    const night = shot === 'E4';
    const target = jump ? ramp.landingEnd : wildChase && gator ? (gator.gatorMotion?.station ?? gator.s) - (shot === 'E3' ? 5.75 : 3.2) :
      course.crossingS + (night ? 198 : 155);
    const bank = wildChase && gator ? raceChannelAt(course, gator.s).left : 0;
    const toApex=jump?[]:null;
    let apexTime,lipFrame,landedAt;
    for (let tick = 0; tick < 120 * 120 && !st.finished && st.s < target; tick++) {
      const lastY = st.y;
      const out = wildChase && st.s >= target - (shot === 'E3' ? 29.35 : 27);
      let steer = 0, brake = false;
      if (wildChase && st.s > target - 130)
        steer = out ? .93 : T.MathUtils.clamp((bank + (shot === 'E3' ? 10.3 : 4.55) - st.x) * .102 - st.heading * .85, -.68, .62);
      if (jump && st.s > ramp.s - 75) {
        const turn = ramp.lipS - 7;
        steer = st.s < turn ? T.MathUtils.clamp((ramp.x + 7 - st.x) * .17 - st.heading * .77, -.52, .53) :
          1;
        brake = (st.s > ramp.s - 43 && st.s < ramp.lipS - 1 && st.speed > 51)
          || (st.surface === 'ramp' && st.s > ramp.lipS - 1);
      }
      if (night && st.s > course.crossing.gapS[1]) {
        const desiredGap = 11, gap = st.s - st.rival.s;
        // Allow the pursuing ski to close, then hold its pace to the timing pier.
        brake = st.speed > st.rival.speed + T.MathUtils.clamp((desiredGap - gap) * 1.4, -28, 16);
        steer = T.MathUtils.clamp((12.6 - st.x) * .13 - st.heading * .75, -.65, .65);
      }
      const lipHop=jump && st.s>=ramp.lipS-1.7 && st.s<ramp.lipS+.8;
      const airAge=st.trick ? st.time-st.trick.lipTime : 0;
      const extend=jump && airAge>.14 && airAge<.22;
      // Set up the real exit while the held Superman finishes. This puts the
      // landing in the channel leading to the glass panel on the left.
      const airSteer=jump && st.airborne && airAge>.44 ? -1 : 0;
      const shotInput={ throttle:true, steer:jump && st.airborne ? airSteer : steer, brake,
        carve:out || lipHop, kick:extend,
        bash:jump ? extend : Math.floor(st.time * 3) % 5 === 1, item: !!st.held && (!jump || st.s<ramp.s-140), super: st.charge>=1 && (!jump || st.s<ramp.s-140) };
      race.step(FIXED_STEP,shotInput);
      if(jump && apexTime===undefined){
        toApex.push(shotInput);
        if(lipFrame===undefined && st.trick?.objectId===ramp.id && st.airborne && st.s>=ramp.lipS+3.1)lipFrame=toApex.length;
        if(st.trick?.objectId===ramp.id && st.airborne && st.y<lastY)apexTime=st.time;
      }else if(jump && !st.airborne){
        const land=st.events.findLast(e=>e.kind==='landing' && e.actor==='player' && e.objectId===ramp.id && e.time>=apexTime);
        if(land)landedAt={x:land.x,s:land.s,y:land.y,result:land.result};
        break;
      }
    }
    if(jump && apexTime!==undefined){
      // Photograph the apex, then test its sightline against the actual touchdown
      // from this same sequence of controls. This replay is for the fixed shot.
      race.reset();
      const ticks=jumpView==='lip' && lipFrame!==undefined?lipFrame:toApex.length;
      for(let i=0;i<ticks;i++)race.step(FIXED_STEP,toApex[i]);
    }
    if (wildChase || jump || night) {
      drawRiders(st);
      if (wildChase) frameWildChase = visual.wildChaseCamera(st, shot === 'E3');
      if (jump) frameJump = visual.jumpCamera(st,ramp,jumpView,landedAt);
      if (night) frameNight = visual.nightCamera(st);
    }
  }
  if (pinned) surveyShot();
  if (preview) {
    const requestedAge = query.has('age') ? Number(query.get('age')) : .14;
    const age = T.MathUtils.clamp(Number.isFinite(requestedAge) ? requestedAge : .14, 0, 3);
    previewEvent = seekAction(race, preview, age);
    phase = 'racing';
    remaining = 0;
  }
  hud.reset(choice);
  camera.fov = reducedMotion() ? 66 : 61;

  const harbourBerths=course.id==='harbour' && course.atlas?.structures.filter(s=>s.kind==='berth');
  const gridLook=new T.PerspectiveCamera(),gridEye=gridLook.position;
  const tiltChoice=byId('tilt-choice');
  let framedChoice=false;
  function frameTiltGrid(reduce) {
    // Move the eye only. The modal still owns the centre and both skis
    // stay on their starting marks. Return to the chase during the first beep.
    if(phase==='idle')framedChoice=tiltChoice.open;
    if(!framedChoice)return;
    const weight=phase==='idle'?1:reduce?0:1-T.MathUtils.smoothstep(countdownLength-remaining,0,.8);
    if(!weight){framedChoice=false;return;}
    if(camera.aspect>=2 && innerWidth>=740){
      camera.translateX(7.25*weight);
      camera.translateZ(.7*weight);
    }else{
      const portrait=camera.aspect<1;
      camera.translateX((portrait?-.38:1.45)*weight);
      camera.translateZ((portrait?1.35:5.4)*weight);
      camera.translateY((portrait?3.05:3.95)*weight);
    }
  }
  function frameMarinaGrid(st,weight){
    const berth=harbourBerths[0];
    if(!berth)return;
    gridEye.set(st.x+9,12.5,-st.s-17);
    gridLook.lookAt(T.MathUtils.lerp(st.x,berth.x,.55),1.65,-T.MathUtils.lerp(st.s,berth.s,.55));
    camera.position.lerp(gridEye,weight);
    camera.quaternion.slerp(gridLook.quaternion,weight);
  }

  const frameCrest=createCrestCamera(course,selected.id);
  const pursuitDirection = new T.Vector3();
  let pursuitEyeLift = 0;

  function frameAtlasPursuit(st, dt, reduced) {
    if (!st.atlasCursor || course.oldWater || (reviewTake && !demo) || pinned || preview || reduced ||
        phase !== 'racing' || st.extraction || st.finished) {
      pursuitEyeLift = 0;
      return;
    }

    const dx = st.rival.x - st.x, ds = st.rival.s - st.s;
    const range = Math.hypot(dx, ds);
    const alignment = (dx * Math.sin(st.heading) + ds * Math.cos(st.heading)) / Math.max(1, range);
    const smooth = T.MathUtils.smoothstep;
    const onWater = st.surface === 'water' && !st.airborne && !st.rival.finished;
    const gap = st.slipstream?.gapM ?? 0;
    const targetLift = onWater ? 1.55 * smooth(gap, 12, 38) * smooth(range, 13, 37)
      * (1 - smooth(range, 80, 106)) * smooth(alignment, .60, .92) * smooth(st.speed, 14, 40) : 0;
    const step = (targetLift - pursuitEyeLift) * -Math.expm1(-4 * dt);
    pursuitEyeLift += T.MathUtils.clamp(step, -1.8 * dt, 1.8 * dt);
    if (pursuitEyeLift < .0001) {
      pursuitEyeLift = 0;
      return;
    }

    // Move toward the bow to retain rider scale. Raise the six-metre lookahead
    // by a quarter of the eye lift, preserving the current bearing into turns.
    camera.getWorldDirection(pursuitDirection);
    const horizontal = Math.hypot(pursuitDirection.x, pursuitDirection.z);
    const lookDistance = cameraDistance + 6;
    const advance = .68 * pursuitEyeLift;
    const pitch = Math.atan2(pursuitDirection.y, horizontal);
    const aimHeight = lookDistance * pursuitDirection.y / horizontal - .75 * pursuitEyeLift;
    camera.position.x += advance * pursuitDirection.x / horizontal;
    camera.position.z += advance * pursuitDirection.z / horizontal;
    camera.position.y += pursuitEyeLift;
    camera.rotateX(Math.atan2(aimHeight, lookDistance - advance) - pitch);
  }

  function positionCamera(st, dt, impulse) {
    const t = st.waveTime, boost = st.superTime > 0 || st.boostTime > 0;
    const reduce = reducedMotion();
    let cameraShake = 0;
    const ev = st.events.at(-1);
    if (ev && ev !== lastEvent) {
      lastEvent = ev;
      if (['ram','head-on','landing','post','demo-near-miss'].includes(ev.kind)) shake = .13;
    }
    shake = Math.max(0, shake - dt * .65);
    const smooth = 1 - Math.exp(-dt * 9);
    lag += (st.lean - lag) * smooth;
    if (pinned) {
      camera.fov = ['E1','E2','E5'].includes(shot) ? 60 : 66;
      chaseDistance = boost ? 7.4 : 6.6;
      cameraShake = reduce ? 0 : shake;
    } else if (reduce) {
      camera.fov = 66;
      chaseDistance = 6.6;
      lag = 0;
    } else {
      const topEnd = T.MathUtils.smoothstep(st.speed / st.topSpeed, .56, .98);
      const rolling = Math.min(1, st.speed / 48);
      const cafe = st.cafeHeat;
      const otherBoost = st.superTime > 0 || st.boostTime > st.cafeTime + .001;
      const kick = Math.max(otherBoost ? 3 : 0, st.carveBoostTime > 0 ? 5 : 0, st.glideTime > 0 ? 3 : 0);
      const fov = 61 + (demo?10:5) * rolling + (demo?13:7) * topEnd + kick + 12 * cafe;
      const distance = 6.6 + (demo?1.62:.62) * topEnd + (otherBoost ? .46 : 0) + 1.18 * cafe;
      const response = preview ? 1 : 1 - Math.exp(-dt * (cafe > .6 ? 17 : 7));
      camera.fov = T.MathUtils.lerp(camera.fov, fov, response);
      chaseDistance = T.MathUtils.lerp(chaseDistance, distance, response);
      cameraShake = shake;
    }
    // The surveyed crossings can fly well above the old buoy-circuit camera.
    // Track the airborne hull vertically and leave enough room for both boots.
    const atlasLift=st.atlasCursor?T.MathUtils.smoothstep(st.y,.5,3):0;
    // Pull back as the Eureka grid releases so the rival's hull and the
    // approach past the rider's shoulders stay in the chase frame.
    const eurekaChase = demo || (selected.id === 'eureka' && (!pinned || shot === 'E6'));
    const chaseRoom = eurekaChase ? eurekaChaseRoom(st.speed) : 0;
    const boom = chaseDistance + 2.1 * atlasLift;
    // Portrait already carries extra clearance. Use the greater clearance
    // to keep the same vertical silhouette at speed on either screen.
    cameraDistance = boom + Math.max(chaseRoom, camera.aspect < 1 ? .1 * boom : 0);
    const slip = st.carveSide && !reduce && !pinned ? angleDifference(st.velocityHeading, st.heading) : 0;
    const targetBias = T.MathUtils.clamp(slip, -Math.PI/15, Math.PI/15);
    const bias = T.MathUtils.lerp(camera.userData.carveBias ?? 0, targetBias, smooth);
    camera.userData.carveBias = pinned || reduce ? 0 : bias;
    // The hull answers the bars immediately. The eye follows the advancing
    // water track so a quick correction can be seen on the ski, under the camera.
    const trackOffset=st.speed>4 && !st.reverseSpeed
      ? T.MathUtils.clamp(angleDifference(st.velocityHeading,st.heading),-.65,.65) : 0;
    // An ordinary slide biases the eye less than a committed carve.
    const targetHeading=st.heading+(st.carveSide ? camera.userData.carveBias : .30*trackOffset);
    let cameraHeading=targetHeading;
    if(pinned || preview)cameraHeading=st.heading+camera.userData.carveBias;
    else if(camera.userData.chaseHeading!==undefined) {
      const error=angleDifference(targetHeading,camera.userData.chaseHeading);
      const limit=dt*(reduce ? 1.8 : 2.35);
      cameraHeading=camera.userData.chaseHeading+T.MathUtils.clamp(error*(-Math.expm1(-dt*8)),-limit,limit);
    }
    camera.userData.chaseHeading=angleDifference(cameraHeading,0);
    // Move to a rear quarter during the extended FMX pose, so the rider's
    // boots separate from the seat in silhouette while the landing stays in view.
    const stunt = !pinned && !reduce && st.trick?.tier==='big' && st.trick.kind;
    const extension=stunt?Math.sin(Math.PI*st.trick.progress):0;
    const legOut=stunt && st.trick.kind==='can-can';
    const sideTarget=stunt && !legOut?st.trick.side*extension:0;
    const sideView = reduce || pinned ? 0 : T.MathUtils.lerp(camera.userData.trickSide ?? 0,sideTarget,smooth);
    camera.userData.trickSide=sideView;
    // See the leg across the waterline, with the bent supporting leg and
    // the raised boot on opposite sides of the saddle.
    const dip=reduce || pinned?0:T.MathUtils.lerp(camera.userData.legView??0,legOut?extension:0,smooth);
    camera.userData.legView=dip;
    const orbit = cameraHeading + .60 * sideView;
    const shoulder = Math.sin(orbit) * cameraDistance;
    const truck=lag*(pinned || preview ? .95 : demo ? .61 : .32);
    camera.position.set(st.x - shoulder - truck*Math.cos(orbit), 2.55 + st.y * (.62+.38*atlasLift) - dip*.96 + cameraShake * Math.sin(t * 93), -st.s + Math.cos(orbit) * cameraDistance - truck*Math.sin(orbit));
    camera.position.x += impulse * Math.cos(st.heading);
    camera.position.z += impulse * Math.sin(st.heading);
    camera.position.y += Math.abs(impulse) * .32;
    if (st.loop) {
      const g=st.atlasCursor?.wetNext??st.loop.next;
      const dx=g.x-st.x, ds=g.s-st.s;
      const bearing=Math.atan2(dx,ds);
      // Aim through the bow on both legs and preview the inside of the next turn.
      const gateAngle=angleDifference(bearing,cameraHeading);
      const inFront=1-T.MathUtils.smoothstep(Math.abs(gateAngle),1.0,1.7);
      const approaching=T.MathUtils.smoothstep(Math.hypot(dx,ds),4,20);
      const portraitDemo=demo && camera.aspect<1;
      const previewAngle=portraitDemo?.42:.84;
      const targetLead=T.MathUtils.clamp(gateAngle,-previewAngle,previewAngle)*(reduce?.25:portraitDemo?.32:.55)*inFront*approaching;
      camera.userData.gateLead=T.MathUtils.lerp(camera.userData.gateLead??targetLead,targetLead,-Math.expm1(-dt*6));
      let lead=cameraHeading+camera.userData.gateLead;
      // Open up the water ahead of both skis while the current bends.
      // The narrow chase view needs more height to see over the leading hat.
      const junction=demo && !reduce && course.atlas.turns.find(t=>Math.abs(t.m-st.atlasCursor.routeM)<65);
      const view=junction?1-T.MathUtils.smoothstep(Math.abs(junction.m-st.atlasCursor.routeM),16,65):0;
      if(junction){
        const bend=(junction.direction==='left'?-1:1)*view*
          T.MathUtils.smoothstep(junction.m-st.atlasCursor.routeM,-15,14);
        lead+=bend*(portraitDemo?.41:.17);
        if(portraitDemo){
          // Swing behind the outside shoulder to keep the exit in view
          // without panning the player's craft out of the portrait crop.
          const dx=camera.position.x-st.x,dz=camera.position.z+st.s;
          const sin=Math.sin(bend*.34),cos=Math.cos(bend*.34);
          camera.position.x=st.x+dx*cos-dz*sin;
          camera.position.z=-st.s+dx*sin+dz*cos;
        }
      }
      camera.position.y+=.72+view*(portraitDemo?5.4:2.35);
      // Keep the waterline steady on a free hop. Riding the same arc with
      // the camera hid the daylight below the hull at the peak.
      const liftOff=demo && !st.carveSide && !reduce?Math.max(0,st.carveHopHeight):0;
      camera.position.y-=liftOff*(.62+.38*atlasLift);
      camera.lookAt(st.x+Math.sin(lead)*6,(st.y-liftOff)*(.45+.55*atlasLift)+.63+.65*atlasLift,-st.s-Math.cos(lead)*6);
    } else {
      // The tall cast can hide the next cup and the rival's bow behind a hat.
      // Raise the eye and aim together so the playable horizon stays high.
      const clearance=pinned?0:1.42;
      camera.position.y+=clearance;
      camera.lookAt(st.x+Math.sin(cameraHeading)*3,st.y*.45+.65+clearance*.42,-st.s-Math.cos(cameraHeading)*3);
    }
    camera.rotateZ(-impulse * .15);
    if (siteShot) {
      const { eyeOffset, lookAt, fov } = course.commercial.capture;
      camera.position.set(st.x + eyeOffset[0], st.y + eyeOffset[1], -st.s + eyeOffset[2]);
      camera.lookAt(...lookAt);
      camera.fov = fov;
    }
    if (shot === 'E1' || shot === 'E2') setCrossingCamera(camera,course,shot);
    if (wildChase) {
      const share = frameWildChase(camera);
      if (measuredFrame !== camera.userData.shotChecks) {
        measuredFrame = camera.userData.shotChecks;
        document.documentElement.dataset.headToHip = share.toFixed(4);
        document.documentElement.dataset.skiWidth = camera.userData.shotChecks.skiWidth.toFixed(4);
      }
    }
    if (frameNight) {
      const checks = frameNight(camera);
      if (measuredFrame !== checks) {
        measuredFrame = checks;
        document.documentElement.dataset.nightFraming = JSON.stringify(checks);
      }
    }
    if (frameJump) {
      const shotChecks = frameJump(camera);
      if (measuredFrame !== shotChecks) {
        measuredFrame = shotChecks;
        document.documentElement.dataset.jumpFraming = JSON.stringify(shotChecks);
      }
    }
    if (!pinned && !preview) {
      frameOfficialGrid(camera,st,phase);
      if(st.atlasCursor && harbourBerths?.length && !reduce && (phase==='idle' || phase==='countdown')){
        const wide=phase==='idle'?1:T.MathUtils.smoothstep(remaining,1.7,2.85);
        if(wide>0)frameMarinaGrid(st,wide);
      }
      official.frameTow(camera,st);
    }
    frameCrest?.(st,camera,dt,phase==='racing' && !pinned && !preview && !reviewTake && !st.finished && !reduce);
    frameAtlasPursuit(st, dt, reduce);
    if(demo && (phase==='idle' || phase==='countdown'))frameTiltGrid(reduce);
    camera.updateProjectionMatrix();
    if(frameDemoDuel)frameDemoDuel(camera,st,dt,phase==='racing' && !paused && !st.finished,reduce);
  }

  function render(ms) {
    if(boot.failed)return;
    // Start the first countdown after the initial GPU draw and asset setup.
    const frameDt = frames ? Math.max(0, (ms - frameTime) / 1000) : 0;
    frameTime = ms;
    if (resolutionToggle.checked && !pinned && !preview && !reviewTake && !paused) adaptResolution(frameDt);
    if (frames) advance(demo ? performance.now() : ms);
    if (!pinned && !preview) devices.samplePads(ms);
    const st = race.state;
    while(hapticIndex<st.events.length) {
      const e=st.events[hapticIndex++];
      if(!paused && !preview && !pinned) devices.feedback(e);
    }
    const liveCombat = phase === 'racing' && !paused && !pinned && !preview;
    if(updateDemoMarks)updateDemoMarks(st.waveTime,st.atlasCursor.routeM);
    official.update(st, phase, remaining, preview, camera.aspect);
    visualOptions.lowEffects = lowEffects();
    visualOptions.royalChase=!!oldWater && st.id==='king-carlos' && !pinned && !preview && !reviewTake;
    visualOptions.sampleContact = liveCombat || (!!preview && !query.has('age'));
    if (!impact.holding(ms, !liveCombat || visualOptions.lowEffects)) {
      const beat = drawRiders(st, visualOptions);
      if (beat?.presented && beat.reached && liveCombat) {
        const raceTime = beat.time - (st.waveTime - st.time);
        impact.contact({...beat, raceTime, audible:sound.impact(beat.kind, visualOptions.lowEffects,beat.modelId??beat.actorId)}, ms, visualOptions.lowEffects);
      }
      positionCamera(st, paused || preview ? 0 : Math.min(frameDt,maxRaceFrame), liveCombat ? impact.recoil(ms, visualOptions.lowEffects) : 0);
      world.update(st.waveTime, camera, renderer, frames && !pinned && !preview ? visual.preparePickupReflection : undefined);
    } else {
      visual.syncPickupProps(st,st.waveTime,visualOptions);
    }
    renderer.render(scene, finishPhoto?.cameraForFrame() ?? camera);
    if(pointLane)pointLane(camera,st,liveCombat);
    if(showKingAtRescue && !paused && !pinned && !preview)showKingAtRescue(st,visual,camera);
    viewFrustum.setFromProjectionMatrix(clipMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    cameraReady=true;
    if(frames && !pinned && !preview && !paused && phase!=='finished') {
      visual.prepareAhead(st,camera,renderer);
    }
    if (st.id === 'influencer' && !preview && (phase === 'racing' || phase === 'finished')) {
      replays ??= createWipeoutReplays(canvas, camera, byId('wipeout-replays'));
      replays.frame(st, pit.open, ms);
    }
    sound.update(st, paused || pinned || phase === 'idle' || !!preview, phase === 'countdown', visualOptions.lowEffects);
    updateGrid();
    const activeScheme=devices.input.scheme;
    if(!pinned && !preview)teach(st,phase,remaining,activeScheme,paused,devices.sensor);
    if (!pinned && (ms - lastHUD > 65 || st.events.length!==hudEventCount || activeScheme!==hudScheme || !frames || phase !== hudPhase)) {
      berth.hidden=paused || !!preview || !!pinned || phase!=='racing' || !atShop(st);
      hud.update(st, phase,lowEffects() || paused || !!preview,race.wakeFootprint);
      if(demo){
        const hidden=phase!=='racing' || paused;
        if(demoCue.hidden!==hidden){
          demoCue.hidden=hidden;
          byId('demo-rank').hidden=hidden;
        }
        const still=hidden || reducedMotion() || st.speed<34;
        if(wind.hidden!==still)wind.hidden=still;
        if(!still){
          const opacity=((light==='night'?1:.9)*T.MathUtils.smoothstep(st.speed,34,light==='night'?54:62)).toFixed(2);
          if(Number(wind.style.opacity)!==Number(opacity))wind.style.opacity=opacity;
        }
        if(!demoCue.hidden){
          const cue=demoGuidance.demoInstruction(course,st);
          const symbol=demoCue.children[0];
          if(cue.offset){
            if(symbol.dataset.offset!==cue.offset)symbol.dataset.offset=cue.offset;
          }else if(symbol.dataset.offset)delete symbol.dataset.offset;
          const carve=label('carve',activeScheme==='PAD');
          const detail=cue.detail==='Hold gas'?label('throttle'):cue.title==='Release carve'?
            (activeScheme==='TILT'?'Lift finger':activeScheme==='TOUCH'?'Centre steering':carve):cue.title.startsWith('Carve ')?
            carve+' · '+cue.detail.split(' · ').at(-1):cue.title.startsWith('Hop or pass')?
            (activeScheme==='TOUCH'?'⌃⌃':label('jump'))+' · '+cue.detail:cue.detail;
          const words=[cue.icon,cue.title,detail,''];
          for(let i=0;i<words.length;i++){
            const node=demoCue.children[i];
            const mark=i===0 && marks[words[i]];
            if(mark){
              if(node.firstChild!==mark)node.replaceChildren(mark);
            }else if(node.textContent!==words[i])node.textContent=words[i];
          }
        }
      }
      lastHUD = ms;
      hudPhase = phase;
      hudEventCount=st.events.length;
      hudScheme=activeScheme;
    }
    if(instruments && !pinned && !preview)instruments(st,phase,paused,reducedMotion());
    if (!frames && pinned) {
      const actor = visual.player.children.find(o => o.name === choice.modelId && o.getObjectByName('Waist'));
      if (actor) {
        const box = new T.Box3().setFromObject(actor), head = box.max.clone().project(camera);
        const hip = actor.getObjectByName('Waist').getWorldPosition(new T.Vector3()).project(camera);
        document.documentElement.dataset.riderShare = Math.abs((head.y - hip.y) / 2).toFixed(4);
      }
    }
    if (!frames) {
      if(renderer.getContext().isContextLost() || !renderer.info.render.calls){
        boot.fail('No picture came through. Close other tabs and retry.');
        return;
      }
      document.documentElement.dataset.firstFrame = performance.now().toFixed(1);
      last = frameTime = performance.now();
    }
    frames++;
    frameBudget=maxRaceFrame;
    requestAnimationFrame(render);
  }
  // Read-only snapshot for the normal route and the deterministic action replays.
  window.rideTelemetry = detail => {
    const s = race.state;
    if(demo && detail==='saddle')return {light,eyeDistance:Math.hypot(camera.position.x-s.x,camera.position.z+s.s),view:camera.matrixWorldInverse.toArray(),projection:camera.projectionMatrix.toArray()};
    if(detail==='field')return [s,...s.rivals??[s.rival]].map(r=>({id:r.id,x:r.x,s:r.s,m:r.atlasCursor?.routeM,
      mph:r.speed,gates:r.loop?.passed,finish:r.finishTime,streams:r.streamCount??0,chain:r.streamChain,streamTime:r.streamTime,band:r.band,gapSeconds:r.gapSeconds}));
    if(demo && detail==='demo')return {cue:demoGuidance.demoInstruction(course,s),fov:camera.fov,chaseDistance,cameraDistance,duel:s.demoDuel,routeM:s.atlasCursor.routeM};
    if(detail==='stream' && world.streamStatus)return world.streamStatus();
    if(detail==='atlas' && course.atlas) return {kind:course.atlas.kind,distanceM:course.atlas.distanceM,player:s.atlasCursor,rival:s.rival.atlasCursor,gate:s.loop?.next?.name,time:s.time};
    if(detail==='controls') return devices.telemetry();
    if(detail==='slipstream'){
      const d=s.slipstream;
      return d && {...d.wake,gapM:d.gapM,draft:d.draft,rivalDraft:d.rivalDraft,
        slingReady:d.slingReady,slingTime:d.slingTime,cones:visual.windCones()};
    }
    if(detail==='ride3')return {
      station:s.s,heading:s.heading,velocityHeading:s.velocityHeading,lean:s.lean,hullLean:s.hullLean,
      steeringLock:s.steeringLock,carveCharge:s.carveCharge,carveTier:s.carveTier,
      held:s.held,doubloons:s.doubloons,rivalDoubloons:s.rival.doubloons,launchPlume:s.launchPlume,
      glideTime:s.glideTime,glassGlide:s.glassGlide,trick:s.trick&&{...s.trick},
      rivalAssist:s.rival.assist,drag:s.drag&&{launch:s.drag.launch,rev:s.drag.rev,staged:s.drag.stagedLaunch,draft:s.drag.draft},
      objects:s.objects.map(o=>({id:o.id,kind:o.kind,x:o.x,s:o.s,width:o.width,length:o.length,active:o.active,required:o.required,height:o.height,lipS:o.lipS,respawnAt:o.respawnAt}))
    };
    if(detail==='wildlife'){
      return s.objects.filter(o=>o.gatorMotion).map(o=>{
        const {station,x,z,yaw,warning,push,release,dive}=o.gatorMotion;
        return {id:o.id,station,x,z,yaw,warning,push,release,dive,active:o.active};
      });
    }
    return {
      course: selected.id, fieldClass, courseName: course.name, waterType: course.waterType, id: s.id, variant: choice.variant, modelId: choice.modelId, rivalModelId:s.rival.modelId??s.rival.id, phase, paused, countdown: remaining,
      beat: byId('countdown').textContent, throttle: !!controls().throttle, actionShot: preview, shotEvent: previewEvent && {...previewEvent},
      ...(s.loop ? {mode:'loop',lap:s.loop.lap,laps:s.loop.laps,nextGate:s.loop.next.name,
        gatesPassed:s.loop.passed,rivalGates:s.rival.loop.passed,heading:s.heading,lapSplit:s.loop.lastLap,
        missedGate:s.loop.missed,rivalX:s.rival.x,rivalY:s.rival.y,rivalHeading:s.rival.heading,cameraY:camera.position.y} : {}),
      official: official.snapshot(),
      startS: s.startS, s: s.s, x: s.x, y: s.y, pitch: s.pitch, rivalS: s.rival.s, waveTime: s.waveTime,
      speed: s.speed, reverseSpeed:s.reverseSpeed, charge: s.charge, score: s.score, rings: s.rings, held: s.held, finished: s.finished, time: s.time,
      place:s.place,finishTime:s.finishTime,rivalFinishTime:s.rival.finishTime,
      inReach: s.inReach, actionReady: {...s.actionReady}, cafeHeat: s.cafeHeat, cafeTime: s.cafeTime,
      filmedWipeouts: s.filmedWipeouts, shortcutHint: s.shortcutHint && {...s.shortcutHint},
      fov: camera.fov, cameraDistance, reducedMotion: reducedMotion(), lowEffects: lowEffects(), frames,
      potWindup: visual.potWindup(),
      lastImpact: impact.latest && {...impact.latest, point:[...impact.latest.point]},
      draws: {calls: renderer.info.render.calls, triangles: renderer.info.render.triangles}, events: s.events.slice(-16)
    };
  };
  let frameTime = last, hudPhase;
  if(query.get('check')==='pad')import('./controller-check.js').then(({controllerCheck})=>controllerCheck(window.rideTelemetry));
  if(reviewTake){
    const seconds=query.has('at')?Number(query.get('at')):null;
    let receipt;
    if(demo){
      const {seekEurekaLine}=await import('./eureka-replay.js');
      receipt=seekEurekaLine(race,course,reviewTake,seconds??0);
    }else if(oldWater){
      const {seekOldWaterReplay}=await import('./old-water-replay.js');
      receipt=await seekOldWaterReplay(race,course,reviewTake,seconds);
    }else{
      receipt=await archive.seekAtlasReplay(race,course,reviewTake,seconds??0,recordedCourse);
      for(const rider of [race.state,race.state.rival])bindReplayWake(rider,recording.hullWake(rider));
    }
    document.documentElement.dataset.review=JSON.stringify(receipt);
    hapticIndex=race.state.events.length;
    phase=race.state.finished?'finished':'racing';
    if(race.state.finished)showPit(true);
  }
  await showStage('first frame','Drawing the starting grid…');
  if(boot.failed)return;
  render(performance.now());
  const live=!pinned && !preview && !reviewTake;
  if(live)boot.grid();
  // Give the first draw a paint opportunity before dismissing the watchdog.
  requestAnimationFrame(()=>{
    if(boot.failed || renderer.getContext().isContextLost())return;
    const launch=()=>{
      if(boot.failed)return;
      if(live)devices.launch();
      boot.ready();
      document.documentElement.dataset.ready='ride';
    };
    if(live && devices.input.scheme!=='TOUCH' && devices.input.scheme!=='TILT')setTimeout(launch,650);
    else launch();
  });
}

if(boot)start().catch(error=>boot.fail('The game could not open. Retry to load the race again.',error));
else {
  // An earlier cached document may have requested this newer entry module.
  const next=new URL(location.href);
  next.searchParams.set('build',Date.now());
  location.replace(next);
}
