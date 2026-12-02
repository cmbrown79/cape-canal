// Node-only re-rides of the delivered survey. Every movement after the grid is
// produced by fixed-step inputs. Log the blocking pose if either pilot stalls.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRace,FIXED_STEP} from '../app/race.js';
import {createAtlasNavigation} from '../app/atlas-navigation.js';
import {angleDifference,raceMeters} from '../app/loop.js';

const read=id=>JSON.parse(readFileSync(new URL('../data/rides/'+id+'.json',import.meta.url)));
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function ride(id,option='') {
  const course=read(id), nav=createAtlasNavigation(course), race=createRace(course);
  const st=race.state, rival=st.rival;
  const grid=[st.x,st.s,rival.x,rival.s];
  race.idle(.5);race.step(2,{throttle:1});race.reset();
  assert.deepEqual([st.x,st.s,st.rival.x,st.rival.s],grid);
  assert.equal(st.time,0);assert.equal(st.atlasCursor.splitTimes.length,0);
  const limit=(course.atlas.distanceM*course.atlas.laps/15+140)/FIXED_STEP;
  let last=0,prev=0, peak=0, dryFlight=false,shortcutUsed=false, differentBiomes=false;
  const seen=new Set();
  for(let tick=0;tick<limit && !st.finished;tick++){
    const c=st.atlasCursor;
    let plan=nav.pilot(st);
    if(option==='shortcut' && course.atlas.shortcut && c.lap===1 && c.branch==='main'
        && c.routeM>course.atlas.shortcut.forkM-8 && c.routeM<course.atlas.shortcut.forkM+35) {
      const aim=nav.sample(Math.max(c.routeM+17,course.atlas.shortcut.forkM+14),'shortcut');
      const delta=angleDifference(Math.atan2(aim.x-st.x,aim.s-st.s),st.heading);
      plan={steer:clamp(3*delta,-1,1),pace:50};
    }
    // The human motor has bar/velocity lag. Release gas and brake for chart turns.
    const error=plan.pace-st.speed;
    const input={throttle:error>=-1?1:0,brake:error < -1?Math.min(1,-error/5):0,
      steer:plan.steer, item:!!st.held, bash:tick%97===0};
    race.step(FIXED_STEP,input);
    shortcutUsed ||= c.branch==='shortcut';
    peak=Math.max(peak,st.speed);seen.add(c.waterType);
    differentBiomes ||= c.waterType!==st.rival.atlasCursor.waterType;
    if(st.airborne && !nav.wetAt(st.x,st.s))dryFlight=true;
    if(tick%120===0){
      assert.equal(raceMeters(st,course.circuit),c.raceM);
      if(!st.airborne && st.surface!=='ramp')assert.ok(nav.fits(st.x,st.s,st.heading),'player grounded on dry bank');
      if(!st.rival.airborne && st.rival.surface!=='ramp')assert.ok(nav.fits(st.rival.x,st.rival.s,st.rival.heading),'rival grounded on dry bank');
      if(c.raceM>prev+1){last=tick;prev=c.raceM;}
      if(tick-last>120*18 || (tick>120*20 && c.routeM<5 && c.lap===1))break;
    }
  }
  const summary=r=>({pos:[r.x,r.s].map(Math.round),m:Math.round(r.atlasCursor.raceM),gate:r.loop.index,
    next:r.loop.next.routeM,branch:r.atlasCursor.branch,lap:r.loop.lap,speed:r.speed.toFixed(1),heading:r.heading,
    completed:r.atlasCursor.clearedConnectors});
  console.log(id,option,st.time.toFixed(2),summary(st),summary(st.rival));
  assert.ok(st.finished,'player did not cross ordered timing line; events '+JSON.stringify(st.events.filter(e=>['launch','landing','recovery','glance'].includes(e.kind)).slice(-4)));
  assert.equal(st.atlasCursor.raceM,course.atlas.distanceM*course.atlas.laps);
  assert.equal(st.loop.passed,course.circuit.gates.length*course.atlas.laps);
  assert.ok(peak>60);
  if(id==='bikini' && !option)assert.ok(!st.events.some(e=>e.kind==='launch' && e.actor==='player'),
    'regular circuit is fully navigable without the causeway jump');
  if(option==='shortcut')assert.ok(shortcutUsed && dryFlight && st.events.some(e=>e.kind==='landing' && e.objectId==='causeway-cut' && e.clean));
  if(id.startsWith('gator')) {
    assert.deepEqual([...seen],['FRESH','SALT']);assert.ok(dryFlight && differentBiomes);
    for(const d of course.atlas.connectors)assert.ok(st.atlasCursor.clearedConnectors.includes(d.id),d.id);
    assert.equal(st.atlasCursor.splitTimes.length,course.atlas.splitM.length);
  }
  return race;
}
function gateAndIslandChecks() {
  const course=read('bikini'), race=createRace(course),r=race.state,nav=createAtlasNavigation(course);
  const missed=course.circuit.gates[1], finish=course.circuit.gates.at(-1);
  // Isolate the gate scorer: a finite sweep at a later gate or across the
  // timing line at the grid must never award the opening checkpoint.
  for(const g of [missed,finish]) {
    r.x=g.x+g.nx;r.s=g.s+g.ns;
    nav.score(r,g.x-g.nx,g.s-g.ns,1,FIXED_STEP,()=>{});
    assert.equal(r.loop.passed,0);assert.ok(!r.finished);
  }
  race.reset();
  const first=course.circuit.gates[0];
  const n=Math.ceil(first.routeM);
  for(let m=1;m<n;m++) {
    const p=nav.sample(m);r.x=p.x;r.s=p.s;
    nav.score(r,r.x,r.s,m*FIXED_STEP,FIXED_STEP,()=>{});
  }
  r.x=first.x-first.nx;r.s=first.s-first.ns;
  nav.score(r,first.x+first.nx,first.s+first.ns,2,FIXED_STEP,()=>{});
  assert.equal(r.loop.passed,0,'reverse gate crossing');
  // A hole narrower than the hull can lie between all four corner probes.
  const hole=[[9.8,10.7],[10.2,10.7],[10.2,10.9],[9.8,10.9]];
  const water=[{type:'SALT',rings:[[[0,0],[20,0],[20,20],[0,20]],hole]}];
  const lagoon=createAtlasNavigation({...course,atlas:{...course.atlas,water,connectors:[]}});
  assert.ok(lagoon.wetAt(10,10));assert.equal(lagoon.wetAt(10,10.8),null);
  assert.equal(lagoon.fits(10,10,0),false);
  assert.ok(lagoon.fits(6,10,0));
}
function controlsAndContainment() {
  gateAndIslandChecks();
  pickupLine();
  const c=read('harbour'),nav=createAtlasNavigation(c);
  const outcomes=[];
  for(const rate of [30,60,120]) {
    const race=createRace(c),st=race.state;
    race.idle(.5);
    for(let i=0;i<rate*14;i++)race.step(1/rate,{throttle:true,steer:i>=rate*2?.45:0});
    assert.ok(nav.fits(st.x,st.s,st.heading));
    assert.ok(st.events.some(e=>e.obstacle==='bank' && e.actor==='player'));
    assert.ok(st.atlasCursor.raceM<c.atlas.distanceM*.05 && !st.finished);
    outcomes.push([st.x,st.s,st.y,st.speed,st.atlasCursor.routeM,st.loop.passed]);
    race.reset(); assert.equal(st.atlasCursor.raceM,0);assert.equal(st.loop.passed,0);
  }
  assert.deepEqual(outcomes[0],outcomes[1]);assert.deepEqual(outcomes[1],outcomes[2]);
  // Let the opponent race a stationary human from the actual two-ski grid.
  const race=createRace(c),st=race.state;
  while(!st.rival.finished && st.time<300)race.step(1/30,{});
  assert.ok(st.rival.finished && !st.finished,'rival must finish independently');
  assert.equal(st.rival.loop.passed,c.circuit.gates.length);
  console.log('Harbour bank contact, reset and 30/60/120 Hz agree. Rival finish',st.rival.finishTime);
}

