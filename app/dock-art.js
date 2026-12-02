import * as T from '../vendor/three.module.js';
import {Batch, v} from './cast-mesh.js';

// The front pair and the three people along the back rail interleave on a phone.
// Three-racer slips have a wider central berth for the tandem or a long prop.
const full = [
  {x:-2.05, z:.76, phoneX:-1.10, phoneZ:1.54, yaw:.18, slot:1},
  {x:-.32, z:1.09, phoneX:.54, phoneZ:1.55, yaw:-.28, slot:2},
  {x:-3.86, z:-.29, phoneX:-2.05, phoneZ:-3.30, yaw:.22, slot:0},
  {x:1.27, z:.20, phoneX:-.24, phoneZ:-3.33, yaw:-.14, slot:3}
];
const three = [
  {x:-3.03, z:.83, phoneX:-.94, phoneZ:1.48, yaw:.14, slot:1},
  {x:-1.03, z:.02, phoneX:-.80, phoneZ:-3.35, yaw:-.30, slot:2},
  {x:1.23, z:.95, phoneX:.56, phoneZ:1.51, yaw:-.18, slot:3}
];
export const landingHeight = .51;
export const upperLandingHeight = 1.36;
const official = {x:4.20, z:.38, phoneX:2.48, phoneZ:-3.67, yaw:-.34};
// The portrait landing faces the sheltered slips on the port bank. Camera, feet,
// bows and both ends of each painter use the same plan rotation about the apron.
export const portraitYaw = .38, portraitOffset = -.86;
const cs = Math.cos(portraitYaw), sn = Math.sin(portraitYaw);
const pierX = (x,z) => portraitOffset + cs*x + sn*z;
const pierZ = (x,z) => cs*z - sn*x;
function slipBerth(index, count, id) {
  if (id === 'moretti') return official;
  const berth = (count === 4 ? full : three)[index];
  // Prop offsets belong to a particular berth. A new roster grouping can
  // move a rider to the other side of the apron or onto the back landing.
  if (id === 'cafecito' && berth.slot===1) return {...berth, phoneX:-.70};
  if (id === 'charter' && berth.slot===2) return {...berth, phoneX:-1.38, phoneZ:-3.33};
  if (id === 'springbreaker' && berth.slot===3) return {...berth, phoneX:.72};
  if (id === 'euro' && berth.slot===1) return {...berth, phoneX:-.78, phoneZ:1.48};
  return berth;
}

export function berthAt(index, count, id) {
  const b = slipBerth(index, count, id);
  return {...b, phoneX:pierX(b.phoneX,b.phoneZ), phoneZ:pierZ(b.phoneX,b.phoneZ)};
}

