import * as THREE from '../vendor/three.module.js';

// Only the world sky, lights and banks opt in. In particular the sampled water
// and the race's surface effects can never draw into this texture.
const reflectionLayer = 29;
const flipY = new THREE.Matrix4().makeScale(1,-1,1);
const up = new THREE.Vector3(0,1,0);

export function createFreshReflection(scene, uniforms) {
  const mirror = new THREE.PerspectiveCamera();
  mirror.layers.set(reflectionLayer);
  mirror.matrixAutoUpdate = false;
  const plane = new THREE.Plane(), clip = new THREE.Vector4(), corner = new THREE.Vector4();
  const captureMatrix = new THREE.Matrix4(), lastPose = new THREE.Matrix4(), lastLens = new THREE.Matrix4();
  const activeViewport = new THREE.Vector4();
  let target, lastRenderer, lastTime, lastRevision, lastCapture = -Infinity, capturing = false;

  let preparedPrograms;
  function update(t, camera, renderer, revision, preparePrograms) {
    if (capturing) return;
    if (!renderer || !camera?.isPerspectiveCamera || camera.isArrayCamera) {
      uniforms.mirrorReady.value = 0;
      return;
    }
    camera.updateWorldMatrix(true,false);
    if (camera.matrixWorld.elements[13] <= .025) {
      uniforms.mirrorReady.value = 0;
      return;
    }
    const now = performance.now();
    if (uniforms.mirrorReady.value && renderer === lastRenderer) {
      if (now-lastCapture < 1000/12) return;
      // A pinned shot can finish streaming banks and image atlases after its first frame.
      if (t === lastTime && revision === lastRevision && lastPose.equals(camera.matrixWorld)
          && lastLens.equals(camera.projectionMatrix)) return;
    }

    const aspect = camera.aspect;
    const h = Math.min(480,480/aspect,Math.sqrt(110592/aspect));
    const width = Math.max(1,Math.floor(h*aspect)), height = Math.max(1,Math.floor(h));
    if (!target) {
      target = new THREE.WebGLRenderTarget(width,height,{stencilBuffer:false, minFilter:THREE.LinearFilter});
      target.texture.name = 'Eureka sky and banks';
      if (renderer.capabilities.isWebGL2 || renderer.extensions.has('WEBGL_depth_texture')) {
        target.depthTexture = new THREE.DepthTexture(width,height,THREE.UnsignedShortType);
      }
    } else if (width !== target.width || height !== target.height) target.setSize(width,height);

    // Reflect the eye and basis in world Y, then flip camera-local Y to keep a
    // right-handed camera. The projective lookup also works looking south or rolled.
    mirror.matrix.multiplyMatrices(flipY,camera.matrixWorld).multiply(flipY);
    mirror.updateMatrixWorld(true);
    mirror.near = camera.near; mirror.far = camera.far;
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    const m = mirror.projectionMatrix.elements;
    // Overscan gives the wind-distorted samples room at the edges of the main view.
    m[0] *= .84; m[5] *= .84; m[8] *= .84; m[9] *= -.84;
    captureMatrix.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
    // Replace the near plane with the water plane. Rays start under the canal,
    // pass through submerged soil and only then see the above-water silhouettes.
    plane.set(up,.015).applyMatrix4(mirror.matrixWorldInverse);
    clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
    corner.set((Math.sign(clip.x)+m[8])/m[0],(Math.sign(clip.y)+m[9])/m[5],-1,(1+m[10])/m[14]);
    const denominator = clip.dot(corner);
    if (denominator <= .00001) { uniforms.mirrorReady.value = 0; return; }
    clip.multiplyScalar(2/denominator);
    m[2] = clip.x; m[6] = clip.y; m[10] = clip.z+1; m[14] = clip.w;
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();

    const previous = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    // A compositor can override a bound target's rectangles via setViewport /
    // setScissor. The ordinary ride draws to the canvas and needs no GL queries.
    let scissorBox, scissorEnabled;
    if (previous) {
      renderer.getCurrentViewport(activeViewport);
      const gl = renderer.getContext();
      scissorBox = gl.getParameter(gl.SCISSOR_BOX);
      scissorEnabled = gl.isEnabled(gl.SCISSOR_TEST);
    }
    const xr = renderer.xr.enabled, shadows = renderer.shadowMap;
    const autoShadow = shadows.autoUpdate, pendingShadow = shadows.needsUpdate;
    const autoClear = renderer.autoClear, color = renderer.autoClearColor, depth = renderer.autoClearDepth;
    capturing = true;
    try {
      renderer.xr.enabled = false;
      shadows.autoUpdate = shadows.needsUpdate = false;
      renderer.autoClear = renderer.autoClearColor = renderer.autoClearDepth = true;
      renderer.setRenderTarget(target);
      if(preparePrograms && (preparedPrograms!==preparePrograms || renderer!==lastRenderer)) {
        preparePrograms(renderer,mirror);
        preparedPrograms=preparePrograms;
      }
      renderer.render(scene,mirror);
      uniforms.mirrorMap.value = target.texture;
      uniforms.mirrorDepth.value = target.depthTexture;
      uniforms.depthReady.value = Number(!!target.depthTexture);
      const inv = mirror.projectionMatrixInverse.elements;
      uniforms.mirrorInvW.value.set(inv[3],inv[7],inv[11],inv[15]);
      uniforms.mirrorMatrix.value.copy(captureMatrix);
      uniforms.mirrorReady.value = 1;
      lastPose.copy(camera.matrixWorld); lastLens.copy(camera.projectionMatrix);
      lastTime = t; lastCapture = now; lastRevision = revision; lastRenderer = renderer;
    } finally {
      renderer.autoClear = autoClear; renderer.autoClearColor = color; renderer.autoClearDepth = depth;
      shadows.autoUpdate = autoShadow; shadows.needsUpdate = pendingShadow;
      renderer.xr.enabled = xr;
      if (previous) {
        const viewport = previous.viewport.clone(), scissor = previous.scissor.clone(), test = previous.scissorTest;
        previous.viewport.copy(activeViewport); previous.scissor.fromArray(scissorBox);
        previous.scissorTest = scissorEnabled;
        try {
          renderer.setRenderTarget(previous,face,mip);
        } finally {
          previous.viewport.copy(viewport); previous.scissor.copy(scissor); previous.scissorTest = test;
        }
      } else {
        // Rebind canvas rectangles at the renderer's own device pixel ratio.
        renderer.setRenderTarget(null,face,mip);
      }
      capturing = false;
    }
  }

  return {
    include(object) { object.layers.enable(reflectionLayer); },
    update,
    dispose() {
      uniforms.mirrorReady.value = uniforms.depthReady.value = 0;
      uniforms.mirrorMap.value = uniforms.mirrorDepth.value = null;
      target?.dispose();
    }
  };
}