function pickupLine() {
  const c=read('gator-endurance'),nav=createAtlasNavigation(c),race=createRace(c),r=race.state;
  const cup=r.objects.find(o=>o.kind==='cafecito');
  let heat=0;
  for(let tick=0;tick<120*12;tick++) {
    let steer=nav.pilot(r).steer;
    if(!r.hasPickedUp && Math.hypot(cup.x-r.x,cup.s-r.s)<100) {
      steer=clamp(3*angleDifference(Math.atan2(cup.x-r.x,cup.s-r.s),r.heading),-1,1);
    }
    race.step(FIXED_STEP,{throttle:1,steer,item:!!r.held,bash:tick%97===0});
    heat=Math.max(heat,r.cafeHeat);
  }
  assert.ok(r.events.some(e=>e.actor==='player' && e.kind==='bash' && e.hit));
  assert.ok(r.events.some(e=>e.actor==='player' && e.kind==='pickup' && e.objectId===cup.id));
  assert.ok(r.events.some(e=>e.actor==='player' && e.kind==='item' && e.item==='cafecito') && heat>.9);
}
function headOnBank() {
  // Drive straight past an eastbound turn into its perpendicular bank, then
  // hold throttle against it. The displayed hull speed must follow accepted motion.
  const course=read('harbour');
  course.atlas={kind:'point',line:[[20,20],[20,34],[55,34]],laps:1,distanceM:49,
    water:[{type:'SALT',rings:[[[0,0],[60,0],[60,40],[0,40]]]}]};
  course.circuit={laps:1,start:{x:20,s:20,heading:0},
    gates:[{x:55,s:34,nx:1,ns:0,width:8,name:'Finish',routeM:49}]};
  course.raceDressing={objects:[]};
  const race=createRace(course),r=race.state;
  for(let i=0;i<10*120;i++) {
    const x=r.x,s=r.s;
    race.step(FIXED_STEP,{throttle:1});
    if(i>=9*120){
      assert.ok(Math.hypot(r.x-x,r.s-s)<.001 && r.speed<.3,'blocked throttle raised hull speed');
      assert.ok(r.s+1.6<=40,'bow crossed perpendicular bank');
    }
  }
  assert.ok(r.s>38,'ski must have reached the bank');
  const stop=r.s;
  for(let i=0;i<120;i++)race.step(FIXED_STEP,{brake:1,reverse:1});
  assert.ok(stop-r.s>1,'reverse must remain available from bank contact');
}

