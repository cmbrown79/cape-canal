import {extraReaches,inlandGround,streetDeck} from './eureka-reaches.js';
import {drawLots,frontageIndex,patchAt,keepPlant,bankShelter} from './lot-fronts.js';
import { installSponsorBoards, disposeSponsorBoards } from './sponsor-boards.js';
import {stillWaterY,seawallCapY,boardingDeckY} from './canal-levels.js';
import {eurekaLandings} from './wet-structures.js';
import {createWakeSurface,wakeSurfaceGLSL} from './wake-surface.js';
import { residentialFront, surveyHouse, timingLights } from './residential-front.js';
import eurekaRoofs from '../data/authoring/eureka-roofs.json' with {type:'json'};
import { drawResidentialDock, residentialDockBounds, residentialDockForHouse } from './residential-docks.js';
import * as THREE from '../vendor/three.module.js';
import {swellGLSL} from './waves.js';
import * as commercial from './commercial-shore.js';
import {eurekaGrade, profileHeight, stripHeight} from './shore-grade.js';
import {createFreshReflection} from './fresh-reflection.js';
import {createShorePlants,lilyMaterial,lilyRaft,shoreMaterials} from './shore-material.js';
import {eurekaCover,foliageExposure,layVergeStraw,plantCover,retainCoverPlant,tangledStraw} from './shore-cover.js';
import {buildRampGuide} from './ramp-guide.js';
import {gatorSlideAt} from './gator-slide.js';
import {crossingCanopy} from './crossing-canopy.js';

const TAU = Math.PI * 2;
const clamp = THREE.MathUtils.clamp;

function random(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function shoreAt(rows, s, side) {
  let lo = 0, hi = rows.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (s < rows[mid].s) hi = mid;
    else lo = mid;
  }
  const key = side < 0 ? 'left' : 'right';
  const a = rows[lo], b = rows[hi];
  return THREE.MathUtils.lerp(a[key], b[key], clamp((s - a.s) / (b.s - a.s || 1), 0, 1));
}

const lightStates = {
  dawn: {top: 0x345c9a, horizon: 0x899dbb, cloud: 0xc4cee1, shade: 0x626888, sun: 0xffd1ad,
    sky: 0xc5daef, ground: 0x777a76, key: 1.22, fill: 1.17, fog: 0xabb9c5},
  day: {top: 0x1486d4, horizon: 0x99d8ed, cloud: 0xfffdf6, shade: 0xa3b9d2, sun: 0xffefce,
    direction: [-0.47, 0.75, -0.34], sky: 0xdff4ff, ground: 0x968a70, key: 2.0, fill: 1.33, fog: 0xc1dfe1},
  sunset: {top: 0x6674ab, horizon: 0xffca91, cloud: 0xffdfab, shade: 0xa5798b, sun: 0xffc57b,
    direction: [-0.13, 0.115, -1], sky: 0xffd1b5, ground: 0x87788a, key: 2.15, fill: 1.03, fog: 0xe7b291},
  night: {top: 0x08142f, horizon: 0x283e61, cloud: 0x506180, shade: 0x263853, sun: 0xbddeff,
    direction: [-0.30, 0.40, -0.98], sky: 0x9bbde5, ground: 0x5d6b89, key: 0.50, fill: 0.51, fog: 0x23354d}
};

function morningSun(course) {
  // At the Cape on Nov 18 the rising sun is at 113.7° true at +4° elevation.
  // In the GIS course frame +X is right and -Z is forward.
  const heading=THREE.MathUtils.degToRad(114-(course.projection?.forwardBearingDegTrue ?? 0));
  const altitude=THREE.MathUtils.degToRad(4);
  return new THREE.Vector3(Math.cos(altitude)*Math.sin(heading),Math.sin(altitude),-Math.cos(altitude)*Math.cos(heading));
}

// Air seen directly, by the water before its mirror fills, and by the dock boot pass.
export const dawnHorizonGLSL = `
vec3 morningHorizon(vec3 ray,vec3 horizon,vec3 sunColor,vec3 sunDir) {
  float h=max(ray.y,0.), alignment=dot(ray,sunDir);
  float toward=max(alignment,0.), away=smoothstep(.05,.90,-alignment);
  // Low-path backscattering sits just above the blue horizon haze. Shorter
  // paths above the band see the blue sky; the direct peach glow stays east.
  float arch=smoothstep(.008,.065,h)*(1.-smoothstep(.112,.23,h));
  vec3 rose=mix(vec3(.94,.53,.49),vec3(.90,.39,.48),away);
  vec3 air=mix(horizon,rose,arch*(.69+.23*away)*(1.-toward*toward));
  return mix(air,sunColor,.80*pow(toward,8.)*exp(-8.*h));
}`;

// A seamless weather field shared by the cloud layers and the short capillary waves.
function weatherField() {
  const size = 256, pixels = new Uint8Array(size * size * 4);
  const roll = random(80433);
  const grids = [4, 8, 16, 32, 64, 128].map(n => Float32Array.from({length:n*n}, roll));
  function at(grid, x, y) {
    const n = Math.sqrt(grid.length), i = Math.floor(x*n), j = Math.floor(y*n);
    let u = x*n-i, v = y*n-j;
    u = u*u*(3-2*u); v = v*v*(3-2*v);
    const a = j*n, b = ((j+1)%n)*n, k = (i+1)%n;
    return (grid[a+i]*(1-u)+grid[a+k]*u)*(1-v) + (grid[b+i]*(1-u)+grid[b+k]*u)*v;
  }
  for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
    const i=(y*size+x)*4, u=x/size, v=y/size;
    let f=0, amp=0.508;
    for (const grid of grids) { f+=amp*at(grid,u,v); amp*=0.5; }
    pixels[i]=Math.round(255*f);
    pixels[i+1]=Math.round(255*at(grids[3],u,v));
    pixels[i+2]=Math.round(255*at(grids[4],u,v));
    pixels[i+3]=255;
  }
  const tex = new THREE.DataTexture(pixels, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.needsUpdate = true;
  return tex;
}

function skyPanorama(file, decodeFromBlob=false) {
  const url=new URL(file,import.meta.url).href;
  if(typeof createImageBitmap!=='function') {
    const texture=new THREE.TextureLoader().load(url);
    texture.wrapS=THREE.RepeatWrapping;
    return texture;
  }
  const texture=new THREE.Texture();
  texture.wrapS=THREE.RepeatWrapping;
  let disposed=false;
  function ready(image,flipY) {
    if(disposed) { image.close?.();return; }
    texture.image=image;
    texture.flipY=flipY;
    texture.needsUpdate=true;
  }
  // These opaque PNG channels are lighting data. WebGL ignores unpack flips
  // for ImageBitmaps, so both decode paths apply the same flip here.
  const options={imageOrientation:'flipY',premultiplyAlpha:'none',colorSpaceConversion:'none'};
  function loadImage() {
    new THREE.ImageLoader().load(url,image=>{
      if(!disposed) createImageBitmap(image,options).then(bitmap=>ready(bitmap,false),()=>ready(image,true));
    });
  }
  async function loadBlob() {
    const response=await fetch(url);
    if(!response.ok) throw Error('Panorama unavailable: '+response.status);
    const blob=await response.blob();
    if(!disposed) ready(await createImageBitmap(blob,options),false);
  }
  // On a cold dock Chrome can spend an entire frame decoding an image
  // element inside createImageBitmap. Encoded bytes let it return promptly.
  if(decodeFromBlob) loadBlob().catch(()=>{if(!disposed) loadImage();});
  else loadImage();
  texture.addEventListener('dispose',()=>{disposed=true;texture.image?.close?.();});
  return texture;
}

const skyVertex = `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
  gl_Position = clip.xyww;
}`;

const skyFragment = `
uniform sampler2D field, cumulus, highField;
uniform float time, weather, night, dusk;
uniform vec3 topColor, horizon, cloudColor, cloudShade, sunColor, sunDir;
varying vec3 vDir;
#ifdef CAPE_DAWN
${dawnHorizonGLSL}
#endif
void main() {
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.);
  float cosSun = max(dot(d,sunDir),0.);
  float forwardGlow = pow(cosSun, 5.);
  #ifdef CAPE_DAWN
  float day = 0.;
  vec3 zenith = topColor;
  vec3 air = morningHorizon(d,horizon,sunColor,sunDir);
  #else
  float day = 1.-max(night,dusk);
  vec3 zenith = mix(topColor, vec3(.086,.272,.564), .61*day);
  vec3 air = mix(horizon, vec3(.48,.68,.82), .62*day);
  air = mix(air, mix(vec3(.36,.39,.51),horizon,pow(forwardGlow,1.8)), dusk);
  zenith *= mix(vec3(1.),vec3(.56,.91,1.24),night);
  air *= mix(vec3(1.),vec3(.64,.93,1.20),night);
  #endif
  vec3 sky = mix(air, zenith, 1.-exp(-h*4.5));
  sky += sunColor * (pow(cosSun,16.)*.19 + pow(cosSun,170.)*.38)*(1.-night*.975);

  // Thin upper-level ice moves independently of the rain-bearing layer. The
  // warped plane gives the long feathered streaks a common wind direction.
  vec2 plane = d.xz/(h+.12);
  vec2 wind = time*vec2(.00045,-.00015);
  vec2 ice = mat2(.94,.34,-.34,.94)*plane*.22 + wind;
  vec2 upperNoise = texture2D(field,ice*.67).rg;
  float curl = upperNoise.r;
  vec2 filament = ice*vec2(.94,5.8)+vec2(.12,curl*1.45);
  float fibres = texture2D(field,filament*vec2(1.9,2.6)+curl*.35).g;
  float veil = smoothstep(.47,.69,texture2D(field,filament).r+.095*(fibres-.5));
  veil *= (.46+.54*fibres)*smoothstep(.38,.63,curl)*smoothstep(.025,.25,h);
  sky = mix(sky,mix(cloudColor,sunColor,.21*forwardGlow),veil*(.12+.16*weather)*(1.-.65*night));

  // A second, higher deck lies beyond the cumulus towers. Its smaller
  // wind-aligned cloudlets gather into broken banks to the south. Looking
  // north the same deck separates into thin streaks over the crossing.
  if(day>.5 && h>.018) {
    vec2 dome=vec2(.5+atan(d.x,-d.z)/6.2831853 + time*.000021,
                   asin(clamp(h,0.,1.))*.63661977);
    vec2 ir=texture2D(highField,dome).rg;
    float direct=clamp(ir.g/max(.001,ir.r),0.,1.);
    vec3 loft=mix(vec3(.45,.53,.66),vec3(1.05,1.04,1.02),sqrt(direct));
    sky=mix(sky,loft,ir.r*smoothstep(.08,.18,h)*(.93+.07*weather));
  }

  // Move nearby clouds farther across the dome and shear their thin edges.
  vec2 eddy = upperNoise-.5;
  vec3 ray = normalize(d + vec3(.15,0.,-.065)*h*sin(time*.0046)
                         + vec3(eddy.x,eddy.y,0.)*h*.013);
  vec2 uv = vec2(.5+atan(ray.x,-ray.z)/6.2831853 + time*.000034,
                 asin(clamp(ray.y,0.,1.))*.63661977);
  // Longitude wraps at the south crossing. Use its short derivative there
  // so mip selection keeps the bank continuous on both sides of the seam.
  #if __VERSION__ >= 300
    vec2 dx = dFdx(uv), dy = dFdy(uv);
    dx.x -= floor(dx.x+.5);
    dy.x -= floor(dy.x+.5);
    vec3 baked = textureGrad(cumulus,uv,dx,dy).rgb;
  #else
    vec3 baked = texture2D(cumulus,uv,-16.).rgb;
  #endif
  float cover = 1.-pow(max(1.-baked.r,.0001), (.85+.60*weather)*(1.-.38*night));
  cover *= smoothstep(.004,.043,h);
  #ifdef CAPE_DAWN
  // Both scattering channels were baked for other sun bearings. Keep the
  // opacity panorama fixed and sample toward the sun to light exposed edges.
  float horizontal=max(length(ray.xz),.04);
  float across=dot(vec2(-ray.z,ray.x)/horizontal,sunDir.xz);
  float up=(sunDir.y-ray.y*dot(ray,sunDir))/horizontal;
  vec2 offset=vec2(.003*across/horizontal,.012*up);
  float sunCover=texture2D(cumulus,uv+offset,-8.).r;
  float edge=clamp(2.2*(baked.r-sunCover),0.,1.);
  // A low sun can reach a sloping underside through thinner cloud below.
  // Looking away from it reveals the illuminated face of the bank.
  float below=texture2D(cumulus,uv-vec2(0.,.018),-8.).r;
  float underside=smoothstep(.04,.68,baked.r-below);
  float face=.5-.5*dot(ray,sunDir);
  float direct=clamp(.88*edge+underside*(.20+.58*face)*(.42+.58*(1.-sunCover)),0.,1.);
  vec3 clouds=mix(cloudShade*(.85-.12*weather),cloudColor,.13+.42*(1.-baked.r));
  clouds=mix(clouds,vec3(.99,.53,.43),direct*.84);
  clouds+=sunColor*edge*forwardGlow*.21;
  float airWeight=.64*exp(-h*5.8);
  #else
  float light = mix(baked.g,baked.b,dusk+.58*night)/max(baked.r,.004);
  vec3 shadow = cloudShade*mix(.68,.55,weather);
  vec3 bright = mix(cloudColor,sunColor,.12*day+.37*dusk*forwardGlow);
  bright *= mix(vec3(1.),vec3(1.08,.92,.80),dusk);
  vec3 clouds = mix(shadow,bright,pow(clamp(light,0.,1.),1.16));
  clouds = mix(clouds,clouds*vec3(.75,.85,1.12),dusk*(1.-forwardGlow)*.62);
  clouds += sunColor*pow(cosSun,12.)*light*(.22+.40*dusk)*(1.-night);
  float airWeight=.29*exp(-h*9.);
  #endif
  clouds = mix(clouds,air,airWeight);
  sky = mix(sky,clouds,cover);
  sky += sunColor*smoothstep(.99985,.999964,cosSun)*(1.-cover)*1.8;
  if(night>.5 && d.y>.02) {
    // Cube-face coordinates keep stars at infinity as the rider moves.
    vec2 stars = d.xz/(.38+d.y)*395.;
    vec2 id = floor(stars);
    float hash = fract(sin(dot(id,vec2(37.1,91.7)))*14375.375);
    float star = 1.-smoothstep(.038,.18,length(fract(stars)-.5));
    sky += vec3(.46,.55,.7)*step(.982,hash)*star*(1.-cover)*smoothstep(.02,.35,h);
  }
  gl_FragColor = vec4(sky,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const waterVertex = `