export function frameDock(camera, origin, floor, z, t) {
  camera.userData.dockTime = t;
  const phone = camera.aspect < .84;
  const depth = phone ? Math.max(7.85, 4.39 / camera.aspect) : Math.max(6.45, 10.25 / camera.aspect);
  const cx = phone ? -.08 : -1.15;
  const fov = phone ? 53 : 50;
  if (camera.fov !== fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  const eyeX = cx + .055 * Math.sin(t * .18);
  camera.position.set(origin + (phone ? pierX(eyeX,depth) : eyeX),
    floor + (phone ? 3.75 : 2.25), z + (phone ? pierZ(eyeX,depth) : depth));
  camera.lookAt(origin + (phone ? pierX(.03,-.25) : .14),
    floor + (phone ? 1.32 : 1.20), z + (phone ? pierZ(.03,-.25) : -.25));
  return phone;
}

// Bows turn into their own cleats on opposite faces of the working pier.
const moorings = [
  {x:-4.82, z:-2.87, yaw:.70, cleatX:-4.05, cleatZ:-1.53, height:0},
  {x:-1.86, z:-3.05, yaw:.83, cleatX:-.95, cleatZ:-1.52, height:landingHeight},
  {x:1.04, z:-3.12, yaw:.43, cleatX:1.64, cleatZ:-1.52, height:landingHeight},
  {x:2.10, z:2.75, yaw:-1.94, cleatX:2.03, cleatZ:1.54, height:0}
];
const outerTie = {x:.77, z:-5.68, yaw:.45, cleatX:1.42, cleatZ:-4.21, height:upperLandingHeight};
const nearTie = {x:-1.49, z:2.66, yaw:1.88, cleatX:-.14, cleatZ:1.54, height:0};
export const dockTies = [...moorings, nearTie];
const portraitTies = [moorings[0], nearTie, outerTie, moorings[3]].map(tie => ({
  ...tie, x:pierX(tie.x,tie.z), z:pierZ(tie.x,tie.z), yaw:tie.yaw+portraitYaw,
  cleatX:pierX(tie.cleatX,tie.cleatZ), cleatZ:pierZ(tie.cleatX,tie.cleatZ)
}));
export function tieFor(slot, phone) {
  return (phone ? portraitTies : moorings)[slot];
}

// The original four share a production shell. Their docked rigs carry the
// removable work and touring gear on the boarding pad and outside the seat.
const outfitting = new T.MeshStandardMaterial({vertexColors:true, roughness:.49, metalness:.10});
export function dressMooredSki(ski, id) {
  if (!['mick','chains','snowbird','gasparilla'].includes(id)) return;
  const b = new Batch();
  if (id === 'mick') {
    b.loft([[31,26,14,-91],[35,29,15,-91],[50,28,15,-91]],'#718c89');
    b.box(0,51,-91,59,4,32,'#dacbaa');
    for (const x of [-17,17]) {
      b.box(x,53.4,-91,3,1.6,32,'#464e49');
      b.box(x,45,-106.4,3,12,1.4,'#485550');
      b.rod([x,34,-101],[x*1.48,69,-110],5.8,5.8,'#9eb3aa');
    }
    b.rod([-25,66,-110],[-34,112,-120],1.6,1.6,'#6b654e');
  } else if (id === 'snowbird') {
    for (const x of [-16,16]) b.rod([x,32,-64],[x*.9,67,-67],3.4,3.4,'#b3bbb0');
    b.loft([[54,22,6,-65],[66,24,6.2,-67],[71,22,5,-68]],'#e7b9cd');
    b.box(0,67,-61,33,4,1.5,'#f4e8d3');
    for(const x of [-39,39]) {
      b.loft([[31,7,20,-61,x],[36,9,22,-61,x],[45,7.8,18,-62,x]],'#a8d4dc');
      b.box(x,45.4,-62,11,1.5,28,'#e5c0d2');
    }
  } else if (id === 'chains') {
    for (const s of [-1,1]) {
      b.loft([[31,6.5,24,-70,s*38],[38,7,21,-72,s*39],[50,4,12,-79,s*39]],'#bd413a');
      b.box(s*39,50.6,-79,6,1.3,20,'#f1be45');
      for (const dz of [-9,-3,3]) b.box(s*43.4,43.2,-77+dz,2,6,2,'#3e4345',-.22);
    }
  } else {
    // Broad turquoise prow, gold piping and a short swallowtail at the transom.
    for (const s of [-1,1]) {
      b.line([[s*39,37,68],[s*35,40,91],[s*23,44,115],[s*8,44,134]],3.8,3.3,'#deb760');
      b.loft([[38,6,16,96,s*20],[47,6,13,94,s*19],[53,3.8,9,91,s*19]],'#3ba6ae');
    }
    b.rod([23,33,-93],[23,91,-93],2.7,2.7,'#d3ac62');
    b.face([v(23,89,-93),v(23,70,-93),v(49,75,-94),v(41,81,-94),v(52,88,-93)],'#8a4b94');
    b.face([v(52,88,-93),v(41,81,-94),v(49,75,-94),v(23,70,-93),v(23,89,-93)],'#702d7f');
  }
  ski.add(b.mesh('Slip fittings · '+id, outfitting));
}

const lineSection = new T.CylinderGeometry(1, 1, 1, 6, 1, true);
const lineFinish = new T.MeshStandardMaterial({color: 0xa89166, roughness: .94});
const up = new T.Vector3(0, 1, 0);
export function makePainter(ski) {
  const bounds = new T.Box3().setFromObject(ski);
  const eye = new T.Vector3(0, Math.min(.35, bounds.max.y * .37), bounds.max.z - .035);
  const rope = new T.InstancedMesh(lineSection, lineFinish, 5);
  rope.name = 'Bow painter';
  rope.frustumCulled = false;
  rope.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const start = new T.Vector3(), end = new T.Vector3(), prev = new T.Vector3(), point = new T.Vector3();
  const segment = new T.Object3D(), axis = new T.Vector3();
  function update(cleatX, cleatY, cleatZ) {
    ski.localToWorld(start.copy(eye));
    end.set(cleatX, cleatY, cleatZ);
    prev.copy(start);
    for (let i = 0; i < rope.count; i++) {
      const u = (i + 1) / rope.count;
      point.lerpVectors(start, end, u);
      point.y -= .42 * u * (1 - u);
      axis.subVectors(point, prev);
      segment.scale.set(.014, axis.length(), .014);
      segment.position.copy(prev).lerp(point, .5);
      segment.quaternion.setFromUnitVectors(up, axis.normalize());
      segment.updateMatrix();
      rope.setMatrixAt(i, segment.matrix);
      prev.copy(point);
    }
    rope.instanceMatrix.needsUpdate = true;
  }
  return {rope, update};
}

// Multiply a feathered occlusion patch into the grain directly under each sole.
// Using the planted ankle positions also gives the two-up crew four contacts.
const contactFinish = new T.MeshBasicMaterial({
  vertexColors: true, transparent: true, blending: T.MultiplyBlending, depthWrite: false
});
export function groundFeet(figure) {
  figure.updateMatrixWorld(true);
  const pos = [], color = [], indices = [], local = new T.Vector3();
  figure.traverse(foot => {
    if (!/^Foot -?1$/.test(foot.name)) return;
    figure.worldToLocal(foot.getWorldPosition(local));
    const base = pos.length / 3, sides = 16;
    for (const [radius, value] of [[0,.21],[.51,.30],[.76,.56],[1,1]]) {
      for (let i = 0; i < sides; i++) {
        const a = i * 2 * Math.PI / sides;
        pos.push(local.x + .195 * radius * Math.cos(a), .008, local.z + .038 + .285 * radius * Math.sin(a));
        color.push(value, value, value);
      }
    }
    for (let ring = 0; ring < 3; ring++) for (let i = 0; i < sides; i++) {
      const a = base + ring * sides + i, b = base + ring * sides + (i + 1) % sides;
      indices.push(a,b,b+sides, a,b+sides,a+sides);
    }
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(color, 3));
  geometry.setIndex(indices);
  const contact = new T.Mesh(geometry, contactFinish);
  contact.name = 'Sole contact';
  contact.raycast = () => {};
  figure.add(contact);
}

export function pierLighting(scene, origin, floor, z) {
  const key = new T.SpotLight();
  const bounce = new T.PointLight();
  const rim = new T.PointLight();
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, {near: .35, far: 25});
  key.shadow.normalBias = .007;
  key.shadow.bias = -.00015;
  key.penumbra = .40;
  key.angle = .95;
  key.distance = 25;
  key.target.position.set(origin, floor+.5, z);
  scene.add(key, key.target, bounce, rim);
  return state => {
    const night = state === 'night', low = state === 'sunset';
    key.position.set(origin - (night ? 4.9 : 6.5), floor + (night ? 4.25 : low ? 4.1 : 6.7), z + (night ? 2.75 : 5.1));
    key.color.setHex(night ? 0xffdfa5 : low ? 0xffca87 : 0xfff0d8);
    key.intensity = night ? 92 : low ? 187 : 330;
    bounce.position.set(origin+1.30, floor+3.45, z+4.2);
    bounce.color.setHex(night ? 0xffdfbb : 0xcce9f1);
    bounce.distance = 15;
    bounce.intensity = night ? 49 : 7;
    rim.position.set(origin+(night?4.70:5.60), floor+(night?4.20:1.95), z+(night?-.65:-.75));
    rim.color.setHex(night ? 0xc4dae7 : 0xffedce);
    rim.distance = 11;
    rim.intensity = night ? 27 : 7;
    key.penumbra = .40;
    if (state === 'dawn') {
      // The pier spot lifts faces and supplies contact shadows. Its horizontal
      // bearing follows the rebuilt world's sun whenever the live clock changes.
      const dir = (scene.parent || scene).getObjectByName('Gulf sky').material.uniforms.sunDir.value;
      const reach = 7.6 / Math.hypot(dir.x,dir.z);
      key.position.set(origin+reach*dir.x,floor+3.6,z+reach*dir.z);
      key.color.setHex(0xffdbbf);
      key.intensity = 116;
      key.penumbra = .78;
      bounce.color.setHex(0xc6dcf0);
      bounce.intensity = 14;
      rim.color.setHex(0xc7d9e9);
    }
  };
}