// Reproduce the designer's 8 m outside line through Harbour's Eternity dogleg,
// including its quantized bar and brake inputs. No reverse or recovery assist.
function harbourOutside() {
  const course=read('harbour'),nav=createAtlasNavigation(course),race=createRace(course,'cafecito');
  const r=race.state;
  race.idle(3);
  let contacts=0,events=0,stalled=0,maxStall=0;
  while(!r.finished && r.time<285) {
    const m=r.atlasCursor.routeM, look=clamp(5+r.speed*.16,6,20);
    const q=nav.sample(m+look),far=nav.sample(m+look+22);
    if(m+look>course.atlas.distanceM){q.x+=6*Math.sin(q.heading);q.s+=6*Math.cos(q.heading);}
    if(m>=3450 && m<=4050) {
      const factor=clamp(Math.min((m-3450)/70,(4050-m)/70),0,1);
      for(const offset of [8,6,4,2]) {
        const x=q.x+factor*offset*Math.cos(q.heading),s=q.s-factor*offset*Math.sin(q.heading);
        if(nav.fits(x,s,q.heading)){q.x=x;q.s=s;break;}
      }
    }
    const desired=Math.atan2(q.x-r.x,q.s-r.s),error=angleDifference(desired,r.heading);
    const bend=Math.max(Math.abs(error),Math.abs(angleDifference(far.heading,desired)));
    const pace=clamp(85-44*bend,16,85);
    const oldX=r.x,oldS=r.s;
    race.step(FIXED_STEP,{throttle:Number(r.speed<=pace+1),
      brake:+clamp((r.speed-pace-1)/5,0,1).toFixed(3),steer:+clamp(error*2.85,-1,1).toFixed(3)});
    if(m>=3450 && m<=4050){
      assert.ok(nav.fits(r.x,r.s,r.heading),'grounded hull left surveyed water');
      for(const e of r.events.slice(events))if(e.actor==='player' && e.obstacle==='bank')contacts++;
      const moved=Math.hypot(r.x-oldX,r.s-oldS);
      stalled=moved<.001?stalled+1:0;maxStall=Math.max(maxStall,stalled);
      assert.ok(stalled<120,'outside line pinned for one second at '+m.toFixed(2)+' m, '+r.speed.toFixed(1)+' mph');
      if(stalled>1)assert.ok(r.speed<1,'stationary hull reports '+r.speed.toFixed(1)+' mph at '+m.toFixed(2)+' m');
    }
    events=r.events.length;
  }
  assert.ok(contacts>0,'outside run must exercise bank contact');
  assert.ok(r.finished && r.loop.passed===course.circuit.gates.length,'outside run must finish every gate');
  console.log('Harbour outside', {seconds:r.finishTime,gates:r.loop.passed,bankContacts:contacts,maxStationaryTicks:maxStall});
}