#ifdef DEMO_FOAM
attribute float bankLight;
varying float vBankLight;
#endif
#ifdef ATLAS_BANKS
attribute float bankDistance;
varying float bankMargin;
#endif
#ifdef EUREKA_SWELL
uniform float swellTime;
varying vec2 swellSlope;
${swellGLSL}
#endif
#ifdef RACE_WAKE
${wakeSurfaceGLSL}
#endif
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix*vec4(position,1.);
  #ifdef DEMO_FOAM
    vBankLight=bankLight;
  #endif
  #ifdef ATLAS_BANKS
    bankMargin=bankDistance;
  #endif
  #ifdef EUREKA_SWELL
    vec3 swell = sampleSwell(world.xz,swellTime);
    world.y += swell.x;
    swellSlope = swell.yz;
  #endif
  #ifdef RACE_WAKE
    world.y+=raceDisturbance(world.xz).x;
  #endif
  vWorld=world.xyz;
  gl_Position=projectionMatrix*viewMatrix*world;
}`;

const waterFragment = `
#ifdef DEMO_FOAM
varying float vBankLight;
#endif
#ifdef ATLAS_BANKS
varying float bankMargin;
#endif
uniform mat4 mirrorMatrix;
uniform sampler2D mirrorMap, field, capillaries, shoreProfile;
uniform vec3 shoreScale;
uniform float time, fresh, night, weather, mirrorReady;
uniform vec3 sunDir, sunColor, horizon, body, fogColor;
uniform vec3 berth[4], berthColor[4], freshLamp;
#ifdef FRESH_WATER
uniform sampler2D mirrorDepth;
uniform vec4 mirrorInvW;
uniform float depthReady;
float reflectionTravel(vec2 ndc,float surfaceW) {
  float depth=texture2D(mirrorDepth,ndc*.5+.5).r;
  // The oblique clipping plane changes depth encoding. Homogeneous W still
  // recovers the reciprocal eye depth of the actual reflected geometry.
  float hitInvW=dot(mirrorInvW,vec4(ndc,depth*2.-1.,1.));
  return depth>=1. ? 1. : clamp(1.-surfaceW*hitInvW,0.,1.);
}
#endif
#ifdef RACE_WAKE
${wakeSurfaceGLSL}
#endif
#ifdef EUREKA_SWELL
varying vec2 swellSlope;
#endif
varying vec3 vWorld;
#ifdef CAPE_DAWN
${dawnHorizonGLSL}
#endif
void main() {
  // Parallel rays in an orthographic survey. The race camera is perspective.
  vec3 view = isOrthographic ? vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2])
                             : normalize(cameraPosition-vWorld);
  vec2 p = vWorld.xz;
  #ifdef RACE_WAKE
    // The breaking crest can be narrower than a single 1.6 m water triangle.
    // Its specular normal and entrained air must resolve across that triangle.
    vec4 wake=raceDisturbance(p);
  #endif
  float dist = length(cameraPosition-vWorld);
  float lod = 1.-smoothstep(38.,175.,dist);
  vec2 warp = texture2D(field,p*.009+time*vec2(.0016,-.0007)).gb-.5;
  vec2 q = p + warp*1.33;
  float group=.64+.72*texture2D(field,p*.024+vec2(.002*time,.19)).r;
  float broad = texture2D(field,p*vec2(.018,.023)+vec2(time*.00042,.08)).r;
  #ifdef FRESH_WATER
  #ifdef DEMO_FOAM
  float exposed=vBankLight;
  #else
  #ifdef ATLAS_BANKS
  float margin=bankMargin;
  #else
  vec2 banks=texture2D(shoreProfile,vec2(clamp(-p.y/shoreScale.z,0.,1.),.5)).rg*shoreScale.y+shoreScale.x;
  float margin=min(p.x-banks.x,banks.y-p.x);
  #endif
  float exposed=smoothstep(.4,7.5,margin);
  #endif
  // Small wind shadows break up the surface even in the open channel.
  float gust=texture2D(field,p*vec2(.032,.046)+warp*.055+time*vec2(.001,-.003)).g;
  float packet=smoothstep(.34,.62,.48*broad+.52*gust);
  float windStrength=mix(.50,1.06,packet)*mix(.42,1.,exposed)*(.97+.27*weather);
  vec2 wind=p+.24*warp;
  vec4 facets=texture2D(capillaries,(wind+time*vec2(.035,-.19))/6.4)*2.-1.;
  #ifdef FRESH_TWILIGHT
    // Two oblique wind trains share the available roughness in each gust.
    // Transform the sampled height gradients back into world x/z before adding.
    mat2 crossWind=mat2(.50,.866,-.866,.50);
  #else
    mat2 crossWind=mat2(.883,.469,-.469,.883);
  #endif
  vec4 crossing=texture2D(capillaries,(crossWind*wind+time*vec2(-.025,-.13))/10.2)*2.-1.;
  // At grazing angles the cross-wind tips disappear first, leaving longer
  // bands of wind-driven capillaries. Preserve the two scales up close.
  float farFacets=1.-smoothstep(.06,.16,view.y);
  vec2 fineSlope=.86*facets.ba+mix(.35,.18,farFacets)*(crossing.ba*crossWind);
  vec2 longSlope=facets.rg;
  #ifdef FRESH_TWILIGHT
    vec2 weights=normalize(vec2(1.,mix(.52,1.45,packet)));
    longSlope=weights.x*longSlope+weights.y*(crossing.rg*crossWind);
  #endif
  vec2 slope=(.175*longSlope+.023*fineSlope)*windStrength;
  #ifndef FRESH_TWILIGHT
    // Short wind facets still tilt the surface where the projection resolves them.
    if(night<.5) slope+=.090*windStrength*fineSlope*smoothstep(.27,.42,view.y);
  #endif
  #ifdef EUREKA_SWELL
    slope+=swellSlope*mix(.22,.68,lod);
  #endif
  #ifdef RACE_WAKE
    slope+=wake.yz;
  #endif
  vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
  vec3 ray=reflect(-view,n), flatRay=vec3(-view.x,view.y,-view.z);
  vec4 flatClip=mirrorMatrix*vec4(p.x,0.,p.y,1.);
  vec2 flatNdc=flatClip.xy/max(.0001,flatClip.w);
  float travel=mix(.15,.91,exposed);
  bool hasDepth=depthReady*mirrorReady>.5;
  if(hasDepth) travel=reflectionTravel(flatNdc,flatClip.w);
  #ifdef FRESH_TWILIGHT
    // At low sun the reflected skyline carries the light. For a sky hit
    // the whole angular deflection survives; a nearby bank shortens it below.
    vec3 offset=(ray-flatRay)*dist;
  #else
    vec3 offset=(ray-flatRay)*min(dist,140.)*mix(.19,.83,smoothstep(.045,.26,view.y));
  #endif
  vec4 deltaClip=mirrorMatrix*vec4(offset,0.);
  vec4 bent=flatClip+deltaClip*travel;
  if(hasDepth) {
    // A facet whose flat ray sees sky can bend into a nearby tree. Check
    // the candidate hit before letting it stretch across the channel.
    vec2 candidateNdc=bent.xy/max(.0001,bent.w);
    float hitTravel=reflectionTravel(candidateNdc,flatClip.w);
    travel=min(travel,hitTravel);
    bent=flatClip+deltaClip*travel;
  }
  vec2 refUV=clamp(.5+.5*bent.xy/max(.0001,bent.w),.001,.999);
  vec3 reflectedHorizon=horizon;
  #ifdef CAPE_DAWN
    reflectedHorizon=morningHorizon(ray,horizon,sunColor,sunDir);
  #endif
  vec3 fallback=mix(body,reflectedHorizon,.14+.70*exposed);
  vec3 refl=mix(fallback,texture2D(mirrorMap,refUV).rgb,mirrorReady);
  #ifdef DEMO_NIGHT
  // This light has day == 0, so the blue correction, sun glitter and
  // daylight Fresnel adjustments are exactly zero. Keep the moon glints,
  // bent reflection, dark water body and aerated wake at full resolution.
  float facing=clamp(dot(view,n),0.,1.);
  float reflectance=.026+.94*pow(1.-facing,3.8);
  vec3 under=body*(.60+.28*broad)*mix(.58,1.,exposed);
  vec3 col=mix(under,refl,reflectance);
  #else
  float day=smoothstep(.42,.68,sunDir.y);
  #ifndef FRESH_TWILIGHT
  if(night<.5 && hasDepth && travel<.96) {
    // A second wind train tips facets across the reflected silhouette.
    // Finite hit distance keeps the spread smaller for nearby boughs.
    vec2 crossSlope=(crossing.rg*crossWind)*windStrength*(.027+.044*packet);
    vec3 crossNormal=normalize(vec3(-slope.x-crossSlope.x,1.,-slope.y-crossSlope.y));
    vec3 crossRay=reflect(-view,crossNormal);
    vec4 probe=bent+mirrorMatrix*vec4((crossRay-ray)*dist*travel,0.);
    vec2 uv=clamp(.5+.5*probe.xy/max(.0001,probe.w),.001,.999);
    float coverage=(.12+.19*packet)*(1.-smoothstep(.80,.96,travel));
    refl=mix(refl,texture2D(mirrorMap,uv).rgb,coverage);
  }
  #endif
  float blueSky=smoothstep(-.01,.12,refl.b-refl.r);
  float luminance=dot(refl,vec3(.213,.715,.072));
  refl=mix(refl,vec3(luminance),day*blueSky*.24);
  // Open water looking toward the sun receives a spread of bright sky angles.
  // Resolved long slopes still transport the actual bank and cloud reflections.
  float sunward=smoothstep(-.04,.60,dot(-view.xz,normalize(sunDir.xz)));
  float opening=smoothstep(.065,.30,luminance)*exposed;
  // At grazing incidence a pixel covers many short slopes. Their sky return
  // approaches the average horizon radiance, with banks kept by mirror depth.
  float skyHit=hasDepth?smoothstep(.92,.995,travel):blueSky;
  float grazing=1.-smoothstep(.095,.23,view.y);
  refl=mix(refl,mix(vec3(.55,.62,.67),horizon,.14),.55*grazing*skyHit*opening*day*sunward);
  float facing=clamp(mix(dot(view,n),view.y,.52*day*sunward*opening),0.,1.);
  float reflectance=mix(.026+.94*pow(1.-facing,3.8),.018+.962*pow(1.-facing,4.8),day);
  // Steeper facets expose the absorbing water body between glints.
  reflectance*=1.-day*.68*smoothstep(.23,.52,facing);
  reflectance*=1.-day*(1.-sunward)*(.20+.16*smoothstep(.12,.35,facing));
  vec3 under=body*(.60+.28*broad)*mix(.58,1.,exposed);
  under*=1.-.30*day*(1.-sunward)*smoothstep(.32,.62,facing);
  // The sheltered southern view carries a brighter sky mirror near the
  // horizon while the steep, near view falls back into the dark water body.
  reflectance*=1.+day*(1.-sunward)*mix(.11,-.17,smoothstep(.17,.40,facing));
  vec3 col=mix(under,refl,reflectance);
  // Fine facets split the silver path into short glints. The two-dimensional
  // slope texture filters toward its mean as the projected footprint grows.
  vec3 sunHalf=normalize(view+sunDir);
  float facet=dot(-fineSlope,sunHalf.xz/max(.001,length(sunHalf.xz)));
  float silver=mix(.039,.096,smoothstep(.048,.205,view.y));
  float glitterContrast=(.36+.075*grazing)*windStrength;
  #if __VERSION__ >= 300
    // At grazing angles a single pixel can span half a metre. Mip filtering
    // averages the signed slopes before the one-sided glitter response. Retain
    // some of that lost contrast in the resolved facets, bounded at the horizon.
    float footprint=max(length(dFdx(p)),length(dFdy(p)));
    glitterContrast*=1.+2.80*smoothstep(.15,.45,footprint);
  #endif
  float midView=smoothstep(.08,.15,view.y)*(1.-smoothstep(.23,.32,view.y));
  glitterContrast*=1.-midView*mix(.32,.10,packet);
  silver=max(0.,silver+glitterContrast*facet);
  col+=mix(sunColor,vec3(.87,.94,1.),.72)*silver*day*sunward*opening;
  #endif
  #else
  // Long wind crests, an oblique crossing train, and smoothed capillary roughness.
  float a = dot(q,vec2(.93,2.10)) + time*1.52 + .72*sin(q.x*.58);
  float b = dot(q,vec2(-1.78,3.23)) - time*1.86 + warp.x*2.;
  float c = dot(q,vec2(.82,8.4)) + time*2.94 + 3.7*warp.y;
  float d = dot(q,vec2(-2.87,15.5))+time*3.61+1.65*sin(q.x*1.20+warp.x);
  vec2 small = texture2D(field, q*vec2(.032,.075)+vec2(.0008,-.0034)*time).gb-.5;
  vec2 slope = vec2(.036,.073)*cos(a) + vec2(-.022,.043)*cos(b)
             + lod*(vec2(.008,.035)*cos(c) + vec2(-.009,.025)*cos(d) + small*vec2(.043,.085));
  slope *= group*mix(1.,.69,fresh)*(1.+.5*weather);
  #ifdef RACE_WAKE
    slope+=wake.yz;
  #endif
  vec3 n = normalize(vec3(-slope.x,1.,-slope.y));
  // Move the virtual sample across the reflected scene. Wavelets break thin pilings
  // and windows into glints while keeping their bases attached to the shore.
  vec3 reflectedRay=reflect(-view,n),flatRay=vec3(-view.x,view.y,-view.z);
  vec3 offset=(reflectedRay-flatRay)*min(dist,64.)*mix(.54,.83,fresh);
  vec4 bent = mirrorMatrix*vec4(vWorld+offset,1.);
  vec2 refUV = clamp(bent.xy/max(.0001,bent.w)*.5+.5,.002,.998);
  vec3 reflectedHorizon=horizon;
  #ifdef CAPE_DAWN
    reflectedHorizon=morningHorizon(reflectedRay,horizon,sunColor,sunDir);
  #endif
  vec3 refl = mix(reflectedHorizon,texture2D(mirrorMap,refUV).rgb,mirrorReady);
  float facing = clamp(dot(view,n),.0,1.);
  float fresnel = .045+.955*pow(1.-facing,4.2);
  float reflectance=.095+.32*fresnel;
  reflectance = mix(reflectance,.37+.55*fresnel,night);
  vec3 under = body*(.76+.43*broad+.24*lod*slope.y);
  float exposure = clamp(dot(refl,vec3(.2126,.7152,.0722))*2.9,.0,1.);
  under *= mix(.48+.52*exposure,1.,night);
  vec3 col = mix(under,refl,reflectance);
  float fleck = smoothstep(.110,.166,slope.y)*smoothstep(.42,.61,broad)*lod;
  col += sunColor*fleck*.15*(1.-night);
  #endif
  vec3 halfVector = normalize(view+sunDir);
  float spec = pow(max(dot(n,halfVector),0.),mix(380.,660.,lod));
  col += sunColor*spec*(1.05+lod*.62)*mix(1.,.28,night);
  #ifdef RACE_WAKE
    if(wake.a>.002) {
      // The atlas keeps both the displacement and the entrained air from
      // each pass. Only the elevated, aerated shoulders can turn white.
      vec3 grain=texture2D(field,p*.075+warp*.091+time*vec2(.004,-.007)).rgb;
      float packet=smoothstep(.41,.66,dot(grain.rg,vec2(.76,.24)));
      float ridge=smoothstep(.008,.075,wake.x);
      float cap=ridge*packet*(.42+.58*grain.b)*min(1.,3.2*wake.a);
      float bubbles=min(1.,wake.a)*(.11+.44*packet)*(.59+.41*grain.g);
      #ifdef DEMO_FOAM
        // The hull shoulders carry a narrow broken cap. Keep air in the
        // central jet, with dark water visible between individual bubbles.
        vec2 speck=texture2D(field,p*.68+grain.gb*.038-time*vec2(.009,.014)).rg;
        float froth=smoothstep(.38,.64,dot(speck,vec2(.64,.36)));
        bubbles*=.20+.61*froth+.15*ridge;
        cap=ridge*(.15+.74*packet)*(.26+.84*froth)*min(1.,3.2*wake.a);
      #endif
      vec3 foamLight=mix(horizon,vec3(.77,.85,.82),.56)*(1.-night*.66);
      #ifdef DEMO_FOAM
        foamLight=mix(foamLight,vec3(.79,.90,.91)*(1.-night*.66),.76);
      #endif
      col=mix(col,foamLight,min(.88,bubbles+.87*cap));
    }
  #endif
  #ifndef DEMO_NIGHT
  if(night>.5) {
    // The visible light fittings and these facet highlights share coordinates.
    // Lower, smaller piling lights leave a shorter return than open lanais.
    for(int i=0;i<4;i++) {
      vec3 delta=berth[i]-vWorld;
      vec3 halfV=normalize(view+normalize(delta));
      float lobe=pow(max(dot(n,halfV),0.),mix(83.,125.,fresh));
      col+=berthColor[i]*lobe*mix(3.8,2.6,fresh)/(1.+dot(delta,delta)*mix(.013,.026,fresh));
    }
  }
  #endif
  #ifndef ATLAS_BANKS
  if(night>.5 && fresh>.5) {
    vec3 delta=freshLamp-vWorld;
    float lobe=pow(max(dot(n,normalize(view+normalize(delta))),0.),94.);
    col+=vec3(1.,.56,.18)*lobe*1.36/(1.+dot(delta,delta)*.041);
  }
  #endif
  // Reflected banks already carry the scene fog from the mirror camera.
  col = mix(col,fogColor,smoothstep(140.,480.,dist)*mix(.80,.18,fresh));
  gl_FragColor = vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Each Eureka ring intersects a cross section twice. Split at every surveyed
// corner, including the oblique ends, then subdivide the intervening trapezoids.
function appendSwellReach(ring, positions, indices, sideChannel, light, shelter) {
  const spacing=sideChannel?3.6:1.6;
  if (ring.length < 3 || ring.length > 512) return false;
  const stations = ring.map(p=>p.y).sort((a,b)=>a-b);
  const xs = ring.map(p=>p.x);
  const columns = Math.max(1, Math.ceil((Math.max(...xs)-Math.min(...xs))/spacing));
  const span = stations.at(-1)-stations[0];
  if ((columns+1)*(stations.length+Math.ceil(span/2)) > 32768) return false;
  const edges = ring.map((a,i)=>({a,b:ring[(i+1)%ring.length]}));
  const at = ({a,b},s) => a.x+(b.x-a.x)*((s-a.y)/(b.y-a.y));
  const bands = [];
  let rows = 1;
  for (let i=1; i<stations.length; i++) {
    const lo=stations[i-1], hi=stations[i], mid=(lo+hi)*0.5;
    if (lo===hi) return false;
    const cuts=edges.filter(({a,b})=>(a.y<mid)!==(b.y<mid));
    if (cuts.length!==2) return false;
    cuts.sort((a,b)=>at(a,mid)-at(b,mid));
    const lateral = Math.max(...cuts.map(edge=>Math.abs(at(edge,hi)-at(edge,lo))));
    // Secondary canals recede perpendicular to the race. Preserve each source
    // corner but spend interior vertices within sight of the junction.
    const cell=sideChannel?spacing*(1+3*THREE.MathUtils.smoothstep(lo-stations[0],45,145)):spacing;
    const steps = Math.ceil(Math.max((hi-lo)/(cell*1.25),lateral/cell));
    rows += steps;
    if ((columns+1)*rows > 32768) return false;
    bands.push({lo,hi,cuts,steps});
  }
  let previous = -1;
  for (const {lo,hi,cuts:[left,right],steps} of bands) {
    for (let j=previous<0?0:1; j<=steps; j++) {
      const s=lo+(hi-lo)*j/steps, x0=at(left,s), x1=at(right,s);
      const row=positions.length/3;
      const gap=light && !sideChannel ? shelter.opening(s) : 0;
      for (let k=0; k<=columns; k++) {
        const x=x0+(x1-x0)*k/columns;
        positions.push(x,stillWaterY,-s);
        if(light){
          // Distances are local to this reach, including rotated canals.
          // Bake the old shelter curve into the existing swell lattice.
          const margin=Math.min(gap ? Math.hypot(x-x0,gap) : x-x0,x1-x);
          const shade=sideChannel?shelter.shade(-s,-x):shelter.shade(x,-s);
          light.push(Math.round(255*shade*THREE.MathUtils.smoothstep(margin,.4,7.5)));
        }
      }
      if (previous>=0) {
        for (let k=0; k<columns; k++) {
          const a=previous+k, b=row+k;
          indices.push(a,a+1,b,a+1,b+1,b);
        }
      }
      previous=row;
    }
  }
  return true;
}

