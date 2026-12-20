// Isolate a staged two-ski exchange or solo motor measurement on the real
// grid. An unplaced hull must never win on time. Older comparison builds
// expose just one opponent. Race resets restore the whole field.
export function isolateRace(race, opponents = 1) {
  const field = race.state.rivals ?? [race.state.rival];
  for (const rival of field.slice(opponents)) {
    rival.finished = true;
    rival.finishTime = Infinity;
  }
  return race;
}
