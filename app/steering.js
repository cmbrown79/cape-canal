// Heading is positive toward +X. Pose rolls use the mounted cast's local +Z.
// Drag courses assist the bow toward a forward heading. Circuits integrate
// turn rate through 360 degrees. Both move along the lagging water track.
import {angleDifference} from './loop.js';

const rad = Math.PI / 180;
const limit = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
const approach = (x, target, step) => x + limit(target - x, -step, step);
export const pedal = value => limit(Number(value) || 0, 0, 1);
export const hopHeightM = .20;
export const hopDuration = .32;
export const hopSnap = 12 * rad;

export function newSteering(heading, dt) {
  return {velocity: heading, travelYaw: 0, yaw: 0, keyHold: 0, pivotSpeed: null, scrubMPH: 0, hopAt: -Infinity,
    rollQueue: new Float64Array(Math.round(.08 / dt)), rollIndex: 0};
}

function carveArc(side, steer) {
  return side * (.80 + .40 * side * steer);
}

export function updateSteering(st, helm, {steer, keySteer, snap, pivot, grip}, axis, fresh, circuit, dt) {
  const side = st.carveSide;
  // Keys have no travel. Build lock on the fixed clock, including across
  // delayed DOM edges. A release or reversal has no tail in the old direction.
  if (!keySteer || !steer || steer * helm.keyHold < 0) helm.keyHold = 0;
  if (keySteer && steer) {
    helm.keyHold = limit(helm.keyHold + steer * dt / .125, -1, 1);
    if (!side && !pivot) steer *= .24 + .76 * Math.abs(helm.keyHold) ** 1.7;
  }
  const astern=st.reverseSpeed || 0;
  const way = limit((astern || st.speed) / (astern ? 6 : 18), 0, 1);
  const authority = way * grip * (st.airborne ? .40 : 1);
  const load = side ? carveArc(side, steer) : steer;
  const speedFactor = 1.22 - .0036 * limit(st.speed, 0, 130);
  const turnRate = speedFactor * st.turnRateMultiplier * authority;
  if (astern) {
    // Turning right backs the stern to the right and swings the bow left.
    const change=-steer * way * st.turnRateMultiplier * .78 * dt;
    helm.yaw=angleDifference(st.heading+change,axis);
    if(!circuit) helm.yaw=limit(helm.yaw,-.95,.95);
    st.heading=angleDifference(axis+helm.yaw,0);
  } else if (circuit || pivot) {
    // The brake pivots the bow while the old track still carries the hull.
    const rate = pivot ? Math.sign(steer) * 90 * rad : load * turnRate * (side ? 2.8 : 1.85);
    st.heading = angleDifference(st.heading + snap + rate * dt, 0);
    helm.yaw = angleDifference(st.heading, axis);
  } else {
    const loose = st.id === 'ipadkid', precise = st.id === 'euro';
    const wander = loose && !load ? .045 * Math.sin(st.waveTime * 1.15) : 0;
    const target = side ? load * .97 : (steer + wander) * .63;
    const centering = loose ? .72 : precise ? 3.4 : 1.95;
    // Fine stick corrections slew less of the bow across a dock approach.
    // The stick selects this rate immediately, including on a reversal.
    const throwRate = 1.24 + 6.56 * steer ** 4;
    const rate = load ? (side ? 2.3 : throwRate) * turnRate : centering;
    helm.yaw = approach(helm.yaw + snap, target * way, rate * dt);
    st.heading = angleDifference(axis + helm.yaw, 0);
  }
  const tracking = st.id === 'ipadkid' ? .47 : st.id === 'euro' ? 1.9 : 1;
  const tau = (side ? .28 : .16) * (fresh ? 1 : .61);
  const slip = side && !circuit && !pivot ? helm.yaw * (fresh ? .28 : .17) : 0;
  if (!circuit && !pivot) helm.velocity = axis + helm.travelYaw;
  helm.velocity = angleDifference(helm.velocity + angleDifference(st.heading - slip, helm.velocity)
    * -Math.expm1(-dt * grip * tracking / tau), 0);
  helm.travelYaw = angleDifference(helm.velocity, axis);
  st.velocityHeading = helm.velocity;

  // The shoulders load first. Delay the same load ten 120-Hz ticks at the hull.
  st.steeringLock = steer;
  const roll = limit(load * turnRate, -1, 1);
  st.lean += ((pivot ? Math.sign(steer) : roll) - st.lean) * -Math.expm1(-dt / .023);
  st.hullLean = helm.rollQueue[helm.rollIndex];
  helm.rollQueue[helm.rollIndex] = st.lean;
  helm.rollIndex = (helm.rollIndex + 1) % helm.rollQueue.length;
  return st.velocityHeading;
}

export function hopHeight(age) {
  const phase = limit(age / hopDuration, 0, 1);
  return 4 * hopHeightM * phase * (1 - phase);
}
