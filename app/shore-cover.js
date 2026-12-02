// Station and depth are metres in the Eureka GIS frame. No image enters the scene.
import * as THREE from '../vendor/three.module.js';
import evidence from '../data/authoring/eureka-cover.json' with {type:'json'};

const tau = Math.PI*2;
const clamp = THREE.MathUtils.clamp;

function noise(cell, side, salt) {
  let h = Math.imul(cell+104729, 1597334677) ^ Math.imul(side+salt*97, 2246822519);
  h = Math.imul(h ^ h>>>16, 3266489917);
  return ((h ^ h>>>13)>>>0)/4294967296;
}

function field(s, side, width, salt) {
  const cell = Math.floor(s/width), t = s/width-cell;
  return THREE.MathUtils.lerp(noise(cell,side,salt),noise(cell+1,side,salt),t*t*(3-2*t));
}

// Index the two banks separately. A bin may touch a GIS lip or span a chunk
// boundary. Test its exact interval before using any of its observations.
export function eurekaCover(course, data=evidence) {
  if (course.source?.objectId!==data.courseId || course.source.geometrySha256!==data.geometrySha256) return null;
  if (course.origin?.lon!==data.origin.lon || course.origin?.lat!==data.origin.lat ||
      course.projection?.forwardBearingDegTrue!==data.projection.forwardBearingDegTrue ||
      course.length!==data.length) return null;
  const bins = [new Map(),new Map()];
  for (const row of data.segments) {
    const bank = bins[row.bank==='west'?0:1];
    for (let i=Math.floor(row.startS/16); i<Math.ceil(row.endS/16); i++) {
      const entries = bank.get(i) || [];
      entries.push(row);
      bank.set(i,entries);
    }
  }
  return (s,side)=>{
    const rows = bins[side<0?0:1].get(Math.floor(s/16));
    const segment = rows?.find(row=>row.startS<=s && s<row.endS);
    const photo = data.photoChecks.find(p=>p.influenceS[0]<=s && s<=p.influenceS[1]);
    const photoBank = photo?.bank[side<0?'west':'east'];
    const fadeDistance = photo?.view==='north'?photo.influenceS[1]-s:s-(photo?.influenceS[0]??s);
    const weight = photo?THREE.MathUtils.smoothstep(fadeDistance,0,28):0;
    return {toe:segment?.toe,inland:segment?.inland,photo:photoBank,weight};
  };
}

function smoothCover(sample) {
  return sample?Math.max(0,sample.smooth-.60*sample.rough):0;
}

export function retainCoverPlant(sample, band, kind, s, d, side) {
  const measured = sample[band];
  if (!measured || kind==='roots' || kind==='straw') return true;
  // An upper-layer photo crop does not resolve a specific lawn or root position.
  // Retain the photographed fringe in the near field when RGB is ambiguous.
  const thinning = smoothCover(measured)*(1-sample.weight*(band==='toe'?.85:.40));
  return noise(Math.round(s*29+d*11),side,83) >= thinning*(kind.startsWith('reed')?.60:.92);
}

export function foliageExposure(sample, band) {
  const aerial = sample[band], crop = sample.photo?.[band];
  let gain = aerial?clamp(.95+.15*aerial.smooth-.23*aerial.rough,.74,1.10):1;
  if (crop) gain=THREE.MathUtils.lerp(gain,clamp(.67+crop.medianLuma*.92,.72,1.13),sample.weight);
  return gain;
}

