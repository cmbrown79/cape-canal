// gapM is rival progress minus player progress. A pass lasts until the rival
// leads again. Within that pass, each dip inside the margin starts a new hold.
const marginM = 3.2;
const nearbyM = 10;

export function createPassTracker(stepSeconds) {
  const passes = [];
  let rivalLed = false;
  let deepest = 0;
  let crossing = null;
  let pass = null;
  let marginStart = null;
  let nearbyStart = null;

  function sample(tick, playerM, gapM, distanceM) {
    if (gapM > 0) {
      pass = null;
      crossing = null;
      deepest = Math.max(deepest, gapM);
      if (gapM >= marginM) rivalLed = true;
    } else if (rivalLed && crossing === null) {
      crossing = {t: tick * stepSeconds, m: playerM, distanceM, fromBehindM: deepest};
    }
    if (gapM > -marginM) {
      marginStart = null;
      nearbyStart = null;
      return;
    }
    if (crossing) {
      pass = {...crossing, heldS: 0, nearbyHeldS: 0};
      passes.push(pass);
      crossing = null;
      rivalLed = false;
      deepest = 0;
    }
    if (!pass) return;

    marginStart ??= tick;
    const held = (tick - marginStart) * stepSeconds;
    if (pass.marginTime === undefined || held > pass.heldS) {
      pass.marginTime = marginStart * stepSeconds;
      pass.heldS = held;
    }
    if (distanceM > nearbyM) {
      nearbyStart = null;
      return;
    }
    nearbyStart ??= tick;
    const nearbyHeld = (tick - nearbyStart) * stepSeconds;
    if (pass.nearbyTime === undefined || nearbyHeld > pass.nearbyHeldS) {
      pass.nearbyTime = nearbyStart * stepSeconds;
      pass.nearbyHeldS = nearbyHeld;
    }
  }
  return {sample, passes};
}

export function sustainedNearbyPass(pass) {
  return pass.t > 10 && pass.fromBehindM >= 8 && pass.distanceM <= nearbyM && pass.heldS >= 1;
}
