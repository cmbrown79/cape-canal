// Motor and pause guide share seconds, metres and fractions of a full bar.
export const power=Object.freeze({
  cup:2.4, signatureCup:2.75, doble:1.5, citrus:.45, chains:1.30,
  stink:4, aim:24, super:7, pulse:27, pulseRate:32,
  carve:Object.freeze([0,.6,1.7,2.6]), shoulder:.30, sling:1.75,
  glide:.55, glass:1.1, release:.30, landing:.60, trick:.36,
  exit:1.24, skim:1.05, trim:.55, showboat:.24
});
export const cupSeconds=id=>id==='cafecito'?power.signatureCup:power.cup;
export const barGain=(id,amount)=>amount*(id==='chains'?power.chains:1);
