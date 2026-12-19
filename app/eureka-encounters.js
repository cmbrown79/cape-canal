import {power} from './power-rules.js';
// Course stations measure distance along the GIS route. Local offsets are
// across the canal, positive to the rider's right regardless of heading.
import survey from '../data/authoring/eureka-demo-lots.json' with {type:'json'};
import {createAtlasNavigation} from './atlas-navigation.js';
import {angleDifference} from './loop.js';

const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const beats=['skiff','dock','gator','lift','manatee','dock','skiff','lift'];
// Vary the gaps as well as the line. Leave both junction mouths and
// the street run-up clear. Stations are metres along the surveyed route.
const stations=[36,104,240,320,374,449,505,648,716,784,864,919,992,
  1056,1138,1194,1249,1328,1396,1532,1600];
const names={skiff:'Race float',dock:'Hop pontoon',gator:'Gator water',lift:'Turn marker',manatee:'Manatee zone'};
const opposedMoorings=new Map([
  [784,{side:-1,tip:2.8,foamOffset:1.5}],
  [1056,{side:1,tip:-3,foamOffset:-4}]
]);

function across(point,offset) {
  return {x:point.x+Math.cos(point.heading)*offset,s:point.s-Math.sin(point.heading)*offset};
}

export function decorateEurekaDemo(course) {
  if(course.id!=='eureka-demo' || course.demoEncounters)return course;
  const nav=createAtlasNavigation(course), objects=[...(course.raceDressing?.objects??[])], demoEncounters=[];
  let index=0;
  for(const m of stations) {
    const berth=opposedMoorings.get(m);
    const point=nav.sample(m),side=berth?.side??(index%2===0?1:-1),kind=beats[index%beats.length];
    const id='eureka-beat-'+(++index);
    let edge=0;
    while(edge<32) {
      const probe=across(point,side*(edge+.5));
      if(!nav.wetAt(probe.x,probe.s))break;
      edge+=.5;
    }
    if(edge<5)continue;
    const wildlife=kind==='gator'||kind==='manatee';
    // The free side remains rideable. An inside line just clear of the tip
    // carries a pickup and a skim bonus; wider water costs those opportunities.
    // On the long north straight two floating race gates frame a bonus.
    // The reward line runs between the end fender and a marker.
    const paired=kind==='dock' && !!berth;
    const tip=berth?.tip??(kind==='dock'?-1.6:kind==='lift'?.8:kind==='skiff'?-.6:2.6);
    let width=kind==='dock'?Math.max(3,edge-tip-4):kind==='skiff'?2.65:kind==='gator'?5.35:kind==='manatee'?2.5:4.3;
    const length=kind==='dock'?2.2:kind==='skiff'?6.25:kind==='gator'?1.7:kind==='manatee'?4:5.5;
    width=Math.min(width,edge-tip);
    const offset=side*(tip+width/2),pos=across(point,offset);
    const fixture={id,kind:'obstacle',feature:kind==='skiff'||kind==='lift'?'marker':kind,lowDock:kind==='dock',topY:kind==='dock'?.35:undefined,...pos,width,length,yaw:point.heading,
      side,routeM:m,offset,tip:side*tip,active:true};
    if(wildlife)Object.assign(fixture,{homeX:pos.x,homeS:pos.s,wildlife:true});
    objects.push(fixture);
    if(paired){
      const end=nav.sample(m+3),berthLane=side*(tip-8.8),skiff=across(end,berthLane);
      objects.push({id:id+'-berth',kind:'obstacle',feature:'marker',assembly:id,...skiff,
        width:2.85,length:6.4,yaw:end.heading,side:-side,routeM:m+3,offset:berthLane});
    }
    const line=wildlife?-side*4.1:side*(tip-2.8);
    if(paired){
      // The existing foam glide pays out through the actual opening for both
      // skis. A wide pass around the marker is safe and misses the strip.
      const foamM=m+berth.foamOffset,exit=nav.sample(foamM),pos=across(exit,line);
      objects.push({id:id+'-glide',kind:'glide',...pos,routeM:foamM,nx:Math.sin(exit.heading),
        ns:Math.cos(exit.heading),width:3.8,length:5.2});
    }
    const recoveryLine=line-side*(paired?3:4.6);
    const reward=['cafecito','stink','citrus'][(index-1)%3];
    for(const [gap,lane,item] of [[-8,line,reward],[-7,recoveryLine,'cafecito'],[5,line,'doubloon'],[10,line+side*.6,'doubloon']]) {
      const q=nav.sample(m+gap),pos=across(q,lane);
      if(!nav.fits(pos.x,pos.s,q.heading))continue;
      objects.push({id:id+'-'+objects.length,kind:item,recoveryWing:gap===-7,...pos,routeM:m+gap,yaw:q.heading,
        width:item==='doubloon'?.8:2.5,length:item==='doubloon'?.8:2.4});
    }
    demoEncounters.push({m,id,kind,label:paired?'Pontoon gap':names[kind],paired,side,tip:side*tip,line,recoveryLine,offset,width,length});
  }
  // Five coins trace the optional arc above the first floating deck.
  const first=demoEncounters.find(b=>b.kind==='dock');
  for(let j=-2;j<=2;j++){
    const q=nav.sample(first.m+j*2.75),pos=across(q,first.tip+first.side*1.25);
    objects.push({id:'hop-gold-'+j,kind:'doubloon',...pos,yaw:q.heading,
      width:1.25,length:.84,hopHeight:1.42-.235*j*j});
  }
  // Both supply buoys leave the centre run-up clear.
  for(const deck of nav.connectors){
    const m=deck.entryM-deck.deckLength-31,p=nav.sample(m);
    for(const side of [-1,1]){
      const pos=across(p,side*3);
      objects.push({id:deck.id+'-cup-'+side,kind:'cafecito',recoveryWing:true,crossingCup:deck.id,lane:side*3,...pos,routeM:m,
        yaw:p.heading,width:2.6,length:2.3});
    }
  }
  const residentialSolids=survey.lots.flatMap(lot=>lot.head?[lot.deck,lot.head]:lot.deck?[lot.deck]:[]);
  return {...course,demoLots:survey,residentialSolids,demoEncounters,raceDressing:{...course.raceDressing,objects}};
}

