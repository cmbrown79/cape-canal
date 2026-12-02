import * as THREE from '../vendor/three.module.js';

// Two low ripples catch the warning colours where the west bank meets water.
// They spread away from the animal's push-off point as the lead ski closes.
export function gatorWaterline(parent, bank, surfaceAt, groundAt) {
  const rows = 31, strips = 2, width = 3;
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.Float32BufferAttribute(rows * strips * width * 3, 3).setUsage(THREE.DynamicDrawUsage);
  const color = new THREE.Float32BufferAttribute(rows * strips * width * 4, 4).setUsage(THREE.DynamicDrawUsage);
  const index = [];
  for (let strip = 0; strip < strips; strip++) {
    for (let row = 1; row < rows; row++) {
      for (let j = 1; j < width; j++) {
        const k = (strip * rows + row) * width + j;
        index.push(k - width - 1, k - width, k, k - width - 1, k, k - 1);
      }
    }
  }
  geometry.setIndex(index);
  geometry.setAttribute('position', position);
  geometry.setAttribute('color', color);
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false,
    side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Gator bank warning';
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  parent.add(mesh);
  const warm = new THREE.Color(0xff9944), hot = new THREE.Color(0xff3d7f);
  const foam = new THREE.Color(0xc2b7a9), tint = new THREE.Color();

  function update(pose, leadStation, t) {
    const charge = THREE.MathUtils.smoothstep(leadStation - pose.station, -60, -12);
    const leaving = THREE.MathUtils.smoothstep(leadStation - pose.station, 0, 11);
    mesh.visible = pose.dive === 0 && charge > .006 && leaving < 1;
    if (!mesh.visible) return;
    for (let strip = 0; strip < strips; strip++) {
      // The outer ridge travels with the jaw as it leaves the bank. The
      // inner ripple spends itself on the mud at the original push-off.
      const travel = strip === 1 ? pose.release : 0;
      const jaw = pose.points[pose.points.length - 1];
      const x0 = THREE.MathUtils.lerp(bank.x, jaw.x, travel);
      const z0 = THREE.MathUtils.lerp(bank.z, -jaw.s, travel);
      const dx = THREE.MathUtils.lerp(bank.dx, Math.cos(pose.yaw), travel);
      const dz = THREE.MathUtils.lerp(bank.dz, -Math.sin(pose.yaw), travel);
      const cooling = strip === 1 ? 1 - leaving : 1 - THREE.MathUtils.smoothstep(pose.release, .08, .82);
      const load = Math.max(pose.warning, Math.min(1, charge * 6)) * cooling;
      tint.lerpColors(warm, hot, charge).lerp(foam, travel * .60 + leaving * .35);
      const phase = (t * 1.47 + strip / strips) % 1;
      const pulse = Math.sin(Math.PI * phase);
      for (let row = 0; row < rows; row++) {
        const across = 2 * row / (rows - 1) - 1;
        const arch = Math.sqrt(Math.max(0, 1 - across * across));
        const along = across * THREE.MathUtils.lerp(2.8 + 4.7 * phase, 1.9, travel);
        const crest = THREE.MathUtils.lerp(.33 + (2.9 + 6.1 * phase) * arch, -1.3 + 2.05 * arch, travel);
        const fleck = .75 + .25 * Math.sin(along * 4.1 + 1.8 * t);
        const height = (.16 + .87 * load) * pulse * arch * fleck * (1 - .92 * travel);
        const opacity = load * (.45 + .55 * pulse) * arch * (1 - .46 * travel);
        const halfWidth = THREE.MathUtils.lerp(.36 + .76 * charge, .12, travel);
        for (let j = 0; j < width; j++) {
          const normal = crest + (j - 1) * halfWidth * arch;
          const x = x0 + dx * normal - dz * along;
          const z = z0 + dz * normal + dx * along;
          const water = surfaceAt(x, z, t);
          const dry = groundAt?.(x, z);
          const k = (strip * rows + row) * width + j;
          position.setXYZ(k, x, Math.max(water, dry ?? water) + .038 + (j === 1 ? height : 0), z);
          color.setXYZW(k, tint.r, tint.g, tint.b, j === 1 ? opacity : j === 2 ? opacity * .28 : 0);
        }
      }
    }
    position.needsUpdate = color.needsUpdate = true;
  }
  return {mesh, update, dispose() { geometry.dispose(); material.dispose(); }};
}
