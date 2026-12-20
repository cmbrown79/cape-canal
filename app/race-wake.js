// Fixed-step centre lines, shared by drag physics and the two visual ribbons.
// Hull identity survives a visual remount. Reset drops the old racing line.
const tracks = new WeakMap();
const capacity = 128;
export const wakeLifetime = 3.8;

export function wakeShoulder(distanceM) {
  return 1.45 + .095 * Math.min(74, Math.max(0, distanceM));
}

export function hullWake(rider) {
  return tracks.get(rider) ?? tracks.get(Object.getPrototypeOf(rider));
}

// The recorded motor owns the fixed-step trail. Its frozen last frame is
// drawn by today's water shader, which reads the same points for both skis.
export function bindReplayWake(rider,track) {
  if(track)tracks.set(rider,track);
}

function record(rider, state, slingTime) {
  if (!rider) return;
  const time = state.waveTime;
  let track = tracks.get(rider);
  if (!track) {
    track = {points:Array.from({length:capacity}, () => ({})), head:-1, size:0, now:time};
    tracks.set(rider, track);
  }
  track.now = time;
  const last = track.points[track.head];
  // Drag and circuit pilots use this same track for draft and collision
  // positioning. Only the demo has the new airborne hop arc.
  const wet = !(state.demoDuel && rider.carveHopHeight>.16) && !rider.finished && !rider.airborne && rider.surface !== 'air' &&
    rider.surface !== 'tow' && rider.surface !== 'ramp' && rider.surface !== 'recovery' && rider.speed > 1;
  if (last && wet === last.wet && !!rider.glassGlide === last.glass && time - last.t < .066 &&
      Math.hypot(rider.x-last.x, rider.s-last.s) < 1.60) return;
  track.head = (track.head + 1) % capacity;
  track.size = Math.min(track.size + 1, capacity);
  // The rival drives its own pickup timers. Shoulder expiry uses the race clock.
  const steinFoam = rider.modelId === 'euro-hans' && !!(rider.carveSide || rider.boostTime > 0 ||
    rider.superTime > 0 || rider.glideTime > 0 || rider.cafeTime > 0 ||
    rider.shoulderBoostUntil > state.time || slingTime > 0);
  Object.assign(track.points[track.head], {x:rider.x,y:rider.y??0,s:rider.s,h:rider.heading??0,t:time,
    steinFoam,
    wet,glass:!!rider.glassGlide,speed:rider.speed,lean:rider.lean??0,heat:rider.cafeHeat??0});
}

export function recordRaceWakes(state) {
  record(state, state, state.slipstream?.slingTime);
  for(const r of state.rivals??[state.rival])record(r,state,r===state.rival?state.slipstream?.rivalSlingTime:0);
}

export function resetRaceWakes(state) {
  tracks.delete(state);
  for(const r of state.rivals??[state.rival])tracks.delete(r);
  recordRaceWakes(state);
}

export function sampleWakeAt(leader, x, s) {
  const track = tracks.get(leader);
  if (!track || track.size < 2) return null;
  let b = track.points[track.head], best = Infinity, from, to, fraction;
  for (let i=1; i<track.size; i++) {
    const a = track.points[(track.head-i+capacity)%capacity];
    if (track.now-a.t > wakeLifetime) break;
    const dx=b.x-a.x, ds=b.s-a.s, length2=dx*dx+ds*ds;
    if (a.wet && b.wet && length2>.00001 && length2<16) {
      const f=Math.max(0,Math.min(1,((x-a.x)*dx+(s-a.s)*ds)/length2));
      const px=a.x+f*dx, ps=a.s+f*ds, d=(x-px)**2+(s-ps)**2;
      if (d<best) {
        best=d;
        from=a;to=b;fraction=f;
      }
    }
    b=a;
  }
  if (!from) return null;
  const at = key => from[key]+fraction*(to[key]-from[key]);
  return {x:at('x'),s:at('s'),heading:Math.atan2(to.x-from.x,to.s-from.s),
    age:track.now-at('t'),speed:at('speed'),lean:at('lean'),heat:at('heat')};
}

// Signed height across one transverse cut. Positive peaks refract the opposite
// bank on screen and lift a following ski on the same shoulder in the simulation.
// Four Gaussians are evaluated for thousands of wet texels at 32 Hz. A smooth
// interpolated profile keeps their gradients without four exponentials per cell.
const samplesPerWidth=128;
const gaussianTable=Float64Array.from({length:5*samplesPerWidth+1},
  (_,i)=>Math.exp(-((i/samplesPerWidth)**2)));
function gaussian(distance) {
  const u=Math.abs(distance)*samplesPerWidth;
  if(u>=gaussianTable.length-1)return 0;
  const i=Math.floor(u),lo=gaussianTable[i];
  return lo+(gaussianTable[i+1]-lo)*(u-i);
}
export function wakeHeightAcross(offset,shoulder,armWidth,wash,strength,lean=0) {
  const lateral=Math.abs(offset),gap=lateral-shoulder;
  const ridge=.167*gaussian(gap/armWidth)-.071*gaussian((gap+.79)/Math.sqrt(.63))
    +.040*gaussian((gap-1.17)/Math.sqrt(.42));
  return strength*(ridge*(1+.37*lean*Math.sign(offset))-wash*gaussian(lateral/Math.sqrt(1.35)));
}

export function otherHullWakeHeight(leader,x,s) {
  if(!leader)return 0;
  const p=sampleWakeAt(leader,x,s);
  if(!p || p.age>wakeLifetime)return 0;
  const nx=Math.cos(p.heading), ns=-Math.sin(p.heading);
  const dx=x-p.x, ds=s-p.s, offset=dx*nx+ds*ns;
  if(Math.abs(-dx*ns+ds*nx)>1.25)return 0;
  const distance=Math.hypot(leader.x-p.x,leader.s-p.s), shoulder=wakeShoulder(distance);
  if(Math.abs(offset)>shoulder+1.7)return 0;
  const fade=Math.max(0,1-p.age/wakeLifetime);
  const strength=Math.min(1.3,Math.max(.06,(p.speed-1)/68))*fade*(1+.28*p.heat);
  const wash=Math.exp(-distance*.11)*(.11+.045*Math.cos(distance*2.1));
  return (leader.wakeScale??1)*wakeHeightAcross(offset,shoulder,.45+.30*(1-fade),wash,strength,p.lean);
}
