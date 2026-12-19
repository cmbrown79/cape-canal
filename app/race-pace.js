// MPH in the motor and instruments. Keep the original full-throttle mix
// and water effects at the new cruise speed.
export const cruiseScale=.90;
export const effectSpeed=mph=>mph/cruiseScale;

export function ratedMPH(id,fresh) {
  const base=(fresh?78:85)*cruiseScale;
  return id==='springbreaker'?base*.90:base+(id==='mick'?2.5:0);
}
