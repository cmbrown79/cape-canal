import * as T from '../vendor/three.module.js';

const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));

// r160 keys programs by output color space. The screen uses sRGB, while the
// planar mirror and packed spot-shadow depth run on linear render targets.
export async function warmDock(renderer, scene, camera, mark) {
  const linear = new T.WebGLRenderTarget(1, 1, {depthBuffer:false});
  const depthScene = new T.Scene(), surfaces = [], reflections = [], depths = [];
  const depthMaterials = new Map(), textures = new Set();
  const initialPrograms = new Set(renderer.info.programs);
  const parallel = renderer.extensions.has('KHR_parallel_shader_compile');

  scene.traverseVisible(mesh => {
    if (mesh.isLight) depthScene.add(mesh.clone(false));
    if (!mesh.isMesh) return;
    surfaces.push(mesh);
    if (!mesh.material.uniforms?.mirrorMap) reflections.push(mesh);
    else {
      for (const uniform of Object.values(mesh.material.uniforms)) {
        const texture = uniform.value;
        if (texture?.isTexture && !texture.isRenderTargetTexture) textures.add(texture);
      }
    }
    if (!mesh.castShadow) return;
    // WebGLShadowMap selects a separate depth material and passes a fogless
    // scene to renderBufferDirect. Preserve instancing, UVs and morph attributes.
    const source = mesh.material;
    let packed = depthMaterials.get(source);
    if (!packed) {
      packed = new T.MeshDepthMaterial({
        depthPacking:T.RGBADepthPacking,
        side:source.shadowSide ?? (source.side === T.DoubleSide ? T.DoubleSide : source.side === T.FrontSide ? T.BackSide : T.FrontSide),
        map:source.map ?? null, alphaMap:source.alphaMap ?? null, alphaTest:source.alphaTest
      });
      depthMaterials.set(source, packed);
    }
    const sample = mesh.isInstancedMesh ? new T.InstancedMesh(mesh.geometry, packed, 0) : new T.Mesh(mesh.geometry, packed);
    if (mesh.isInstancedMesh) sample.instanceColor = mesh.instanceColor;
    depths.push(sample);
  });

  function dispose() {
    linear.dispose();
    for (const material of depthMaterials.values()) material.dispose();
  }

  async function submit(label, meshes, target, lights) {
    mark(label+'-start');
    let i = 0;
    while (i < meshes.length) {
      await nextFrame();
      const previous = renderer.getRenderTarget(), until = performance.now() + 4;
      try {
        if (previous !== target) renderer.setRenderTarget(target);
        do {
          renderer.compile(meshes[i++], camera, lights);
        } while (i < meshes.length && performance.now() < until);
      } finally {
        if (previous !== target) renderer.setRenderTarget(previous);
      }
    }
    mark(label+'-end');
  }

  try {
    await submit('canvas-submit', surfaces, null, scene);
    await submit('mirror-submit', reflections, linear, scene);
    await submit('depth-submit', depths, linear, depthScene);
    // Boot has already uploaded the timber, cloud and sign images. The water
    // samples additional textures that its lightweight shader never binds.
    for (const texture of textures) {
      if (texture.image && texture.version > 0) renderer.initTexture(texture);
    }
    renderer.getContext().flush();
    const pending = renderer.info.programs.filter(p => !initialPrograms.has(p));
    const count = pending.length;
    mark('programs-submitted', {detail:{count, parallel}});
    while (pending.length) {
      await nextFrame();
      const until = performance.now() + 4;
      for (let i = pending.length - 1; i >= 0; i--) {
        const program = pending[i];
        if (program.isReady()) {
          // r160 defers uniform and attribute discovery to the first draw.
          // Its compileAsync also checks only the last variant per material.
          program.getUniforms();
          pending.splice(i, 1);
          if (!parallel) break;
        }
        if (performance.now() >= until) break;
      }
    }
    // Keep the packed programs referenced until Three's own depth material has
    // drawn the first shadow. Releasing their temporary owners earlier evicts them.
    return dispose;
  } catch (error) {
    dispose();
    throw error;
  }
}

export function firstDockDraw(renderer, scene, camera, mark) {
  const shadows = renderer.shadowMap, depth = shadows.render;
  const water = scene.getObjectByName('GIS water surface'), mirror = water?.onBeforeRender;
  let measuredShadow = false;
  shadows.render = function (...args) {
    if (measuredShadow) return depth.apply(this, args);
    measuredShadow = true;
    mark('first-shadow-start');
    try { return depth.apply(this, args); }
    finally { mark('first-shadow-end'); }
  };
  if (water) water.onBeforeRender = function (...args) {
    mark('first-mirror-start');
    try { return mirror.apply(this, args); }
    finally { mark('first-mirror-end'); }
  };
  const count = renderer.info.programs.length;
  mark('first-color-start');
  try {
    renderer.render(scene, camera);
  } finally {
    shadows.render = depth;
    if (water) water.onBeforeRender = mirror;
    mark('first-color-end', {detail:{newPrograms:renderer.info.programs.length - count}});
  }
}
