import * as T from '../vendor/three.module.js';
import { QRCode, QRErrorCorrectLevel } from '../vendor/sponsor-qr.js';
import { boxingPlaceholder, sponsorPayload } from './sponsor-links.js';

function drawCode(ctx, payload, x, y, available) {
  const qr = new QRCode(0, QRErrorCorrectLevel.M);
  qr.addData(payload);
  qr.make();
  const count = qr.getModuleCount(), unit = Math.floor(available / (count + 8));
  const size = unit * (count + 8);
  x += Math.floor((available - size) / 2);
  ctx.fillStyle = '#fff';
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = '#000';
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) ctx.fillRect(x + (col + 4) * unit, y + (row + 4) * unit, unit, unit);
    }
  }
}

function drawCopy(ctx, copy, x, width, top, height, maxFont) {
  let lines, size = maxFont;
  for (; size >= 16; size -= 2) {
    ctx.font = 'bold ' + size + 'px Arial, sans-serif';
    lines = [];
    let line = '';
    for (const word of copy.split(/\s+/)) {
      const next = line ? line + ' ' + word : word;
      if (line && ctx.measureText(next).width > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
    if (lines.length * size * 1.06 <= height) break;
  }
  const lineHeight = size * 1.06;
  const y = top + (height - lines.length * lineHeight) / 2;
  lines.forEach((line, i) => ctx.fillText(line, x, y + i * lineHeight, width));
}

function boardTexture(id, slot) {
  const boxing = id === 'boxing';
  const canvas = document.createElement('canvas');
  canvas.width = 1080; canvas.height = 440;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = boxing ? '#080808' : '#f5e9c8';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = boxing ? '#fff' : '#193f43';
  ctx.textBaseline = 'top';
  const payload = sponsorPayload(id, slot, new URL('../sponsor/', import.meta.url));
  const width = payload ? 640 : 978;
  const footer = boxing ? (slot.name || 'Gym pending') + '  /  ' + (slot.phone || 'Phone pending') : slot.phone;
  drawCopy(ctx, slot.copy, 42, width, 28, footer ? 306 : 378, boxing ? 97 : 92);
  if (footer) {
    ctx.font = 'bold 32px Arial, sans-serif';
    ctx.fillText(footer, 43, 367, width);
  }
  if (payload) {
    drawCode(ctx, payload, 697, 21, 365);
    ctx.fillStyle = boxing ? '#fff' : '#193f43';
    ctx.textAlign = 'center'; ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillText(payload === boxingPlaceholder ? 'Signup pending' : 'Scan to sign up', 879, 386, 350);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// Positions use the course's x/station metre frame. Each placement is a
// temporary race board. Unlisted courses have no sponsor inventory on shore.
export function installSponsorBoards(parent, course, inventory) {
  const group = new T.Group();
  group.name = 'Sponsor inventory';
  for (const site of inventory?.placements ?? []) {
    if (site.course !== course.id) continue;
    const slot = inventory.slots?.[site.slot];
    if (!slot || slot.reserved || !slot.copy?.trim()) continue;
    const board = new T.Group();
    board.name = 'Sponsor board ' + site.slot;
    board.position.set(site.x, site.ground ?? 0, -site.s);
    board.rotation.y = site.yaw;
    const height = site.width * 440 / 1080, bottom = 2.7;
    const backing = new T.MeshLambertMaterial({color:0x434b48});
    const post = new T.MeshLambertMaterial({color:0x69594b});
    function block(material, x, y, z, w, h, depth) {
      const mesh = new T.Mesh(new T.BoxGeometry(w,h,depth), material);
      mesh.position.set(x,y,z);
      board.add(mesh);
    }
    for (const side of [-1,1]) block(post,side*site.width*.32,(bottom+height)/2,-.23,.23,bottom+height,.25);
    block(backing,0,bottom+height/2,-.12,site.width+.12,height+.12,.18);
    const face = new T.Mesh(new T.PlaneGeometry(site.width,height),
      new T.MeshBasicMaterial({map:boardTexture(site.slot,slot),toneMapped:false}));
    face.position.y = bottom+height/2;
    face.name = board.name + ' face';
    board.add(face); group.add(board);
  }
  if (group.children.length) parent.add(group);
  return group;
}

export function disposeSponsorBoards(group) {
  group.removeFromParent();
  const materials = new Set();
  group.traverse(mesh => {
    mesh.geometry?.dispose();
    if (mesh.material) materials.add(mesh.material);
  });
  for (const material of materials) {
    material.map?.dispose();
    material.dispose();
  }
}
