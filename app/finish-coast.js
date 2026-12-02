import {sweepHull} from './solid-contact.js';

// These four atlas arrivals have matched grid-to-flag and shoreline witnesses.
const arrivals = new Set(['gator-endurance', 'kings-approach', 'kings-tide', 'kings-watercourt']);
const maxRunout = 40;
const interval = .25;
const halfLength = 1.6, halfWidth = .72, hullRadius = Math.hypot(halfLength, halfWidth);
const mph = .44704;

// Only the registered drag race uses this mark. Its buoy circuit shares the GIS.
export function markedSprintFinish(course) {
  if(course.atlas || course.mode!=='drag' || course.source?.objectId!==2113)return null;
  const mark=course.raceDressing?.objects?.find(o=>o.kind==='finish');
  return mark && Number.isFinite(mark.s) && mark.s>0 && mark.s<course.length && Number.isFinite(mark.x) &&
    Number.isFinite(mark.width) && mark.width>0 && Number.isFinite(mark.runoutM) && mark.runoutM>0 ? mark : null;
}

// These ribbons were also surveyed across both shoulders for a stopped
// winner. Other atlas arrivals retain their original coast qualification.
export function circuitFinishRibbon(course) {
  if (course.mode !== 'loop') return null;
  const supported = course.atlas ? ['bikini', 'harbour', 'weir-run', 'gator-gulf', 'yacht-club', 'four-mile-edge'].includes(course.id)
    : course.source?.objectId === 2113 && course.circuit?.name === 'Eureka Buoy Circuit';
  return supported ? course.circuit.gates.at(-1) : null;
}

export function circuitFinishLane(gate, water, solids, pins) {
  const decks = (water.decks ?? []).map(d => ({
    x:d.from[0] - d.ux * d.deckLength / 2, s:d.from[1] - d.us * d.deckLength / 2,
    yaw:d.heading, width:d.width, length:d.deckLength
  }));
  const fixed = [...solids.filter(o => o.kind !== 'gator'), ...decks].filter(o =>
    Math.hypot(o.x - gate.x, o.s - gate.s) <= gate.width / 2 + maxRunout + 5 + Math.hypot(o.width, o.length) / 2);
  // The Buoy Circuit swimmer can move during the coast. Reserve the whole
  // bank-to-swim station range plus slide, articulated body and ski overhang.
  const animals = solids.filter(o => o.kind === 'gator').map(o => {
    const {station, bank} = o.gatorMotion;
    return {lo:Math.min(station, -bank.z) - 9, hi:Math.max(station, -bank.z) + 9};
  });
  return function clear(from, to) {
    if (!water.fits(to.x, to.s, to.heading)) return false;
    if (pins && (pins(from, {...to, y:0}) || (to.y && pins(from, to)))) return false;
    if (animals.some(({lo, hi}) => Math.min(from.s, to.s) <= hi && Math.max(from.s, to.s) >= lo)) return false;
    return !fixed.some(o => o.active !== false && sweepHull(o, from, to));
  };
}

// The lap scorer owns the order, finite opening and fractional clock. On
// the final crossing it may score only a forward, unassisted water step.
export function canCrossFinishRibbon(gate, clear, rider, oldX, oldS, groundedStep) {
  const before = (oldX - gate.x) * gate.nx + (oldS - gate.s) * gate.ns;
  const after = (rider.x - gate.x) * gate.nx + (rider.s - gate.s) * gate.ns;
  if (!(before <= 0 && after >= 0 && after > before)) return true;
  if (!groundedStep || rider.reverseSpeed > 0 ||
      Math.sin(rider.heading) * gate.nx + Math.cos(rider.heading) * gate.ns <= 0) return false;
  const f = -before / (after - before);
  const hit = {x:oldX + f * (rider.x - oldX), s:oldS + f * (rider.s - oldS), heading:rider.heading, y:rider.y};
  return clear(hit, hit);
}

export function planFinishCoast(course, water, solids, rider, mark=markedSprintFinish(course), clearLane=null) {
  if (!water || (!mark && !clearLane && !arrivals.has(course.id)) || rider.airborne || !(rider.speed > 0)) return null;
  if (mark && (rider.reverseSpeed > 0 || rider.surface === 'tow' || rider.surface === 'ramp')) return null;
  const gate = mark ? {x:mark.x, s:mark.s, nx:0, ns:1} : course.circuit.gates.at(-1);
  // A constrained pair can finish a fraction of a tick past the timing pose.
  const used = mark && rider.finishPose ? Math.hypot(rider.x-rider.finishPose.x,rider.s-rider.finishPose.s) : 0;
  const limit = mark ? Math.min(mark.runoutM,maxRunout)-used : maxRunout;
  const {x, s, heading} = rider;
  const dx = Math.sin(heading), ds = Math.cos(heading);
  const forward = dx * gate.nx + ds * gate.ns;
  if (!(forward > 0)) return null;
  const start = (x - gate.x) * gate.nx + (s - gate.s) * gate.ns;
  const extent = halfLength * forward + halfWidth * Math.abs(ds * gate.nx - dx * gate.ns);
  const closed = course.id === 'kings-approach' || course.id === 'kings-tide';
  const nearby = clearLane ? [] : solids.filter(o => Math.hypot(o.x - x, o.s - s) <=
    maxRunout + Math.hypot(o.width ?? 0, o.length ?? 0) / 2 + 5);
  // A moving fixture cannot certify a fixed stopping lane.
  if (nearby.some(o => o.kind === 'gator')) return null;

  let from = {x, s}, length = 0;
  // Consecutive full hulls overlap along their common heading. Together
  // they cover the whole strip between samples, including both shoulders.
  for (let d = 0; d <= limit; d += interval) {
    const to = {x:x + d * dx, s:s + d * ds, heading};
    if (closed && start + d * forward + extent >= 14.55) break;
    if (clearLane) {
      to.y = rider.y;
      if (!clearLane(from, to)) break;
    } else if (!water.fits(to.x, to.s, heading) || nearby.some(o => sweepHull(o, from, to))) break;
    from = to;
    length = d;
  }
  // Leave room for a following hull at any heading to score across the plane.
  if (!length || start + length * forward < extent + hullRadius + .5) return null;
  const speed = rider.speed * mph;
  return {x, s, dx, ds, length, travel:0, speed, deceleration:speed ** 2 / (2 * length)};
}

export function coastWinner(rider, path, dt) {
  if (path.speed <= 0) { rider.speed = 0; return; }
  const t = Math.min(dt, path.speed / path.deceleration);
  path.travel = Math.min(path.length, path.travel + t * (path.speed - .5 * path.deceleration * t));
  path.speed = Math.max(0, path.speed - dt * path.deceleration);
  rider.x = path.x + path.travel * path.dx;
  rider.s = path.s + path.travel * path.ds;
  rider.speed = path.speed / mph;
}

// The close fairway finish can put a faster bow against the classified
// stern. Carry the winner along its checked strip by the contact impulse.
export function yieldWinner(rider, path, hit, winnerStep, incomingStep) {
  const projection = -hit.nx * path.dx - hit.ns * path.ds;
  if (projection <= .2) return false;
  const push = hit.separation / projection, remaining = path.length - path.travel;
  if (push > remaining || winnerStep + push > Math.max(winnerStep, incomingStep) + .012) return false;
  path.travel += push;
  rider.x = path.x + path.travel * path.dx;
  rider.s = path.s + path.travel * path.ds;
  path.speed = Math.min(path.speed, Math.sqrt(2 * path.deceleration * (remaining - push)));
  rider.speed = path.speed / mph;
  return true;
}