// Match the designer's sector (five metres either side of the fork/rejoin).
// After a SHORT landing the retry holds full throttle all the way to touchdown.
function bikiniSectors() {
  const course=read('bikini'),nav=createAtlasNavigation(course),cut=course.atlas.shortcut;
  const deck=nav.connectors.find(d=>d.branch==='shortcut');
  const start=cut.forkM-5,end=cut.rejoinM+5;
  function run(line) {
    const race=createRace(course,'cafecito'),r=race.state;
    race.idle(3);
    let entry,exit,impaired=line==='short',gasRetry=false,events=0;
    const landings=[],launches=[];
    while(exit===undefined && r.time<65) {
      const c=r.atlasCursor,m=c.routeM,look=clamp(5+r.speed*.16,6,20);
      const choose=line!=='wet' && m>=cut.forkM-10 && m<=cut.rejoinM &&
        (c.branch==='shortcut' || m<cut.forkM+32);
      const branch=choose?'shortcut':c.branch;
      const reach=m+look*(branch==='shortcut'?1.45:1);
      let q=nav.sample(reach,branch),far=nav.sample(reach+22,branch),rampPace;
      const p=nav.local(deck,r.x,r.s);
      if(branch==='shortcut' && !c.clearedConnectors.includes(deck.id) && m>deck.entryM-110 && m<deck.entryM+180 &&
          Math.abs(p.across)<35 && p.along> -76 && p.along<deck.span+8) {
        q={x:deck.from[0]+(p.along+look)*deck.ux,s:deck.from[1]+(p.along+look)*deck.us,heading:deck.heading};
        far=q;rampPace=impaired?32:76;
      }
      const desired=Math.atan2(q.x-r.x,q.s-r.s),error=angleDifference(desired,r.heading);
      const pace=rampPace??clamp(85-44*Math.max(Math.abs(error),Math.abs(angleDifference(far.heading,desired))),16,85);
      race.step(FIXED_STEP,{throttle:gasRetry?1:Number(r.speed<=pace+1),
        brake:gasRetry?0:+clamp((r.speed-pace-1)/5,0,1).toFixed(3),steer:+clamp(error*2.85,-1,1).toFixed(3)});
      for(;events<r.events.length;events++) {
        const e=r.events[events];if(e.actor!=='player')continue;
        if(e.kind==='launch')launches.push(r.speed);
        if(e.kind==='landing') {
          landings.push({result:e.result,mph:r.speed});
          assert.ok(nav.fits(r.x,r.s,r.heading),'landing or retry pose must be on surveyed water');
          if(e.result==='short'){impaired=false;gasRetry=true;}else gasRetry=false;
        }
      }
      const crossed=station=>m<station && c.routeM>=station;
      const crossingTime=station=>r.time-FIXED_STEP+FIXED_STEP*(station-m)/(c.routeM-m);
      if(entry===undefined && crossed(start))entry=crossingTime(start);
      if(entry!==undefined && crossed(end))exit=crossingTime(end);
    }
    assert.ok(Number.isFinite(exit-entry),'sector rejoin unreachable on '+line+' '+JSON.stringify(landings));
    return {line,entry,seconds:exit-entry,launches,landings};
  }
  const wet=run('wet'),clean=run('clean'),short=run('short');
  console.log('Bikini sector',start,end,JSON.stringify([wet,clean,short]));
  assert.ok(Math.max(wet.entry,clean.entry,short.entry)-Math.min(wet.entry,clean.entry,short.entry)<.01);
  assert.deepEqual(wet.landings,[]);
  assert.deepEqual(clean.landings.map(x=>x.result),['clean']);
  assert.deepEqual(short.landings.map(x=>x.result),['short','clean']);
  assert.ok(short.landings[0].mph>0 && short.landings[0].mph<short.launches[0]);
  assert.ok(wet.seconds-clean.seconds>6,'clean cut must retain its measured six-second advantage');
  assert.ok(short.seconds-wet.seconds>.20,'wet must beat the immediate-gas retry by a measurable margin');
}