// The gator enters the marked water as the first hull approaches; the
// manatee rolls farther into its refuge. The model moves with the hit shape.
export function advanceDemoWildlife(animals,a,b){
  const lead=Math.max(a,b),last=Math.min(a,b);
  for(const o of animals){
    const approach=clamp((lead-o.routeM+35)/32,0,1);
    const smooth=approach*approach*(3-2*approach);
    const shift=o.side*(o.feature==='gator'?1.65*(1-smooth):1.15*smooth);
    o.x=o.homeX+Math.cos(o.yaw)*shift;
    o.s=o.homeS-Math.sin(o.yaw)*shift;
    o.dive=clamp((last-o.routeM-6)/12,0,1);
    o.active=o.dive<1;
  }
}

// Run the chart and aim for the marked rewards, even with an empty
// stretch ahead. The navigation pilot owns jumps, retries and the finish.
export function demoRivalInput(course,nav,rival,input,now) {
  const m=rival.atlasCursor.routeM;
  if(rival.loop.missed || m>course.atlas.distanceM-28 ||
      nav.connectors.some(d=>m>d.entryM-88 && m<d.entryM+d.span+20))return;
  const mouth=course.atlas.turns.find(t=>Math.abs(t.m-m)<34);
  if(mouth){
    const side=mouth.direction==='left'?-1:1;
    if(m>mouth.m-18 && m<mouth.m+2 && input.steer*side>.12 && rival.speed>33){
      input.carve=true;
      rival.loadedTurn=mouth.m;
    }
    if(rival.loadedTurn===mouth.m && m>mouth.m+2 && rival.lastExit!==mouth.m){
      input.carve=false;
      rival.lastExit=mouth.m;
      rival.slingUntil=now+power.exit;
    }
    return;
  }
  const look=clamp(8+rival.speed*.16,9,20), aim=nav.sample(m+look);
  const zone=course.demoEncounters.find(z=>m>=z.m-44 && m<=z.m+7);
  const lane=zone?zone.line:rival.id==='mick'?-1.8:1.8;
  const p=across(aim,lane);
  if(!nav.fits(p.x,p.s,aim.heading))return;
  const error=angleDifference(Math.atan2(p.x-rival.x,p.s-rival.s),rival.heading);
  // On a straight, holding a parallel off-centre line needs the same top
  // speed as the centreline. Rate this chosen heading, not the former pilot's
  // (potentially sharp) turn back toward centre.
  const bend=Math.abs(angleDifference(nav.sample(m+look+20).heading,aim.heading));
  input.pace=clamp(rival.topSpeed-30*bend-9*Math.abs(error),23,rival.topSpeed);
  input.steer=clamp(error*3.4,-1,1);
  input.carve=Math.abs(error)>.35;
}

