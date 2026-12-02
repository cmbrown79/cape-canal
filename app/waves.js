// World x/z in metres (station = -z), time in simulation seconds.
// Each train has a height amplitude, horizontal wave vector, angular frequency
// and initial phase. At racing speed the opposing train crests about once a second.
const swell = [
  { amplitude: 0.16,  kx: 0.20,  kz: -0.015, omega: 5.52,  phase: 0.45 },
  { amplitude: 0.045, kx: -0.31, kz: -0.205, omega: 1.92,  phase: -1.10 },
  { amplitude: 0.023, kx: 0.43,  kz: 0.073,  omega: -2.07, phase: 2.15 }
];

export function waveHeight(x, z, time) {
  let height = 0;
  for (const {amplitude, kx, kz, omega, phase} of swell) {
    height += amplitude * Math.sin(kx*x + kz*z + omega*time + phase);
  }
  // Wind arrives in travelling patches down the reach. Two length scales
  // change how the hull meets successive crests while the water stays continuous.
  const first=.066*x+.029*z+time*.22, second=-.113*x+.043*z-time*.31;
  return height*(.96+.16*Math.sin(first)+.11*Math.sin(second));
}

// Return height and its two spatial derivatives together at each mesh vertex.
export const swellGLSL = `
vec3 sampleSwell(vec2 p, float t) {
  vec3 sampleValue = vec3(0.);
  ${swell.map(({amplitude, kx, kz, omega, phase}) => `{
    vec2 k = vec2(${kx}, ${kz});
    float angle = dot(k,p) + (${omega})*t + (${phase});
    sampleValue += ${amplitude}*vec3(sin(angle), k*cos(angle));
  }`).join('\n  ')}
  vec2 windA=vec2(.066,.029),windB=vec2(-.113,.043);
  float a=dot(windA,p)+t*.22,b=dot(windB,p)-t*.31;
  float amplitude=.96+.16*sin(a)+.11*sin(b);
  vec2 gradient=.16*cos(a)*windA+.11*cos(b)*windB;
  return vec3(sampleValue.x*amplitude,sampleValue.yz*amplitude+sampleValue.x*gradient);
}`;