function waterSurface(outlines,eureka,sideChannel=false,shelter=null) {
  const positions=[], indices=[],light=shelter?[]:null;
  for (const outline of outlines) {
    const ring=[];
    for (const [x,z] of outline) {
      const last=ring[ring.length-1];
      if (!last || last.x!==x || last.y!==-z) ring.push(new THREE.Vector2(x,-z));
    }
    if (ring[0].equals(ring[ring.length-1])) ring.pop();
    if (eureka && appendSwellReach(ring,positions,indices,sideChannel,light,shelter)) continue;
    const offset=positions.length/3;
    for(const tri of THREE.ShapeUtils.triangulateShape(ring,[])) indices.push(...tri.map(i=>i+offset));
    for(const p of ring) positions.push(p.x,stillWaterY,-p.y);
    if(light)for(const p of ring)light.push(128);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  if(light)g.setAttribute('bankLight',new THREE.Uint8BufferAttribute(light,1,true));
  g.setIndex(indices); return g;
}

// The main reach is indexed in station order. Trim only whole blocks that
// are off camera, retaining a single draw and the exact surveyed triangles.
function trimWaterDraw(mesh) {
  const geometry=mesh.geometry,index=geometry.index.array,position=geometry.attributes.position;
  const blocks=[],size=3*768;
  const point=new THREE.Vector3(),clip=new THREE.Matrix4(),frustum=new THREE.Frustum();
  for(let start=0;start<index.length;start+=size){
    const bounds=new THREE.Box3(),end=Math.min(index.length,start+size);
    for(let i=start;i<end;i++)bounds.expandByPoint(point.fromBufferAttribute(position,index[i]));
    // Include the complete vertical envelope of swell and both wake fields.
    bounds.min.y=-2;bounds.max.y=2;
    blocks.push(bounds);
  }
  mesh.onBeforeRender=(renderer,scene,camera)=>{
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    frustum.setFromProjectionMatrix(clip);
    let first=0,last=blocks.length;
    while(first<last && !frustum.intersectsBox(blocks[first]))first++;
    while(last>first && !frustum.intersectsBox(blocks[last-1]))last--;
    const start=Math.min(index.length,first*size);
    geometry.setDrawRange(start,Math.min(index.length,last*size)-start);
  };
}

// One small planar reflection includes the actual banks, signs, lights and passing craft.
// A lower refresh rate is enough because the water normals continue moving every frame.
function attachMirror(water, scene, uniforms) {
  const target = new THREE.WebGLRenderTarget(416,240,{depthBuffer:true,stencilBuffer:false});
  target.texture.generateMipmaps = false;
  const mirror = new THREE.PerspectiveCamera();
  const eye = new THREE.Vector3(), forward = new THREE.Vector3(), up = new THREE.Vector3();
  const normal = new THREE.Vector3(0,1,0), plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4();
  const activeViewport=new THREE.Vector4(), activeScissor=new THREE.Vector4();
  let lastTime = -Infinity, drawing=false;
  uniforms.mirrorMap.value=target.texture;
  water.onBeforeRender = (renderer, activeScene, camera) => {
    const now=uniforms.time.value;
    if(drawing || !camera.isPerspectiveCamera || (now>=lastTime && now-lastTime<.083)) return;
    drawing=true;
    camera.getWorldPosition(eye); camera.getWorldDirection(forward);
    eye.reflect(normal); forward.reflect(normal).add(eye);
    up.set(0,1,0).transformDirection(camera.matrixWorld).reflect(normal);
    mirror.position.copy(eye); mirror.up.copy(up); mirror.lookAt(forward); mirror.updateMatrixWorld();
    mirror.near=camera.near; mirror.far=camera.far; mirror.layers.mask=camera.layers.mask;
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    uniforms.mirrorMatrix.value.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
    plane.set(normal,.015).applyMatrix4(mirror.matrixWorldInverse);
    clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
    const m=mirror.projectionMatrix.elements;
    q.set((Math.sign(clip.x)+m[8])/m[0],(Math.sign(clip.y)+m[9])/m[5],-1,(1+m[10])/m[14]);
    clip.multiplyScalar(2/clip.dot(q));
    m[2]=clip.x; m[6]=clip.y; m[10]=clip.z+1; m[14]=clip.w;
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
    const old=renderer.getRenderTarget(), xr=renderer.xr.enabled, shadows=renderer.shadowMap.autoUpdate;
    const scissorTest=renderer.getScissorTest();
    renderer.getViewport(activeViewport); renderer.getScissor(activeScissor);
    water.visible=false;
    try {
      renderer.xr.enabled=false; renderer.shadowMap.autoUpdate=false;
      renderer.setRenderTarget(target); renderer.setScissorTest(false);
      renderer.state.buffers.depth.setMask(true);
      if (!renderer.autoClear) renderer.clear();
      renderer.render(scene,mirror);
      uniforms.mirrorReady.value=1; lastTime=now;
    } finally {
      renderer.xr.enabled=xr; renderer.shadowMap.autoUpdate=shadows;
      renderer.setRenderTarget(old);
      renderer.setViewport(activeViewport); renderer.setScissor(activeScissor); renderer.setScissorTest(scissorTest);
      water.visible=true; drawing=false;
    }
  };
  return target;
}

// The plant prototypes carry their own leaf and bark colours. Repeated plants cost one
// transform each; a reed stand is a single instance even when it contains 30 stems.
class Model {
  constructor() { this.p=[]; this.c=[]; this.i=[]; }
  face(points, tint, tipTint=tint) {
    const i=this.p.length/3, a=new THREE.Color(tint), b=new THREE.Color(tipTint);
    points.forEach((v,k)=>{this.p.push(...v); const c=k<2?a:b; this.c.push(c.r,c.g,c.b);});
    this.i.push(i,i+1,i+2);
    if(points.length===4) this.i.push(i,i+2,i+3);
  }
  box(x,y,z,w,h,d,tint) {
    const a=x-w/2,b=x+w/2,c=y-h/2,e=y+h/2,f=z-d/2,g=z+d/2;
    this.face([[a,c,g],[b,c,g],[b,e,g],[a,e,g]],tint);
    this.face([[b,c,f],[a,c,f],[a,e,f],[b,e,f]],tint);
    this.face([[b,c,g],[b,c,f],[b,e,f],[b,e,g]],tint);
    this.face([[a,c,f],[a,c,g],[a,e,g],[a,e,f]],tint);
    this.face([[a,e,g],[b,e,g],[b,e,f],[a,e,f]],tint);
    this.face([[a,c,f],[b,c,f],[b,c,g],[a,c,g]],tint);
  }
  geometry() {
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));
    g.setIndex(this.i); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
  }
}

function palmModel(type, far) {
  const m=new Model(), r=random(213+type*319), sabal=type===1;
  const height=sabal?5.5:8.4, radius=sabal?.34:.24, bend=sabal?.30:1.02;
  const top=[bend,height,.18];
  // Frusta share the bend of the trunk; raised leaf scars interrupt the silhouette.
  const segments=far?5:13, sides=far?5:7;
  const ring=(t,extra,k)=>{
    const radiusAt=radius*(1.17-.38*t+.4*Math.pow(1-t,5))+extra;
    return [bend*t*t+Math.cos(k*TAU/sides)*radiusAt,height*t,.18*t+Math.sin(k*TAU/sides)*radiusAt];
  };
  for(let j=0;j<segments;j++) for(let k=0;k<sides;k++) {
    const t=j/segments,u=(j+1)/segments, v=u-.15/segments;
    m.face([ring(t,0,k+1),ring(t,0,k),ring(v,.018,k),ring(v,.018,k+1)],j%3===0?0x876748:0xa1815c);
    m.face([ring(v,.018,k+1),ring(v,.018,k),ring(u,0,k),ring(u,0,k+1)],0xc0a584);
  }
  m.box(top[0],height-.15,.18,radius*2.8,.68,radius*2.8,0x617337);
  const count=sabal?18:16;
  for(let j=0;j<count;j++) {
    const a=j*2.39996+r()*.16, ca=Math.cos(a),sa=Math.sin(a), upper=j%3===0;
    const len=(sabal?2.66:3.98)*(.76+.35*r())*(upper?.83:1);
    const lift=(upper?1.78:1.13)*(sabal?.84:1);
    const drop=(upper?.67:1.9)*(sabal?.70:1);
    const pt=(t,side=0,dy=0)=>[top[0]+len*t*ca-side*sa,height+lift*Math.sin(t*Math.PI*.82)-drop*t*t+dy,top[2]+len*t*sa+side*ca];
    const color=[0x377a3d,0x4c863a,0x276544,0x648f38,0x447545][j%5];
    const tip=[0x7aa447,0x90ac4a,0x5e9b52][j%3];
    const n=far?3:6;
    for(let k=0;k<n;k++) {
      const t=k/n,u=(k+1)/n;
      const w=t=>(sabal?.60:.38)*Math.pow(Math.max(0,Math.sin(t*Math.PI)),.70)+.02;
      m.face([pt(t,-w(t)),pt(t,0,.07),pt(u,0,.07),pt(u,-w(u))],color,tip);
      m.face([pt(t,0,.07),pt(t,w(t)),pt(u,w(u)),pt(u,0,.07)],color);
      if(!far) for(const sign of [-1,1]) {
        const width=(sabal?.86:.93)*Math.sin((t+.08)*Math.PI)*sign;
        m.face([pt(t,.02*sign),pt(u,.02*sign),pt(Math.min(u+.105,1.08),width,-.26-Math.abs(width)*.32)],color,tip);
      }
    }
  }
  if(!far) for(let k=0;k<6;k++) {
    const a=k*2.4;
    m.box(top[0]+Math.cos(a)*.29,height-.39+r()*.16,.18+Math.sin(a)*.27,.24,.35,.22,0x826436);
  }
  return m.geometry();
}

function branch(m, from, to, r0, r1, color) {
  const axis=new THREE.Vector3(...to).sub(new THREE.Vector3(...from)).normalize();
  const across=new THREE.Vector3(0,0,1).cross(axis).normalize(),other=axis.clone().cross(across);
  function pt(o,r,k) {
    const a=k*TAU/5;
    return [o[0]+r*(across.x*Math.cos(a)+other.x*Math.sin(a)),o[1]+r*(across.y*Math.cos(a)+other.y*Math.sin(a)),
      o[2]+r*(across.z*Math.cos(a)+other.z*Math.sin(a))];
  }
  for(let k=0;k<5;k++) m.face([pt(from,r0,k+1),pt(from,r0,k),pt(to,r1,k),pt(to,r1,k+1)],color);
}

function oakModel(far) {
  const m=new Model(),r=random(116341),fork=[.36,2.92,-.12];
  branch(m,[0,0,0],fork,.67,.38,0x7d6b4c);
  for(let j=0;j<8;j++) {
    const a=j*2.40+r()*.25,dx=Math.cos(a),dz=Math.sin(a),len=2.4+r()*2.0;
    const elbow=[dx*len*.56,3.43+r()*1.18,dz*len*.52], tip=[dx*len,4.54+r()*1.71,dz*len];
    branch(m,[fork[0],fork[1]-.71*r(),fork[2]],elbow,.32,.23,0x736348);
    branch(m,elbow,tip,.23,.12,0x89785a);
    for(let h=0;h<(far?2:5);h++) {
      const ang=r()*TAU, rad=h===0?0:r()*1.9;
      const x=tip[0]+Math.cos(ang)*rad, y=tip[1]+.67-rad*.30+r()*.85,z=tip[2]+Math.sin(ang)*rad;
      const rx=1.16+r()*.90,ry=.94+r()*.62,rz=1.22+r()*.81,n=far?5:7;
      const p=(k,scale,yy)=>[x+Math.cos(k*TAU/n+j)*rx*scale,yy,z+Math.sin(k*TAU/n+j)*rz*scale];
      const green=[0x37713c,0x547e37,0x62953e,0x3f7936,0x567f37][h];
      for(let k=0;k<n;k++) {
        m.face([p(k+1,.45,y-ry*.68),p(k,.45,y-ry*.68),p(k,1,y),p(k+1,1,y)],0x294c33,green);
        m.face([p(k+1,1,y),p(k,1,y),p(k,.59,y+ry*.72),p(k+1,.59,y+ry*.72)],green,0x739342);
        m.face([p(k+1,.59,y+ry*.72),p(k,.59,y+ry*.72),[x,y+ry*.88,z]],0x75954b);
      }
      if(!far) {
        for(let l=0;l<6;l++) {
          const u=r()*TAU,spread=.60+.48*r(),sz=.22+.35*r();
          m.box(x+rx*Math.cos(u)*spread,y+.42+r()*.53,z+rz*Math.sin(u)*spread,sz*1.6,sz*.65,sz,
            l%3===0?0x8baa52:green);
        }
        if(h===1 || h===3) {
          for(let k=0;k<3;k++) {
            const xx=x+.37*k,zz=z+Math.cos(k)*.31;
            m.face([[xx-.09,y,zz],[xx+.11,y+.03,zz],[xx+.04,y-.9-r()*.76,zz+.19]],0x627d53,0x909573);
          }
        }
      }
    }
  }
  return m.geometry();
}

function rosetteModel(flowers) {
  const m=new Model(),r=random(flowers?903:723);
  for(let stem=0;stem<3;stem++) {
    const x=(r()-.5)*1.14,z=(r()-.5)*1.07,y=.26+r()*.41;
    branch(m,[x,0,z],[x+.10,y,z-.08],.085,.06,0x827c4b);
    for(let k=0;k<9;k++) {
      const a=k*2.39+r()*.52,dx=Math.cos(a),dz=Math.sin(a),len=.83+r()*.84;
      const w=.15+r()*.18,h=.48+r()*(flowers?.56:1.26);
      const p=(t,side,up)=>[x+t*len*dx-side*dz,y+up,z+t*len*dz+side*dx];
      const green=flowers?(k%2?0x5e7841:0x417346):(k%2?0x40823e:0x558e3f);
      for(const side of [-1,1]) {
        m.face([p(0,0,0),p(.56,side*w,h*.89),p(.56,0,h)],green,0x88a847);
        m.face([p(.56,side*w,h*.89),p(1,0,h*.78),p(.56,0,h)],green,0x739e4d);
      }
      if(flowers && k%2===0) {
        const pos=p(.70,0,h*.95);
        m.box(...pos,.19,.12,.17,k%4===0?0xfe8f76:0xe86582);
      }
    }
  }
  return m.geometry();
}

function thicketModel(type, far) {
  const m=new Model(),r=random(991+type*43);
  const colors=type===0?[0x38582e,0x597a38,0x76944b,0x486a39]:[0x244f3b,0x397449,0x628b45,0x476f38];
  const count=far?6:15;
  for(let j=0;j<count;j++) {
    const a=j*2.39996, v=Math.sqrt(j/count), rad=(1.08-.36*v)*(.84+.26*r());
    const x=Math.cos(a)*v*1.22,z=Math.sin(a)*v*1.22,y=.48+(1-v)*.83;
    const n=far?5:7, base=colors[j%4],tip=colors[(j+1)%4];
    const pt=(k,scale,h)=>[x+Math.cos(k*TAU/n+.28*j)*rad*scale,h,z+Math.sin(k*TAU/n+.28*j)*rad*scale];
    for(let k=0;k<n;k++) {
      m.face([pt(k+1,.70,y-.60*rad),pt(k,.70,y-.60*rad),pt(k,1,y),pt(k+1,1,y)],colors[0],base);
      m.face([pt(k+1,1,y),pt(k,1,y),pt(k,.55,y+.63*rad),pt(k+1,.55,y+.63*rad)],base,tip);
      m.face([pt(k+1,.55,y+.63*rad),pt(k,.55,y+.63*rad),[x,y+.75*rad,z]],tip);
    }
  }
  return m.geometry();
}


const housePaint=[0xf3aaad,0x94daca,0xffdf99,0xd1b5da,0xadd9e6,0xf8c6a1];
const tilePaint=[0xcd785b,0x628e96,0xb78660,0xa57a84,0x8f9a9b,0xc47f65];
const ivory=0xfff0d5;
const timber=[0x936b4a,0xb98e63,0xa98259,0xb28a65];
const lanterns=[0x42fff0,0xff4cab,0xfc73d6,0x66e8ff];

// Local +X faces inland. The same lot can turn around for the opposite shore.
function house(put, x, s, side, variant, r, night) {
  const turn=side===1?0:Math.PI;
  const part=(dx,y,dz,w,h,d,c,lamp=false,rz=0)=>{
    put(typeof lamp==='string'?lamp:lamp?'lamp':'block',x+side*dx,y,-s+side*dz,w,h,d,turn,c,rz);
  };
  const wall=housePaint[variant], tile=tilePaint[variant], glow=lanterns[variant%4];
  const base=1.55, height=3.24+(variant%3)*.23, width=9.2+(variant%3)*1.48, depth=6.5+variant%2;
  const roof=(dx,y,dz,w,d,peak,c)=>{
    part(dx,y,dz,w+.23,.23,d+.24,ivory);
    for(let k=0;k<7;k++) {
      const f=k/7;
      part(dx,y+.19+k*peak/7,dz,w*(1-f*.94),peak/7+.04,d-Math.min(d*.72,w*.82)*f,c);
    }
    part(dx,y+peak+.16,dz,w*.10,.16,Math.max(1,d-w*.68),c);
  };
  part(.25,base-.14,0,depth+1.1,.46,width+1.06,0xc7bca8);
  part(.4,base+height/2,0,depth,height,width,wall);
  part(.40,base+height-.19,0,depth+.036,.30,width+.036,new THREE.Color(wall).multiplyScalar(.69).getHex());
  roof(.4,base+height,0,depth+.92,width+.97,1.88,tile);
  const face=.4-depth/2, glass=night?0xfacd80:0x487776;
  // Windows have recessed, dark glazing, white casings and separate louver shutters.
  for(const dz of [-width*.32,width*.30]) {
    part(face-.043,base+1.59,dz,.12,1.72,1.93,ivory);
    part(face-.12,base+1.62,dz,.10,1.45,1.64,glass,night);
    part(face-.19,base+1.62,dz,.08,1.48,.065,ivory);
    part(face-.18,base+1.59,dz,.07,.065,1.71,ivory);
    part(face-.18,base+.72,dz,.32,.12,2.12,ivory);
    for(const k of [-1,1]) part(face-.085,base+1.64,dz+k*1.12,.14,1.63,.30,tile);
  }
  for(const dz of [-1,1]) {
    part(.55,base+1.65,dz*(width/2+.03),2.09,1.80,.12,ivory);
    part(.55,base+1.68,dz*(width/2+.10),1.84,1.55,.10,glass,night);
    part(.55,base+1.68,dz*(width/2+.17),.08,1.61,.06,ivory);
  }
  part(face-.08,base+1.11,0,.15,2.21,1.24,ivory);
  part(face-.17,base+1.04,0,.11,2.09,.98,tile);
  part(face-.24,base+1.59,0,.06,.70,.63,glass,night);
  // The small cross gable reads from the canal, even past the screen cage.
  const porch=face-1.04, eave=base+2.71, porchWidth=3.65+variant%2;
  part(porch,base+.055,0,2.36,.18,porchWidth+.46,0xd9c9ad);
  for(const sign of [-1,1]) {
    part(porch-.88,base+1.4,sign*(porchWidth/2-.16),.18,2.80,.18,ivory);
    part(porch-.88,base+.39,sign*(porchWidth/2-.16),.32,.82,.32,wall);
  }
  for(let k=0;k<6;k++) {
    const w=porchWidth*(1-k/6);
    part(porch,eave+k*.19,0,2.56,.22,w,tile);
    part(porch-1.28,eave+k*.19-.045,0,.11,.16,w,ivory);
  }
  if(variant%3===2) {
    part(1.1,base+height+1.24,width*.30,.64,1.44,.76,0xc9a695);
    part(1.1,base+height+2,width*.30,.86,.16,.95,ivory);
  }
  if(variant%3!==1) {
    const cx=face-2.65, cz=side*(width*.30), w=3.12, d=4.9, rail=0x526969;
    part(cx,base-.04,cz,w+.74,.20,d+.65,0xe6dace);
    part(cx,base+.075,cz,w-.34,.055,d-.33,night?glow:0x65cfd0,night);
    const y=base+2.27, trim=night?glow:rail;
    for(const k of [-1,1]) {
      part(cx+k*w*.50,base+1.1,cz,.022,2.14,d-.10,night?glow:0x7f9fa2,'screen');
      part(cx,base+1.13,cz+k*d*.50,w-.08,2.18,.024,night?glow:0x718e8c,'screen');
      part(cx+k*w*.5,base+.15,cz,.12,.088,d+.07,trim,night);
      part(cx,base+.13,cz+k*d/2,w,.095,.12,trim,night);
    }
    if(night) {
      put('spill',x+side*cx,base+.14,-s+side*cz,w*2.0,1,d*1.65,0,glow);
      for(const dz of [-d*.48,d*.48]) {
        put('halo',x+side*(cx-w*.5),y,-s+side*(cz+dz),2.0,1.9,1,-side*.42,glow);
      }
    }
    for(const k of [-1,1]) {
      part(cx+k*w/2,y,cz,.085,.09,d,night?glow:rail,night);
      part(cx+k*w/2,base+.83,cz,.06,.065,d,rail);
      part(cx,y+.52,cz+k*d/2,w*.66,.07,.08,rail);
    }
    for(let j=0;j<4;j++) {
      const dz=cz+d*(j/3-.5);
      for(const k of [-1,1]) {
        part(cx+k*w*.5,base+1.13,dz,night?.127:.09,2.27,night?.127:.09,trim,night);
        part(cx+k*w*.406,y+.25,dz,.075,.76,.075,night?glow:rail,night,k*.84);
      }
      part(cx,y+.50,dz,w*.65,.092,.09,trim,night);
    }
    for(const k of [-1,1]) part(cx+k*w*.315,y+.51,cz,.084,.085,d,trim,night);
  }
  if(variant===0 || variant===3) {
    // A taller corner villa with a water-facing upper loggia and square balusters.
    const ux=.65,uz=width*.18,uy=base+height+.40;
    part(ux,uy+1.05,uz,depth*.84,2.68,width*.62,wall);
    roof(ux,uy+2.41,uz,depth*.96,width*.73,1.56,tile);
    const fx=ux-depth*.42;
    part(fx-.11,uy+1.41,uz,.12,1.41,2.12,glass,night);
    part(fx-.15,uy+1.42,uz,.09,1.48,.10,ivory);
    part(fx-.56,uy+.43,uz,1.35,.24,3.03,ivory);
    part(fx-1.08,uy+1.30,uz,.09,.09,3.03,ivory);
    for(let j=-3;j<=3;j++) part(fx-1.08,uy+.87,uz+j*.46,.09,.83,.09,ivory);
  } else if(variant===2 || variant===4) {
    // Deep, striped canvas shade on the veranda with a scalloped valance.
    const dz=width*.30;
    for(let j=0;j<9;j++) {
      const c=j%2?ivory:variant===2?0xde8864:0x41a99e;
      part(face-.62,base+2.39,dz+(j-4)*.273,1.10,.14,.282,c,false,.18);
      part(face-1.15,base+2.19,dz+(j-4)*.273,.08,.21,.282,c);
    }
  } else {
    const porchEnd=porch-.97;
    for(const k of [-1,1]) {
      part(porchEnd,base+.93,k*1.57,.13,.095,1.06,ivory);
      for(let n=0;n<4;n++) part(porchEnd,base+.50,k*(1.10+n*.29),.10,.79,.10,ivory);
    }
  }
  if(variant%2===0) {
    // Square deck loungers, a low table and three steps down to the promenade.
    for(const k of [-1,1]) {
      part(face-2.2,base+.29,k*.70,1.15,.17,.48,0x699b99);
      part(face-1.68,base+.53,k*.70,.14,.60,.49,ivory);
    }
    for(let k=0;k<3;k++) part(face-2.1-k*.30,base-.04-k*.075,0,.33,.14,1.23,0xd6bb95);
  }
  // A couple of low plantings leave room to see the stucco and porch.
  for(const k of [-1,1]) put('shrub0',x+side*(face-.61),base-.14,-s+k*(width*.4),.83,.65,.73,r()*TAU);
}

