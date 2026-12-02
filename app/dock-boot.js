// The first pass uses the same meshes, camera and joint transforms as the final
// scene. Vertex lighting avoids waiting for PBR, shadow and reflection programs.
import * as T from '../vendor/three.module.js';
import {dawnHorizonGLSL} from './world.js';

const vertexShader = `
varying vec3 tint, worldPoint;
varying vec2 texCoord;
uniform float surface, night, unlit;
uniform vec3 pigment, glow;
#ifdef CAPE_DAWN
uniform vec3 sunDir, sunColor, skyFill, groundFill;
uniform float keyPower, fillPower;
#endif
void main() {
  vec4 point = vec4(position, 1.);
  vec3 n = normal;
  tint = pigment * color;
  #ifdef USE_INSTANCING
    point = instanceMatrix * point;
    n = mat3(instanceMatrix) * n;
  #endif
  #ifdef USE_INSTANCING_COLOR
    tint *= instanceColor;
  #endif
  point = modelMatrix * point;
  n = normalize(mat3(modelMatrix) * n);
  #ifdef CAPE_DAWN
  float key = max(dot(n,sunDir),0.);
  vec3 ambient = mix(groundFill,skyFill,n.y*.5+.5)*fillPower*.31831;
  vec3 direct = sunColor*keyPower*.31831;
  #else
  float key = max(dot(n, vec3(-.58,.70,.41)), 0.);
  vec3 ambient = mix(vec3(.65,.66,.68), vec3(.29,.34,.48), night);
  vec3 direct = mix(vec3(.99,.89,.73), vec3(1.25,.94,.65), night);
  #endif
  tint *= mix(ambient + direct*key, vec3(1.), unlit);
  tint += glow;
  texCoord = uv;
  worldPoint = point.xyz;
  gl_Position = projectionMatrix * viewMatrix * point;
  if (surface > 1.5) {
    worldPoint = position;
    vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
    gl_Position = clip.xyww;
  }
}`;

const fragmentShader = `
varying vec3 tint, worldPoint;
varying vec2 texCoord;
uniform float surface, opacity, mapped, time, night, cutoff;
uniform vec3 horizon, zenith, body, clouds;
uniform sampler2D atlas;
#ifdef CAPE_DAWN
uniform vec3 sunDir, sunColor;
${dawnHorizonGLSL}
#endif
void main() {
  vec4 pixel = vec4(tint, opacity);
  if (surface > 1.5) {
    vec3 ray = normalize(worldPoint);
    float h = max(0.,ray.y);
    vec3 sky = mix(horizon, zenith, 1.-exp(-4.5*h));
    vec2 skyUV = vec2(.5+atan(ray.x,-ray.z)/6.2832 + .000034*time, asin(h)*.63662);
    vec2 cloud = texture2D(atlas,skyUV).rg;
    pixel.rgb = mix(sky,clouds*(.56+.44*cloud.g/max(cloud.r,.01)), cloud.r*smoothstep(.015,.06,h));
  } else if (surface > .5) {
    vec3 v = normalize(cameraPosition-worldPoint);
    float ripple = sin(worldPoint.x*3.4 + sin(worldPoint.z*4.4 + time*1.6) + time);
    float reflection = pow(1.-abs(v.y),3.);
    vec3 air = horizon;
    #ifdef CAPE_DAWN
      air = morningHorizon(vec3(-v.x,v.y,-v.z),horizon,sunColor,sunDir);
    #endif
    pixel.rgb = mix(body, air, reflection*.78) * (.90+.10*ripple);
  } else if (mapped > .5) {
    pixel *= texture2D(atlas,texCoord);
  }
  if (pixel.a < cutoff) discard;
  gl_FragColor = pixel;
  #include <colorspace_fragment>
}`;

export function dockBootPass(scene, state) {
  const entries = [];
  const materials = new Map();
  const sky = scene.getObjectByName('Gulf sky')?.material.uniforms;
  const dawn = state==='dawn' && !!sky;
  const key = dawn && scene.getObjectByProperty('isDirectionalLight',true);
  const hemi = dawn && scene.getObjectByProperty('isHemisphereLight',true);
  const time = {value:0};
  const registered = new WeakSet();
  function register(mesh) {
    if (!mesh.isMesh || registered.has(mesh)) return;
    registered.add(mesh);
    const source = mesh.material;
    // Render the actual morning sky from the first frame. The boot atlas
    // approximation otherwise lights the clouds from the baked daytime side.
    if (dawn && source.uniforms === sky) return;
    let simple = materials.get(source);
    if (!simple) {
      const water = source.uniforms?.mirrorMap;
      const isSky = sky && source.uniforms === sky;
      simple = new T.ShaderMaterial({
        vertexShader, fragmentShader, vertexColors:true,
        defines:dawn?{CAPE_DAWN:1}:{},
        side:source.side, depthTest:source.depthTest, depthWrite:source.depthWrite,
        transparent:source.transparent, blending:source.blending,
        uniforms:{
          time, surface:{value:isSky?2:water?1:0}, night:{value:Number(state==='night')},
          ...(dawn && {sunDir:sky.sunDir,sunColor:sky.sunColor,skyFill:{value:hemi.color},
            groundFill:{value:hemi.groundColor},keyPower:{value:key.intensity},fillPower:{value:hemi.intensity}}),
          pigment:{value:source.color || new T.Color(0xffffff)},
          glow:{value:source.emissive?.clone().multiplyScalar(source.emissiveIntensity) || new T.Color(0)},
          unlit:{value:Number(!!source.isMeshBasicMaterial)},
          opacity:{value:source.opacity}, cutoff:{value:source.alphaTest},
          mapped:{value:0}, atlas:{value:isSky?sky.cumulus.value:null},
          horizon:sky?.horizon || {value:scene.background}, zenith:sky?.topColor || {value:scene.background},
          clouds:sky?.cloudColor || {value:scene.background},
          body:source.uniforms?.body || {value:scene.background}
        }
      });
      simple.defaultAttributeValues.normal = [0,1,0];
      materials.set(source, simple);
    }
    entries.push({mesh, source, simple, before:mesh.onBeforeRender});
  }
  const omitMirror = () => {};
  return {
    render(renderer,camera,t) {
      // A slip can change while shaders warm, and the delivery ski joins
      // after the first two frames. Reuse the boot materials for new meshes.
      scene.traverseVisible(register);
      time.value = t;
      if (dawn) sky.time.value=t;
      for (const [source,simple] of materials) {
        if (source.map?.image) {
          simple.uniforms.atlas.value = source.map;
          simple.uniforms.mapped.value = 1;
        }
      }
      // Restore all production objects before compileAsync inspects the scene.
      for (const {mesh,source,simple} of entries) {
        mesh.material = simple;
        if (source.uniforms?.mirrorMap) mesh.onBeforeRender = omitMirror;
      }
      renderer.shadowMap.enabled = false;
      try {
        renderer.render(scene,camera);
      } finally {
        renderer.shadowMap.enabled = true;
        for (const {mesh,source,before} of entries) {
          mesh.material = source;
          mesh.onBeforeRender = before;
        }
      }
    },
    dispose() { for (const material of materials.values()) material.dispose(); }
  };
}