function shortLaunch() {
  const c=read('gator-endurance'),nav=createAtlasNavigation(c),race=createRace(c);
  const st=race.state, first=c.atlas.connectors[0];
  let failed=false,retried=false,failedPose;
  while(st.time<85 && !retried) {
    const m=st.atlasCursor.routeM;
    const plan=nav.pilot(st);
    const pace=m>first.stationM-95 && !failed ? 28:plan.pace;
    race.step(FIXED_STEP,{steer:plan.steer,throttle:st.speed<pace+.1,brake:st.speed>pace+1});
    if(!failed && st.events.some(e=>e.kind==='landing' && e.actor==='player' && e.result==='short')) {
      failed=true;failedPose=[st.x,st.s,st.speed];
      assert.ok(st.speed>0 && nav.fits(st.x,st.s,st.heading));
      assert.ok(!st.atlasCursor.clearedConnectors.includes(first.id));
    }
    retried=st.atlasCursor.clearedConnectors.includes(first.id);
  }
  assert.ok(failed && retried,'short launch must recover and allow a powered retry '+JSON.stringify(failedPose));
  console.log('Garden Boulevard short landing and powered retry',failedPose,st.time);
}

// Geometry queries only. The full re-rides below always start on the grid.
function continuousWetLanes(nav, deck) {
  const offsets=[];
  for(let offset=-64;offset<=64;offset+=.5) {
    let continuous=true;
    for(let step=0;step<=Math.ceil(deck.span/.5);step++) {
      const along=Math.min(step*.5,deck.span);
      const x=deck.from[0]+deck.ux*along+deck.us*offset;
      const s=deck.from[1]+deck.us*along-deck.ux*offset;
      if(!nav.fits(x,s,deck.heading)){continuous=false;break;}
    }
    if(continuous)offsets.push(offset);
  }
  return offsets;
}
function rideGardenBypass(course,oldCourse,nav) {
  const original=createRace(oldCourse),masked=createRace(course),deck=nav.connectors[0];
  let originalAlong,maskedAlong;
  for(let tick=0;tick<35*120;tick++){
    const rider=original.state,loc=nav.local(deck,rider.x,rider.s);
    const look=clamp(5+.13*rider.speed,7,16);
    let target=nav.sample(rider.atlasCursor.routeM+look);
    if(loc.along> -118) {
      const offset=14*clamp((loc.along+118)/50,0,1);
      target={x:deck.from[0]+deck.ux*(loc.along+look)+deck.us*offset,
        s:deck.from[1]+deck.us*(loc.along+look)-deck.ux*offset};
    }
    const bearing=Math.atan2(target.x-rider.x,target.s-rider.s);
    const input={steer:clamp(2.8*angleDifference(bearing,rider.heading),-1,1),throttle:1};
    original.step(FIXED_STEP,input);masked.step(FIXED_STEP,input);
    originalAlong=nav.local(deck,rider.x,rider.s).along;
    maskedAlong=nav.local(deck,masked.state.x,masked.state.s).along;
    assert.ok(!rider.airborne && !masked.state.airborne);
    if(originalAlong>deck.span+6)break;
  }
  assert.ok(originalAlong>deck.span+6,'control hull did not pass beside the Garden ramp');
  assert.ok(maskedAlong<deck.span && masked.state.speed<.3,'closed Garden road admitted the powered bypass');
  assert.ok(masked.state.events.some(e=>e.actor==='player' && e.obstacle==='bank'));
  console.log('Garden identical grid inputs, metres along connector:',originalAlong.toFixed(2),'->',maskedAlong.toFixed(2),
    'at',masked.state.speed.toFixed(2),'mph');
}
function obstructionChecks() {
  const marina=createAtlasNavigation(read('harbour'));
  // Adjacent hydro polygons overlap this interior of the western occupied pier.
  assert.equal(marina.wetAt(3595,781),null);
  assert.equal(marina.fits(3595,781,0),false);
  for(let m=0;m<=240;m+=.5){
    const p=marina.sample(m);
    assert.ok(marina.fits(p.x,p.s,p.heading),'marina fairway blocked at '+m+' m');
  }
  // A polygon hole is a water opening, and overlapping freshwater cannot
  // reopen a dry crest. This also exercises tiles reached in different orders.
  const ring=(x0,s0,x1,s1)=>[[x0,s0],[x1,s0],[x1,s1],[x0,s1]];
  const fixture=read('harbour');
  const pool=ring(0,0,160,160);
  const slab={id:'crest',name:'Crest with opening',rings:[ring(0,32,160,96),ring(42,38,54,90)]};
  fixture.atlas={...fixture.atlas,connectors:[],water:[{type:'SALT',rings:[pool]},
    {type:'FRESH',rings:[ring(0,0,128,128)]}],obstructions:[slab]};
  const fixtureNav=createAtlasNavigation(fixture);
  assert.equal(fixtureNav.wetAt(28,60),null,'closed crest must override both water polygons');
  assert.equal(fixtureNav.wetAt(48,60),'FRESH');assert.ok(fixtureNav.fits(48,60,0));
  assert.equal(fixtureNav.fits(42.4,60,0),false,'hull overlaps the side of the opening');
  assert.equal(fixtureNav.wetAt(150,110),'SALT');
  assert.equal(fixtureNav.wetAt(80,64),null);assert.equal(fixtureNav.wetAt(88,70),null);
  const openLanes=[];
  for(const id of ['gator-endurance','gator-gulf']) {
    const course=read(id), atlas=course.atlas;
    const oldCourse={...course,atlas:{...atlas,obstructions:[]}};
    const before=createAtlasNavigation(oldCourse);
    const after=createAtlasNavigation(course);
    for(const deck of after.connectors.filter(d=>d.required)) {
      const old=continuousWetLanes(before,deck),now=continuousWetLanes(after,deck);
      const extent=old.length?' (original offsets '+old[0]+' to '+old.at(-1)+' m)':'';
      console.log(id,deck.name,old.length,'->',now.length,'continuous wet lanes'+extent);
      if(now.length)openLanes.push({id,crossing:deck.name,offsets:now});
    }
    if(id==='gator-endurance')rideGardenBypass(course,oldCourse,before);
    const bridges=[['El Dorado Boulevard',11140],['Old Burnt Store Road',14840]];
    if(id==='gator-gulf'){
      const chart=JSON.parse(readFileSync(new URL('../data/atlas/gulf-bridges.json',import.meta.url)));
      const [lon0,lat0]=atlas.originWGS84;
      for(const crossing of chart.bridges){
        const [lon,lat]=crossing.navigation.centerWGS84;
        const x=(lon-lon0)*99577.66839375417,s=(lat-lat0)*110797.7270831281;
        const rough=crossing.id==='matlacha'?24094:45998;
        let nearest,dist=Infinity;
        for(let m=rough-160;m<rough+160;m+=.25){
          const p=after.sample(m),d=Math.hypot(p.x-x,p.s-s);
          if(d<dist){dist=d;nearest=m;}
        }
        assert.ok(dist<.3,crossing.name+' route must pass the surveyed navigation opening');
        bridges.push([crossing.name,nearest]);
      }
    }
    for(const [name,m] of bridges) {
      const q=after.sample(m);
      const bridge=atlas.structures.find(o=>{
        if(o.kind!=='bridge'||o.name!==name)return false;
        if(!o.line)return Math.hypot(q.x-o.x,q.s-o.s)<3;
        const dx=q.x-o.x,ds=q.s-o.s,sn=Math.sin(o.heading),cs=Math.cos(o.heading);
        return Math.abs(dx*sn+ds*cs)<=o.length/2+.25 && Math.abs(dx*cs-ds*sn)<o.width/2;
      });
      assert.ok(bridge,name+' underpass missing from the route');
      for(let along=-bridge.width;along<=bridge.width;along+=.5) {
        const p=after.sample(m+along);
        for(const offset of [-2,0,2]){
          const x=p.x+offset*Math.cos(p.heading),s=p.s-offset*Math.sin(p.heading);
          const wasOpen=before.fits(x,s,p.heading);
          if(offset===0)assert.ok(wasOpen,name+' baseline underpass centre line');
          assert.equal(after.fits(x,s,p.heading),wasOpen,name+' underpass hull clearance changed');
          assert.equal(after.wetAt(x,s),before.wetAt(x,s),name+' underpass biome');
        }
      }
    }
  }
  assert.deepEqual(openLanes,[],'continuous grounded routes under closed crossings');
}

const runs=process.argv.slice(2);
for(const key of runs.length?runs:['controls','obstructions','retry','bikini-sector','outside','harbour','bikini','bikini:shortcut','gator-endurance','gator-gulf']) {
  if(key==='obstructions')obstructionChecks();
  else if(key==='bikini-sector')bikiniSectors();
  else if(key==='outside'){headOnBank();harbourOutside();}
  else if(key==='controls')controlsAndContainment();
  else if(key==='retry')shortLaunch();
  else {const [id,option]=key.split(':');ride(id,option);}
}