const rivalries={
  gasparilla:{name:'Gasparilla',lead:'My water now!',pass:'Give that lead back!',attack:'Mind the broadside!',chase:'I can smell the coffee!'},
  mick:{name:'Mick',lead:'That line is mine!',pass:'I saw that gap!',attack:'Read my wake!',chase:'Room for one more!'},
  snowbird:{name:'Snowbird',lead:'Early bird!',pass:'Well, excuse me!',attack:'I signalled!',chase:'Left my blinker on.'},
  realtor:{name:'The Realtor',lead:'Under contract!',pass:'Multiple offers!',attack:'Closing time!',chase:'Just a quick showing.'},
  chains:{name:'Big Chains',lead:'Solid gold!',pass:'Watch the finish!',attack:'Mind the chain!',chase:'Leave a little room!'}
};
export function demoOpponent(id){
  if(id==='gasparilla')return 'mick';
  if(id==='realtor' || id==='springbreaker')return 'snowbird';
  if(id==='snowbird' || id==='couple')return 'realtor';
  if(id==='mr-o' || id==='influencer')return 'chains';
  return 'gasparilla';
}
export function newDemoDuel(rivalId) {
  return {name:rivalries[rivalId].name,label:'',side:'right',
    gapM:0,rangeM:0,passed:new Set(),touched:new Set(),leader:0,speakAfter:3,turn:null,boosted:new Set(),
    farSince:null,longestAlone:0,missed:false,green:false,trimBand:0,trimUntil:0,chop:0,porpoise:0};
}

export function updateDemoDuel(course,state,input,event,boost,charge,canThrow) {
  const d=state.demoDuel,r=state.rival,m=state.atlasCursor.routeM;
  const dx=r.x-state.x,ds=r.s-state.s,side=dx*Math.cos(state.heading)-ds*Math.sin(state.heading);
  d.side=side<0?'left':'right';
  d.gapM=r.atlasCursor.routeM-m;d.rangeM=Math.hypot(dx,ds);
  // Sample at the motor rate. A dropped picture must not hide a miss or
  // split a stretch alone. The first tick is one step after the gun.
  d.missed ||= !!state.loop.missed;
  if(d.rangeM>24){
    d.farSince??=d.previousTime??0;
    d.longestAlone=Math.max(d.longestAlone,state.time-d.farSince);
  }else d.farSince=null;
  d.previousTime=state.time;
  const leading=d.gapM>2?1:d.gapM< -2?-1:0;
  const next=course.demoEncounters.find(z=>z.m>m-3);
  const fighting=state.inReach && state.speed>15;
  d.label=fighting?'Strike '+d.name:Math.abs(d.gapM)<3?d.name+' alongside':d.name+' · '+d.side+(d.gapM>0?' ahead ':' behind ')+Math.round(d.rangeM)+' m';
  d.laneCue=next && next.m-m<47 && next.m-m>4 && !fighting
    ? next.label+' · '+(next.paired?'take the gap':next.side>0?'pass left':'pass right') : '';
  d.itemCue=canThrow && !fighting ? 'Aim stink at '+d.name : '';
  if(d.laneCue || d.itemCue)d.label=d.itemCue || d.laneCue;
  if(leading && d.leader!==leading && state.time>d.speakAfter && d.rangeM<24 && state.speed>23){
    const line=rivalries[r.id][leading>0?'lead':'pass'];
    event('dialogue',r,{speaker:r.id,target:state.id,text:line},d.name+' · '+line);
    d.speakAfter=state.time+4.5;
  }
  if(d.rangeM<16 && state.time>d.speakAfter+4 && state.speed>30){
    const line=rivalries[r.id][leading>0?'attack':'chase'];
    event('dialogue',r,{speaker:r.id,target:state.id,text:line},d.name+' · '+line);
    d.speakAfter=state.time+5;
  }
  if(leading)d.leader=leading;
  const turn=course.atlas.turns.find(t=>Math.abs(t.m-m)<22);
  if(turn && input.carve && Math.sign(input.steer)===(turn.direction==='left'?-1:1) && state.speed>33)d.turn=turn.m;
  // Latch the release as the ski straightens. A small counter-steer before
  // crossing the apex should not ask the rider to start a second carve.
  if(d.turn!=null && !input.carve)d.released=d.turn;
  if(d.turn!=null && !input.carve && m>d.turn+2 && m<d.turn+33 && !d.boosted.has(d.turn)){
    d.boosted.add(d.turn);d.turn=null;
    boost(power.exit,.23);charge(.11);state.score+=100;
    state.carveBoostTime=Math.max(state.carveBoostTime,power.exit);
    event('demo-turn-sling',state,{},'Carve exit · slingshot');
  }
  for(const z of course.demoEncounters) {
    if(m<z.m+z.length/2+1 || m>z.m+z.length/2+3 || d.passed.has(z.id))continue;
    d.passed.add(z.id);
    const lateral=state.atlasCursor.lateralM;
    const clearance=Math.abs(lateral-z.offset)-z.width/2-.72;
    const wildlife=z.kind==='gator'||z.kind==='manatee';
    const clean=clearance>0 && !d.touched.has(z.id);
    const award=clean && (wildlife?clearance>2 && clearance<10:clearance<3.2) && state.speed>22;
    event('demo-decision',state,{objectId:z.id,feature:z.kind,clearanceM:clearance,clean,awarded:award});
    if(award) {
      charge(.08);state.score+=65;
      // Points alone cannot repay the longer arc. The paired doubloons
      // lead out of a clean skim and mark the width of the fast water.
      if(z.paired && Math.abs(lateral-z.line)<1.5){
        boost(power.skim,.22);
        event('demo-skim-boost',state,{objectId:z.id});
      }
      event('demo-near-miss',state,{objectId:z.id,feature:z.kind,clearanceM:clearance},wildlife?'Clean wildlife pass':'Fender skim +65');
    }
  }
}