function dock(put, x, s, side, length, night) {
  const w=2.9, z=-s, outer=x-side*length;
  put('block',x-side*length*.49,boardingDeckY-.24,z,length+.30,.25,w+.21,0,0x775335);
  for(let j=0;j<Math.ceil(length/.43);j++) {
    put('block',x-side*(j+.46)*.43,boardingDeckY-.115/2,z,.407,.115,w+.28,0,timber[j%4]);
  }
  for(const dx of [.55,length-.24]) for(const k of [-1,1]) {
    const px=x-side*dx,pz=z+k*(w*.50);
    put('block',px,.35,pz,.28,2.62,.30,0,0x876342);
    put('block',px,1.69,pz,.33,.14,.35,0,0xb89873);
    put('block',px,1.10,pz,.31,.10,.32,0,0xb9ad87);
    if(night && dx>.55) put('lamp',px,1.83,pz,.18,.23,.18,0,0xffc977);
  }
  for(const k of [-1,1]) {
    put('block',outer+side*.20,.51,z+k*.83,.13,.18,.32,0,0x484c49);
  }
}

function weir(put, rows, s) {
  const edge=shoreAt(rows,s,-1), width=clamp((shoreAt(rows,s,1)-edge)*.29,4.8,9.5);
  put('block',edge+width/2,.25,-s,width,.9,1.16,0,0xa09579);
  put('block',edge+width/2,.74,-s,width+.32,.22,1.46,0,0xd5ceae);
  for(let j=0;j<3;j++) put('block',edge+width*j*.47,.91,-s,.56,2.06,1.72,0,0xd2c8aa);
  const cx=edge+width*.62;
  for(let j=0;j<14;j++) {
    const z=-s+5.5-j*.40, y=.12+j*.10;
    put('block',cx,y,z,2.72,.22,.42,0,timber[j%4]);
    if(j%6===0) for(const k of [-1,1]) put('block',cx+k*1.08,y*.5-.20,z,.18,y+.48,.24,0,0x725139);
  }
}

function signFace(mode, night, branded=false) {
  const canvas=document.createElement('canvas');
  canvas.width=768; canvas.height=352;
  const ctx=canvas.getContext('2d'), houseAd=mode==='house' || mode==='cape';
  ctx.fillStyle=houseAd?'#14485a':'#fff0ce';ctx.fillRect(0,0,768,352);
  ctx.strokeStyle=houseAd?'#88e5d5':'#344e50'; ctx.lineWidth=6;ctx.strokeRect(15,14,738,324);
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillStyle=houseAd?'#fff1bb':'#26383a';
  ctx.font='900 76px "Arial Narrow", Arial, sans-serif';
  ctx.fillText(houseAd?'CAPE CANAL':'ADVERTISE',384,87,677);
  ctx.font='900 80px "Arial Narrow", Arial, sans-serif';
  ctx.fillText(houseAd?'SPLASH N BASH':'YOUR BUSINESS HERE',384,172,682);
  ctx.fillStyle=houseAd?'#f2bb78':'#284c50';ctx.fillRect(43,238,682,72);
  ctx.font='bold 37px Arial, sans-serif';ctx.fillStyle=houseAd?'#193e47':'#fff1cc';
  ctx.fillText(houseAd?'BAIT  •  TACKLE  •  OPEN':'BOATERS ARE WATCHING',384,277,646);
  if(branded && !houseAd){
    ctx.drawImage(canvas,0,0,768,352,0,124,768,227);
    ctx.fillStyle='#124451';ctx.fillRect(0,0,768,124);
    ctx.fillStyle='#fff5dc';ctx.font='900 97px Arial, sans-serif';ctx.fillText('CAPE CANAL',384,63,703);
  }
  const tex=new THREE.CanvasTexture(canvas); tex.colorSpace=THREE.SRGBColorSpace;
  const mat=new THREE.MeshBasicMaterial({map:tex,color:night?0xf6d8c5:0xffffff});
  return new THREE.Mesh(new THREE.PlaneGeometry(9.6,4.4),mat);
}

// Height and frequency controls for the two independently authored banks.
// Styles fade over 18 m at region boundaries. Streaming and LOD share this table.
const bankStyles = {
  'open-scrub': {grade:.83, wet:-.10, wood:.57, brush:.71, palm:.46, reed:.68},
  'palm-rise':  {grade:1.19,wet:-.04, wood:.77, brush:.90, palm:1.62,reed:.78},
  'canopy':     {grade:1.34,wet:.01,  wood:1.56,brush:1.12,palm:.57, reed:.86},
  'reed-shelf': {grade:.72, wet:.26,  wood:.46, brush:.62, palm:.37, reed:1.74},
  'root-bank':  {grade:1.47,wet:-.22, wood:1.11,brush:.83,palm:.53, reed:.61}
};
const defaultBank = {grade:1,wet:0,wood:1,brush:1,palm:1,reed:1};

function shorePlan(course) {
  const regions=course.scenery?.regions;
  if(!regions?.length) return ()=>defaultBank;
  const last=Math.ceil(course.length);
  const profiles=['west','east'].map(key=>{
    const result=[];
    let i=0;
    for(let s=0;s<=last;s++) {
      while(i+1<regions.length && s>=regions[i+1].startS) i++;
      const region=regions[i], current=bankStyles[region[key]]||defaultBank;
      const t=THREE.MathUtils.smoothstep(s-region.startS,0,18);
      if(i && t<1) {
        const previous=bankStyles[regions[i-1][key]]||defaultBank, blend={};
        for(const k in current) blend[k]=THREE.MathUtils.lerp(previous[k],current[k],t);
        result.push(blend);
      } else result.push(current);
    }
    return result;
  });
  return (s,side)=>profiles[side<0?0:1][clamp(Math.round(s),0,last)];
}

function marshPatch(s,side,style) {
  return clamp(.50+style.wet+.28*Math.sin(s*.071+side*1.09)+.15*Math.sin(s*.23-side*.91)+.10*Math.sin(s*.031-side*.70),0,1);
}

function groundHeight(s,side,style) {
  return style.grade*(1.32+.36*Math.sin(s*.088+side*2.7)+.21*Math.sin(s*.27+side));
}

// The zero-height toe is the surveyed edge. Both terrain and roots sample this slope.
function wildProfile(s,side,style) {
  const h=groundHeight(s,side,style), slope=.87+.18*Math.sin(s*.41+side)+.13*Math.sin(s*.97);
  const pocket=clamp((marshPatch(s,side,style)-.36)*2.2,0,1), shelf=h*(1-.76*pocket);
  return [[-.65,-.57],[0,0],[.39*slope,.22*shelf],[.91*slope,.39*shelf],[1.65*slope,.57*shelf],
    [2.65*slope,.76*shelf],[3.9*slope,h*(1-.40*pocket)],[6.1,h+.20],[9.6,h+.38],[16,h+.52],[40,2.40],[112,2.55]];
}

// Add the two surveyed lips to the sample grid so close and far terrain leave
// exactly the same opening, including where a mouth spans streaming chunks.
function bankStations(s0,s1,spacing,mouths,side) {
  const steps=Math.ceil((s1-s0)/spacing), stations=[];
  for(let j=0;j<=steps;j++) stations.push(THREE.MathUtils.lerp(s0,s1,j/steps));
  for(const m of mouths) if(m.side===side) {
    for(const lip of [m.start,m.end]) if(s0<lip && lip<s1) stations.push(lip);
  }
  return stations.sort((a,b)=>a-b);
}

function bankGrid(rows,side,s0,s1,mouths,styleAt,profileAt) {
  const stations=bankStations(s0,s1,.85,mouths,side);
  const edges=stations.map(s=>shoreAt(rows,s,side));
  const profiles=stations.map(s=>profileAt(s,side,styleAt(s,side)));
  function ground(s,x) {
    let lo=0, hi=stations.length-1;
    while(hi-lo>1) {
      const mid=(lo+hi)>>1;
      if(s<stations[mid]) hi=mid;
      else lo=mid;
    }
    const t=clamp((s-stations[lo])/(stations[hi]-stations[lo]||1),0,1);
    const d=side*(x-THREE.MathUtils.lerp(edges[lo],edges[hi],t));
    return stripHeight(profiles[lo],profiles[hi],t,d);
  }
  return {stations,edges,profiles,ground};
}

// Both demo banks use the soil atlas, which darkens the vertex colours.
const yardTones={b:0x4b4e35,g:0x918665,t:0xa8977b,s:0xf0dfbf,lawn:0x89834b};
const bankTones=Object.fromEntries(Object.entries(yardTones).map(([name,tint])=>
  [name,new THREE.Color(tint).multiplyScalar(name==='s'?2.25:1.62)]));
