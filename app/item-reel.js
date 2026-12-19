// The award belongs to the simulation from contact. Only the slot spins.
// Read race time so replacement, immediate use and skipped frames need no timers.
const faces=['cafecito','stink','citrus'];
const stops=[.055,.128,.225,.35,.52];
export const reelLock=.69;
export function reelFace(held,age,reduced=false) {
  if(!held)return 'empty';
  if(reduced || !(age>=0 && age<stops.at(-1)))return held;
  const end=faces.indexOf(held==='doble'?'cafecito':held);
  const step=stops.findIndex(until=>age<until);
  return faces[(end+step+1)%faces.length];
}