// The same button loads a turn or trims a straight. Arm on acceleration
// through a band, then require a fresh crossing or another reach of water.
export function stepEurekaTrim(course,s,input,line,dt,event,boost,charge){
  const d=s.demoDuel,m=s.atlasCursor.routeM,w=s.slipstream.wake;
  const pressed=input.carve && !d.carveHeld;
  d.carveHeld=!!input.carve;
  const wet=!s.airborne && !s.extraction && s.surface!=='ramp';
  const running=wet && input.throttle && !input.brake && s.speed>16;
  const straight=running && !course.atlas.turns.some(t=>Math.abs(t.m-m)<39) &&
    !course.atlas.connectors?.some(c=>Math.abs(c.stationM-m)<36);
  const band=s.speed>=66?3:s.speed>=45?2:s.speed>=25?1:0;
  if(straight && (band>d.trimBand || (band===3 && m>=(d.nextTrim??0)))){
    d.trimUntil=s.time+.63;
    d.nextTrim=m+126;
  }
  if(band>d.trimBand || s.speed<[0,21,40,60][d.trimBand])d.trimBand=band;
  if(!straight)d.trimUntil=0;
  d.green=s.time<d.trimUntil;
  if(straight && pressed && Math.abs(input.steer||0)<.15){
    const clean=d.green;
    if(clean){
      boost(power.trim,.14);
      line.extra+=10;
      charge(.08);
      d.chop=0;
    }else{
      d.chop=1;
      s.speed*=.935;
    }
    d.trimUntil=0;
    d.green=false;
    event('demo-trim',s,{clean},clean?'Clean trim':'Bow bouncing');
  }
  // The churn between the two crests loads the bow. A throttle lift
  // bleeds off that load much faster than flat water under power.
  const churn=w.leader==='rival' && w.zone==='rough'?w.intensity:0;
  const chop=s.speed>55?clamp((Math.abs(s.pitch)-.055)*6,0,1):0;
  d.chop=clamp(d.chop+dt*(running?churn*1.05+chop*.64-.46:-4),0,1);
  const load=clamp((d.chop-.52)/.48,0,1);
  d.porpoise=load*.14*Math.sin(s.time*13);
  line.efficiency*=1-.085*load;
  line.thrust*=1-.27*load;
}
