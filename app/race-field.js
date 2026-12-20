import {raceMeters} from './loop.js';

// The rating is fixed for repeatable rematches. The live correction below
// is applied to the opponent's motor, never written into the class table.
const classes=new Map([[50,.9],[100,1],[150,1.07],[200,1.15]]);
export const fieldClasses=[...classes.keys()];
export const standardClass=100;
export function fieldPace(cc,id){
  const bias={mick:.012,chains:.018,snowbird:-.018,realtor:-.01,euro:.009}[id]??0;
  return (classes.get(cc)??classes.get(standardClass))*(1+bias);
}

// Keep the existing headliner. The outside lanes take different approaches
// to the same cases and the same strip. A rematch keeps the field intact.
export function fieldIds(player,headliner){
  return [...new Set([headliner,'snowbird','realtor','chains','gasparilla'])]
    .filter(id=>id!==player).slice(0,3);
}

export function closestRacer(riders,from,side=0){
  let best,range=Infinity;
  for(const r of riders){
    if(r===from || r.finished)continue;
    const dx=r.x-from.x,ds=r.s-from.s;
    if(side && side*(dx*Math.cos(from.heading)-ds*Math.sin(from.heading))<=0)continue;
    const d=dx*dx+ds*ds;
    if(d<range){best=r;range=d;}
  }
  return best;
}

// Addendum 34. Set this to zero for an unassisted field.
export const LIGHT_BAND = .05;
export function bandAdjustment(gapSeconds,strength=LIGHT_BAND){
  if(Math.abs(gapSeconds)<=3 || strength<=0)return 0;
  const u=Math.min(1,Math.max(0,(Math.abs(gapSeconds)-3)/7));
  return -Math.sign(gapSeconds)*Math.min(LIGHT_BAND,Math.max(0,strength))*u*u*(3-2*u);
}

// Sample earned route progress at 10 Hz. At the trailing ski's station,
// interpolate how long ago the leader crossed it. A ten-second history is
// sufficient, even on the Gulf run. Never compare raw world axes on turns.
export function fieldClock(racers,circuit,strength=LIGHT_BAND){
  const [player,...rivals]=racers;
  const history=racers.map(()=>new Float64Array(101));
  let head=0;
  for(const r of rivals){r.band=0;r.gapSeconds=0;}
  function elapsed(track,m){
    for(let i=1;i<=100;i++){
      const prev=track[(head+101-i)%101];
      if(prev<=m){
        const next=track[(head+102-i)%101];
        return (i-1+(next-m)/(next-prev))*.1;
      }
    }
    return 10;
  }
  return function update(tick){
    if(!strength)return;
    const sample=tick%12===0;
    if(sample){
      head=(head+1)%101;
      for(let i=0;i<racers.length;i++)history[i][head]=raceMeters(racers[i],circuit);
    }
    // Require both real speed and sustained forward travel. A spin against
    // a bank doesn't qualify, even with full throttle. Cut out on this tick.
    const running=!player.finished && player.speed>=player.topSpeed*.65 && !player.reverseSpeed &&
      !player.extraction && !player.rootRescue && !player.loop?.missed &&
      history[0][head]-history[0][(head+96)%101]>=player.topSpeed*.44704*.5*.55;
    for(let i=0;i<rivals.length;i++){
      const r=rivals[i];
      if(!running || r.finished){r.band=0;continue;}
      if(!sample)continue;
      const pM=history[0][head],rM=history[i+1][head];
      r.gapSeconds=rM>pM?elapsed(history[i+1],pM):rM<pM?-elapsed(history[0],rM):0;
      r.band=bandAdjustment(r.gapSeconds,strength);
    }
  };
}
