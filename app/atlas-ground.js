// Register on the atlas DRY surface material, once per world. World +x is east,
// -z is north. The compiled atlas uses fixed WGS84 radii at 26.63 degrees.
import * as T from '../vendor/three.module.js';

const assetRoot = new URL('../data/atlas/ground/', import.meta.url);
const courses = new Set(['harbour', 'bikini', 'weir-run', 'gator-endurance', 'gator-gulf']);
const noop = () => {};
let manifestPromise;

function readManifest() {
  if (!manifestPromise) {
    manifestPromise = fetch(new URL('registration.json', assetRoot)).then(response => {
      if (!response.ok) throw new Error('Ground registration HTTP ' + response.status);
      return response.json();
    }).catch(error => {
      manifestPromise = undefined;
      throw error;
    });
  }
  return manifestPromise;
}

function registration(manifest, courseId, origin) {
  const sheet = manifest.gatorSheet;
  let layers = sheet.layers.filter(layer => manifest.tiles[layer.tile].courses.includes(courseId));
  let page = sheet;
  if (!layers.length) {
    const [name, tile] = Object.entries(manifest.tiles).find(([, tile]) => tile.courses.includes(courseId));
    page = tile;
    layers = [{tile: name, bboxWGS84: tile.bboxWGS84, rect: [0, 0, ...tile.size], surface: 'all'}];
  }
  const [mx, my] = manifest.metresPerDegree;
  const [width, height] = page.size;
  const frames = [], rects = [], heights = [];
  for (const layer of layers) {
    const [west, south, east, north] = layer.bboxWGS84;
    frames.push(new T.Vector4((west-origin[0])*mx, (south-origin[1])*my,
      1/((east-west)*mx), 1/((north-south)*my)));
    const [x, y, w, h] = layer.rect;
    rects.push(new T.Vector4(x/width, 1-(y+h)/height, w/width, h/height));
    // The DRY material also paints the top of the modeled crossing. Its deck
    // is at 1.905 m, above the 0.74 m terrain and the air corridor beneath it.
    heights.push(new T.Vector2(layer.surface === 'deck' ? 1 : -1e4,
      layer.surface === 'land' ? 1 : 1e4));
  }
  return {page, layers, frames, rects, heights};
}

function patchGround(shader, layout, texture) {
  const count = layout.frames.length;
  shader.uniforms.atlasGroundFrames = {value: layout.frames};
  shader.uniforms.atlasGroundRects = {value: layout.rects};
  shader.uniforms.atlasGroundHeights = {value: layout.heights};
  shader.uniforms.atlasGroundPhoto = {value: texture};
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vAtlasGroundWorld;')
    .replace('#include <project_vertex>', `#include <project_vertex>
      vAtlasGroundWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec3 vAtlasGroundWorld;
      uniform vec4 atlasGroundFrames[${count}];
      uniform vec4 atlasGroundRects[${count}];
      uniform vec2 atlasGroundHeights[${count}];
      uniform sampler2D atlasGroundPhoto;`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec2 atlasGroundEN = vec2(vAtlasGroundWorld.x, -vAtlasGroundWorld.z);
      vec2 atlasGroundEye = vAtlasGroundWorld.xz - cameraPosition.xz;
      float atlasGroundDistance2 = dot(atlasGroundEye, atlasGroundEye);
      if (atlasGroundDistance2 < 48400.0) {
        for (int i = 0; i < ${count}; i++) {
          vec2 uv = (atlasGroundEN - atlasGroundFrames[i].xy) * atlasGroundFrames[i].zw;
          if (vAtlasGroundWorld.y < atlasGroundHeights[i].x || vAtlasGroundWorld.y > atlasGroundHeights[i].y ||
              any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) continue;
          vec4 texel = texture2D(atlasGroundPhoto, atlasGroundRects[i].xy + uv * atlasGroundRects[i].zw);
          float fade = 1.0 - smoothstep(80.0, 220.0, sqrt(atlasGroundDistance2));
          diffuseColor.rgb = mix(diffuseColor.rgb, texel.rgb, 0.72 * texel.a * fade);
          break;
        }
      }`);
}

// A renderer with a shared shader registry may supply
// register(material, patchShader, cacheKey) -> unregister. Otherwise chain
// Three's material hooks locally. Calling the disposer releases this texture.
function attach(material, patch, register, key) {
  if (register) return register(material, patch, key) ?? noop;
  const previousCompile = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey;
  const baseKey = previousKey.call(material);
  function compile(shader, renderer) {
    previousCompile.call(this, shader, renderer);
    patch(shader);
  }
  const cacheKey = () => baseKey + '|' + key;
  material.onBeforeCompile = compile;
  material.customProgramCacheKey = cacheKey;
  return () => {
    if (material.onBeforeCompile === compile) material.onBeforeCompile = previousCompile;
    if (material.customProgramCacheKey === cacheKey) material.customProgramCacheKey = previousKey;
  };
}

export function registerAtlasGround(material, originWGS84, courseId, register) {
  if (!courses.has(courseId) || !material?.isMaterial || material.isShaderMaterial ||
      !Number.isFinite(originWGS84?.[0]) || !Number.isFinite(originWGS84?.[1])) return noop;
  let closed = false;
  let texture;
  let detach = noop;
  const dispose = () => {
    if (closed) return;
    closed = true;
    material.removeEventListener('dispose', dispose);
    detach();
    if (texture) texture.dispose();
    material.needsUpdate = true;
  };
  material.addEventListener('dispose', dispose);
  readManifest().then(async manifest => {
    if (closed) return;
    const layout = registration(manifest, courseId, originWGS84);
    const {page, layers} = layout;
    const loaded = await new T.TextureLoader().loadAsync(new URL(page.texture, assetRoot).href);
    if (closed) {
      loaded.dispose();
      return;
    }
    texture = loaded;
    texture.name = page.texture;
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = 4;
    texture.flipY = true;
    texture.onUpdate = () => {
      texture.onUpdate = null;
      performance.mark('atlas-ground-photo-upload', {detail: {
        course: courseId, texture: page.texture, sha256: page.sha256, layers: layers.map(l => [l.tile, l.surface]),
      }});
    };
    const key = 'atlas-ground-albedo-v2-' + layers.length;
    detach = attach(material, shader => patchGround(shader, layout, texture), register, key);
    material.needsUpdate = true;
  }).catch(error => {
    if (!closed) {
      dispose();
      console.warn('Atlas ground imagery unavailable for ' + courseId, error);
    }
  });
  return dispose;
}