const grassTone=new THREE.Color(0x809947).multiplyScalar(1.55);
const dryBlend=new THREE.Color(),wetBlend=new THREE.Color();
function yardColor(yards,x,z){
  const lot=yards.at(x,z);
  if(!lot)return;
  // The survey points are centres, not rectangular plot edges. Blend
  // samples on existing dry vertices, never in the water shader.
  const [w,n,e,b]=lot.bounds,grid=lot.surface;
  const u=clamp(6*(x-w)/(e-w)-.5,0,5),v=clamp(6*(z-n)/(b-n)-.5,0,5);
  const ix=Math.floor(u),iz=Math.floor(v),a=iz*6+ix,c=iz<5?a+6:a;
  const step=ix<5?1:0;
  dryBlend.copy(bankTones[grid[a]]).lerp(bankTones[grid[a+step]],u-ix);
  wetBlend.copy(bankTones[grid[c]]).lerp(bankTones[grid[c+step]],u-ix);
  dryBlend.lerp(wetBlend,v-iz);
  if(lot.state==='construction'){
    const border=Math.min(u,v,5-u,5-v);
    dryBlend.lerp(bankTones.s,.4+.41*Math.min(1,border));
  }
  if(lot.id===548473 || lot.id===548529)
    dryBlend.lerp(bankTones.s,clamp(1-(u-1.5)**2*.21+.12*Math.sin(z*.71+x),0,.85));
  if(lot.state==='built')dryBlend.lerp(bankTones.lawn,.68);
  // Feather at the dry lot line instead of carrying the last sand
  // sample four metres into a neighbouring parcel.
  const border=Math.min(x-w,e-x,z-n,b-z)+.7*Math.sin(.86*x+.36*z);
  if(border<4)dryBlend.lerp(bankTones.t,clamp((4-border)*.18,0,.94));
  return dryBlend;
}
function* wildBank(grids,sets,sunDir,styleAt,mouths,slideAt,yards) {
  const sliced=!!yards;
  const bands=new Map(), cellSize=8;
  for(const [kind,items] of sets) {
    if(!['oak','shrub0','shrub1','banana','palm0','palm1'].includes(kind)) continue;
    const palm=kind.startsWith('palm'), oak=kind==='oak';
    for(const [matrix] of items) {
      const e=matrix.elements, h=e[5]*(oak?5:palm?5.8:1.15);
      const radius=Math.hypot(e[0],e[2])*(oak?4.4:palm?2.8:1.62);
      const x=e[12]-sunDir.x*h/Math.max(.45,sunDir.y), z=e[14]-sunDir.z*h/Math.max(.45,sunDir.y);
      const extent=radius*1.29, shadow=[x,z,1/(radius*radius),extent];
      for(let iz=Math.floor((z-extent)/cellSize);iz<=Math.floor((z+extent)/cellSize);iz++) {
        let band=bands.get(iz);
        if(!band) bands.set(iz,band=[]);
        band.push(shadow);
      }
    }
  }
  const vertices=grids.reduce((n,g)=>n+g.stations.length*g.profiles[0].length,0);
  const p=new Float32Array(vertices*3),c=new Float32Array(vertices*3),uv=new Float32Array(vertices*2);
  const indices=[], color=new THREE.Color(), soil=new THREE.Color(0x968466);
  let index=0;
  const tones=[0x3e392b,0x41452f,0x545b39,0x60673c,0x636d43,0x636b40,
    0x646d42,0x58613c,0x54603d,0x64704a,0x778053,0x76804e].map(x=>new THREE.Color(x));
  for(const side of [-1,1]) {
    const {stations,edges,profiles}=grids[side<0?0:1];
    const nearest=new Float64Array(profiles[0].length);
    for(const [j,s] of stations.entries()) {
      if(sliced && !(j%16))yield 'bank rows';
      const style=styleAt(s,side), edge=edges[j], row=profiles[j];
      const open=mouths.some(m=>m.side===side && stations[j-1]<m.end && s>m.start);
      const exposure=clamp((.36-marshPatch(s,side,style))*4.5,0,1);
      // Each cast shadow affects only a short run of the sorted lateral
      // samples. Only the nearest normalized crown contributes to the minimum.
      nearest.fill(Infinity);
      const band=bands.get(Math.floor(-s/cellSize));
      if(band) for(const [cx,cz,invArea,extent] of band) {
        const depth=(cx-edge)*side, dz=-s-cz;
        if(depth<=-extent || Math.abs(dz)>=extent) continue;
        for(let k=0;k<row.length;k++) {
          const d=row[k][0];
          if(d>depth+extent) break;
          if(d<depth-extent) continue;
          const dist=((edge+side*d-cx)**2+dz**2)*invArea;
          if(dist<nearest[k]) nearest[k]=dist;
        }
      }
      for(let k=0;k<row.length;k++,index++) {
        const [d,y]=row[k];
        const x=edge+side*d, z=-s;
        const mottling=.5+.28*Math.sin(z*1.51+x*1.2)+.22*Math.sin(z*3.27-x*2.42);
        const dist=nearest[k],shade=dist<1.65?Math.min(1,.29+.58*clamp(dist,0,1.22)+.13*mottling):1;
        color.copy(tones[k]).lerp(soil,exposure*(k<2?.32:k<7?.89:.18));
        if(yards && d>=4){
          const tint=yardColor(yards,x,z);
          if(tint)color.lerp(tint,d<6?.45:.92);
          else if(d>16)color.lerp(bankTones.t,.76);
        }
        if (y>0 && slideAt && side<0) color.lerp(soil,.94*slideAt(x,z));
        color.multiplyScalar(shade*(.81+.29*mottling));
        p[3*index]=x; p[3*index+1]=y; p[3*index+2]=z;
        color.toArray(c,3*index);
        uv[2*index]=x*.43+y*.19;uv[2*index+1]=z*.43;
        if(yards && d>=6){
          uv[2*index]=x*.052+z*.015;
          uv[2*index+1]=z*.047-x*.008;
        }
        if(j && k && !open) {
          const prev=index-row.length;
          if(side===1) indices.push(prev-1,prev,index,prev-1,index,index-1);
          else indices.push(prev-1,index,prev,prev-1,index-1,index);
        }
      }
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(p,3));
  g.setAttribute('color',new THREE.BufferAttribute(c,3));
  g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  if(sliced)yield 'bank normals';
  g.setIndex(indices);g.computeVertexNormals();return g;
}

// Several hundred metres down the reach the entire scrub face is only a few
// pixels tall. Follow each surveyed side independently all the way to its end.
function distantWildBank(rows,s0,s1,mouths,styleAt,profileAt) {
  const p=[], c=[], indices=[], tint=new THREE.Color();
  for(const side of [-1,1]) {
    const stations=bankStations(s0,s1,2.6,mouths,side);
    for(const [j,s] of stations.entries()) {
      const style=styleAt(s,side), edge=shoreAt(rows,s,side);
      const patch=marshPatch(s,side,style), terrain=profileAt(s,side,style);
      const ridge=(2.8+1.45*style.wood)*(1+.26*Math.sin(s*.16+side)+.24*Math.sin(s*.34-side*1.26)+.09*Math.sin(s*1.26));
      const row=[[0,0,0x424b38],[1.7,0,0x495136],[3.4+patch*2,1.3-patch,0x333e2e],
        [8+patch*3,ridge,0x50583c],[14,ridge*.83,0x46543b]];
      const prevS=stations[j-1];
      const open=mouths.some(m=>m.side===side && prevS<m.end && s>m.start);
      for(let k=0;k<row.length;k++) {
        const [d,canopy,color]=row[k], i=p.length/3;
        p.push(edge+side*d,profileHeight(terrain,d)+canopy,-s);
        tint.setHex(color).multiplyScalar(.83+.18*patch+.08*Math.sin(.71*s+side));
        c.push(tint.r,tint.g,tint.b);
        if(!j || !k || open) continue;
        const a=i-row.length;
        if(side===1) indices.push(a-1,a,i,a-1,i,i-1);
        else indices.push(a-1,i,a,a-1,i-1,i);
      }
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
  g.setIndex(indices);g.computeVertexNormals();return g;
}

// Side canals are scenery outside the race. The open path is the neighbouring
// wet polygon with its shared mouth edge removed, in clockwise XZ order.
function junctionBank(path,seed,yards,extension=false) {
  const surveyed=!!yards;
  const model=new Model(), plants=[], r=random(seed), originX=path[0][0];
  const points=[];
  for(let i=1;i<path.length;i++) {
    const [a,b]=[path[i-1],path[i]], dx=b[0]-a[0], dz=b[1]-a[1];
    const step=extension?2.2:Math.abs(originX-a[0])>(surveyed?240:100)?16:(surveyed?1.8:4);
    const steps=Math.ceil(Math.hypot(dx,dz)/step);
    for(let j=0;j<steps;j++) points.push([a[0]+dx*j/steps,a[1]+dz*j/steps]);
  }
  points.push(path.at(-1));
  const soil=[0x4d4937,0x666340,0x798053,0x536742,0x4d633d,0x6b744d];
  const uv=[];
  // On a tight bend, the dry contours can fold back inside the
  // neighbouring fan. Keep the visible face and shared normals aligned.
  function bankTriangle(a,b,c){
    const p=model.p,dx=p[3*b]-p[3*a],dz=p[3*b+2]-p[3*a+2];
    const up=dz*(p[3*c]-p[3*a])-dx*(p[3*c+2]-p[3*a+2]);
    if(up<0)model.i.push(a,c,b);
    else model.i.push(a,b,c);
  }
  let previous,walked=0,nextPlant=1.7;
  for(let i=0;i<points.length;i++) {
    const [x,z]=points[i], a=points[Math.max(0,i-1)], b=points[Math.min(i+1,points.length-1)];
    const dx=b[0]-a[0], dz=b[1]-a[1], len=Math.hypot(dx,dz)||1, nx=-dz/len,nz=dx/len;
    const far=extension?0:THREE.MathUtils.smoothstep(Math.abs(x-originX),surveyed?230:58,surveyed?280:97);
    const patch=.52+.30*Math.sin(x*.29+z*.15)+.16*Math.cos(x*.73-z*.39);
    const section=[[0,-.36],[1.2,.48],[3.4,1.21],[6.4,1.68+patch*.50],
      [11.2,2.17+far*(1.4+4.3*patch)],[20,2.41+far*patch]];
    if(yards)section.push([30,2.43+.77*far*patch],[41,2.44+.52*far*patch]);
    section.push([64,2.48]);
    // A road cap faces the receiving reach, so a full bank row there
    // would lay ground right across the landing.
    const cap=yards?.roadAt?.(x,-z);
    const row=section.map(([d,y])=>{
      const depth=cap?Math.min(d,6):d;
      return [x+nx*depth,cap?Math.min(y,.67):y,z+nz*depth];
    });
    // Share the entire survey row, including normals and colour. This
    // replaces four independent vertices for every small patch of soil.
    if(yards)for(let k=0;k<row.length;k++){
      const [u,h,v]=row[k],j=model.p.length/3;
      const tint=k>=3 && yardColor(yards,u,v);
      const base=tint || (k>=5?bankTones.t:new THREE.Color(soil[k]).multiplyScalar(1.5));
      // On vacant land, break up the broad tan soil between the recorded
      // surface samples. The grass tint is baked into the existing vertices.
      const lot=extension && k>=3 && yards.at(u,v);
      if(lot && lot.state==='vacant' && tint){
        const grass=.5+.23*Math.cos(.63*u+.37*v)+.22*Math.sin(.44*v-.22*u);
        if(patchAt(lot,u,v)==='g')base.lerp(grassTone,.40+.52*grass);
        else if(patchAt(lot,u,v)==='t')base.lerp(grassTone,grass*.29);
      }
      const shade=(k<4 ? .65+.48*patch : .93+.10*Math.sin(.51*u+.4*v))*yards.shelter(u,v);
      model.p.push(u,h,v);
      model.c.push(base.r*shade,base.g*shade,base.b*shade);
      uv.push(u*.052+v*.015,v*.047-u*.008);
      if(i && k){
        const a=j-row.length;
        bankTriangle(a-1,j-1,j);
        bankTriangle(a-1,j,a);
      }
    }
    if(previous) {
      walked+=Math.hypot(x-points[i-1][0],z-points[i-1][1]);
      if(!yards)for(let k=1;k<row.length;k++)
        model.face([previous[k-1],row[k-1],row[k],previous[k]],soil[k-1],soil[Math.min(k,soil.length-1)]);
      if(!cap && far<1 && walked>=nextPlant) {
        const d=1.3+r()*1.65, w=.93+r()*.70;
        plants.push(['reed1',x+nx*d,.43,z+nz*d,w*1.3,w*.89,w,r()*TAU]);
        if(surveyed){
          for(let j=0;j<1+Math.floor(4*patch);j++){
            const offset=r()*2.5-1.25,depth=.85+r()*1.38,scale=.45+r()*.84;
            plants.push(['reed'+(j%3),x+nx*depth+nz*offset,.14+.18*depth,
              z+nz*depth-nx*offset,scale,scale*(.75+r()*.48),scale,r()*TAU]);
          }
        }
        const bush=surveyed?.54+r()*.86:1.1+r()*.76;
        if(!surveyed || patch>.35)plants.push([surveyed && r()<.5?'shrub1':'shrub0',x+nx*5,1.5,z+nz*5,bush*1.3,bush,bush,r()*TAU]);
        if(r()<.34) {
          const w=.82+r()*.48;
          plants.push(['oak',x+nx*10,2.2,z+nz*10,w,w*1.17,w,r()*TAU]);
        }
        nextPlant=walked+(surveyed?1.6+r()*3.5:4+r()*3.8);
      }
    }
    previous=row;
  }
  const geometry=model.geometry();
  if(yards)geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  return {geometry,plants};
}

function mappedBuildings(course,rows) {
  const survey=course.shoreSurvey;
  if(!survey?.buildings?.length) return [];
  const samples=survey.bankSamples||[];
  return survey.buildings.filter(b=>{
    if(b.kind!=='residential' || !b.footprint?.length) return false;
    // The county transects test up to 32 m inland. A second row of actual
    // buildings can be behind a vacant waterfront parcel; retain its setback.
    if(!samples.length || b.s<samples[0].s || b.s>samples.at(-1).s) return true;
    const mid=(shoreAt(rows,b.s,-1)+shoreAt(rows,b.s,1))*.5, side=b.x<mid?-1:1;
    const toe=shoreAt(rows,b.s,side);
    if(b.footprint.every(([x])=>(x-toe)*side>32)) return true;
    const sample=samples.reduce((nearest,p)=>Math.abs(p.s-b.s)<Math.abs(nearest.s-b.s)?p:nearest);
    return sample[side<0?'left':'right']==='residential';
  });
}

function builtBank(rows,s0,s1) {
  const m=new Model(),rand=random((s0*203)|0), runs=Math.ceil((s1-s0)/2.5);
  for(const side of [-1,1]) {
    const section=s=>{
      const x=shoreAt(rows,s,side),z=-s;
      return [[-.06,-.8],[-.06,.23],[.14,.23],[.14,.67],[.38,.67],[.38,1.03],
        [.22,1.03],[.22,seawallCapY],[.99,seawallCapY],[.99,1.32],[3.18,1.32],[3.18,1.38],[67,1.38]]
        .map(([dx,y])=>[x+side*dx,y,z]);
    };
    const built=[0x727e70,0xa29f89,0xb4b4a5,0xd1d1be,0xd8d7c6,0xb4bcb0,
      0xe8e6d4,0xf4edda,0xadaf99,0xd1c9b6,0xa6b77b,0x88a769];
    let last=section(s0);
    for(let i=1;i<=runs;i++) {
      const next=section(s0+(s1-s0)*i/runs);
      for(let k=0;k<last.length-1;k++) {
        const face=[last[k],last[k+1],next[k+1],next[k]];
        const c=new THREE.Color(built[k]).multiplyScalar(.98+.025*rand());
        m.face(side===1?face:face.reverse(),c);
      }
      last=next;
    }
  }
  return m.geometry();
}

// Low frequency gaps, tussocks at the toe and taller wood inland mimic the two
// different Eureka crossing photographs without turning the edges into hedges.
function wildShore(put,rows,side,s0,s1,r,porchS,footprint,mouths,styleAt,accents,plantClear,coverAt,raft,bankGround,canopy,slideAt) {
  const bank=(s,bankSide=side)=>shoreAt(rows,s,bankSide);
  const opening=s=>side===1 && Math.abs(s-porchS)<3.9;
  canopy?.plant(put,rows,side,s0,s1,bank,bankGround,plantClear,mouths);
  function plant(kind,s,d,w,h,zScale,angle) {
    if(canopy && !canopy.retain(kind,s,side,d)) return;
    const extent=footprint[kind]*Math.max(w,zScale);
    if((side===1 && Math.abs(s-porchS)<3.9+extent) || s-extent<rows[0].s || s+extent>rows.at(-1).s) return;
    if(mouths.some(m=>m.side===side && s+extent>m.start && s-extent<m.end)) return;
    const x=bank(s)+side*d;
    if(!plantClear(x,-s,extent) || slideAt?.(x,-s,false,extent)>0) return;
    const band=d<6?'toe':'inland';
    if(coverAt && !retainCoverPlant(coverAt(s,side),band,kind,s,d,side)) return;
    const ground=bankGround(s,x);
    // The broad shrub's lowest lobe is above its model origin. Nest it into
    // the downhill face so steep toes still meet foliage below that lobe.
    const y=kind.startsWith('shrub')?Math.min(ground-.16*h,
      bankGround(s,bank(s)+side*Math.max(0,d-.42*extent))+.08-.13*h):
      kind==='roots'?Math.min(.14,ground)-.035:ground-(kind==='straw'?.012:.06);
    put(kind,x,y,-s,w,h,zScale,angle);
  }
  function floating(s,inset,w,length,angle,tint) {
    const co=Math.abs(Math.cos(angle)),si=Math.abs(Math.sin(angle));
    // A leaf in the wake can drift at most 5.5 cm along either world axis.
    const dx=raft.halfX*w*co+raft.halfZ*length*si+.055;
    const ds=raft.halfZ*length*co+raft.halfX*w*si+.055;
    if(s-ds<rows[0].s || s+ds>rows.at(-1).s ||
        (side===1 && Math.abs(s-porchS)<3.9+ds) ||
        mouths.some(m=>m.side===side && s+ds>m.start && s-ds<m.end)) return;
    // Fit the entire rotated raft between the GIS edge and a clear racing lane.
    // Include both tips in the test where the bank runs obliquely toward a lip.
    const photo=coverAt?.(s,side)?.weight??0, halfLane=9.22+2.6*photo;
    let shore=Infinity, lane=-Infinity;
    for(const p of [s-ds,s,s+ds]) {
      const edge=bank(p)*side, opposite=shoreAt(rows,p,-side)*side;
      shore=Math.min(shore,edge-.10-dx);
      lane=Math.max(lane,(edge+opposite)*.5+halfLane+dx);
    }
    if(lane>shore) return;
    const x=side*clamp(bank(s)*side-inset,lane,shore);
    if(slideAt?.(x,-s,true,Math.hypot(dx,ds))>0) return;
    if(plantClear(x,-s,Math.max(dx,ds))) put('pads',x,0,-s,w,1,length,angle,tint);
  }
  for(let s=s0+.9+r()*2;s<s1;s+=1.9+r()*3.2) {
    const wetness=marshPatch(s,side,styleAt(s,side)),a=.68+r()*.60;
    if(wetness>.31 && !opening(s)) {
      const count=2+Math.floor(wetness*2.7);
      for(let k=0;k<count;k++) {
        const p=clamp(s+(r()-.5)*4.7,s0,s1), tall=k===0 && wetness>.67 && r()>.56;
        plant(tall?'reed2':k%3?'reed0':'reed1',p,r()*2.0-.74,
          a*(1.16+r()*.48),a*(tall?1.10:.30+r()*.35)*styleAt(p,side).reed,a*1.30,r()*TAU);
      }
      if(r()>.36) plant('reed0',s,1.5+r()*1.3,a*1.5,a*.61,a,r()*TAU);
    }
    if(r()>.49 && wetness>.39) {
      for(let k=0;k<1+Math.floor(r()*2.8);k++) {
        const p=clamp(s+(r()-.5)*3.1,s0,s1);
        const drift=r(), angle=r()*TAU, photo=coverAt?.(p,side)?.weight??0;
        if(drift>.44+.28*photo) {
          const size=a*(.70-.19*photo);
          floating(p,.55+drift*(1.65-.78*photo),size,size*.93,angle,0xd9dfca);
        }
      }
    }
    if(wetness<.48 && r()>.46) {
      const d=.68+r()*.77;
      plant('roots',s,.38,d,d,d,side===1?0:Math.PI);
    }
  }
  // Broken colonies follow the sheltered toe. One outlying crown can reach
  // the shoulder of the racing line, with open water between its neighbours.
  // Station cells overlap chunk seams; each chunk emits only centres it owns.
  const step=16;
  for(let cell=Math.floor(s0/step)-1;cell<=Math.floor(s1/step)+1;cell++) {
    const seed=Math.imul(cell+29,0x9e3779b1)+side*7051;
    const pick=random(Math.imul(seed^(seed>>>16),0x85ebca6b));
    const center=(cell+.22+.56*pick())*step;
    if(center<rows[0].s || center>rows.at(-1).s) continue;
    const wet=marshPatch(center,side,styleAt(center,side));
    const shelter=.5+.29*Math.sin(center*.081+side*1.9)+.18*Math.sin(center*.037-side);
    const cover=coverAt?.(center,side),photo=cover?.weight??0;
    if(pick()>(.38+.38*wet+.35*shelter)*(1-photo)) continue;
    const size=.90+.22*pick(), depth=2.55+2.70*pick(), sweep=(pick()-.5)*.54;
    const stands=3+Math.floor(3*pick()+1.6*wet);
    const density=clamp(.38+.38*wet+.24*shelter+.25*(cover?.toe?.rough??0)-.30*(cover?.toe?.smooth??0),0,1);
    const bedPick=random(seed^0x73b57349);
    const planted=bedPick()<density;
    const tip=1+Math.floor(bedPick()*(stands-2));
    for(let j=0;j<stands;j++) {
      const along=(j-(stands-1)*.5)*(2.20+.52*pick()),p=center+along;
      const inset=depth+Math.sin(j*1.17)*.82+along*sweep;
      const w=size*(.83+.34*pick()),length=size*(.97+.43*pick());
      const angle=sweep+(pick()-.5)*1.18+(j%2)*Math.PI;
      const tint=j%3===0?0xf1ead4:0xe2e9de;
      if(planted && (j===tip || bedPick()<.70) && p>=s0 && p<s1) floating(p,inset,w,length,angle,tint);
      if(j>0 && j<stands-1) {
        const outer=p+.84+pick()*1.38;
        if(planted && j===tip && outer>=s0 && outer<s1)
          floating(outer,inset+2.8,w*.82,length*.80,angle+.67,0xe9e8cf);
      }
    }
    // Cattails rise out of the rear of a mat; a few palmetto fans stand above
    // their dry straw skirt. Roots and open mud still show between colonies.
    for(let j=0;j<3;j++) {
      const p=center-4.1+j*3.7+pick()*1.8;
      const h=.85+pick()*.56,d=-.32-.62*pick(),a=pick()*TAU;
      if(p>=s0 && p<s1) {
        plant(j===1?'reed0':'reed2',p,d,1.12,h,1.30,a);
        if(j!==1) plant('banana',p,1.22+.37*j,1.09,h,1.18,a+.45);
      }
    }
  }
  for(let s=s0+r()*3;s<s1;s+=2.6+r()*3.8) {
    const patch=marshPatch(s,side,styleAt(s,side));
    const low=patch>.62, bare=patch<.26, size=(.87+r()*1.02)*styleAt(s,side).brush;
    const d=low || bare?3.8+r()*3.3:1.22+r()*1.85;
    plant(low || r()>.54?'shrub0':'shrub1',s,d,
      size*(1.03+r()*.44),size*(low?.52:.72+r()*.42),size,r()*TAU);
  }
  for(let s=s0+r()*8;s<s1;s+=8.2+r()*10.2) {
    const size=1.65+r()*1.48, patch=marshPatch(s,side,styleAt(s,side));
    plant('shrub'+(r()>.5?1:0),s,7+r()*5,size*1.26,size*(.88+r()*.36)*styleAt(s,side).brush,size,r()*TAU);
    if(r()<(patch>.62?.70:.31)*styleAt(s,side).palm) {
      const scale=.71+r()*.42+styleAt(s,side).palm*.14;
      plant('palm'+(r()>.35?1:0),s,5.7+r()*5.2,scale,scale*(1.12+r()*.25),scale,r()*TAU);
    }
  }
  for(let s=s0+1+r()*3;s<s1;s+=4.8+r()*6.2) {
    const a=.64+r()*.73, patch=marshPatch(s,side,styleAt(s,side));
    if(patch<.26 || patch>.70) continue;
    plant('banana',s,1.40+r()*2.5,a,a*(.70+r()*.39),a,r()*TAU);
  }
  for(let s=s0+3+r()*8;s<s1;s+=(13.8+r()*15)/styleAt(s,side).wood) {
    const a=.61+r()*.71;
    if(opening(s+1.8)) continue;
    plant('oak',s,4.8+r()*7,a,a*(.70+r()*.31+styleAt(s,side).wood*.22),a,r()*TAU);
  }
  // The drier stretches still carry scrubby wiregrass on their upper lip.
  for(let s=s0+r()*2;s<s1;s+=1.65+r()*2.4) {
    const patch=marshPatch(s,side,styleAt(s,side)), size=.47+r()*.63;
    if(patch>.19 && patch<.72) plant('reed1',s,.7+r()*2.10,size*1.46,size*.57,size,r()*TAU);
  }
  if(coverAt) plantCover(s0,s1,side,styleAt,coverAt,plant);
  // Authored silhouettes are shared models, batched with their species.
  for(const accent of accents) {
    const s=accent.s;
    if(accent.side!==side || s+6.2<s0 || s-6.2>=s1) continue;
    if(accent.form==='sabal-pair') {
      if(s>=s0 && s<s1) plant('palm1',s,6.8,1.18,1.63,1.18,.68);
      if(s+3.2>=s0 && s+3.2<s1) plant('palm1',s+3.2,9.7,.92,1.18,.92,3.5);
    } else if(accent.form==='oak-fork' && s>=s0 && s<s1) {
      plant('oak',s,5.7,1.64,1.52,1.47,side<0?.18:3.32);
    } else if(accent.form==='reed-fan') {
      for(let j=-5;j<=5;j++) {
        const crown=1-Math.abs(j)/6, at=s+j*1.24;
        if(at>=s0 && at<s1) plant('reed2',at,.58+.42*Math.cos(j),1.08,1.0+.66*crown,1.31,.31*j);
      }
    }
  }
}

function saltShore(put,rows,side,s0,s1,r,night,signS) {
  const bank=s=>shoreAt(rows,s,side);
  // Sample the frontage on a lot grid independent of the streaming chunk boundaries.
  const spacing=17.2, offset=side===1?4:10;
  for(let j=Math.ceil((s0-offset)/spacing);j*spacing+offset<s1;j++) {
    const s=j*spacing+offset;
    const variant=((j*5+(side===1?2:0)+Math.floor(j/5))%6+6)%6;
    house(put,bank(s)+side*(10.1+r()*2.6),s,side,variant,r,night);
    if(j%3!==1) dock(put,bank(s),s+3.2,side,2.2+r()*2.5,night);
    const ps=s-4.8-r()*2, scale=.83+r()*.43;
    if(side<0 || Math.abs(ps-signS)>6) {
      put('palm'+(j%4===2?1:0),bank(ps)+side*(2.35+r()*.96),1.32,-ps,scale,scale,scale,r()*TAU);
    }
    if(j%3!==0) {
      const q=.66+r()*.35;
      put('palm0',bank(s)+side*(15+r()*4),1.38,-s+4,q,q*1.25,q,r()*TAU);
    }
    for(let k=0;k<3;k++) {
      const p=s-4+r()*8,size=.44+r()*.37;
      put('shrub'+k%2,bank(p)+side*(2.1+r()*2),1.32,-p,size,size*.85,size,r()*TAU);
    }
    for(let k=0;k<4;k++) {
      const p=s-6+r()*12, a=.50+r()*.61;
      put(k===0?'flowers':'banana',bank(p)+side*(1.86+r()*2.0),1.32,-p,a,a,a,r()*TAU);
    }
    if((j+side)%3===0) {
      const p=s+5.4,a=.87+r()*.58;
      put('oak',bank(p)+side*(4.4+r()*1.7),1.38,-p,a,a*1.04,a,r()*TAU);
    }
    const q=2.72+r()*1.46;
    put('shrub1',bank(s)+side*(21+r()*5),1.38,-s,q,q*1.15,q,r()*TAU);
    if(night) {
      const x=bank(s)+side*.72;
      put('block',x,1.61,-s,.16,.75,.16,0,0x343e42);
      const bulb=j%2?0xff9bce:0x90fff2;
      put('lamp',x,2.05,-s,.21,.23,.21,0,bulb);
      put('halo',x,2.05,-s,1.76,1.76,1,-side*.5,bulb);
      put('spill',x,1.34,-s,3.5,1,4.3,0,bulb);
    }
  }
  for(let s=Math.ceil(s0/3.7)*3.7;s<s1;s+=3.7) {
    put('block',bank(s)+side*.135,.44,-s,.030,.45,.030,0,0x999e90);
  }
}

function watersidePavilion(put,rows,s,night,side) {
  const shore=shoreAt(rows,s,side),x=shore+side*.25,z=-s;
  const cyan=side<0?0x20fff0:0xff38ba,pink=side<0?0xffc571:0xfa76ff;
  const box=(dx,y,dz,w,h,d,c,lamp=false)=>put(typeof lamp==='string'?lamp:lamp?'lamp':'block',x+dx*side,y,z+dz,w,h,d,0,c);
  box(0,1.08,0,7.4,.39,10.44,0x8f694c);
  for(let k=0;k<21;k++) box(0,1.32,(k-10)*.49,7.48,.115,.465,timber[k%4]);
  for(const dx of [-3.48,2.92]) for(const dz of [-4.76,0,4.76]) {
    box(dx,2.43,dz,.24,4.38,.24,0xe2d8ba);
    box(dx,3.88,dz,.34,.16,.34,0xa87e54);
    if(night) {
      box(dx-.13,2.82,dz,.084,2.78,.093,cyan,true);
      put('halo',x+dx*side,4.17,z+dz,3.7,3.16,1,-.57*side,cyan);
    }
  }
  for(let k=0;k<6;k++) box(-.21,4.39+k*.26,0,7.3-k*1.05,.27,10.54-k*.50,0x659d9c);
  for(const k of [-1,1]) {
    box(-.23,4.31,k*5.12,7.4,.12,.11,night?pink:ivory,night);
    box(-3.61,3.08,k*2.46,.035,2.24,4.69,night?cyan:0x8ea8a7,'screen');
    box(-3.63,2.18,k*2.50,.13,.095,5.02,night?cyan:ivory,night);
    box(-3.66,1.49,k*2.50,.15,.15,5.05,night?pink:ivory,night);
    box(2.35,2.78,k*2.65,.22,2.54,3.45,night?0xffba72:0x70aca9,night);
    for(let b=0;b<3;b++) box(2.18,2.75,k*(1.3+b*1.20),.09,2.65,.12,0x53676c);
    if(night) put('spill',x-3.1*side,1.398,z+k*2.48,6.62,1,5.36,0,cyan);
    box(-3.58,4.30,k*2.57,.13,.15,5.25,night?cyan:ivory,night);
    for(let j=0;j<3;j++) {
      box(-2.34,1.84,k*(1.15+j*.8),.61,.18,.62,0xf9d795);
      box(-2.02,2.06,k*(1.15+j*.8),.13,.60,.62,0xf1c585);
    }
  }
  if(night) for(let k=0;k<=12;k++) {
    const dz=(k-6)*.77, y=4.06-.53*Math.sin(k*Math.PI/12);
    box(-3.73,y,dz,.10,.135,.10,0xffd898,true);
    put('halo',x-3.73*side,y,z+dz,1.09,1.09,1,-.48*side,0xffc478);
  }
}

function crossingBridge(put,rows,s) {
  const left=shoreAt(rows,s,-1),right=shoreAt(rows,s,1),span=right-left+6,mid=(right+left)*.5;
  put('block',mid,4.00,-s,span,.52,4.3,0,0xadaca0);
  for(const k of [-1,1]) {
    const z=-s+k*2.10;
    put('block',mid,3.72,z,span,.49,.33,0,0xb9bbad);
    put('block',mid,4.62,z,span,.16,.19,0,0xddd7bf);
    for(let dx=-span/2;dx<span/2;dx+=2.8) put('block',mid+dx,4.38,z,.145,.58,.18,0,0xb3b6a8);
  }
  for(const f of [.19,.81]) {
    const x=left+(right-left)*f;
    put('block',x,1.24,-s,.98,4.86,3.7,0,0xb4b5aa);
    put('block',x,3.28,-s,2.62,.54,4.14,0,0xd2cdb7);
  }
}

function mooredBoat(put,x,s) {
  const z=-s;
  // A shallow stepped hull, rub rail, windshield, bimini, outboard and a stern bench.
  for(let j=0;j<8;j++) {
    const t=j/7,w=1.78*(.24+.76*Math.sin(Math.min(1,t*1.45)*Math.PI*.48));
    put('block',x,.28,z+j*.64-2.26,w,.56,.67,0,0xece9db);
    put('block',x,.59,z+j*.64-2.26,w+.075,.082,.67,0,0x2d7275);
    put('block',x,.67,z+j*.64-2.26,w*.89,.12,.66,0,0xd5ccaf);
  }
  put('block',x,1.02,z-.41,1.47,.54,.12,0,0x6b9698);
  for(const k of [-1,1]) {
    put('block',x+k*.68,1.38,z+.36,.063,1.44,.07,0,0xaabbb8);
    put('block',x+k*.68,1.38,z+1.72,.063,1.44,.07,0,0xaabbb8);
  }
  put('block',x,2.10,z+1.05,1.67,.13,1.93,0,0x268c98);
  put('block',x,.91,z+1.83,1.32,.41,.36,0,0xb9d5ce);
  put('block',x, .53,z+2.90,.57,.85,.51,0,0x3a4b50);
}

// Bake a small, hard-edged silhouette atlas for each pair of promenades. The
// receiver follows their stepped profiles, and the caster's projected offset uses
// the same directional light as the architecture. No per-frame shadow-map pass.
function promenadeShade(rows,s0,s1,sets,sunDir) {
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=256;
  const ctx=canvas.getContext('2d'), span=25, v=new THREE.Vector3();
  ctx.fillStyle='#354450';
  function pixel(x,y,z,side) {
    const travel=Math.max(0,y-1.34)/Math.max(sunDir.y,.26);
    const xx=x-travel*sunDir.x,ss=-z+travel*sunDir.z;
    return [(side<0?0:128)+(xx-shoreAt(rows,ss,side))*side*128/span,(ss-s0)*256/(s1-s0)];
  }
  function face(points) {
    ctx.beginPath();ctx.moveTo(...points[0]);
    for(let j=1;j<points.length;j++) ctx.lineTo(...points[j]);
    ctx.closePath();ctx.fill();
  }
  for(const side of [-1,1]) {
    ctx.save();ctx.beginPath();ctx.rect(side<0?0:128,0,128,256);ctx.clip();
    for(const key of ['block','oak','palm0','palm1']) for(const [m] of sets.get(key)||[]) {
      const e=m.elements,station=-e[14],bank=shoreAt(rows,station,side);
      if((e[12]-bank)*side < -4 || (e[12]-bank)*side>span+7) continue;
      const pt=(x,y,z)=>{v.set(x,y,z).applyMatrix4(m);return pixel(v.x,v.y,v.z,side);};
      if(key==='block') {
        if(e[13]<3.0 || Math.hypot(e[0],e[2])<.7 || Math.abs(e[10])<1.0) continue;
        const top=[pt(-.5,.5,-.5),pt(-.5,.5,.5),pt(.5,.5,.5),pt(.5,.5,-.5)];
        face(top);
        for(let j=0;j<4;j++) {
          const k=(j+1)%4,xx=[-.5,-.5,.5,.5],zz=[-.5,.5,.5,-.5];
          face([top[j],top[k],pt(xx[k],-.5,zz[k]),pt(xx[j],-.5,zz[j])]);
        }
      } else if(key==='oak') {
        for(let j=0;j<8;j++) {
          const a=j*2.4, pos=pt(2.75*Math.cos(a),5.35,2.75*Math.sin(a));
          ctx.beginPath();ctx.ellipse(pos[0],pos[1],13,10.2,.4*j,0,TAU);ctx.fill();
        }
      } else {
        const h=key==='palm1'?5.5:8.4,len=key==='palm1'?2.56:3.82;
        face([pt(-.23,0,0),pt(.23,0,0),pt(1.23,h,0),pt(.73,h,0)]);
        for(let j=0;j<16;j++) {
          const a=j*2.40,dx=Math.cos(a),dz=Math.sin(a);
          const p=(t,w,lift)=>pt(1+dx*t*len-w*dz,h+lift,dz*t*len+w*dx);
          face([p(0,0,0),p(.42,.39,.67),p(1,0,-.63),p(.52,-.36,.52)]);
        }
      }
    }
    ctx.restore();
  }
  const g=new THREE.BufferGeometry(),positions=[],uv=[],index=[];
  const steps=Math.ceil((s1-s0)/4),profile=[[.22,1.208],[.99,1.208],[.99,1.328],[3.18,1.328],[3.18,1.390],[span,1.390]];
  for(const side of [-1,1]) {
    const base=positions.length/3;
    for(let j=0;j<=steps;j++) {
      const s=s0+(s1-s0)*j/steps,x=shoreAt(rows,s,side);
      for(const [out,y] of profile) {
        positions.push(x+out*side,y,-s);uv.push((side<0?0:.5)+out/span*.5,1-j/steps);
      }
    }
    for(let j=0;j<steps;j++) for(let k=0;k<profile.length-1;k++) {
      const a=base+j*profile.length+k,b=a+profile.length;
      index.push(a,b,b+1,a,b+1,a+1);
    }
  }
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(index);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  return new THREE.Mesh(g,new THREE.MeshBasicMaterial({map,transparent:true,opacity:.44,
    depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
}

function contactTexture() {
  const n=32,pixels=new Uint8Array(n*n*4);
  for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
    const d=((i+.5)/n*2-1)**2+((j+.5)/n*2-1)**2, k=4*(n*j+i);
    pixels[k]=pixels[k+1]=pixels[k+2]=255; pixels[k+3]=Math.round(148*clamp(1-d,0,1)**1.45);
  }
  const t=new THREE.DataTexture(pixels,n,n);t.magFilter=t.minFilter=THREE.LinearFilter;t.needsUpdate=true;return t;
}

export function createWorld(scene,course,{state='day',billboard='empty',racing=false,decodePanoramasFromBlob=false}={}) {
  const fresh=/fresh|eureka|^fw/i.test(course.waterType||course.basin||course.name||'');
  const night=state==='night', dawn=state==='dawn', dusk=state==='sunset', twilight=dawn||dusk;
  const light=dawn?lightStates.dawn:night?lightStates.night:dusk?lightStates.sunset:lightStates.day;
  const root=new THREE.Group();root.name=course.canalName || (fresh?'Eureka Canal':'Gator Slough');
  const oldFog=scene.fog, oldBackground=scene.background;
  const clearReach=fresh && !night && !twilight;
  const fog=new THREE.FogExp2(clearReach?0x768680:light.fog,clearReach?.00096:night?.0052:.00365);
  const backdrop=new THREE.Color(light.horizon);
  scene.fog=fog; scene.background=backdrop; scene.add(root);
  const hemi=new THREE.HemisphereLight(light.sky,light.ground,light.fill);
  const sun=new THREE.DirectionalLight(light.sun,light.key);
  const sunDir=dawn?morningSun(course):new THREE.Vector3(...light.direction).normalize();
  sun.position.copy(sunDir).multiplyScalar(80);
  root.add(hemi,sun);
  const textures=new Set(), materials=new Set(), geometries=new Set();
  const field=weatherField(),cumulus=skyPanorama('../data/gulf-clouds.png',decodePanoramasFromBlob); textures.add(field); textures.add(cumulus);
  const u=value=>({value}), color=hex=>u(new THREE.Color(hex));
  const highField=skyPanorama('../data/gulf-upper.png',decodePanoramasFromBlob);
  textures.add(highField);
  const common={field:u(field),time:u(0),weather:u(0),night:u(Number(night)),sunDir:u(sunDir),
    sunColor:color(light.sun),horizon:color(light.horizon),fresh:u(Number(fresh))};
  // The sky vertex shader places every sample at far depth. Draw it after
  // opaque water and banks so hidden pixels skip the cloud shader in both eyes.
  const skyMat=new THREE.ShaderMaterial({side:THREE.BackSide,depthFunc:THREE.LessEqualDepth,depthWrite:false,
    defines:dawn?{CAPE_DAWN:1}:{},
    uniforms:{...common,cumulus:u(cumulus),highField:u(highField),dusk:u(Number(dusk)),topColor:color(light.top),cloudShade:color(light.shade),cloudColor:color(light.cloud)},
    vertexShader:skyVertex,fragmentShader:skyFragment});
  const sky=new THREE.Mesh(new THREE.BoxGeometry(2,2,2),skyMat);
  sky.name='Gulf sky';sky.renderOrder=10000;sky.frustumCulled=false;root.add(sky);
  const rows=course.sections;
  // A null intersection denotes dry land. Keep the two wet ranges independent,
  // including when a consumer supplies just stations and no surveyed exterior.
  const reaches=[];
  let reach=null;
  for(const row of rows) {
    if(!Number.isFinite(row.left) || !Number.isFinite(row.right)) { reach=null; continue; }
    if(!reach) { reach={start:row.s,end:row.s,rows:[]}; reaches.push(reach); }
    reach.end=row.s;
    // At an oblique end cap the final scanline is just one corner. Carry the last
    // full-width bank pair out to that station for the flanking dry terrain.
    if(row.right-row.left>1) reach.rows.push(row);
  }
  const start=rows[0].s,end=rows[rows.length-1].s;
  const outlines=course.polygons?.length?course.polygons:course.polygon?.length?[course.polygon]:
    reaches.map(({rows:r})=>[...r.map(p=>[p.left,-p.s]),...r.slice().reverse().map(p=>[p.right,-p.s])]);
  const landings=course.demoLots?null:eurekaLandings(course);
  const porchS=landings?.eastS??clamp((course.crossingS??start)+185,start,end);
  const porchRows=(reaches.find(r=>porchS>=r.start && porchS<=r.end)||reaches[0]).rows;
  const porchX=landings?.eastX??(shoreAt(porchRows,porchS,1)+.35);
  const capillaries=fresh?new THREE.TextureLoader().load(new URL('../data/ripple-slopes.png?v=3',import.meta.url).href):null;
  if(capillaries) {
    capillaries.wrapS=capillaries.wrapT=THREE.RepeatWrapping;
    capillaries.anisotropy=8;
    textures.add(capillaries);
  }
  const sampleCount=course.demoLots?0:512,profilePixels=new Uint8Array(sampleCount*4);
  const wetRows=rows.filter(row=>Number.isFinite(row.left)&&Number.isFinite(row.right));
  const minX=Math.min(...wetRows.map(row=>row.left)),spanX=Math.max(...wetRows.map(row=>row.right))-minX;
  for(let i=0;i<sampleCount;i++){
    const station=course.length*i/(sampleCount-1);
    profilePixels[4*i]=Math.round(255*(shoreAt(wetRows,station,-1)-minX)/spanX);
    profilePixels[4*i+1]=Math.round(255*(shoreAt(wetRows,station,1)-minX)/spanX);
    profilePixels[4*i+3]=255;
  }
  const shoreProfile=sampleCount?new THREE.DataTexture(profilePixels,sampleCount,1):null;
  if(shoreProfile){
    shoreProfile.minFilter=shoreProfile.magFilter=THREE.LinearFilter;
    shoreProfile.needsUpdate=true;textures.add(shoreProfile);
  }
  const eureka=fresh && (course.source?.objectId===2113 || course.name==='Eureka Canal');
  const raceWake=racing||eureka?createWakeSurface({interleave:!!course.demoLots}):null;
  if(raceWake) {scene.userData.raceWakeSurface=raceWake;textures.add(raceWake.texture);}
  const waterMat=new THREE.ShaderMaterial({vertexShader:waterVertex,fragmentShader:waterFragment,
    defines:{...(dawn&&{CAPE_DAWN:1}),...(fresh&&{FRESH_WATER:1}),...(fresh&&twilight&&{FRESH_TWILIGHT:1}),
      // The demo has no marina fittings. Its four berth colours are zero.
      ...(course.demoLots && {DEMO_FOAM:1}),
      ...(course.demoLots && fresh && night && sunDir.y<=.42 && {DEMO_NIGHT:1}),
      ...(eureka&&{EUREKA_SWELL:1}),...(raceWake&&{RACE_WAKE:1})},
    uniforms:{...common,...raceWake?.uniforms,shoreProfile:u(shoreProfile),shoreScale:u(new THREE.Vector3(minX,spanX,course.length)),capillaries:u(capillaries),mirrorMatrix:u(new THREE.Matrix4()),mirrorReady:u(0),mirrorMap:u(null),
      ...(fresh && {mirrorDepth:u(null),depthReady:u(0),mirrorInvW:u(new THREE.Vector4())}),
      body:color(night?0x153657:fresh?0x292e20:dawn?0x397782:dusk?0x41747a:0x07899e),
      swellTime:{get value(){return scene.userData.raceWaveTime ?? common.time.value;}},
      fresh:u(Number(fresh)),fogColor:color(light.fog),
      freshLamp:u(new THREE.Vector3(porchX-1.46,2.94,-porchS-2.12)),
      berth:u([[55,-1],[84,1],[100,-1],[120,1]].map(([s,side])=>new THREE.Vector3(shoreAt(reaches[0].rows,s,side)-side*3.3,3.7,-s))),
      berthColor:u([0x07ffef,0xff179f,0xffba42,0xa250ff].map(c=>new THREE.Color(c)))}});
  const shelter=course.demoLots?bankShelter(sunDir,course.landmarks):null;
  const water=new THREE.Mesh(waterSurface(outlines,!!raceWake,false,shelter),waterMat);
  if(course.demoLots)trimWaterDraw(water);
  if(landings) {
    const lights=landings.parts.filter(p=>p.kind==='housing');
    // These are the actual low housings on the two timber landings.
    for(const [i,p] of lights.slice(0,4).entries()) {
      waterMat.uniforms.berth.value[i].set(p.x,p.y,-p.s);
      waterMat.uniforms.berthColor.value[i].setHex(p.color);
    }
  } else if(fresh) waterMat.uniforms.berthColor.value.forEach(c=>c.setScalar(0));
  water.name='GIS water surface';water.renderOrder=1;root.add(water);
  const mirror=fresh?createFreshReflection(scene,waterMat.uniforms):attachMirror(water,scene,waterMat.uniforms);
  if(fresh && racing) scene.userData.reflectRaceObject=mirror.include;
  const landMat=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  const shore=fresh?shoreMaterials(sunDir,night):null;
  if(shore) for(const mat of [shore.foliage,shore.bank]) {
    materials.add(mat); textures.add(mat.map);
  }
  const masonry=new THREE.MeshLambertMaterial(), luminous=new THREE.MeshBasicMaterial();
  const shadowMap=contactTexture();textures.add(shadowMap);
  const haloMat=new THREE.MeshBasicMaterial({map:shadowMap,transparent:true,blending:THREE.AdditiveBlending,
    depthWrite:false,opacity:.93,side:THREE.DoubleSide});
  const screenMat=new THREE.MeshBasicMaterial({transparent:true,opacity:night?.21:.13,depthWrite:false});
  const shadowMat=new THREE.MeshBasicMaterial({map:shadowMap,color:0x263e30,transparent:true,opacity:.58,depthWrite:false});
  const saltPlants=far=>({palm0:palmModel(0,far),palm1:palmModel(1,far),shrub0:thicketModel(0,far),
    shrub1:thicketModel(1,far),oak:oakModel(far)});
  const plants=fresh?createShorePlants(random):{models:{...saltPlants(false),
    banana:rosetteModel(false),flowers:rosetteModel(true)},reduced:saltPlants(true)};
  const models={...plants.models,block:new THREE.BoxGeometry(),lamp:null,contact:new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2)};
  const coverAt=eureka?eurekaCover(course):null;
  const canopy=coverAt?crossingCanopy(course,shore.foliage.map):null;
  const slideAt=eureka?gatorSlideAt(course):null;
  if(coverAt) {
    models.straw=tangledStraw();
    plants.footprint.straw=models.straw.boundingSphere.radius+models.straw.boundingSphere.center.length();
  }
  models.lamp=models.screen=models.block;
  models.halo=new THREE.PlaneGeometry(1,1); models.spill=models.contact;
  const reduced=plants.reduced;
  if(canopy) {
    Object.assign(models,canopy.models);
    Object.assign(reduced,canopy.reduced);
  }
  const raft=fresh?lilyRaft(random(382)):null;
  const padMat=fresh?lilyMaterial(eureka?waterMat.uniforms.swellTime:null,raceWake?.uniforms):null;
  if(raft) {
    models.pads=raft.full;reduced.pads=raft.reduced;
    materials.add(padMat);
  }
  for(const geo of [...Object.values(models),...Object.values(reduced)]) geometries.add(geo);
  for(const mat of [landMat,masonry,luminous,shadowMat,screenMat,haloMat]) materials.add(mat);
  const chunks=[], temp=new THREE.Object3D(), shade=new THREE.Color();
  const initialRows=reaches[0].rows;
  const signS=clamp(Math.max(55,20+(shoreAt(initialRows,55,1)+17)/.94),start,end);
  const signX=shoreAt(initialRows,signS,1)-2.8;
  const signAngle=Math.atan2(-signX,signS-20);

  // Build and batch 64 m of scenery at a time. Only a few chunks around the camera
  // submit geometry, and distant crowns switch to simpler silhouettes.
  const mouths=[];
  const styleAt=shorePlan(course), accents=course.scenery?.accents||[];
  const measured=eureka?eurekaGrade(course):null;
  const profileAt=measured?(s,side,style)=>{
    const row=measured(s,side,wildProfile(s,side,style));
    // Keep the measured toe. At street depth grade to the same 2.4 m
    // datum as the arm banks, so driveways don't dive into roof returns.
    if(course.demoLots)for(const p of row){
      if(p[0]>=26)p[1]=2.4;
    }
    return row;
  }:wildProfile;
  // The crossing's secondary ground and tree batches overlap the main banks.
  function groundAt(x,z) {
    const s=-z, reach=reaches.find(r=>r.start<=s && s<=r.end);
    if(!reach) return null;
    const left=shoreAt(reach.rows,s,-1), right=shoreAt(reach.rows,s,1);
    const side=x<(left+right)*.5?-1:1, depth=side<0?left-x:x-right;
    if(depth<0 || depth>112 || mouths.some(m=>m.side===side && m.start<s && s<m.end)) return null;
    const built=chunks.find(c=>c.grids && c.s0<=s && s<=c.s1);
    if(built) return built.grids[side<0?0:1].ground(s,x);
    return profileHeight(profileAt(s,side,styleAt(s,side)),depth);
  }
  if(eureka) scene.userData.bankGroundAt=groundAt;
  if(fresh) for(const mark of course.landmarks||[]) {
    if(mark.kind!=='canal junction' || !mark.mouth?.length) continue;
    const reach=reaches.find(part=>mark.s>=part.start && mark.s<=part.end);
    if(!reach) continue;
    const mid=(shoreAt(reach.rows,mark.s,-1)+shoreAt(reach.rows,mark.s,1))*.5;
    const stations=mark.mouth.map(([,z])=>-z);
    mouths.push({side:mark.x<mid?-1:1,start:Math.min(...stations),end:Math.max(...stations)});
  }
  const contextPlants=[],yards=course.demoLots && frontageIndex(course.demoLots.lots);
  if(yards)yards.shelter=shelter.shade;
  const extension=course.demoAtlas;
  const tiles=new Map();
  function tileAt(x,s){
    const size=96,west=Math.floor(x/size)*size,s0=Math.floor(s/size)*size;
    const key=west+','+s0;
    if(!tiles.has(key))tiles.set(key,{west,east:west+size,s0,s1:s0+size,wet:initialRows,
      houses:[],lots:[],plants:[],foliage:[],group:null});
    return tiles.get(key);
  }
  if(extension){
    const ground=new THREE.Mesh(inlandGround(extension),shore.bank);
    ground.name='Eureka inland ground';
    // Draw last among opaque surfaces so the depth test discards the
    // fragments behind the measured profiles. The entire mesh is below
    // the reflection plane.
    ground.renderOrder=2;
    root.add(ground);
    const roads=extension.connectors.filter(d=>d.id!=='eureka-street').map(d=>{
      const [x,s]=d.from,[u,v]=d.to;
      return {x:(x+u)/2,s:(s+v)/2,across:x!==u,span:Math.hypot(u-x,v-s)};
    });
    yards.roadAt=(x,s)=>roads.some(r=>Math.abs(x-r.x)<(r.across?r.span/2+1:20) &&
      Math.abs(s-r.s)<(r.across?13:r.span/2+1));
    for(const crossing of roads){
      const road=new THREE.Mesh(streetDeck(new Model(),crossing),shore.bank);
      road.name='Dry street crossing';root.add(road);
    }
    const paths=extraReaches(extension,shelter,(name,g)=>{
      const mesh=new THREE.Mesh(g,waterMat);
      mesh.name=name+' water';mesh.renderOrder=1;trimWaterDraw(mesh);root.add(mesh);
    });
    for(const [index,path] of paths.entries()){
      const shape=junctionBank(path,5110+index,yards,true);
      const mesh=new THREE.Mesh(shape.geometry,shore.bank);
      mesh.name='Eureka reach '+index+' banks';trimWaterDraw(mesh);root.add(mesh);
      for(const plant of shape.plants)tileAt(plant[1],-plant[3]).plants.push(plant);
    }
  }
  if(eureka && course.scenery) {
    const {junctions=[],northEndBank}=course.scenery;
    for(const {sourceId,name,bankPath} of junctions) {
      const mark=course.landmarks.find(m=>m.sourceId===sourceId);
      if(!mark) continue;
      // Build along the neighbour's axis; the shader samples in world space.
      const transverse=bankPath.map(([x,z])=>[-z,x]);
      const sideWater=new THREE.Mesh(waterSurface([transverse],true,true,shelter),waterMat);
      if(course.demoLots)trimWaterDraw(sideWater);
      sideWater.rotation.y=Math.PI/2;sideWater.name=name+' water';sideWater.renderOrder=1;root.add(sideWater);
      const shape=junctionBank(bankPath,sourceId,yards), bank=new THREE.Mesh(shape.geometry,yards?shore.bank:landMat);
      bank.name=name+' banks';root.add(bank);contextPlants.push({s:mark.s,items:shape.plants});
    }
    if(northEndBank?.length) {
      const shape=junctionBank(northEndBank,2113), bank=new THREE.Mesh(shape.geometry,landMat);
      bank.name='Eureka north end cap';root.add(bank);contextPlants.push({s:end,items:shape.plants});
    }
  }
  const buildings=course.demoLots?.buildings ?? (eureka?mappedBuildings(course,wetRows):[]);
  // Only the original strip uses the northing-only streamer. Across
  // Frontier and Montezuma, two blocks can share s and be a kilometre apart.
  const extra=b=>extension && (b.s<0 || b.x< -238);
  const homeBuildings=buildings.filter(b=>!extra(b));
  const homeLots=yards?.first.filter(b=>!extra(b));
  if(extension){
    for(const b of buildings)if(extra(b))tileAt(b.x,b.s).houses.push(b);
    for(const lot of yards.first)if(extra(lot))tileAt(lot.x,lot.s).lots.push(lot);
    chunks.push(...tiles.values());
  }
  const buildingBounds=buildings.map(b=>{
    const xs=b.footprint.map(p=>p[0]), zs=b.footprint.map(p=>p[1]);
    return {west:Math.min(...xs),east:Math.max(...xs),north:Math.min(...zs),south:Math.max(...zs)};
  });
  for(const house of buildings) {
    const fixture=course.demoLots?null:residentialDockForHouse(house);
    if(fixture) buildingBounds.push(residentialDockBounds(fixture));
  }
  // Keep rooted vegetation out of the structural footprint. Leaves over
  // these narrow piers otherwise intersect the lantern glass at night.
  for(const part of landings?.parts??[]){
    if(part.kind!=='dock' && part.kind!=='housing')continue;
    buildingBounds.push({west:part.x-part.width/2,east:part.x+part.width/2,
      north:-part.s-part.length/2,south:-part.s+part.length/2});
  }
  function landingLight(group,x,y,z,side,tint,power,along=1.2){
    const light=new THREE.SpotLight(tint,power,31,.72,.66,2);
    light.position.set(x,y,z);
    light.target.position.set(x+side*9,1.68,z+along);
    group.add(light,light.target);
  }
  function clearOfBuildings(x,z,padding=0,bounds=buildingBounds) {
    return !bounds.some(b=>x+padding>b.west && x-padding<b.east && z+padding>b.north && z-padding<b.south);
  }
  const commercialUpdate=course.commercial ? commercial.buildCommercialShore(root,course,{
    Model,surveyHouse,material:landMat,palm:palmModel(1,false),oak:oakModel(true),random
  }) : null;
  if(commercialUpdate) {
    // These two sites have their own surveyed ground and no neon marina lights.
    waterMat.uniforms.berthColor.value.forEach(tint=>tint.setScalar(0));
    waterMat.uniforms.freshLamp.value.set(-77,5,-190);
  }
  const detailRange=fresh?268:370;
  const bankReaches=commercialUpdate?[]:reaches;
  for(const reach of bankReaches) for(let s0=reach.start;s0<reach.end;s0+=64) {
    const s1=Math.min(s0+64,reach.end);
    const skyline=fresh?new THREE.Mesh(distantWildBank(reach.rows,s0,s1,mouths,styleAt,profileAt),landMat):null;
    if(skyline) { skyline.name='Distant Eureka bank'; root.add(skyline); }
    chunks.push({s0,s1,wet:reach.rows,group:null,foliage:[],skyline});
  }
  let bankRevision=0;
  function registerObject(o) {
    if(canopy && o.name.startsWith('crossing-')) o.material=canopy.material;
    if(o.geometry) geometries.add(o.geometry);
    if(o.material) materials.add(o.material);
    if(fresh && o.material!==waterMat && o.name!=='Eureka inland ground') mirror.include(o);
  }
  function* buildChunk(chunk) {
    const {wet,s0,s1,foliage}=chunk, tileIndex=Math.round(s0);
    const group=new THREE.Group(), sets=new Map();
    const r=random(3043281+tileIndex*37243);
    group.name='Banks '+Math.round(s0);
    if(course.scenery?.regions) {
      group.userData.sceneryRegions=course.scenery.regions.filter((region,i,all)=>
        region.startS<s1 && (all[i+1]?.startS??Infinity)>s0).map(region=>region.id);
    }
    const place=(key,x,y,z,w,h,d,yaw=0,tint=0xffffff,roll=0)=>{
      let list=sets.get(key);
      if(!list) {list=[];sets.set(key,list);}
      temp.position.set(x,y,z);temp.rotation.set(0,yaw,roll,'YXZ');temp.scale.set(w,h,d);temp.updateMatrix();
      list.push([temp.matrix.clone(),tint]);
    };
    const put=yards?(key,x,y,z,w,h,d,yaw,tint,roll)=>{
      if(/^(oak|shrub|banana|palm|reed|roots|crossing-)/.test(key)){
        const lot=yards.at(x,z);
        if(lot && !keepPlant(lot,key,x,z))return;
      }
      place(key,x,y,z,w,h,d,yaw,tint,roll);
    }:place;
    const nearbyBuildings=buildingBounds.filter(b=>b.north<18-s0 && b.south>-s1-18);
    const plantClear=(x,z,padding)=>clearOfBuildings(x,z,padding,nearbyBuildings);
    if(chunk.houses){
      drawLots(place,chunk.lots,()=>true,groundAt,false);
      for(const args of chunk.plants)if(plantClear(args[1],args[3],.75))put(...args);
      yield;
    }else{
    const northLip=course.crossing?.gapS?.[1];
    if(coverAt && s0===northLip) layVergeStraw(put,scene,northLip,models.straw);
    const grids=fresh?[]:null;
    if(fresh)for(const side of [-1,1]){
      grids.push(bankGrid(wet,side,s0,s1,mouths,styleAt,profileAt));
      if(course.demoLots && side<0)yield 'left grid';
    }
    chunk.grids=grids;
    const contains=s=>(s0===start || s>=s0) && (s1===end || s<s1);
    if(yards)drawLots(place,homeLots,contains,groundAt);
    yield;
    for(const side of [-1,1]) {
      if(fresh) wildShore(put,wet,side,s0,s1,r,course.demoLots?Infinity:porchS,plants.footprint,mouths,styleAt,accents,plantClear,coverAt,raft,grids[side<0?0:1].ground,canopy,slideAt);
      else saltShore(put,wet,side,s0,s1,r,night,signS);
      yield;
    }
    const geo=fresh?(yield* wildBank(grids,sets,sunDir,styleAt,mouths,slideAt,yards)):builtBank(wet,s0,s1);
    group.add(new THREE.Mesh(geo,fresh?shore.bank:landMat));
    yield;
    }
    if(!fresh) {
      if(signS>=s0 && signS<s1 && billboard!=='none') {
        const sign=signFace(billboard?.legacyFace ?? billboard,night);
        sign.position.set(signX,7.14,-signS);sign.rotation.y=signAngle;group.add(sign);
        textures.add(sign.material.map);
        const ca=Math.cos(signAngle),sa=Math.sin(signAngle);
        for(const k of [-1,1]) {
          const x=signX+k*3.35*ca,z=-signS-k*3.35*sa-.34;
          put('block',x,3.33,z,.42,7.5,.40,signAngle,0x765c49);
          put('block',x,.28,z,.49,.32,.47,signAngle,0x69736c);
        }
        put('block',signX-.16*sa,7.14,-signS-.16*ca,9.94,4.70,.24,signAngle,0x374b4b);
      }
      if(s0<=signS+9 && signS+9<s1) {
        watersidePavilion(put,wet,signS+9,night,1);
        put('oak',shoreAt(wet,signS+9,1)+7.8,1.38,-signS-7,1.50,1.54,1.52,2.13);
      }
      if(s0<=55 && 55<s1) {
        watersidePavilion(put,wet,55,night,-1);
        const x=shoreAt(wet,47,-1)-.85,z=-47,y=1.36,tilt=-.37;
        put('palm0',x,y,z,1.34,1.38,1.36,0,0xffffff,tilt);
        if(night) for(let j=1;j<17;j++) {
          const t=j/17, h=8.4*t*1.38, bx=1.02*t*t*1.34+.32*Math.cos(j*2.0);
          const xx=x+bx*Math.cos(tilt)-h*Math.sin(tilt);
          const yy=y+h*Math.cos(tilt)+bx*Math.sin(tilt),zz=z+.27*Math.sin(j*2.0);
          put('lamp',xx,yy,zz,.16,.14,.14,0,0xffdb76);
          put('halo',xx,yy,zz,.96,.96,1,.35,0xffc36a);
        }
      }
      if(s0<=108 && 108<s1 && night) {
        const left=shoreAt(wet,108,-1),right=shoreAt(wet,108,1);
        for(let k=0;k<=38;k++) {
          const t=k/38,x=left+(right-left)*t,y=8.55-2.46*Math.sin(t*Math.PI);
          put('lamp',x,y,-108,.115,.17,.115,0,0xffd28a);
          put('halo',x,y,-108,.84,.84,1,0,0xffd28a);
        }
      }
      if(s0<=45 && 45<s1) put('oak',shoreAt(wet,45,-1)-2.74,1.37,-45,1.42,1.40,1.35,.92);
      if(s0<=90 && 90<s1) weir(put,wet,90);
      if(s0<=84 && 84<s1) mooredBoat(put,shoreAt(wet,84,-1)+4.5,84);
      if(s0<=157 && 157<s1) crossingBridge(put,wet,157);
      if(!night) {
        const shadows=promenadeShade(wet,s0,s1,sets,sunDir);
        group.add(shadows);textures.add(shadows.material.map);
      }
      for(const [key,items] of sets) {
        if(!key.startsWith('palm') && !key.startsWith('shrub')) continue;
        for(const [matrix] of items) {
          const e=matrix.elements,palm=key.startsWith('palm');
          put('contact',e[12]+(palm?1.2:.5),1.395,e[14]+(palm?.6:.24),palm?6.1:3.5,1,palm?3.3:2.4,.23);
        }
      }
    } else {
      const localHouses=chunk.houses??homeBuildings.filter(b=>
        (s0===start || b.s>=s0) && (s1===end || b.s<s1));
      if(localHouses.length) {
        const model=new Model();
        for(const house of localHouses) {
          const centerX=(shoreAt(wet,house.s,-1)+shoreAt(wet,house.s,1))*.5;
          const openings=house.front===false?null:residentialFront(put,house,centerX,night,groundAt,
            root.children.filter(o=>o.isMesh && (o.name.endsWith(' banks') || o.name==='Eureka north end cap')),
            yards?.byParcel.get(house.parcel));
          surveyHouse(model,house,eurekaRoofs.buildings[house.s],openings);
          const fixture=course.demoLots?null:residentialDockForHouse(house);
          if(fixture) {
            const frame=new Model();
            drawResidentialDock(frame,fixture,groundAt,(s,side)=>shoreAt(wet,s,side));
            const dock=new THREE.Mesh(frame.geometry(),landMat);
            dock.name=fixture.id;dock.userData.fixtureId=fixture.id;group.add(dock);
          }
          yield;
        }
        const mesh=new THREE.Mesh(model.geometry(),landMat);
        mesh.name='County residential footprints';mesh.userData.buildingCount=localHouses.length;group.add(mesh);
        if(course.demoLots)yield 'house mesh';
      }
      if(!chunk.houses)for(const context of contextPlants) {
        if(context.s>=s0 && (context.s<s1 || s1===end))
          for(const args of context.items) if(clearOfBuildings(args[1],args[3],.75)) put(...args);
      }
      if(!course.demoLots)for(const [s,side] of [[porchS-12,-1],[porchS+1,1]]) {
        if(s>=s0 && s<s1) timingLights(put,at=>shoreAt(wet,at,side),s,side,night);
      }
      for(const part of landings?.parts??[]) {
        if(part.s<s0 || part.s>=s1) continue;
        const lamp=part.kind==='housing';
        put(night&&lamp?'lamp':'block',part.x,part.y,-part.s,part.width,part.height,part.length,0,
          lamp&&!night?0x9d9985:part.color);
        if(night&&lamp) {
          const west=part.id.startsWith('eureka-west'),size=west?1.48:1.63;
          put('halo',part.x,part.y+(west?.01:0),-part.s,size,size,1,west?.49:.43,west?0xffba72:part.color);
        }
      }
      if(night && landings && landings.westS>=s0 && landings.westS<s1){
        landingLight(group,landings.westX+.6,3.02,-landings.westS-1.8,1,0xffc089,96);
      }
      if(!course.demoLots && porchS>=s0 && porchS<s1) {
        const cx=porchX,z=-porchS;
        // Fictional open race landing. The county samples both frontages as vacant.
        if(billboard!=='none'){
          const sign=signFace(billboard?.legacyFace ?? billboard,night,true),yaw=-1.67;
          sign.name='Race billboard';
          // The back pair of pier posts also carry the timing board. Its face
          // looks over the water and can be read by a boat passing either way.
          const px=cx+2.40, pz=z, py=4.79, width=4.74, height=2.17;
          sign.position.set(px,py,pz);sign.scale.setScalar(width/9.6);sign.rotation.y=yaw;
          group.add(sign);textures.add(sign.material.map);
          const rightX=Math.cos(yaw),rightZ=-Math.sin(yaw),nx=Math.sin(yaw),nz=Math.cos(yaw);
          for(const end of [-1,1]){
            put('block',px+end*2.03*rightX-nx*.09,3.76,pz+end*2.03*rightZ-nz*.09,.13,1.62,.14,yaw,0x736e5e);
          }
          put('block',px-.09*nx,py,pz-.09*nz,width+.10,height+.10,.13,yaw,0x495653);
          if(night)put('lamp',px+.04*nx,py+height*.5+.05,pz+.04*nz,width+.1,.054,.09,yaw,0xee8f9f);
        }
        const p=(dx,y,dz,w,h,d,c,key='block')=>put(key,cx+dx,y,z+dz,w,h,d,0,c);
        // Sixteen weathered boards carry the timing shelter. Keep the
        // existing pier surface and collider as one continuous landing.
        for(let j=0;j<16;j++){
          const dz=(j-7.5)*.291;
          p(.63,seawallCapY+.004,dz,4.38,.010,.281,[0x9c8061,0x8e7559,0xa48a6c,0x978064][j%4]);
        }
        // A shallow metal lean-to shades the open counter. Its warm fascia
        // and narrow waterward eave separate the shelter from the treeline.
        for(let j=0;j<12;j++){
          const dx=-1.65+j*.394,h=3.24+j*.037;
          p(dx,h,0,.405,.072,4.98,j%3===0?0x80958e:0x91a59d);
          p(dx-.17,h+.05,0,.045,.062,4.98,0xb5c1ad);
        }
        p(-1.84,3.20,0,.10,.15,5.02,0x8a6e55);
        p(.99,1.99,.83,1.62,.12,1.64,0xb5a07c);
        for(const dx of [.31,1.64])p(dx,1.59,.83,.11,.79,.12,0x776d59);
        for(const dz of [-2.12,2.12]) p(.55,3.20,dz,4.31,.17,.15,0xb0aa96);
        p(-1.33,1.77,0,.09,.085,4.21,0xb5af94);
        p(-1.33,2.21,0,.078,2.1,.11,0x968f7a);
        p(1.76,2.24,.34,.08,1.41,1.27,night?0xffd291:0x648981,night?'lamp':'block');
        p(1.67,2.21,.34,.07,1.52,.087,0x6d6756);
        if(night) {
          p(-1.30,3.15,0,.09,.085,4.15,0x9ce1ce,'lamp');
          // Mount the warm channel-side lamp at the north post. Its hood,
          // glass, face light, plank spill and water return share one origin.
          p(-1.36,3.08,-2.12,.37,.11,.35,0x615d50);
          p(-1.46,2.94,-2.12,.26,.23,.24,0xffd89d,'lamp');
          put('halo',cx-1.46,2.94,z-2.12,1.40,1.40,1,-.66,0xffc683);
          put('spill',cx-.88,1.178,z-1.55,2.2,1,1.92,0,0xffc888);
          for(let i=0;i<11;i++) {
            const along=i*.44-2.20,h=3.07-.36*Math.sin(i*Math.PI/10);
            put('lamp',cx-1.39,h,z+along,.105,.14,.105,0,i%2?0xffad72:0xffdc8b);
            put('halo',cx-1.39,h,z+along,.54,.54,1,-.66,0xffb371);
          }
          landingLight(group,cx-1.46,2.94,z-2.12,-1,0xffd39a,234,-11);
          if(landings)landingLight(group,landings.beaconX,2.82,z-9,1,0x76d8c8,143,-4.5);
        }
      }
    }
    // Keep thin waterline beds and fitted crowns on their own bank. Thousands
    // of faces used to share a sphere spanning the empty centre of the canal.
    const batches=[];
    for(const [key,items] of sets) {
      // A single sphere spanning a transverse reach kept every oak and reed
      // at full detail in both passes, even behind the chase camera.
      const transverse=course.demoLots && !chunk.houses && items.some(([m])=>m.elements[12]<-58) &&
        (reduced[key] || key==='block' || key.startsWith('reed'));
      if(!fresh || !(transverse || key==='straw' || key==='pads' || key.startsWith('crossing-'))) {
        batches.push([key,items]);
        continue;
      }
      const cells=new Map();
      for(const item of items) {
        const e=item[0].elements, size=key==='straw'?8:transverse?48:32;
        const id=Math.floor(e[12]/size)+','+Math.floor(e[14]/size);
        if(!cells.has(id)) cells.set(id,[]);
        cells.get(id).push(item);
      }
      for(const cell of cells.values()) batches.push([key,cell]);
      if(course.demoLots)yield 'bank cells';
    }
    for(const [key,items] of batches) {
      const cutout=fresh && !!plants.models[key];
      const mat=cutout?shore.foliage:key==='pads'?padMat:key==='lamp'?luminous:key==='block'?masonry:key==='contact'?shadowMat:key==='screen'?screenMat:(key==='halo'||key==='spill')?haloMat:landMat;
      const mesh=new THREE.InstancedMesh(models[key],mat,items.length);
      mesh.name=key;
      items.forEach(([matrix,tint],i)=>{
        mesh.setMatrixAt(i,matrix);
        if(cutout) {
          const x=matrix.elements[12],z=matrix.elements[14],light=.77+.14*Math.sin(x*.22-z*.13);
          let exposure=1;
          if(coverAt && !night && !chunk.houses) {
            const mid=(shoreAt(wet,-z,-1)+shoreAt(wet,-z,1))*.5, side=x<mid?-1:1;
            const depth=(x-shoreAt(wet,-z,side))*side;
            if(depth>=0 && depth<=26) exposure=foliageExposure(coverAt(-z,side),depth<6?'toe':'inland');
          }
          mesh.setColorAt(i,shade.setRGB(light,light*(.97+.03*Math.cos(z*.82)),light*.90).multiplyScalar(exposure));
        } else if(key.startsWith('crossing-')) {
          // The fitted canopy is exposed for the owner's sunlit photographs.
          // Under the timing lamps its leaves keep their local albedo.
          mesh.setColorAt(i,shade.setHex(tint).multiplyScalar(night ? .83 : 2.25));
        }
        else if(mat!==landMat && mat!==shadowMat) mesh.setColorAt(i,shade.setHex(tint));
      });
      mesh.computeBoundingSphere();
      if(fresh && reduced[key]) {
        const fullBounds=mesh.boundingSphere.clone();
        mesh.geometry=reduced[key];
        mesh.computeBoundingSphere();
        mesh.boundingSphere.union(fullBounds);
        mesh.geometry=models[key];
      }
      if(key==='pads') mesh.boundingSphere.radius+=.23;
      group.add(mesh);
      if(reduced[key] || key.startsWith('reed') || key==='straw' || key==='roots' || key==='pads' || key==='contact' || key==='flowers' || key==='banana') foliage.push(mesh);
      yield;
    }
    group.traverse(registerObject);
    root.add(group);chunk.group=group;
    if(course.demoLots){
      group.updateWorldMatrix(true,true);
      group.traverse(object=>{object.matrixAutoUpdate=false;object.matrixWorldAutoUpdate=false;});
    }
    bankRevision++;
  }
  function advanceChunk(chunk,deadline) {
    chunk.build??=buildChunk(chunk);
    do {
      if(chunk.build.next().done) {
        chunk.build=null;
        return;
      }
    } while(performance.now()<deadline);
  }
  const gap=course.crossing?.gapS;
  if(gap && gap[1]>gap[0]) {
    const road=new Model(), mid=(gap[0]+gap[1])*.5, x=course.crossing.x||0;
    const depth=gap[1]-gap[0];
    road.box(x,.27,-mid,142,.72,depth,0xaca188);
    road.box(x,.665,-mid,142,.085,Math.min(7.3,depth*.65),0x676961);
    for(let dx=-68;dx<=68;dx+=8) road.box(x+dx,.711,-mid,3.25,.01,.12,0xc9b17c);
    const surface=new THREE.Mesh(road.geometry(),landMat);
    surface.name='Dry street crossing';root.add(surface);
  }
  const rampGuide=buildRampGuide(course);
  if(rampGuide) root.add(rampGuide);
  root.traverse(registerObject);
  const sponsorBoards=installSponsorBoards(root,course,billboard);
  let foliageRenderer=null;
  // Prepare actual instancing, light and output variants after the first
  // grid draw. A narrow viewport can miss the entire crossing until racing.
  function* prepareTurn(renderer,camera) {
    const pads=new THREE.InstancedMesh(models.pads,padMat,1);
    pads.setColorAt(0,new THREE.Color());
    try {renderer.compile(pads,camera,scene);} finally {pads.dispose();}
    yield;
    if(rampGuide)renderer.compile(rampGuide,camera,scene);
    yield;
    for(const name of ['Galvanized crossing pipework','Roadside brush (distant)',
      'Broomed concrete and aggregate repairs','Asphalt wearing course']){
      const mesh=scene.getObjectByName(name);
      if(mesh){renderer.compile(mesh,camera,scene);yield;}
    }
    if(!renderer.getRenderTarget()){
      const gameplay=scene.getObjectByName('Course gameplay');
      for(const mesh of gameplay?.children??[]){
        if(mesh.isMesh && !mesh.name && !mesh.visible)renderer.compile(mesh,camera,scene);
      }
    }
  }
  let screenPrograms,reflectionPrograms,pickupPrograms;
  const viewDirection=new THREE.Vector3();
  function update(t,camera,renderer,preparePickupReflection) {
    if(course.demoLots && preparePickupReflection){
      if(pickupPrograms!==preparePickupReflection){
        pickupPrograms=preparePickupReflection;
        screenPrograms=prepareTurn(renderer,camera);
        let queue;
        reflectionPrograms=function nextPass(gl,eye){
          if(!queue){
            pickupPrograms(gl,eye);
            queue=prepareTurn(gl,eye);
          }
          // The mirror memoizes the callback. Request one more pass only
          // while work remains, so we never link the entire road at once.
          if(!queue.next().done)reflectionPrograms=nextPass.bind(null);
        };
      }
      if(screenPrograms?.next().done)screenPrograms=null;
      preparePickupReflection=reflectionPrograms;
    }
    commercialUpdate?.(t);
    common.time.value=t;
    const front=.5+.5*Math.sin(t*.031+.83*Math.sin(t*.013)-1.08);
    common.weather.value=front;
    sun.intensity=light.key*(1-.17*front); hemi.intensity=light.fill*(1+.04*front);
    const s=camera?-camera.position.z:start;
    const x=camera?.position.x??0;
    const range=chunk=>Math.max(0,chunk.s0-s,s-chunk.s1,
      chunk.houses?Math.max(chunk.west-x,x-chunk.east):extension?Math.abs(x)-260:0);
    // Finish the foreground immediately, including camera jumps. Start distant
    // banks a chunk ahead, yielding between build stages while the skyline draws.
    if(camera) camera.getWorldDirection(viewDirection);
    let next=null, priority=Infinity, foregroundBuilt=false;
    for(const chunk of chunks) {
      if(chunk.group) continue;
      const d=range(chunk);
      // For the demo, stream the outer ring behind the
      // skyline. A jump during play still gets its full foreground.
      if(d<(course.demoLots?70:131)) {
        advanceChunk(chunk,Infinity);
        foregroundBuilt=true;
      }
      else if(d<detailRange+(fresh?64:0)) {
        // The reflected camera looks along the same horizontal bearing.
        const behind=chunk.houses ?
          (chunk.west+chunk.east-2*x)*viewDirection.x-(chunk.s0+chunk.s1-2*s)*viewDirection.z<0 :
          fresh && Math.abs(viewDirection.z)>.5 && (chunk.s0+chunk.s1-2*s)*viewDirection.z>0;
        const score=d+(behind?detailRange:0)+(d>=detailRange?2*detailRange:0);
        if(score<priority) {next=chunk;priority=score;}
      }
    }
    if(next && (!fresh || !foregroundBuilt)) advanceChunk(next,fresh?performance.now()+(course.demoLots ? .7 : 3):Infinity);
    for(const chunk of chunks) {
      const {group,foliage,skyline}=chunk;
      const distance=range(chunk);
      if(skyline) skyline.visible=!group || distance>=detailRange;
      if(!group) continue;
      group.visible=distance<detailRange;
      if(!group.visible) continue;
      for(const mesh of foliage) {
        const key=mesh.name;
        // A reflected eye has exactly the same XZ position. Both passes use
        // this footprint for distance and their own projection for culling.
        const bounds=mesh.boundingSphere;
        const reach=fresh && camera?Math.max(0,Math.hypot(camera.position.x-bounds.center.x,
          camera.position.z-bounds.center.z)-bounds.radius):distance;
        if(reduced[key]) {
          const shoreline=key==='pads' || key.startsWith('reed');
          const shrub=course.demoLots && (key==='shrub0'||key==='shrub1');
          const near=shoreline?32:key==='banana'?27:shrub?38:68;
          mesh.geometry=reach>near?reduced[key]:models[key];
          if(shoreline) mesh.visible=reach<130;
        }
        else mesh.visible=reach<(key==='straw'?35:130);
      }
    }
    if(fresh) {
      const revision=bankRevision+cumulus.version+highField.version+shore.foliage.map.version+shore.bank.map.version;
      if(canopy && renderer && camera?.isPerspectiveCamera && foliageRenderer!==renderer) {
        // These two instanced variants first enter the chase frustum after GO.
        // Link both in each real render target's lighting and output color space.
        const samples=new THREE.Group();
        const crown=new THREE.InstancedMesh(reduced['crossing-crown'],canopy.material,1);
        const straw=new THREE.InstancedMesh(models.straw,landMat,1);
        materials.add(canopy.material);
        crown.setColorAt(0,new THREE.Color());
        samples.add(crown,straw);
        const before=scene.onBeforeRender;
        try {
          renderer.compile(samples,camera,scene);
          scene.onBeforeRender=function(gl,activeScene,eye,target) {
            before.call(this,gl,activeScene,eye,target);
            gl.compile(samples,eye,activeScene);
            foliageRenderer=gl;
          };
          mirror.update(t,camera,renderer,revision,preparePickupReflection);
        } finally {
          scene.onBeforeRender=before;
          crown.dispose();straw.dispose();
        }
      } else mirror.update(t,camera,renderer,revision,preparePickupReflection);
    }
  }
  return {update,roadsidePlants:fresh?{groundAt:measured?groundAt:null,oak:plants.models.oak,brush:plants.models.shrub0,farOak:reduced.oak,farBrush:reduced.shrub0,straw:models.straw,material:shore.foliage,clearOfBuildings,reflect:mesh=>mirror.include(mesh)}:null,dispose(){
    disposeSponsorBoards(sponsorBoards);
    root.removeFromParent();
    if(scene.userData.raceWakeSurface===raceWake)delete scene.userData.raceWakeSurface;
    if(scene.userData.reflectRaceObject===mirror.include)delete scene.userData.reflectRaceObject;
    if(scene.userData.bankGroundAt===groundAt) delete scene.userData.bankGroundAt;
    if(scene.fog===fog) scene.fog=oldFog;
    if(scene.background===backdrop) scene.background=oldBackground;
    water.onBeforeRender=()=>{};
    root.traverse(o=>{if(o.isInstancedMesh)o.dispose();});
    for(const geo of geometries) geo.dispose();
    for(const mat of materials) mat.dispose();
    for(const tex of textures) tex.dispose();
    mirror.dispose();
  }};
}

// Shared by the spatial atlas and the original local-reach renderer.
export {lightStates,morningSun,weatherField,skyPanorama,skyVertex,skyFragment,waterVertex,waterFragment,
  Model,palmModel,thicketModel,oakModel};