// Independent seeds preserve each clump across streaming, and on both sides of
// a chunk boundary. Subordinate stems share a drift direction and moisture pocket.
export function plantCover(s0,s1,side,styleAt,coverAt,plant) {
  const step=4.6;
  for (let cell=Math.floor(s0/step)-1; cell<=Math.floor(s1/step)+1; cell++) {
    const pick = salt=>noise(cell,side,salt);
    const center = (cell+.12+.76*pick(1))*step;
    const patch = field(center,side,17,3);
    const cover = coverAt(center,side), style=styleAt(center,side);
    const {photo,weight,toe,inland}=cover;
    const reed=photo?.toe.form==='reed-wall'?weight:0;
    const skirt=photo?.toe.form==='low-shrub' || photo?.toe.form==='shaded-scrub'?weight:0;
    const overhang=photo?.toe.form==='overhang'?weight:0;
    const palms=photo?.inland.form==='palm-clump'?weight:0;
    const rough=toe?.rough??0, smooth=smoothCover(toe);
    const density=clamp(.24+.26*style.brush+.17*style.wood+.38*patch+.75*rough-.88*smooth,0,1);
    const emit=(kind,s,d,w,h,l,angle)=>{
      if (s>=s0 && s<s1) plant(kind,s,d,w,h,l,angle);
    };
    const yaw=pick(2)*tau;
    if (pick(4)<Math.max(density,.96*skirt,.78*overhang)) {
      // Broad crouching lobes root in the slope; one skirts the water and one
      // climbs behind it, disguising the space beneath the next tree canopy.
      const run=2+Math.floor(2.1*skirt+rough+patch);
      for (let k=0;k<run;k++) {
        const s=center+(pick(8+k)-.5)*5.1;
        const d=.38+pick(14+k)*(1.45+1.7*(1-skirt));
        const width=.66+.46*patch+.35*skirt+.40*pick(19+k);
        emit('shrub0',s,d,width,.46+.49*patch+.18*overhang,width*(.79+.31*pick(24+k)),yaw+k*.59);
      }
      const toeWidth=.87+.62*patch;
      emit('shrub1',center+.8,2.8+pick(30)*2.1,toeWidth,.64+.52*patch+overhang*.37,toeWidth,yaw+.9);
    }
    if (pick(31)<Math.max(reed,.16*style.reed+.24*rough-.4*smooth)) {
      // Reeds overlap across the slope in a ribbon of uneven height and width.
      const count=3+Math.round(6*reed);
      for (let k=0;k<count;k++) {
        const s=center+(pick(36+k)-.5)*5.8;
        const d=.14+pick(48+k)*(1.0+1.45*reed);
        const size=.71+.47*pick(60+k);
        emit(k%3===0?'reed0':'reed2',s,d,size*(1.04+.38*reed),
          size*(.50+.64*reed+.42*patch),size,yaw+k*.27);
      }
    }
    const wood=clamp((inland?.rough??0)*1.5,0,1);
    if (pick(73)<Math.max(palms*(.20+.31*patch),wood*.47)) {
      const tall=.91+.29*pick(74);
      const d=7.7+pick(75)*5.3;
      if (palms>.4) {
        emit('palm1',center,d,tall,tall*(1.09+.32*patch),tall,yaw);
        emit('palm1',center+1.1,d+2,.79,.93+.24*patch,.85,yaw+1.4);
      } else {
        emit('shrub1',center,d,1.60+wood,1.36+.8*wood,1.52+wood,yaw);
      }
      emit('banana',center+.56,d-2,1.0+.28*patch,.91,1.32,yaw+1.0);
      emit('shrub0',center-1.3,d-3,1.40,.97,1.72,yaw-.6);
    }
    if (pick(80)<.18+.24*smooth+.23*reed) {
      emit('straw',center,.89+pick(81)*2.75,1.25+.95*patch,.7+.45*patch,1.5,yaw);
    }
  }
}

// Fill the photographed north shoulder using roots already seated by
// dressCrossing. This follows the sloped sod mesh when the railing is revised.
export function layVergeStraw(put, scene, northEdgeS, straw) {
  const m=new THREE.Matrix4(), root=new THREE.Vector3();
  scene.getObjectByName('Eureka crossing shoulders')?.traverse(mesh=>{
    const indices=mesh.userData.vergeIndices;
    if (!indices || mesh.geometry===straw) return;
    mesh.updateWorldMatrix(true,false);
    for (let j=0;j<mesh.count;j++) {
      mesh.getMatrixAt(j,m);
      root.setFromMatrixPosition(m).applyMatrix4(mesh.matrixWorld);
      const {x,y,z}=root;
      if (x<4.3 || x>7.18 || -z<northEdgeS-1.55 || -z>northEdgeS+2.65) continue;
      const i=indices[j], pocket=field(-z+x*.55,1,.37,126);
      if (noise(i,1,125)>.37+.40*pocket) continue;
      const size=.55+.36*pocket;
      put('straw',x,y+.002,z,size,.45+.25*noise(i,1,127),size,
        .54+.54*pocket+1.24*(noise(i,1,128)-.5));
    }
  });
}

// Open, double-sided ribbons with folded midribs. Most blades bend and finish
// near the soil. Crossed flattened blades interlock at photo foreground scale.
export function tangledStraw() {
  const pos=[],rgb=[],idx=[];
  const palette=[0xab975e,0xb5a370,0x928653,0x7c7845,0x9b804c,0xb8a881];
  const rootColor=new THREE.Color(0x635637), col=new THREE.Color(), tip=new THREE.Color();
  for (let blade=0;blade<28;blade++) {
    const pick=k=>noise(blade,1,k), a=(pick(1)-.5)*2.55+(blade%5===0?2.55:0);
    const dx=Math.cos(a),dz=Math.sin(a), x=(pick(2)-.5)*.31,z=(pick(3)-.5)*.26;
    const reach=.15+pick(4)*.37, rise=.06+.17*pick(5), curl=(pick(6)-.5)*.19;
    const bladeWidth=.003+.008*pick(7);
    const start=pos.length/3;
    tip.setHex(palette[blade%palette.length]);
    for(const [j,t] of [0,.40,.73,1].entries()) {
      const midX=x+dx*reach*t-dz*curl*t*t, midZ=z+dz*reach*t+dx*curl*t*t;
      const y=rise*(Math.sin(t*Math.PI*.94)+t*(blade%6===0?.65:.13));
      const width=bladeWidth*(1-t*.98);
      col.copy(rootColor).lerp(tip,.24+.76*t);
      for (const sign of [-1,1]) {
        pos.push(midX+dz*width*sign,y+width*.5*sign,midZ-dx*width*sign);
        rgb.push(col.r,col.g,col.b);
      }
      const i=start+j*2;
      if (j) idx.push(i-2,i-1,i,i,i-1,i+1);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  g.setIndex(idx);g.computeVertexNormals();g.computeBoundingSphere();
  return g;
}
