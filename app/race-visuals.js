import {effectSpeed} from './race-pace.js';
import {boardingDeckY} from './canal-levels.js';
import {fitRaceMount,mountRegistration} from './race-mount.js';
import {applyFinish,readFinish} from './tattoo-finish.js';
import {tideContact} from './old-water-race.js';
import {raceSpecialVisuals} from './race-special-visuals.js';
import {pickupModel,pickupPose,createPickupVisuals} from './pickup-visuals.js';
import {displayCase} from './display-case.js';
import {isPickup} from './race-pickups.js';
import {finishProfile,finishSpan} from './wet-structures.js';
import * as THREE from '../vendor/three.module.js';
import { makeRider, makeSki } from './cast.js';
import {hullWake,wakeLifetime,wakeShoulder} from './race-wake.js';
import {createAtlasNavigation} from './atlas-navigation.js';
import {draftWind} from './draft-wind.js';
import {slipstreamVisuals} from './slipstream-visuals.js';
import {mountGator,gatorFlex} from './gator-motion.js';
import {gatorWaterline} from './gator-waterline.js';
import {wedgeHeight} from './ramp-ride.js';
import {makeRampModels,lifeRingPaint} from './ramp-models.js';
import {mountedTrickPose,trickEnvelope} from './trick-pose.js';
import {waveHeight} from './waves.js';
import {attachSignature,signatureContactAge} from './signature.js';
import {strikePhase,strikeDuration} from './race-combat.js';
import {windUp,overshoot,followThrough,rebound} from './strike-motion.js';
import {resolveRider} from './roster.js';
import {FIXED_STEP,raceChannelAt} from './race.js';

const TAU = Math.PI * 2;
const actorScale = 1.68;
const standardHull = {stern:1.19*actorScale, chine:.43*actorScale};
const clamp = THREE.MathUtils.clamp;
const mix = THREE.MathUtils.lerp;
const ink = 0x283239, ivory = 0xffeed0, steel = 0x728487;
const timber = [0x986943, 0xb08050, 0x9f744b, 0xae8154, 0x8c623f];
const ringColors = [0xf04737, 0xffc63a, 0x63bb43];
const foamColors = [0xfff9e8, 0xe6f3ed, 0xc6e0df, 0xadcfd0];
function noise(i) {
  const v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

// Each prop is a single vertex-painted mesh, including its hardware and markings.
class Model {
  constructor(parts, indexedPrimitives=false) {
    this.parts = parts;
    this.indexedPrimitives = indexedPrimitives;
    this.positions = [];
    this.colors = [];
    this.indices = [];
    this.color = new THREE.Color();
    this.vertex = new THREE.Vector3();
  }
  face(points, color) {
    const base = this.positions.length / 3;
    this.color.setHex(color);
    for (const p of points) {
      this.positions.push(...p);
      this.colors.push(this.color.r, this.color.g, this.color.b);
    }
    for (let i = 2; i < points.length; i++) this.indices.push(base, base+i-1, base+i);
  }
  primitive(geometry, color, x, y, z, w, h, d, rx=0, ry=0, rz=0) {
    const pos = geometry.attributes.position;
    const index = geometry.index;
    const matrix = this.parts.transform;
    matrix.position.set(x,y,z); matrix.rotation.set(rx,ry,rz); matrix.scale.set(w,h,d);
    matrix.updateMatrix();
    const count = index ? index.count : pos.count;
    // Flat-shaded paint derives its facet normals from the displaced triangle.
    // The fixed beds can reuse primitive vertices for every adjacent facet.
    const shared = this.indexedPrimitives && index;
    const base = this.positions.length/3;
    this.color.setHex(color);
    for (let i=0; i<(shared ? pos.count : count); i++) {
      this.vertex.fromBufferAttribute(pos, !shared && index ? index.getX(i) : i).applyMatrix4(matrix.matrix);
      this.positions.push(this.vertex.x,this.vertex.y,this.vertex.z);
      this.colors.push(this.color.r,this.color.g,this.color.b);
    }
    for(let i=0;i<count;i++) this.indices.push(base+(shared?index.getX(i):i));
  }
  box(c,x,y,z,w,h,d,rx=0,ry=0,rz=0) {
    this.primitive(this.parts.box,c,x,y,z,w,h,d,rx,ry,rz);
  }
  round(c,x,y,z,w,h,d,rx=0,ry=0,rz=0) {
    this.primitive(this.parts.round,c,x,y,z,w,h,d,rx,ry,rz);
  }
  pebble(c,x,y,z,w,h,d,rx=0,ry=0,rz=0) {
    this.primitive(this.parts.pebble,c,x,y,z,w,h,d,rx,ry,rz);
  }
  beam(c,a,b,width,depth=width) {
    const axis = new THREE.Vector3().fromArray(b).sub(new THREE.Vector3().fromArray(a));
    const length = axis.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize());
    const r = new THREE.Euler().setFromQuaternion(q);
    this.box(c,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,width,length,depth,r.x,r.y,r.z);
  }
  geometry() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(this.positions,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));
    geo.setIndex(this.indices);
    if(!this.indexedPrimitives) {
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
    }
    return geo;
  }
}

function lifeRing(m,level,color=ringColors[level]) {
  const radius = .205 + level*.086, tube=.046 + level*.004;
  const point=(i,j)=>{
    const theta=i*TAU/32, phi=j*TAU/8, r=radius+Math.cos(phi)*tube;
    return [Math.sin(theta)*r,Math.sin(phi)*tube,Math.cos(theta)*r];
  };
  for(let i=0;i<32;i++) for(let j=0;j<8;j++) {
    m.face([point(i,j),point(i+1,j),point(i+1,j+1),point(i,j+1)],
      i%8===1 ? ivory : color);
  }
}

function buoy(m,side) {
  // The tapered pennant and the white chevron both point to the legal pass side.
  const dir=side==='left'?-1:1, c=dir<0?0xf05b37:0x20a68e;
  m.box(ink,0,.09,0,1.10,.31,.95);
  m.box(c,0,.32,0,.94,.31,.84);
  m.box(ivory,0,.48,0,.89,.09,.80);
  m.round(0x424e4e,0,1.16,0,.095,1.5,.095);
  m.round(ivory,0,1.95,0,.14,.12,.14);
  const flag=[[0,1.87,.02],[dir*1.36,1.56,.10],[0,1.25,.02]];
  m.face(flag,c); m.face([...flag].reverse(),c);
  for(const z of [-.025,.085]) {
    m.beam(ivory,[dir*.22,1.76,z],[dir*.56,1.57,z+.013],.092);
    m.beam(ivory,[dir*.22,1.38,z],[dir*.56,1.57,z+.013],.092);
  }
}

// Local -Z follows the route. Every fender, hull and deck uses the same
// footprint and heading as its swept obstacle in the race motor.
function eurekaFixture(m,o) {
  const w=o.width,l=o.length, tip=-o.side*(w/2-.13);
  if(o.feature==='gator'){gator(m);return;}
  if(o.feature==='manatee'){
    m.pebble(0x7d867c,0,-.09,0,1.25,.65,2.9);
    m.pebble(0x92998a,0,.04,-1.17,.85,.52,.72);
    m.pebble(0xa0a697,0,-.06,-1.48,.71,.35,.4);
    m.pebble(0x667965,0,-.13,1.45,.92,.13,.68);
    for(const side of [-1,1]){
      m.pebble(0x454c46,side*.37,.16,-1.32,.05,.05,.06);
      m.pebble(0x748071,side*.53,-.17,-.58,.45,.18,.60,0,side*.43);
    }
    // Orange-banded idle-speed float marks the habitat from saddle height.
    m.round(0xf3ead3,o.side*.95,.65,.5,.53,1.45,.53);
    for(const y of [.35,.92])m.round(0xe68736,o.side*.95,y,.5,.55,.12,.55);
    return;
  }
  if(o.feature==='marker'){
    // A racing inflatable. No shore connections or fictitious boat lifts.
    m.box(0x073a49,0,.18,0,w,.54,l);
    m.box(0xe86a27,0,.54,0,w*.98,.28,l*.98);
    for(const z of [-1,1]){
      m.round(0xf0912e,0,1.02,z*(l*.5-.69),1.13,1.45,1.13);
      m.round(0xf8eac9,0,1.33,z*(l*.5-.69),1.16,.35,1.16);
    }
    for(const z of [-.32,0,.32])m.box(0x79e5e1,0,.37,z*l,w+.03,.63,.23);
    return;
  }
  if(o.feature==='skiff'){
    const hull=[[0,.52,-l*.5],[w*.46,.45,-l*.24],[w*.49,.43,l*.36],
      [w*.42,.4,l*.46],[-w*.42,.4,l*.46],[-w*.49,.43,l*.36],[-w*.46,.45,-l*.24]];
    for(let i=0;i<hull.length;i++){
      const a=hull[i],b=hull[(i+1)%hull.length];
      const keel=v=>[v[0]*.7,-.15,v[2]*.94];
      m.face([a,b,keel(b),keel(a)],i===1||i===5?0x427b84:0x376673);
      m.beam(0xf3e8c8,a,b,.13);
    }
    m.box(0xc5bc9f,0,.17,.2,w*.78,.18,l*.74);
    for(const z of [-1,.85])m.box(0xf4dfa6,0,.43,z,w*.83,.18,.41);
    m.box(0xd8e2d8,0,.74,.13,.78,.9,.78);
    m.box(0x345c69,0,1.27,-.12,.86,.34,.12,-.23);
    m.box(0x303b3f,0,.36,l*.46,.46,.70,.52);
    m.beam(0xd0b785,[0,.53,-l*.5],[o.side*.35,.18,-l*.5-.83],.05);
    m.round(0xe9a650,o.side*.35,.16,-l*.5-.83,.32,.36,.32);return;
  }
  if(o.feature==='lift'){
    for(const x of [-1,1])for(const z of [-1,1]){
      m.box(0x86705c,x*(w/2-.12),1.12,z*(l/2-.13),.24,2.9,.26);
      m.box(0xf1c96d,x*(w/2-.12),2.45,z*(l/2-.13),.29,.24,.31);
    }
    for(const side of [-1,1]){
      m.box(0xb2b6a8,side*(w/2-.12),2.13,0,.19,.25,l);
      m.box(0x494b42,side*.62,.24,0,.25,.21,l*.85);
      for(const z of [-1,1])m.box(0xafb7af,side*(w/2-.32),1.15,z*(l/2-.58),.045,1.95,.045);
    }
    for(const z of [-1,1])m.box(0xabb3a7,0,.16,z*(l/2-.55),w-.4,.18,.22);
    return;
  }
  if(o.lowDock){
    // Floating race pontoon. Mirror the hop glyph in the face paint.
    const y=.35;
    m.box(0x124453,0,y-.2,0,w,.32,l);
    for(let j=0;j<w-.25;j+=.31)m.box(timber[Math.floor(j/.31)%timber.length],j-w/2+.15,y-.04,0,.29,.08,l);
    for(let j=1.2;j<w-.6;j+=2.4){
      const cx=tip+o.side*j;
      for(const s of [-1,1])for(const z of [-.36,.28])
        m.beam(0xb7ffef,[cx+s*.52,y+.035,z+.23],[cx,y+.035,z-.15],.14);
      m.box(0xffba40,cx,.19,l/2,1.32,.24,.1);
    }
    return;
  }
  const y=boardingDeckY;
  m.box(0x704e37,0,y-.21,0,w,.32,l);
  const boards=Math.ceil(w/.32);
  for(let i=0;i<boards;i++)m.box(timber[i%timber.length],(i+.5)*w/boards-w/2,y-.047,0,w/boards-.015,.094,l);
  for(const x of [tip,o.side*(w/2-.28)])for(const z of [-1,1]){
    m.round(0x70543e,x,.5,z*(l/2-.12),.22,2,.23);
    m.round(0xf2cc83,x,1.38,z*(l/2-.12),.24,.20,.25);
  }
  m.box(0xe9e0bd,tip,y-.18,0,.26,.16,l);
}

function post(m) {
  m.round(0x68513d,0,.68,0,.47,1.95,.44);
  for(let i=0;i<7;i++){
    const a=i*TAU/7;
    m.box(i%2?0x806247:0x584738,Math.sin(a)*.208,.66,Math.cos(a)*.201,.045,1.37,.04,0,a);
  }
  m.round(0xb49e77,0,1.66,0,.45,.06,.42);
  for(const y of [.93,1.15]) m.round(0xe7bc70,0,y,0,.49,.082,.46);
  m.round(0x4a5a54,0,.18,0,.49,.17,.46);
}

function gator(m) {
  // Cross sections across the swimming direction: pinched tail, broad shoulders,
  // then two separate, flat U-shaped jaws. +X carries the snout into the channel.
  function body(sections,top,flank,bottom) {
    const rings=sections.map(([x,y,z,h,w])=>Array.from({length:8},(_,i)=>{
      const a=(i+.5)*TAU/8;
      return [x,y+h*Math.cos(a),z+w*Math.sin(a)];
    }));
    for(let k=1;k<rings.length;k++) for(let i=0;i<8;i++) {
      const j=(i+1)%8;
      m.face([rings[k-1][j],rings[k][j],rings[k][i],rings[k-1][i]],
        i===7 || i===0 || i===6 ? top : i>=2 && i<=4 ? bottom : flank);
    }
    m.face([...rings[0]].reverse(),flank); m.face(rings.at(-1),top);
  }
  body([[-2.96,.28,-.43,.035,.036],[-2.43,.26,-.47,.09,.11],[-1.95,.21,-.35,.16,.18],
    [-1.34,.24,-.13,.22,.29],[-.71,.28,-.02,.31,.43],[-.12,.29,0,.35,.49],
    [.55,.29,0,.30,.44],[1,.28,0,.25,.34]],0x4c5a46,0x414c39,0xa29d7e);
  // The short, broad rostrum narrows behind the nostrils. Broad cheekbones
  // shelter the small eyes. Only a few upper teeth interrupt the mouth seam.
  body([[.69,.28,0,.17,.35],[1.02,.32,0,.19,.45],[1.31,.29,0,.15,.395],
    [1.65,.245,0,.10,.282],[2.03,.245,0,.085,.30],[2.23,.25,0,.083,.28],
    [2.32,.265,0,.072,.16]],0x59674d,0xb8b092,0x827b68);
  const upperJaw=[[m.positions.length/3]];
  body([[.68,.43,0,.215,.37],[.99,.45,0,.245,.425],[1.28,.425,0,.205,.39],
    [1.58,.375,0,.107,.30],[1.86,.344,0,.078,.283],[2.14,.36,0,.093,.30],
    [2.28,.372,0,.084,.23],[2.35,.369,0,.064,.125]],0x637659,0x4c604a,0x553d32);
  upperJaw[0].push(m.positions.length/3);
  m.face([[1.16,.39,-.30],[1.18,.39,.30],[2.20,.326,.18],[2.29,.33,0],[2.20,.326,-.18]],0x935f4f);
  const scutes=[0x7d8d75,0xa1a78c,0x556752,0x8a9782];
  for(let i=0;i<17;i++) {
    const f=i/16, x=-2.49+3.17*f, taper=Math.sin(f*Math.PI*.81);
    const lift=.295+.295*taper, z=-.43*(1-clamp(f*1.95,0,1));
    for(const side of [-1,1]){
      const cx=x+(side>0?.038*Math.sin(i*2.3):0), cz=z+side*(.025+.17*taper);
      const width=.035+.06*taper, ridge=[cx-.048,lift+.065+.11*taper,cz];
      const a=[cx-.12,lift,cz], b=[cx-.033,lift-.018,cz-width];
      const c=[cx+.14,lift-.012,cz], d=[cx-.033,lift-.018,cz+width];
      m.face([a,ridge,b],0x445440);m.face([b,ridge,c],scutes[i%4]);
      m.face([c,ridge,d],scutes[(i+1)%4]);m.face([d,ridge,a],0x435640);
      if(i>7)m.pebble(i%3?0x536449:0x859171,x+.037,lift-.074,z+side*(.22+.11*taper),.144,.072,.09);
    }
  }
  for(const sign of [-1,1]) {
    const seam=[[1.31,.326,.351],[1.56,.305,.284],[1.85,.291,.266],[2.12,.30,.274],[2.29,.319,.168]];
    for(let i=1;i<seam.length;i++){
      const [x,y,z]=seam[i-1],[xx,yy,zz]=seam[i];
      m.beam(0x302f26,[x,y,sign*z],[xx,yy,sign*zz],.031,.039);
    }
    const firstTooth=m.positions.length/3;
    m.pebble(0x92a07d,1.13,.585,sign*.296,.48,.23,.26,0,sign*.07,-.15);
    m.pebble(0x292e25,1.25,.580,sign*.378,.206,.127,.086);
    m.pebble(0xe9c573,1.27,.592,sign*.407,.151,.094,.055);
    m.box(0x282b26,1.28,.592,sign*.432,.025,.069,.011);
    m.pebble(0xe0dfb7,1.245,.612,sign*.429,.038,.028,.012);
    // Broken pale labial scales catch light along the opening upper jaw.
    const lip=[[1.29,.368,.370],[1.52,.336,.298],[1.71,.307,.269],
      [1.93,.305,.264],[2.14,.324,.278],[2.25,.342,.222]];
    for(let i=1;i<lip.length;i++){
      const [x,y,z]=lip[i-1],[xx,yy,zz]=lip[i],span=.76;
      m.beam(i%2?0xb8b490:0x9ea388,[x,y,sign*z],
        [mix(x,xx,span),mix(y,yy,span),sign*mix(z,zz,span)],.041,.028);
    }
    m.pebble(0x7d8864,2.15,.435,sign*.163,.204,.095,.145);
    m.pebble(0x343c31,2.19,.465,sign*.177,.089,.039,.066);
    for(const [x,w,y] of [[1.42,.34,.32],[1.59,.292,.307],[1.87,.284,.292],[2.09,.286,.298]]) {
      m.primitive(m.parts.tooth,0xb8b096,x,y,sign*w,.036,.043,.036,Math.PI,0,0);
    }
    upperJaw.push([firstTooth,m.positions.length/3]);
    for(const x of [-.82,.64]){
      m.beam(0x5c6d45,[x,.29,sign*.28],[x-.16,.18,sign*.59],.18);
      m.beam(0x71805a,[x-.16,.18,sign*.59],[x+.03,.105,sign*.76],.13);
      for(let i=-1;i<=1;i++) m.beam(0x969672,[x+.01,.11,sign*.74],
        [x+i*.096+.11,.085,sign*(.86-.026*Math.abs(i))],.042);
    }
  }
  return upperJaw;
}

// Two pairs of broken surface ridges separate at the snout and curl behind the
// shoulders. Every vertex rides the same swell as the chin and the passing ski.
function animalWake(parent,surfaceAt) {
  const rows=31, cols=3, bands=5, n=rows*cols*bands;
  const geo=new THREE.BufferGeometry(), index=[];
  const pos=new THREE.Float32BufferAttribute(n*3,3).setUsage(THREE.DynamicDrawUsage);
  const rgba=new THREE.Float32BufferAttribute(n*4,4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position',pos);geo.setAttribute('color',rgba);
  for(let band=0;band<bands;band++) for(let i=1;i<rows;i++) for(let j=1;j<cols;j++){
    const k=(band*rows+i)*cols+j;
    index.push(k-cols-1,k-1,k,k,k-cols,k-cols-1);
  }
  geo.setIndex(index);
  const material=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true});
  const mesh=new THREE.Mesh(geo,material);mesh.name='Alligator bow wave';mesh.frustumCulled=false;mesh.renderOrder=2;parent.add(mesh);
  function update(x,z,yaw,strength,t){
    mesh.visible=strength>.025;
    if(!mesh.visible)return;
    const cs=Math.cos(yaw),sn=Math.sin(yaw);
    for(let band=0;band<bands;band++){
      const side=band%2?1:-1, outer=band>=2;
      for(let i=0;i<rows;i++){
        const f=i/(rows-1);
        if(band===4){
          // A submerged flank darkens the disturbed water immediately below
          // the jaw. Fade out both ends before the shadow reaches dry soil.
          const along=2.55-3.60*f, beam=.64*Math.sin(Math.PI*f)**.72;
          for(let j=0;j<cols;j++){
            const offset=(j-1)*beam,wx=x+along*cs+offset*sn,wz=z-along*sn+offset*cs;
            const k=(band*rows+i)*cols+j;
            pos.setXYZ(k,wx,surfaceAt(wx,wz,t)+.019,wz);
            rgba.setXYZW(k,.012,.026,.018,j===1?.52*strength*Math.sin(Math.PI*f):0);
          }
          continue;
        }
        const along=(outer?.92:2.24)-f*(outer?4.8:5.15);
        const phase=f*18+side*1.2-t*1.6;
        const across=(outer?.50:.055)+Math.sqrt(f)*(outer?1.55:1.04)+.055*Math.sin(phase)*f;
        const fade=strength*(1-f*f)*(.30+.70*Math.min(1,f*18))*(outer?.56:.91);
        const glint=.50+.50*Math.sin(phase+f*9.5);
        for(let j=0;j<cols;j++){
          const offset=side*(across+(j-1)*(.035+.083*f));
          const wx=x+along*cs+offset*sn,wz=z-along*sn+offset*cs,k=(band*rows+i)*cols+j;
          pos.setXYZ(k,wx,surfaceAt(wx,wz,t)+.028+(j===1?.034:0)*strength,wz);
          rgba.setXYZW(k,.40+.38*glint,.57+.33*glint,.51+.33*glint,j===1?fade*(.24+.76*glint):0);
        }
      }
    }
    pos.needsUpdate=true;rgba.needsUpdate=true;
  }
  return {mesh,update,dispose(){geo.dispose();material.dispose();}};
}

function makeGatorBody(parts,owned) {
  const model=new Model(parts),upperJaw=gator(model);
  const geometry=model.geometry(), pos=geometry.attributes.position, targets=[];
  // A travelling lateral wave is strongest at the tapered tail. The sharp
  // eye ridges and nostrils stay rigid as the hindquarters sweep the water.
  for(const offset of [0,Math.PI/2]){
    const attr=pos.clone();
    for(let i=0;i<pos.count;i++) {
      const x=pos.getX(i), weight=gatorFlex(x).wave;
      attr.setXYZ(i,0,weight*.05*Math.cos(x*1.65+offset),weight*.57*Math.sin(x*1.65+offset));
    }
    targets.push(attr);
  }
  // The shoulders roll over the toe first. Bend the flexible last metre of
  // tail back to the mud as the pelvis rises and the jaw enters the water.
  const plant=pos.clone();
  for(let i=0;i<pos.count;i++)plant.setXYZ(i,0,THREE.MathUtils.smoothstep(-pos.getX(i),1.05,2.92),0);
  targets.push(plant);
  // The alert opens from the actual jaw hinge. The lower jaw and palate
  // stay planted; the eye ridges, nostrils and teeth lift with the upper jaw.
  const gape=new THREE.Float32BufferAttribute(new Float32Array(pos.count*3),3);
  const angle=.73,cs=Math.cos(angle),sn=Math.sin(angle);
  for(const [start,end] of upperJaw)for(let i=start;i<end;i++){
    const dx=pos.getX(i)-.78,dy=pos.getY(i)-.34;
    gape.setXYZ(i,dx*(cs-1)-dy*sn,dx*sn+dy*(cs-1),0);
  }
  targets.push(gape);
  // The planted hind legs brace while the tapered tail folds downstream.
  // The sustained curve is directional, then unwinds as the body launches.
  const curl=pos.clone();
  for(let i=0;i<pos.count;i++){
    const {curlX,curlY,curlZ}=gatorFlex(pos.getX(i));
    curl.setXYZ(i,curlX,curlY,curlZ);
  }
  targets.push(curl);
  geometry.morphTargetsRelative=true;geometry.morphAttributes.position=targets;
  geometry.computeBoundingSphere();owned.add(geometry);
  const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.42,metalness:.018});
  const body=new THREE.Mesh(geometry,mat);body.name='gator';
  body.matrixAutoUpdate=false;
  const heat={value:0};
  body.userData.windup=heat;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.windup=heat;
    shader.vertexShader='varying float vRidge;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvRidge=smoothstep(.21,.51,position.y)*(.52+.48*step(.0,sin(position.x*21.)));');
    shader.fragmentShader='varying float vRidge; uniform float windup;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vRidge*windup*vec3(1.15,.33,.022);');
  };
  return body;
}

function makeGator(parent,body,course,o,fx) {
  parent.add(body);
  parent.parent.userData.reflectRaceObject?.(body);
  const surfaceAt=(x,z,t)=>waveHeight(x,z,t)+(parent.parent.userData.raceWakeSurface?.sample(x,z)??0);
  const wake=animalWake(parent,surfaceAt),heat=body.userData.windup;
  if(!o.gatorMotion)mountGator(course,o,(raceChannelAt(course,o.s)?.center??o.x)-2.5);
  const ground=parent.parent.userData.bankGroundAt;
  const warningWater=gatorWaterline(parent,o.gatorMotion.bank,surfaceAt,ground);
  const tail=new THREE.Vector3(), nose=new THREE.Vector3(),grade=new THREE.Matrix4();
  function update(o,state,t){
    const {x,z,yaw,push,release,dive,warning,coil,stroke,amplitude}=o.gatorMotion;
    heat.value=warning;
    warningWater.update(o.gatorMotion,o.gatorMotion.leadStation,t);
    body.morphTargetInfluences[4]=coil;
    function support(localX) {
      const wx=x+Math.cos(yaw)*localX,wz=z-Math.sin(yaw)*localX;
      return ground?.(wx,wz) ?? surfaceAt(wx,wz,t);
    }
    // The hind legs push off the grade while the chin meets the surface.
    const hip=support(-1.72)-.03+.28*Math.sin(push*Math.PI);
    const chin=support(2.15)-.166-.066*push;
    const jaw=mix(chin,Math.max(chin,hip+.46),.84*heat.value);
    body.morphTargetInfluences[3]=(.09+.94*heat.value+.82*push*Math.sin(Math.PI*release))*(1-dive);
    const pitch=mix(Math.atan2(jaw-hip,3.87),-.10-.16*Math.sin(release*Math.PI),release);
    const chinX=x+2.18*Math.cos(yaw),chinZ=z-2.18*Math.sin(yaw);
    const slope=Math.tan(pitch);
    const afloat=surfaceAt(chinX,chinZ,t)-.178-2.18*slope-.035;
    const waterSupport=THREE.MathUtils.smoothstep(release,0,.48);
    const height=mix(hip+1.72*slope,afloat,waterSupport)-.78*dive;
    body.position.set(x,height,z);body.visible=dive<1;
    // Fit Y to the grade without shortening the animal's contact footprint.
    body.matrix.makeRotationY(yaw).multiply(grade.makeShear(slope,0,0,0,0,0)).setPosition(body.position);
    body.matrixWorldNeedsUpdate=true;
    body.morphTargetInfluences[0]=Math.cos(stroke)*amplitude;
    body.morphTargetInfluences[1]=Math.sin(stroke)*amplitude;
    // Use the real tapered tip, including the travelling morph, when seating it.
    const tipPhase=-2.96*1.65+stroke;
    tail.set(-2.96+1.04*coil,.28+.05*Math.cos(tipPhase)*amplitude,-.43+.93*coil+.57*Math.sin(tipPhase)*amplitude)
      .applyMatrix4(body.matrix);
    const tailGround=ground?.(tail.x,tail.z);
    const tailLevel=tailGround==null ? mix(tail.y,surfaceAt(tail.x,tail.z,t)+.12,release) : tailGround+.034;
    body.morphTargetInfluences[2]=tailLevel-tail.y;
    nose.set(2.18,.178,0).applyMatrix4(body.matrix);
    const water=surfaceAt(nose.x,nose.z,t);
    const wet=ground?.(nose.x,nose.z)==null ?
      (1-THREE.MathUtils.smoothstep(nose.y-water,.012,.065))*(1-dive):0;
    wake.update(x,z,yaw,wet*(.48+.50*release),t);
    const impact=wet*push*(1-release**3);
    if(impact>.04)fx.animalSplash(nose.x,nose.z,yaw,t,impact,surfaceAt);
  }
  return {body,update,hide(){body.visible=false;wake.mesh.visible=false;warningWater.mesh.visible=false;},
    dispose(){body.material.dispose();wake.dispose();warningWater.dispose();}};
}

function plants(m,slick,width,length,start=0,end=Infinity) {
  const count=Math.ceil(width*length*(slick?.29:.38));
  for(let i=start;i<Math.min(count,end);i++) {
    const a=i*2.40, r=.46*Math.sqrt((i+.5)/count);
    const x=Math.cos(a)*r*width,z=(Math.sin(a)*r-.5)*length;
    const radius=.13+noise(i+51)*.29, y=.022+.001*(i%11);
    if(slick){
      m.pebble([0x56683b,0x6e8145,0x849357,0x526338][i%4],x,y,z,
        .7+radius*2,.024,1.7+radius*3,0,a*.09);
      m.pebble(0xa0aa6a,x+.09,y+.016,z+.13,radius*.81,.018,.095,0,a);
    } else {
      // A missing sector and a raised radial vein give every lily pad its cleft.
      const angle=a+.4, pt=j=>[x+radius*Math.cos(angle+j*TAU/10),y,z+radius*.82*Math.sin(angle+j*TAU/10)];
      for(let j=0;j<9;j++) m.face([[x,y+.012,z],pt(j+1),pt(j)], [0x6c8948,0x8fa653,0x586f3d][i%3]);
      m.beam(0xabb668,[x,y+.016,z],[x+radius*.8*Math.cos(angle),y+.009,z+radius*.66*Math.sin(angle)],.018);
      for(let j=0;j<3;j++) {
        const q=a+j*2.16;
        m.round(j%2?0xa3af63:0x93a960,x+Math.cos(q)*(radius+.15),.024,
          z+Math.sin(q)*(radius+.07),.085,.012,.06);
      }
      if(i%19===6) {
        for(let j=0;j<6;j++) {
          const phi=j*TAU/6;
          m.pebble(ivory,x+.043*Math.cos(phi),y+.049,z+.043*Math.sin(phi),.086,.10,.052,0,-phi);
        }
        m.pebble(0xefc125,x,y+.091,z,.049,.052,.049);
      }
    }
  }
}

function log(m,w,l) {
  // A forked snag lying diagonally across its contact patch, with bark ridges
  // parallel to the trunk and a pale, splintered end facing the approach.
  const a=new THREE.Vector3(-w*.41,.24,-l*.83), b=new THREE.Vector3(w*.42,.17,-l*.13);
  const axis=b.clone().sub(a), span=axis.length();
  const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize());
  const rot=new THREE.Euler().setFromQuaternion(q), mid=a.clone().lerp(b,.5);
  m.round(0x5d4938,mid.x,mid.y,mid.z,.60,span,.60,rot.x,rot.y,rot.z);
  for(let i=0;i<9;i++){
    const angle=i*TAU/9, offset=new THREE.Vector3(Math.cos(angle)*.29,0,Math.sin(angle)*.29).applyQuaternion(q);
    m.beam(i%3===0?0x877057:0x70573d,a.clone().add(offset).toArray(),b.clone().add(offset).toArray(),.061,.053);
  }
  for(const [p,sign] of [[a,-1],[b,1]]){
    for(let i=0;i<3;i++){
      const end=p.clone().addScaledVector(axis,(.012+i*.014)*sign);
      m.round([0xb49970,0x8b7354,0xaa8960][i],end.x,end.y,end.z,.56-i*.14,.022,.56-i*.14,rot.x,rot.y,rot.z);
    }
  }
  const fork=a.clone().lerp(b,.48);
  m.beam(0x6c5642,fork.toArray(),[fork.x-.2,.70,fork.z+.45],.23);
  m.beam(0x897256,[fork.x-.2,.70,fork.z+.45],[fork.x+.07,1.03,fork.z+.59],.13);
}

function stinkCloud(m,w,l) {
  for(let i=0;i<18;i++) {
    const a=i*2.4,r=Math.sqrt(i/18)*.40;
    const x=w*r*Math.cos(a),z=l*(r*Math.sin(a)-.5);
    m.pebble([0x8c9c52,0xb1b86a,0x798c48][i%3],x,.23+noise(i)*.28,z,
      .8+noise(i+2)*.8,.22+noise(i+3)*.40,.86+noise(i+4)*.7);
  }
}

function finish(m,width) {
  for(const sign of [-1,1]){
    const x=sign*width/2;
    for(const [d,y,h,tint] of finishProfile) m.round(tint,x,y,0,d,h,d);
  }
  const columns=Math.max(12,Math.ceil(width/.53)), dx=width/columns;
  for(let i=0;i<columns;i++) {
    const x=-width/2+(i+.5)*dx, dip=.40*(1-(2*x/width)**2);
    for(let j=0;j<2;j++) m.box((i+j)%2?ivory:ink,x,4.09-j*.36-dip,0,dx+.008,.37,.075);
  }
}

// r160 prepares the program, attributes and VAO before issuing the draw. A
// zero-count draw on the first canvas frame warms the exact screen variant,
// with the streamed lights, fog, instancing and output colour space in use.
function warmOnFirstScreenDraw(mesh) {
  mesh.userData.warmScreen=true;
  mesh.onAfterRender=renderer=>{
    if(renderer.getRenderTarget()!==null)return;
    mesh.userData.warmScreen=false;
    mesh.onAfterRender=THREE.Object3D.prototype.onAfterRender;
  };
}
function wakeTrail(parent,seed,course) {
  const count=129, columns=11;
  const swell=course.source?.objectId===2113 || course.name==='Eureka Canal';
  const position=new THREE.BufferAttribute(new Float32Array(count*columns*3),3).setUsage(THREE.DynamicDrawUsage);
  const coords=new THREE.BufferAttribute(new Float32Array(count*columns*4),4).setUsage(THREE.DynamicDrawUsage);
  const index=new THREE.BufferAttribute(new Uint16Array(count*(columns-1)*6),1).setUsage(THREE.DynamicDrawUsage);
  const legal=new Uint8Array(count*columns), geo=new THREE.BufferGeometry();
  geo.setAttribute('position',position);geo.setAttribute('foam',coords);geo.setIndex(index);
  const mat=new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, side:THREE.DoubleSide, forceSinglePass:true,
    uniforms:{clock:{value:0},accent:{value:new THREE.Color()},power:{value:0},light:{value:1},
      dryStations:{value:new THREE.Vector2(...(course.crossing?.gapS??[0,0]))}},
    vertexShader:`
      attribute vec4 foam;
      varying vec4 v; varying vec2 meters;
      void main(){ v=foam; meters=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }
    `,
    fragmentShader:`
      uniform float clock, power, light;
      uniform vec2 dryStations;
      uniform vec3 accent;
      varying vec4 v; varying vec2 meters;
      // The wide ribbon is only a footprint. Two-dimensional patches and cell
      // walls live in world metres, so open water can cut across the entire V.
      float hash(vec2 p) {
        vec3 h=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
        h+=dot(h,h.yzx+19.19); return fract((h.x+h.y)*h.z);
      }
      float grain(vec2 p) {
        vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      float cells(vec2 p) {
        vec2 grid=floor(p), local=fract(p);
        float nearest=4., second=4.;
        for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++){
          vec2 n=vec2(float(x),float(y)), k=grid+n;
          vec2 delta=n+.15+.70*vec2(hash(k),hash(k+13.7))-local;
          float d=dot(delta,delta);
          second=min(second,max(d,nearest)); nearest=min(nearest,d);
        }
        return 1.-smoothstep(.026,.23,second-nearest);
      }
      void main(){
        if(-meters.y>dryStations.x && -meters.y<dryStations.y) discard;
        float u=v.x, age=v.y, wet=v.w;
        vec2 p=meters+vec2(19.17,3.6);
        vec2 drift=vec2(clock*.17,-clock*.23);
        float swell=grain(p*1.85+drift), whirl=grain(p*4.8-drift*.37);
        float foam=grain(p*10.8+vec2(swell,whirl)*2.);
        float ripple=grain(p*33.0+whirl*2.);
        float edge=abs(u), wrinkle=(swell-.5)*.075;
        float arm=1.-smoothstep(.023,.095,abs(edge-.76+wrinkle));
        float trough=1.-smoothstep(.04,.13,abs(edge-.62+wrinkle));
        float fibres=grain(vec2(u*15.+.63*whirl,v.z*.45-clock*.26));
        float core=1.-smoothstep(.08,.54+.11*whirl,edge);
        float broken=smoothstep(.28,.71,.43*foam+.40*fibres+.17*ripple);
        float bubbles=cells(p*15.+vec2(whirl,swell)*1.3);
        float white=core*(.12+.85*broken)*(.54+.57*bubbles)*(1.-smoothstep(.13,.80,age));
        float nozzle=(1.-smoothstep(.008,.052,age))*(1.-smoothstep(.17,.44,edge));
        white=max(white,nozzle*(.77+.20*bubbles));
        white+=arm*(.20+.70*broken+.14*ripple)*(.24+.76*smoothstep(.21,.74,whirl*.60+fibres*.40));
        float dark=trough*(.055+.14*broken)*(1.-age);
        float alpha=wet*(1.-smoothstep(.30,1.,age))*max(white,dark);
        if(alpha<.022) discard;
        vec3 bright=mix(vec3(.52,.71,.70),vec3(.99,.98,.92),.39*foam+.38*bubbles+.23*ripple);
        bright=mix(bright,accent,power*.075*(1.-age));
        vec3 water=mix(vec3(.035,.078,.061),bright,smoothstep(dark*.55,dark+.05,white));
        gl_FragColor=vec4(water*mix(light,min(1.,1.22*light),max(nozzle,arm)),min(alpha,.94));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  const mesh=new THREE.Mesh(geo,mat);
  warmOnFirstScreenDraw(mesh);mesh.name='Stern foam'; mesh.frustumCulled=false; mesh.renderOrder=2; parent.add(mesh);
  const latest={};
  function update(s,t,speed,heading,lean,air,light,waveTime,hull) {
    // The production surface already shades the full recorded V and prop
    // wash on its displaced triangles. A second tessellation cuts across it
    // in a sharp turn. The ribbon serves scenes without that water material.
    if(parent.parent?.userData.raceWakeSurface?.uniforms){
      geo.setDrawRange(0,0);mesh.visible=!!mesh.userData.warmScreen;return;
    }
    const track=hullWake(s);
    let used=0,rows=0,previous=null,prevLegal=false;
    const wet=!air && !s.finished && s.surface!=='tow' && s.surface!=='ramp' && s.surface!=='recovery' && speed>1;
    Object.assign(latest,{x:s.x,s:s.s,h:heading,t:waveTime,speed,heat:s.cafeHeat??0,lean,wet});
    for(let i=-1;i<(track?.size??0);i++){
      const p=i<0?latest:track.points[(track.head-i+track.points.length)%track.points.length];
      const seconds=waveTime-p.t;
      if(seconds>wakeLifetime)break;
      if(previous && Math.abs(previous.t-p.t)<.00001)continue;
      const distance=Math.hypot(p.s-s.s,p.x-s.x);
      const hullX=Math.cos(p.h),hullZ=Math.sin(p.h);
      const ds=previous?previous.s-p.s:0, side=previous?previous.x-p.x:0;
      const length=Math.hypot(side,ds);
      // A sliding hull can point across its travel. Match the physics wake's
      // transverse direction once the water has separated from the nozzle.
      const path=length>.015?THREE.MathUtils.smoothstep(distance,1.5,5.5):0;
      const dx=path?mix(hullX,ds/length,path):hullX,dz=path?mix(hullZ,side/length,path):hullZ;
      const stern=hull.stern*(1-THREE.MathUtils.smoothstep(distance,0,6));
      const cx=p.x-hullZ*stern,cz=-p.s+hullX*stern;
      const age=clamp(seconds/wakeLifetime,0,1);
      const joined=p.wet && prevLegal && previous && Math.hypot(p.x-previous.x,p.s-previous.s)<4;
      const width=wakeShoulder(distance+stern)/.76;
      for(let col=0;col<columns;col++){
        const u=2*col/(columns-1)-1;
        const n=rows*columns+col,wz=cz+dz*width*u, section=raceChannelAt(course,-wz);
        const wx=section?clamp(cx+dx*width*u,section.left+.012,section.right-.012):cx;
        legal[n]=Number(Boolean(section && section.width>.03 && p.wet));
        const arm=Math.max(0,1-Math.abs(Math.abs(u)-.76)/.23);
        const y=(swell?waveHeight(wx,wz,waveTime)+(parent.parent?.userData.raceWakeSurface?.sample(wx,wz)??0):0)+.026+.034*arm*(1-age);
        position.setXYZ(n,wx,y,wz);
        const intensity=(p.steinFoam?1.8:1)*(s.wakeScale??1)*clamp(.23+effectSpeed(p.speed)/75,0,1)*(1+.32*p.heat-.22*u*p.lean);
        coords.setXYZW(n,u,age,p.s+seed,intensity);
        if(col && joined && legal[n] && legal[n-1] && legal[n-columns] && legal[n-columns-1]){
          const a=n-columns-1,b=n-1;
          index.array[used++]=a;index.array[used++]=a+1;index.array[used++]=b;
          index.array[used++]=a+1;index.array[used++]=n;index.array[used++]=b;
        }
      }
      previous=p;prevLegal=p.wet;rows++;
    }
    geo.setDrawRange(0,used);mesh.visible=used>0 || mesh.userData.warmScreen;
    position.needsUpdate=true;coords.needsUpdate=true;index.needsUpdate=true;
    mat.uniforms.clock.value=t+seed;
    const boost=s.boostTime>0 || s.superTime>0 || s.streamTime>0;
    mat.uniforms.power.value=boost?.85:clamp((s.carveTier||0)*.24,0,.78);
    const accent=s.id==='king-carlos'?0xd1cfb7:s.superTime>0?0xff5074:(s.carveTier||0)>1?0xffb24a:0x67ddf9;
    mat.uniforms.accent.value.setHex(accent);
    mat.uniforms.light.value=light;
  }
  return {update,reset(){geo.setDrawRange(0,0);mesh.visible=false;},dispose(){geo.dispose();mat.dispose();}};
}

// These emitters rebuild every live slot from zero. If two simulation updates
// precede a draw, only the most recent live prefix will be read by that draw.
function updateSprayPrefix(attribute, count) {
  if (count === 0) return;
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, count * attribute.itemSize);
  attribute.needsUpdate = true;
}

// Screen-facing droplets catch a small highlight; the larger, soft grains
// overlap into translucent sheets. Both occupy one dynamic point buffer.
function sprayMist(parent,sunColor) {
  const cap=2048, geometry=new THREE.BufferGeometry();
  const pos=new THREE.BufferAttribute(new Float32Array(3*cap),3).setUsage(THREE.DynamicDrawUsage);
  const traits=new THREE.BufferAttribute(new Float32Array(4*cap),4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position',pos);geometry.setAttribute('grain',traits);
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{pixels:{value:480},light:{value:1},sunColor:{value:sunColor}},
    vertexShader:`
      uniform float pixels; attribute vec4 grain; varying vec3 skin;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(grain.x*pixels*projectionMatrix[1][1]/max(.01,-mv.z),1.,120.);
        skin=grain.yzw;
      }`,
    fragmentShader:`
      uniform float light; uniform vec3 sunColor; varying vec3 skin;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float d=dot(p,p), fine=step(.5,skin.y);
        if(d>1.) discard;
        float speck=fract(sin(dot(floor(p*15.),vec2(32.4,41.7)))*3927.31);
        float edge=mix(pow(1.-d,2.4)*(.24+.76*speck),1.-smoothstep(.34,1.,d),fine);
        float sheen=1.-smoothstep(.07,.46,length(p-vec2(-.24,-.27)));
        vec3 tint=mix(vec3(.56,.76,.78),vec3(1.,.99,.94),.49+sheen*.51);
        // The sunward faces of shed water catch the actual bank light state.
        vec3 backlit=sunColor*(1.12+.50*sheen)+vec3(.22,.24,.20);
        tint=mix(tint,backlit,skin.z*(.68+.32*sheen));
        gl_FragColor=vec4(tint*light,edge*skin.x);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const points=new THREE.Points(geometry,material), viewport=new THREE.Vector4();
  warmOnFirstScreenDraw(points);points.name='Atomized spray';points.frustumCulled=false;points.renderOrder=3;parent.add(points);
  points.onBeforeRender=renderer=>{material.uniforms.pixels.value=renderer.getCurrentViewport(viewport).w*.5;};
  let n=0;
  return {
    begin(light){n=0;material.uniforms.light.value=light;},
    add(x,y,z,size,opacity,hard=0,sun=0){
      if(n>=cap || opacity<.004) return;
      pos.setXYZ(n,x,y,z);traits.setXYZW(n,size,opacity,hard,sun);n++;
    },
    end(){updateSprayPrefix(pos,n);updateSprayPrefix(traits,n);geometry.setDrawRange(0,n);points.visible=n>0 || points.userData.warmScreen;},
    dispose(){geometry.dispose();material.dispose();}
  };
}

// Trace the underside at two narrow sections through the entry. Do this on the
// mounted geometry once, including the junior scale and the race keel shaping.
function bowProfiles(craft,fit) {
  const offset=new THREE.Vector3(0,0,fit.centre);
  const box=craft.geometry.boundingBox,vertices=craft.geometry.attributes.position;
  const ray=new THREE.Raycaster();ray.ray.direction.set(0,1,0);
  return [1,-1].map(sign=>{
    const points=[],x=sign*.28*box.max.x;
    for(let z=.10*box.max.z;z<=box.max.z;){
      ray.ray.origin.set(x,box.min.y-.1,z);
      const hit=ray.intersectObject(craft,false)[0];
      if(!hit)break;
      if(!points.length)points.push(hit.point.clone().sub(offset).multiplyScalar(fit.scale));
      // Walk to the forward edge of the struck triangle. Sampling at these
      // joints preserves the actual kink where the keel turns up at the stem.
      const ids=[hit.face.a,hit.face.b,hit.face.c],end=hit.point;
      for(let j=0;j<3;j++){
        const a=ids[j],b=ids[(j+1)%3],xa=vertices.getX(a),xb=vertices.getX(b);
        if(xa===xb || (x-xa)*(x-xb)>0)continue;
        const f=(x-xa)/(xb-xa),edgeZ=mix(vertices.getZ(a),vertices.getZ(b),f);
        if(edgeZ>end.z)end.set(x,mix(vertices.getY(a),vertices.getY(b),f),edgeZ);
      }
      z=end.z+.0001;
      points.push(end.sub(offset).multiplyScalar(fit.scale));
    }
    return points;
  });
}

// Move forward along the heeled underside until it exits the pressure wave.
// A raised side can miss the water completely. Opposite world sides correspond
// to opposite local X because the cast faces +Z and the course runs along -Z.
function bowContact(profile,group,runup,surfaceAt,root,next) {
  let previousDepth=-Infinity, immersion=0;
  for(const local of profile){
    next.copy(local).applyQuaternion(group.quaternion).add(group.position);
    const depth=surfaceAt(next.x,next.z)+runup-next.y;
    if(depth<0 && previousDepth>=0){
      root.lerp(next,previousDepth/(previousDepth-depth));
      return immersion;
    }
    if(depth>=0){root.copy(next);immersion=Math.max(immersion,depth);}
    previousDepth=depth;
  }
  return immersion;
}

// A parcel leaves the wet rail once. Retained forward velocity varies across
// the fan. Its lateral and vertical velocities then evolve in world space.
function shedWater(out,root,side,sn,cs,speed,age,u,cross,up) {
  const delay=root.passage*(.50+.92*u),flight=Math.max(0,age-delay);
  const carried=speed*Math.max(0,delay-root.passage);
  const along=carried+speed*(.055+.99*u)*flight;
  const spread=side*cross*flight;
  out.set(root.x+root.dx*along+cs*spread,
    root.y+root.slope*carried+(root.rise*u+up)*flight-4.905*flight*flight,
    root.z+root.dz*along+sn*spread);
}

// Three folds in the water squeezed off each rail. Each uses five rows of
// the existing sheet grid. Transparent tip rows leave clear water between
// folds; three clear vertices within a fold open a hole in its thinning skin.
const curlFold=[0,.56,1,.79,.37],curlWidth=[0,.39,.78,1.04,.87];
const curlRows=[-1,1].map(side=>Array.from({length:15},(_,i)=>{
  const fold=Math.floor(i/5),row=i%5,q=row/4,seed=47+11*fold+7*side;
  const center=(fold+.45+.18*noise(seed))/3,span=.29+.032*noise(seed+2);
  return {fold,row,u:center+(q-.5)*span,arc:[0,.78,1,.60,0][row],
    force:.76+.40*noise(seed+3),scatter:noise(seed+5)};
}));

// Both skis share one indexed batch for their two bow curls, two chine fans
// and the short jet. The bow cross-section rolls over and falls into the water.
function chineSheets(parent) {
  const rows=15, cols=5, maxSheets=14, capacity=maxSheets*rows*cols;
  const fanOpacity=[0,.49,.78,.42,0];
  const lipWidth=[-.74,-.36,.12,.59,.43],lipHeight=[0,.48,1,.69,.08];
  const lipAlpha=[0,.35,1,.49,0];
  const geometry=new THREE.BufferGeometry(), indices=[];
  const pos=new THREE.Float32BufferAttribute(capacity*3,3).setUsage(THREE.DynamicDrawUsage);
  const tint=new THREE.Float32BufferAttribute(capacity*4,4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position',pos);geometry.setAttribute('color',tint);
  // Static row addresses work with indexed geometry on both WebGL versions.
  const addresses=new Uint16Array(capacity);
  for(let i=0;i<capacity;i++)addresses[i]=i;
  geometry.setAttribute('filmAddress',new THREE.BufferAttribute(addresses,1));
  for(let sheet=0;sheet<maxSheets;sheet++) for(let i=1;i<rows;i++) for(let j=1;j<cols;j++){
    const n=(sheet*rows+i)*cols+j;
    indices.push(n-cols-1,n-1,n,n,n-cols,n-cols-1);
  }
  geometry.setIndex(indices);
  const material=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,
    side:THREE.DoubleSide,forceSinglePass:true});
  // Row/column coordinates stay with a parcel as it stretches. Only takeoff
  // slots perforate; the ordinary jet, bow curl and wet chine use their paint.
  const takeoffSkin={value:new Float32Array(maxSheets)};
  material.onBeforeCompile=(shader,renderer)=>{
    const feather=renderer.capabilities.isWebGL2?'max(.016,fwidth(skin))':'.035';
    shader.uniforms.takeoffSkin=takeoffSkin;
    shader.vertexShader=`attribute float filmAddress; uniform float takeoffSkin[${maxSheets}]; varying vec3 film;\n`+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <color_vertex>',`
      #include <color_vertex>
      int sheet=int(filmAddress/${rows*cols}.);
      float local=filmAddress-float(sheet)*${rows*cols}.;
      float tag=takeoffSkin[sheet];
      film=vec3(floor(local/${cols}.)/${rows-1}.,mod(local,${cols}.)/${cols-1}.,tag);
    `);
    shader.fragmentShader='varying vec3 film;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      if(abs(film.z)>.5){
        float u=film.x,v=film.y,age=fract(abs(film.z)),side=sign(film.z);
        // Stretch tears in the direction of the water. The rim of the
        // curl stays dense; holes join in the thinner film below it.
        vec2 flow=vec2(22.*u+2.3*sin(4.*v+side),8.*v+2.1*sin(9.*u));
        float skin=.51+.24*sin(flow.x+.62*flow.y)+.19*cos(flow.y-.44*flow.x)
                   +.12*sin(1.73*flow.x-.91*flow.y);
        float crest=1.-smoothstep(.05,.29,abs(v-(.51+.11*sin(15.*u+side))));
        float q=abs(film.z)>2.?clamp(mod(14.*u,5.)*.25,0.,1.):u;
        float ends=smoothstep(0.,.17,q)*(1.-smoothstep(.82,1.,q));
        float outline=smoothstep(.01,.15,v)*(1.-smoothstep(.81,.99,v));
        float cut=.48+.20*age-.27*crest,aa=${feather};
        float membrane=smoothstep(cut-aa,cut+aa,skin);
        float edge=1.-smoothstep(cut,cut+.12,skin);
        // The bright part is folded aerated water. Let adjacent bubbles
        // share walls, with dark apertures that open as the film stretches.
        vec2 cells=vec2(118.*u+4.*sin(10.*v+side),36.*v+3.*sin(31.*u));
        float bubbles=sin(cells.x+.46*cells.y)*cos(cells.y-.31*cells.x);
        float wall=smoothstep(-.55,.36,bubbles);
        float aerated=crest*(.23+.77*wall);

        diffuseColor.a*=membrane*ends*outline*(.085+.915*max(aerated,.62*edge));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.93,.98,.97),.52*crest+.24*edge);
      }
    `);
  };
  const mesh=new THREE.Mesh(geometry,material);
  warmOnFirstScreenDraw(mesh);mesh.name='Breaking chine spray';mesh.frustumCulled=false;mesh.renderOrder=3;parent.add(mesh);
  let sheets=0;
  return {
    begin(light){sheets=0;takeoffSkin.value.fill(0);material.color.setScalar(light);},
    // The pump discharges above the surface on a heeled ski. Carry the jet
    // from the physical nozzle to its impact patch, then let it spread flat.
    jet(nozzle,cs,sn,power,heat,dig,t,surfaceAt,rooster,green,gold,chain){
      const start=sheets++*rows*cols;
      for(let i=0;i<rows;i++){
        const u=i/(rows-1), impact=THREE.MathUtils.smoothstep(u,0,.43);
        // Stretch the existing discharge sheet along the boat's axis.
        // Narrow the tail so the two jets stay distinct in a broadside.
        const aft=u*(.68+.72*power+.37*heat+.28*dig+rooster*1.48);
        const split=rooster*u;
        const width=.088+(.10+.26*power+.12*dig)*u*(1+rooster*(.95+.42*Math.sin(u*29-t*14)));
        for(let j=0;j<cols;j++){
          const v=2*j/(cols-1)-1, edge=Math.abs(v),x=nozzle.x+cs*v*width-sn*aft,z=nozzle.z+sn*v*width+cs*aft;
          const water=surfaceAt(x,z);
          const crown=(1-v*v)*(.022+.054*power+rooster*.30)*Math.sin(u*Math.PI);
          const y=mix(nozzle.y,water+.032,impact)+crown+.021*Math.sin(u*27-t*12+v*3)*u;
          const alpha=(1-THREE.MathUtils.smoothstep(edge,.49,1))*(.78+.16*Math.sin(u*19-t*11)**2)*
            Math.min(1,power*3.4+.8*dig)*(1-THREE.MathUtils.smoothstep(u,.55,1))*
            (1-split*(.55+.4*Math.sin(u*34-t*15+v*4)));
          const n=start+i*cols+j;pos.setXYZ(n,x,y,z);
          if(green)tint.setXYZW(n,.05,1.7,.12,alpha);
          else if(gold)tint.setXYZW(n,1.8,.83,.04,alpha);
          else if(chain)tint.setXYZW(n,.04,1.55,chain>1?.47:1.6,alpha);
          else tint.setXYZW(n,.93,.98,1,alpha);
        }
      }
    },
    add(mount,t,power,cs,sn,flowX,flowZ,side,load,seed,heat,surfaceAt){
      const start=sheets++*rows*cols;
      for(let i=0;i<rows;i++){
        const u=i/(rows-1), arc=4*u*(1-u);
        const tear=.70+.22*Math.sin(u*22-t*7+seed)+.08*Math.sin(u*43+t*4);
        for(let j=0;j<cols;j++){
          const v=j/(cols-1);
          const across=side*u*(.28+power*(.46+load*1.09)+v*power*(.73+.66*load+.32*heat));
          const aft=u*(1.48+2.13*power+heat*1.65)+v*u*.28;
          const x=mount.x+cs*across-flowX*aft,z=mount.z+sn*across-flowZ*aft;
          const bottom=surfaceAt(x,z)+.024;
          const rise=arc*power*(.31+.78*load+.32*heat)*v;
          const height=bottom+rise*(v>.75?tear:1);
          const root=Math.min(1,u*13)*(1-THREE.MathUtils.smoothstep(u,.50,1));
          const cross=fanOpacity[j];
          const opacity=cross*root*Math.min(1,power*1.8)*(.48+.50*load)*(.8+.2*tear);
          const n=start+i*cols+j;pos.setXYZ(n,x,height,z);
          tint.setXYZW(n,.47+.40*v,.65+.30*v,.67+.31*v,.73*opacity);
        }
      }
    },
    takeoff(root,side,sn,cs,speed,age,sternLength) {
      if(sheets>=maxSheets)return;
      takeoffSkin.value[sheets]=side*(1+age);
      const start=sheets++*rows*cols,load=Math.sqrt(clamp(speed/24,0,1.6));
      const pulse=THREE.MathUtils.smoothstep(age,0,.055)*(1-THREE.MathUtils.smoothstep(age,.27,.61));
      for(let i=0;i<rows;i++){
        const u=i/(rows-1),arc=Math.sin(Math.PI*u),back=(1-u)*sternLength*.46;
        const angle=(u-.49)*2.38,along=Math.sin(angle),across=Math.cos(angle);
        const rib=.76+.24*Math.cos(9*u+side),life=Math.max(0,age+(back-.36*sternLength)/speed);
        for(let j=0;j<cols;j++){
          const crest=curlFold[j],breadth=curlWidth[j];
          const rim=arc*(.52+.48*rib),throwM=life*speed*(.014+.16*breadth*rim);
          const aft=throwM*along-back, out=side*(.10*breadth+throwM*across);
          const y=root.y+root.slope*aft+life*(load*(1.6+4.9*crest*rim)-4.905*life);
          const foam=crest*rim,n=start+i*cols+j;
          pos.setXYZ(n,root.x+sn*aft+cs*out,y,root.z-cs*aft+sn*out);
          tint.setXYZW(n,.20+.80*foam,.46+.54*foam,.50+.49*foam,
            pulse*arc*(j===0?.28:j===4?.16:.62+.38*crest));
        }
      }
    },
    airborneFan(root,stern,side,sn,cs,speed,age,drain,free,parcel) {
      if(sheets>=maxSheets)return;
      takeoffSkin.value[sheets]=side*(2+Math.min(age,.99));
      const start=sheets++*rows*cols,ribs=curlRows[side>0?1:0];
      for(let i=0;i<rows;i++){
        const {u,row,fold,arc,force,scatter}=ribs[i],life=age*(1-u);
        const middle=mix(root.y,stern.y,u)-4.905*life*life;
        for(let j=0;j<cols;j++){
          const crest=curlFold[j],breadth=curlWidth[j];
          const cross=(.40+.56*scatter)+(.42+.58*arc)*breadth*(1.6+1.15*force);
          const up=(.45-fold*.32)+(.58+.42*arc)*(2.3*crest-1.65*breadth)*force;
          const stretch=Math.min(1,speed/24),out=side*age*cross*stretch;
          let x=mix(root.x,stern.x,u)+cs*out,z=mix(root.z,stern.z,u)+sn*out;
          let y=middle+age*up*stretch;
          if(free>0){
            shedWater(parcel,root,side,sn,cs,speed,age,u,cross,up);
            x=mix(x,parcel.x,free);y=mix(y,parcel.y,free);z=mix(z,parcel.z,free);
          }
          const n=start+i*cols+j,edge=j===2?1:j===3?.70:.18;
          const torn=(row===2 && j===(fold%2?3:1));
          const foam=arc*edge,thin=1-free*(.20+.24*u);
          pos.setXYZ(n,x,y,z);
          tint.setXYZW(n,.22+.78*foam,.47+.53*foam,.54+.45*foam,
            torn?0:drain*arc*thin*(j===0?.13:j===4?.04:.42+.49*edge));
        }
      }
    },
    bow(root,t,power,side,cs,sn,flowX,flowZ,beam,stern,load,seed,surfaceAt,mist){
      const start=sheets++*rows*cols;
      const crossflow=side*(flowX*cs+flowZ*sn),along=flowX*sn-flowZ*cs;
      for(let i=0;i<rows;i++){
        const u=i/(rows-1), arc=4*u*(1-u), aft=u*(stern+power*1.10);
        const packet=.5+.32*Math.sin(13*u-5.2*t+seed)+.18*Math.sin(25*u-8.3*t+1.7*seed);
        // A sliding hull can sweep water back against its flank. The hull
        // deflects that component along the chine until the water separates.
        const shed=Math.max(0,u*(.24+power*(.64+.79*load))-crossflow*aft);
        const spread=beam*(1-Math.exp(-5*u))+shed;
        const x=root.x+side*cs*spread-sn*along*aft,z=root.z+side*sn*spread+cs*along*aft;
        const width=(.26+.25*power+.17*load)*Math.sqrt(arc);
        const rise=arc*(.07+power*(.25+.43*load))*(.61+.58*packet);
        const fold=power*arc*(.19+.80*packet),energy=Math.min(1,power*2.5)*(.53+.47*load);
        for(let j=0;j<cols;j++){
          const across=side*width*lipWidth[j],wx=x+cs*across,wz=z+sn*across;
          const base=mix(root.y,surfaceAt(wx,wz)+.014,Math.min(1,6*u));
          const n=start+i*cols+j,white=j===2?fold:.18*fold;
          pos.setXYZ(n,wx,base+rise*lipHeight[j],wz);
          tint.setXYZW(n,.20+.75*white,.44+.52*white,.47+.51*white,
            arc*energy*lipAlpha[j]*(.24+.70*packet));
        }
        // Tear a few drops off the moving lip. Their origin and outward
        // direction follow the same piece of breaking water as the sheet.
        if(packet>.49 && i>1 && i<rows-1){
          const lip=start+i*cols+2;
          for(let d=0;d<4;d++){
            const k=i*7+d+seed,r=noise(k),age=(t*(1.6+r)+noise(k+11))%1;
            const outward=side*age*(.18+.52*load+.25*r)*power;
            mist.add(pos.getX(lip)+cs*outward-flowX*.38*age,
              pos.getY(lip)+age*((.38+.60*load)*power-.99*age),
              pos.getZ(lip)+sn*outward-flowZ*.38*age,
              (.025+.051*r)*Math.min(1,2*power),energy*packet*(1-age),1,.37);
          }
        }
      }
    },
    end(){mesh.visible=sheets>0 || mesh.userData.warmScreen;geometry.setDrawRange(0,sheets*(rows-1)*(cols-1)*6);
      const vertices=sheets*rows*cols;
      updateSprayPrefix(pos,vertices);updateSprayPrefix(tint,vertices);},
    dispose(){geometry.dispose();material.dispose();}
  };
}

function effects(parent,parts,mat,swell,sunColor) {
  // Reused instance slots serve both skis, the lip cloud, and overlapping impacts.
  const cubes=new THREE.InstancedMesh(parts.box,mat,640), dummy=new THREE.Object3D(), color=new THREE.Color();
  cubes.setColorAt(0,color.setHex(foamColors[0]));
  cubes.name='Spray, splinters and hit fragments'; cubes.count=0; cubes.frustumCulled=false;
  cubes.instanceMatrix.setUsage(THREE.DynamicDrawUsage); parent.add(cubes);
  let used=0,wakeContact=null;
  const bursts=[], mist=sprayMist(parent,sunColor), sheets=chineSheets(parent);
  const forward=new THREE.Vector3(),nozzle=new THREE.Vector3(),mount=new THREE.Vector3();
  const entry=new THREE.Vector3(),next=new THREE.Vector3();
  function fleck(x,y,z,w,h,d,angle,c) {
    if(used>=cubes.instanceMatrix.count || y<-.07) return;
    dummy.position.set(x,y,z); dummy.rotation.set(angle*.6,angle,angle*.38); dummy.scale.set(w,h,d);
    dummy.updateMatrix(); cubes.setMatrixAt(used,dummy.matrix); cubes.setColorAt(used,color.setHex(c)); used++;
  }
  function spray(s,t,speed,lean,seed,waveTime,hull,arcade,compact) {
    // Pressurize the pump on the grid. This gives the launch throttle
    // visible feedback and draws the real spray batch before GO.
    if(s.stagingJet)speed=10+27*s.slipstream.rev;
    const chain=s.streamTime>0?s.streamChain:0;
    const heat=clamp(Math.max(s.cafeHeat??0,chain?Math.min(s.streamTime*3,.74):0),0,1);
    const power=clamp((speed-2)/72,0,1.24);
    if(power<=0 || s.finished || s.airborne || s.surface==='recovery' || s.surface==='tow') return;
    forward.set(0,0,1).applyQuaternion(hull.group.quaternion);
    const horizontal=Math.hypot(forward.x,forward.z),cs=-forward.z/horizontal,sn=forward.x/horizontal;
    const following=!compact && wakeContact && (seed===13)===(wakeContact.leader==='rival');
    const rough=following && wakeContact.zone==='rough'?wakeContact.intensity:0;
    const shoulder=following && wakeContact.zone==='shoulder'?wakeContact.side*wakeContact.intensity:0;
    const track=hullWake(s);
    const prior=track?.size>3?track.points[(track.head-3+track.points.length)%track.points.length]:null;
    const age=prior?waveTime-prior.t:0;
    const moving=prior?.wet && age>.02 && age<.36;
    const accel=moving?clamp((s.speed-prior.speed)/(age*30),-1,1):0;
    const dig=Math.max(0,accel)*(1-THREE.MathUtils.smoothstep(speed,16,50));
    // Across a carve the pump aims with the hull. Separated bow water is
    // swept aft along its recent travel, even while the bars point inward.
    const dx=moving?s.x-prior.x:0,dz=moving?prior.s-s.s:0,travel=Math.hypot(dx,dz);
    const flowX=travel>.08?dx/travel:sn,flowZ=travel>.08?dz/travel:-cs;
    const wake=parent.parent?.userData.raceWakeSurface;
    const surfaceAt=(x,z)=>(swell?waveHeight(x,z,waveTime):0)+(wake?.sample(x,z)??0);
    nozzle.copy(hull.nozzle).applyQuaternion(hull.group.quaternion).add(hull.group.position);
    const rooster=arcade?THREE.MathUtils.smoothstep(speed,32,82):0;
    sheets.jet(nozzle,cs,sn,power,heat,dig,t,surfaceAt,rooster,
      s.demoDuel?.green || (s.stagingJet && s.slipstream.stagedLaunch==='clean'),s.demoDuel && s.charge>=1,chain);
    // Keep the player and closest challenger on the full bow/rail solver.
    // Each other ski spends just one of the existing 14 sheets on its jet,
    // with its two wet rails drawn in the same mist batch as the player.
    if(compact){
      for(const side of [-1,1]){
        mount.copy(hull.chines[side<0?0:1]).applyQuaternion(hull.group.quaternion).add(hull.group.position);
        if(mount.y-surfaceAt(mount.x,mount.z)>.32)continue;
        for(let j=0;j<24;j++){
          const r=noise(seed+j+side*73),u=(t*(1.1+r)+noise(seed-j))%1;
          const out=side*u*(.55+1.3*r)*power,aft=u*(1.6+3*power);
          const x=mount.x+cs*out-flowX*aft,z=mount.z+sn*out-flowZ*aft;
          const y=surfaceAt(x,z)+.04+4*u*(1-u)*power*(.15+.45*r);
          mist.add(x,y,z,(.08+.18*r)*power,(.5+.25*power)*Math.sin(Math.PI*u),j%3===0?1:0,.38);
        }
      }
      return;
    }
    const startPlume=(s.launchPlume??0)+(s.demoDuel?.chop??0)*.65;
    const jet=clamp(power+.70*dig+heat*.35+startPlume,0,2.2);
    for(let j=0;j<Math.floor(25*jet);j++){
      const k=seed+j*3,r=noise(k),u=(noise(k+9)+t*(1.65+.76*r))%1;
      const across=(r-.5)*(.17+u*(.50+dig*.98));
      const aft=u*(.86+power*1.16+.52*heat+.81*startPlume+rooster*2.6);
      const wx=nozzle.x+cs*across-sn*aft,wz=nozzle.z+sn*across+cs*aft;
      const y=mix(nozzle.y,surfaceAt(wx,wz)+.03,Math.min(1,u*4))+
        4*u*(1-u)*(.08+.24*power+dig*.24+startPlume+rooster*.42)*(.32+.68*noise(k+2));
      mist.add(wx,y,wz,.020+.034*r+.04*startPlume,(1-u)*(.48+.26*jet),1,.46);
    }
    for(const side of [-1,1]){
      const index=side<0?0:1;
      const contact=rough+.73*Math.max(0,shoulder*side);
      const runup=Math.min(.19,power*(.10+.055*contact+.045*Math.max(0,-accel)));
      const depth=bowContact(hull.bow[index],hull.group,runup,surfaceAt,entry,next);
      if(depth>0){
        const load=clamp(2.75*depth+.23*contact+.18*heat+.11*Math.max(0,-accel),0,1);
        sheets.bow(entry,t,power,side,cs,sn,flowX,flowZ,hull.chine,hull.stern,
          load,seed+side*4.3,surfaceAt,mist);
      }
      const outside=clamp(-side*lean,0,1), inside=clamp(side*lean,0,1);
      mount.copy(hull.chines[index]).applyQuaternion(hull.group.quaternion).add(hull.group.position);
      const clearance=mount.y-surfaceAt(mount.x,mount.z);
      const load=clamp(.62-clearance*1.8+.14*rough,0,1);
      const wet=1-THREE.MathUtils.smoothstep(clearance,.075,.32);
      if(wet<=0)continue;
      sheets.add(mount,t,power*wet,cs,sn,flowX,flowZ,side,load,seed+side*3,heat,surfaceAt);
      const count=Math.floor(power*wet*(91+61*outside-32*inside+43*heat));
      for(let j=0;j<count;j++) {
        const k=j+seed+(side+1)*619, r=noise(k+4), spread=noise(k+63);
        const u=(t*(1.04+r*1.86)+noise(k+1))%1;
        const height=(.16+.48*power+.80*load+heat*.88+rooster*(.28+.32*outside))*(.18+.82*r*r);
        const across=side*u*(.33+spread*.85+load*1.55+outside*.62+heat*.82)*power;
        const aft=u*(1.28+power*(2.28+1.18*noise(k+6)+heat*2.40));
        const x=mount.x+cs*across-flowX*aft, z=mount.z+sn*across-flowZ*aft;
        const y=surfaceAt(x,z)+.03+height*4*u*(1-u);
        const life=Math.sin(Math.PI*u), scale=power*(.62+.38*life);
        if(j%11===0){
          const w=(.021+.029*r)*scale;
          fleck(x,y,z,w,w*(.7+.45*r),w*1.05,u*4+k*.78,foamColors[j%4]);
        }
        if(j%4===0) mist.add(x,y,z,(.082+.145*spread)*scale*(1-.37*rooster),(.25+.27*power)*life,0,.22+.34*r);
        else mist.add(x,y,z,(.015+.037*spread*spread)*scale*(1+.38*rooster),(.55+.39*r)*life,1,.28+.44*spread);
      }
    }
  }
  function animalSplash(x,z,yaw,t,strength,surfaceAt){
    // Both whiskers start at the wet jaw. The smallest drops travel furthest.
    for(let j=0;j<96;j++){
      const r=noise(j+21), u=(noise(j+207)+t*(1.6+r))%1, side=j%2?1:-1;
      const a=-yaw+side*(.86+noise(j+67)*1.44), reach=u*(.20+.61*r)*strength;
      const wx=x+Math.cos(a)*reach+side*Math.sin(yaw)*.14;
      const wz=z+Math.sin(a)*reach+side*Math.cos(yaw)*.14;
      const wy=surfaceAt(wx,wz,t)+.013+4*u*(1-u)*strength*(.075+.32*r);
      const size=.018+.032*(1-r);
      mist.add(wx,wy,wz,size*(j%5?1:2.4),strength*(1-u*.70),j%5?1:0);
      if(j%12===0)fleck(wx,wy,wz,size,size*.69,size,j+u,foamColors[j%4]);
    }
  }
  // The event stores the hull centre. Each wet rail crosses a different point
  // of the deck perimeter on an oblique run, sometimes leaving through a side.
  const release={x:0,y:0,z:0,slope:0,dx:0,dz:0,rise:0,passage:0},parcel=new THREE.Vector3();
  // Parcel traits stay fixed for the life of a burst. Reusing them also
  // avoids evaluating the same trigonometric noise on every display frame.
  const railDrops=[-1,1].map(side=>({
    deck:Array.from({length:76},(_,j)=>{
      const k=j+338+(side+1)*121,r=noise(k),family=j%3;
      const rib=curlRows[side>0?1:0][family*5+2];
      return {k,r,u:rib.u,force:rib.force,scatter:rib.scatter,foot:noise(k+5),
        delay:noise(k+8),forward:noise(k+2),lift:noise(k+1),size:noise(k+18)};
    }),
    film:Array.from({length:113},(_,j)=>{
      const k=j+257+(side+1)*137,r=noise(k+1),rib=curlRows[side>0?1:0][(j%3)*5+2];
      const u=clamp(rib.u+(noise(k+5)-.5)*(.27+.19*r*r),.012,.99);
      return {k,r,u,arc:Math.sin(Math.PI*u),lift:noise(k+7),size:noise(k+18),
        force:rib.force,scatter:rib.scatter,fold:rib.fold};
    })
  }));
  // White aerated faces catch ambient sky as a rotating parcel empties out.
  // This tint belongs only to shed water in the shared fragment batch.
  function foamDrop(x,y,z,w,lift,angle) {
    const slot=used;
    fleck(x,y,z,w,w*(.66+.26*lift),w*1.08,angle,foamColors[lift>.45?0:2]);
    if(slot<used)cubes.setColorAt(slot,color.setRGB(1.05+.55*lift,1.23+.63*lift,1.31+.72*lift));
  }
  function launchSpray(root,side,sn,cs,speed,age,hull,t,deck) {
    if(age<0 || age>=.90)return;
    const load=clamp(speed/24,0,1.25),energy=Math.sqrt(load),passage=hull.stern/speed;
    if(age<.80)sheets.takeoff(root,side,sn,cs,speed,age,hull.stern);
    const drops=railDrops[side>0?1:0].deck,count=Math.floor(drops.length*Math.min(1,load));
    for(let j=0;j<count;j++){
      const {k,r,u,force,scatter,foot,delay,forward,lift,size}=drops[j];
      const core=size>.22 && j%4!==1;
      const back=(1-u)*hull.stern*(core?.07+.11*foot:.34+.24*foot);
      const life=age+back/speed-delay*passage;
      if(life<=0)continue;
      // Beads peel off the same pressure ridges as the water underneath.
      // Fine grains reach the fringe; larger parcels retain the crest's line.
      const fine=1-size;
      const along=speed*((u-.48)*.18+(forward-.5)*(.10+.34*fine))*life*(core?.18:1)-back;
      const outward=core?.008+.043*r:.035+.10*scatter+r*(.14+.30*fine);
      const out=side*life*speed*outward;
      const liftSpeed=core?1.38+3.62*lift:2.2+3.2*force+3.6*(lift-.42);
      // The pump carries a pocket between the rails. Its centre reaches
      // the same wet perimeter; only the outer grains leave the chine.
      const inner=core && root.pumpWet ? .45+.46*delay : 0;
      const baseY=mix(root.y,root.pumpY,inner);
      const y=baseY+root.slope*along+life*(energy*liftSpeed+speed*.047*lift-4.905*life);
      const fade=1-THREE.MathUtils.smoothstep(life,.40,.80);
      if(fade<=0)continue;
      const x=mix(root.x,root.pumpX,inner)+sn*along+cs*out;
      const z=mix(root.z,root.pumpZ,inner)-cs*along+sn*out;
      // Returning water can fall below deck height once clear of the bevel.
      // Cull a parcel on its receiving surface, never on the old release plane.
      if(y<=Math.max(root.y,baseY)){
        const overDeck=-z>=deck.s && -z<=deck.lipS && Math.abs(x-deck.x)<=deck.width*.5;
        const floor=overDeck?wedgeHeight(deck,-z,x):(swell?waveHeight(x,z,t):0);
        if(y<=floor)continue;
      }
      // Dense aerated water stays at the pressure edge. The free fringe
      // resolves into small, harder glints as the fine drops outrun it.
      const foam=core || j%3===0;
      const grain=(foam?.078+.14*size:.016+.032*r)*energy;
      mist.add(x,y,z,grain,fade*(foam?.94:.68),foam?0:1,.16+.26*lift);
      if((j+(side>0?2:0))%5===0 || (core && lift>.38 && load>.48)){
        const w=(.031+.098*size*size*(1-.38*lift))*Math.sqrt(load*fade);
        foamDrop(x,y,z,w,lift,k+t);
      }
    }
  }
  function lip(deck,rider,t,hull,event,age) {
    if(!rider || age<0 || age>=1.04)return;
    // Use the approach sample on the event's wave clock. Steering or boosting
    // after the jump must not rotate or accelerate water already off the ski.
    const track=hullWake(rider);
    let mph=rider.speed,heading=rider.heading??0,dx=0,dz=0;
    for(let i=0;i<(track?.size??0);i++){
      const p=track.points[(track.head-i+track.points.length)%track.points.length];
      if(p.t>event.time+1e-8)continue;
      mph=p.speed;heading=p.h;
      // The running line can differ from the bow heading in a carve.
      if(i+1<track.size){
        const prev=track.points[(track.head-i-1+track.points.length)%track.points.length];
        dx=p.x-prev.x;dz=prev.s-p.s;
      }
      break;
    }
    const speed=clamp(mph*.44704,1,55),sn=Math.sin(heading),cs=Math.cos(heading);
    const half=deck.width*.5,load=clamp(speed/24,0,1.25),distance=Math.hypot(dx,dz);
    release.dx=distance>.01?dx/distance:sn;release.dz=distance>.01?dz/distance:-cs;
    release.passage=hull.stern/speed;
    const end=cs>=0?deck.lipS:deck.s;
    const sideX=deck.x+Math.sign(sn)*half;
    const pumpRun=Math.min(Math.abs(cs)>.001?(end-event.s)/cs:Infinity,
      Math.abs(sn)>.001?(sideX-event.x)/sn:Infinity);
    release.pumpX=event.x+sn*pumpRun;
    release.pumpZ=-(event.s+cs*pumpRun);
    release.pumpWet=Math.abs(release.pumpX-deck.x)<=half+1e-6 && -release.pumpZ>=deck.s-1e-6 && -release.pumpZ<=deck.lipS+1e-6;
    release.pumpY=wedgeHeight(deck,-release.pumpZ,release.pumpX);
    for(const side of [-1,1]){
      const rail=side*hull.chine*.84;
      const x=event.x+cs*rail,s=event.s-sn*rail;
      const endS=cs>=0?deck.lipS:deck.s;
      const toEnd=Math.abs(cs)>.001?(endS-s)/cs:Infinity;
      const toSide=Math.abs(sn)>.001?(deck.x+Math.sign(sn)*half-x)/sn:Infinity;
      const run=Math.min(toEnd,toSide);
      const rx=x+sn*run,rs=s+cs*run;
      // A chine that missed the deck altogether has no film to shed.
      if(Math.abs(rx-deck.x)>half+1e-6 || rs<deck.s-1e-6 || rs>deck.lipS+1e-6)continue;
      release.x=rx;release.y=wedgeHeight(deck,rs,rx);release.z=-rs;
      // Sample the incoming wet surface so parcels leave tangent to its bevel.
      release.slope=(release.y-wedgeHeight(deck,rs-cs*.25,rx-sn*.25))/.25;
      const railAge=age-run/speed;
      launchSpray(release,side,sn,cs,speed,railAge,hull,t,deck);
      // Once the back of the hull passes the edge its finite film drains.
      // Attach that film to the mounted rear hardware, including roll and pitch.
      const clear=railAge-release.passage;
      release.rise=clamp(speed*release.slope,0,4.2);
      // An impeller in air cannot replenish the water carried off the bevel.
      // The continuous film breaks first. Its finite beads disperse over
      // roughly two more stern passages, leaving the original edge burst.
      const passage=release.passage;
      const drain=THREE.MathUtils.smoothstep(clear,-.035,.055)*
        (1-THREE.MathUtils.smoothstep(clear,.07+.55*passage,.16+1.60*passage));
      if(!rider.airborne || drain<=0)continue;
      nozzle.copy(hull.nozzle);
      nozzle.x-=side*hull.chine*.80;
      nozzle.applyQuaternion(hull.group.quaternion).add(hull.group.position);
      const free=THREE.MathUtils.smoothstep(clear,.11,.24);
      const film=1-THREE.MathUtils.smoothstep(clear,.45*passage,1.55*passage);
      if(film>.005)sheets.airborneFan(release,nozzle,side,sn,cs,speed,railAge,drain*film,free,parcel);
      const drops=railDrops[side>0?1:0].film,count=Math.floor(drops.length*Math.min(1,load));
      for(let j=0;j<count;j++){
        const {k,r,u,arc,lift,size,force,scatter,fold}=drops[j];
        const life=railAge*(1-u);
        const cross=.32+.63*scatter+1.23*force+(r-.5)*(1.32+2.25*(1-size));
        const up=.22-fold*.32+.88*force+(lift-.55)*(2.5+4.1*(1-size));
        const fringe=speed*.37*r*r*arc*(1-size);
        const spread=side*railAge*(cross*(speed/24)+fringe);
        let wx=mix(rx,nozzle.x,u)+cs*spread,wz=mix(-rs,nozzle.z,u)+sn*spread;
        let y=mix(release.y,nozzle.y,u)+railAge*up*arc-4.905*life*life;
        if(free>0){
          shedWater(parcel,release,side,sn,cs,speed,railAge,u,cross+fringe,up);
          wx=mix(wx,parcel.x,free);y=mix(y,parcel.y,free);wz=mix(wz,parcel.z,free);
        }
        const alpha=drain*(.69+.31*r);
        const w=(.034+.101*size*size*(1-.35*lift))*Math.sqrt(load*alpha);
        const foam=size>.32 && j%3!==1;
        mist.add(wx,y,wz,foam?.078+.13*size:w*.31,alpha*(foam?.88:.73),foam?0:1,.14+.22*lift);
        if((j+(side>0?2:0))%4===0 || (foam && lift>.39 && load>.55))foamDrop(wx,y,wz,w,lift,k+t);
      }
    }
  }

  function hit(kind,x,y,z,t,seed,item,fan) {
    if(bursts.length===16) bursts.shift();
    bursts.push({kind,x,y,z,t,seed,item,fan});
  }
  function drawHits(t,lowEffects) {
    for(let n=bursts.length-1;n>=0;n--){
      const e=bursts[n], age=t-e.t;
      if(age>.95){bursts.splice(n,1);continue;}
      if(age<0)continue;
      const wood=e.kind==='post', superHit=e.kind==='super';
      const combat=!!e.fan;
      const count=combat?(lowEffects?6:26):wood?36:48;
      for(let j=0;j<count;j++) {
        const k=j+e.seed, a=noise(k+10)*TAU, r=noise(k+6);
        const v=(1.0+r*(superHit?6.5:3.7))*age, up=(1.4+noise(k+3)*4.1)*age-5.5*age*age;
        const y=e.y+up, w=(.045+.095*r)*(1-age*.65);
        const c=wood && j%3 ? timber[j%5] :
          superHit && j%3===0?0xff9a68:foamColors[j%4];
        const dx=e.fan?e.fan.dx*(1.2+.5*r)-e.fan.dz*Math.sin(a)*.8:Math.cos(a);
        const dz=e.fan?e.fan.dz*(1.2+.5*r)+e.fan.dx*Math.sin(a)*.8:Math.sin(a);
        fleck(e.x+dx*v,y,e.z+dz*v,w,wood && j%3?w*2.9:w,w*.93,a+age*4,c);
      }
    }
  }
  return {spray,lip,launchSpray,animalSplash,hit,drawHits,begin(light,contact){used=0;wakeContact=contact;mist.begin(light);sheets.begin(light);},clear(){bursts.length=0;},
    end(){sheets.end();mist.end();cubes.count=used;
      updateSprayPrefix(cubes.instanceMatrix,used);updateSprayPrefix(cubes.instanceColor,used);},
    dispose(){cubes.dispose();mist.dispose();sheets.dispose();}};
}

// These two fixed beds keep their authored XZ silhouettes. Bind each vertex
// once to the underlying water triangle, including veins, buds and petals.
function* bindWeedBed(geometry,placement,scene,paint) {
  const water=scene.getObjectByName('GIS water surface');
  if(!water) return null;
  const surface=water.geometry.attributes.position, indices=water.geometry.index.array;
  const points=geometry.attributes.position, probe=new THREE.Vector3(), weights=new THREE.Vector3();
  geometry.computeBoundingBox();
  const bounds=geometry.boundingBox.clone().translate(new THREE.Vector3(placement.x,0,-placement.s));
  const bands=new Map(), nodes=[], nodeIds=new Map();
  function node(i) {
    if(!nodeIds.has(i)) {
      nodeIds.set(i,nodes.length);
      nodes.push(new THREE.Vector3().fromBufferAttribute(surface,i));
    }
    return nodeIds.get(i);
  }
  for(let i=0;i<indices.length;i+=3) {
    if(i%6144===0) yield;
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    const za=surface.getZ(a),zb=surface.getZ(b),zc=surface.getZ(c);
    const low=Math.min(za,zb,zc),high=Math.max(za,zb,zc);
    if(high<bounds.min.z || low>bounds.max.z) continue;
    const xa=surface.getX(a),xb=surface.getX(b),xc=surface.getX(c);
    if(Math.max(xa,xb,xc)<bounds.min.x || Math.min(xa,xb,xc)>bounds.max.x) continue;
    const corners=[node(a),node(b),node(c)];
    const face={corners,triangle:new THREE.Triangle(...corners.map(k=>nodes[k]))};
    for(let band=Math.floor(low);band<=Math.floor(high);band++) {
      if(!bands.has(band)) bands.set(band,[]);
      bands.get(band).push(face);
    }
  }
  const corners=new Uint16Array(points.count*3), blend=new Float32Array(points.count*2);
  function contains(face) {
    face.triangle.getBarycoord(probe,weights);
    return Math.min(weights.x,weights.y,weights.z)>=-1e-6;
  }
  let face;
  for(let i=0;i<points.count;i++) {
    if(i%512===0) yield;
    probe.set(placement.x+points.getX(i),0,points.getZ(i)-placement.s);
    if(!face || !contains(face)) face=bands.get(Math.floor(probe.z))?.find(contains);
    if(!face) return null;
    corners.set(face.corners,3*i);
    blend[2*i]=weights.x;blend[2*i+1]=weights.y;
  }
  geometry.setAttribute('bedCorners',new THREE.BufferAttribute(corners,3));
  geometry.setAttribute('bedWeights',new THREE.BufferAttribute(blend,2));
  const slots=THREE.MathUtils.ceilPowerOfTwo(Math.ceil(nodes.length/4));
  const heights=new Float32Array(slots*4),material=paint.clone();
  material.customProgramCacheKey=()=>'weed-water-'+slots;
  material.onBeforeCompile=shader=>{
    shader.uniforms.bedHeights={value:heights};
    shader.vertexShader=`attribute vec3 bedCorners;
      attribute vec2 bedWeights;
      uniform vec4 bedHeights[${slots}];
      float bedHeight(float n) { return bedHeights[int(n*.25)][int(mod(n,4.))]; }
      `+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      transformed.y += dot(vec3(bedWeights,1.-bedWeights.x-bedWeights.y),
        vec3(bedHeight(bedCorners.x),bedHeight(bedCorners.y),bedHeight(bedCorners.z)));`);
  };
  const wake=scene.userData.raceWakeSurface;
  let lastTime,lastWake;
  return {material,update(){
    const t=water.material.uniforms.swellTime.value,revision=wake?.texture.version;
    if(t===lastTime && revision===lastWake) return;
    lastTime=t;lastWake=revision;
    for(let i=0;i<nodes.length;i++) {
      const {x,z}=nodes[i];
      heights[i]=waveHeight(x,z,t)+(wake?.sample(x,z)??0);
    }
  }};
}

function createProps(parent,course,parts,material,owned,fx,hasGator) {
  const rampModels=makeRampModels(parent,course);
  const batches=new Map(), animals=new Map(), visible=[], dummy=new THREE.Object3D();
  const display=displayCase();
  owned.add(display.geometry);
  const caseKey='Display case';
  const cases={key:caseKey,kind:caseKey,geo:display.geometry,mesh:null,items:[]};
  batches.set(caseKey,cases);
  const pickupPaint=material.clone();
  pickupPaint.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*.65;');
  };
  // Keep the prepared body detached until the normal reveal. Both render
  // targets compile the same mesh; its wake and warning are created on reveal.
  let preparedBody;
  function prepareGatorProgram(renderer,camera) {
    if(!hasGator)return;
    const first=animals.values().next().value;
    const body=first?.body ?? (preparedBody ??= makeGatorBody(parts,owned));
    renderer.compile(body,camera,parent.parent);
  }
  const fixedBeds=new Set(course.source?.objectId===2113?['weeds-20','weeds-21']:[]);
  const preparing=new Map();
  let lastPlacements, upcomingBeds=[];
  function* buildBed(obj) {
    const w=obj.width??3.4,l=obj.length??5.2, m=new Model(parts,material.flatShading);
    const count=Math.ceil(w*l*.38);
    for(let i=0;i<count;i+=2) {
      plants(m,false,w,l,i,i+2);
      yield;
    }
    const geo=m.geometry();
    geo.translate(0,-.013,l*.5);
    owned.add(geo);
    yield;
    const bed=yield* bindWeedBed(geo,obj,parent.parent,material);
    const mesh=new THREE.InstancedMesh(geo,bed?.material??material,1);
    mesh.name=obj.kind;mesh.visible=false;mesh.frustumCulled=false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    parent.add(mesh);
    const batch={key:obj.id,kind:obj.kind,geo,bed,mesh,items:[]};
    batches.set(obj.id,batch);
    preparing.delete(obj.id);
    return batch;
  }
  function prepareBed(obj,deadline) {
    if(!preparing.has(obj.id)) preparing.set(obj.id,buildBed(obj));
    const build=preparing.get(obj.id);
    do {
      const step=build.next();
      if(step.done) return step.value;
    } while(performance.now()<deadline);
  }
  function prepareAhead(state,camera,renderer) {
    if(!fixedBeds.size) return;
    if(lastPlacements!==state.objects) {
      lastPlacements=state.objects;
      upcomingBeds=(lastPlacements??[]).filter(obj=>obj.kind==='weeds' && fixedBeds.has(obj.id));
    }
    for(const obj of upcomingBeds) {
      if(batches.has(obj.id) || obj.active===false) continue;
      const ahead=(obj.s-state.s)*(state.loop?Math.sign(Math.cos(state.heading)):1);
      if(ahead<0 || ahead>360) continue;
      const batch=prepareBed(obj,performance.now()+1.25);
      if(batch) renderer.compile(batch.mesh,camera,parent.parent);
      break;
    }
  }
  // Build each variant once. Floaters of the same type share a draw across the course.
  function model(key,obj,w,l,h) {
    if(obj.kind==='weeds' && fixedBeds.has(obj.id)) {
      // A pinned camera or a restart may land directly inside the draw range.
      return batches.get(obj.id)??prepareBed(obj,Infinity);
    }
    let batch=batches.get(key);
    if(batch) return batch;
    const m=new Model(parts);
    switch(obj.kind) {
      case 'buoy': buoy(m,obj.side);break;
      case 'post': post(m);break;
      case 'slick': case 'weeds': plants(m,obj.kind==='slick',w,l);break;
      case 'stink':
        if(obj.deployed) stinkCloud(m,w,l); else pickupModel(m,obj.kind);
        break;
      case 'cafecito': case 'doble': case 'citrus': case 'doubloon': pickupModel(m,obj.kind);break;
      case 'obstacle': if(obj.feature)eurekaFixture(m,obj);else log(m,w,l);break;
      case 'finish': finish(m,w);break;
      default: return null;
    }
    const geo=m.geometry();owned.add(geo);
    batch={key,kind:obj.kind,geo,mesh:null,items:[]};
    batches.set(key,batch);return batch;
  }
  function update(state,t,leadHull,opponents,pickupsOnly=false) {
    display.material.uniforms.clock.value=t;
    if(!pickupsOnly)rampModels.update(state,t);
    for(const b of batches.values()) b.items.length=0;
    visible.length=0;
    // The event records exact takeoff coordinates and survives landing. This
    // also reconstructs the same plume on a first draw of a pinned live jump.
    const events=state.events??[];
    for(let i=events.length-1;!pickupsOnly && i>=0;i--){
      const e=events[i],age=(state.time??t)-e.time;
      if(age>2.15)break;
      if(age>=0&&e.kind==='launch'){
        const deck=state.objects.find(o=>o.id===e.objectId);
        if(deck){
          const actor=e.actor==='rival' && (opponents.find(a=>a.state?.id===e.actorId)??opponents[0]);
          if(!actor || actor.group.visible)fx.lip(deck,actor?actor.state:state,t,actor?actor.hull:leadHull,e,age);
        }
      }
    }
    if(!pickupsOnly)for(const a of animals.values())a.hide();
    for(const o of state.objects??[]) {
      if(course.id==='eureka-demo' && Math.abs(o.x-state.x)>280)continue;
      if(pickupsOnly && (o.deployed || !(isPickup(o.kind) || o.kind==='doubloon')))continue;
      const along=(o.s-state.s)*(state.loop?Math.sign(Math.cos(state.heading)):1);
      const nearRival=o.kind==='gator' && state.rival && Math.abs(o.s-state.rival.s)<75;
      if(o.active===false || o.revealed===false && isPickup(o.kind) || (!nearRival && (along < -75 || Math.abs(o.s-state.s)>280))) continue;
      if(o.kind==='gator'){
        let animal=animals.get(o.id);
        if(!animal){
          animal=makeGator(parent,preparedBody ?? makeGatorBody(parts,owned),course,o,fx);
          preparedBody=null;
          animals.set(o.id,animal);
        }
        animal.update(o,state,t);continue;
      }
      let w=o.width,l=o.length,h=o.height,key=o.kind;
      if(o.kind==='ramp' || o.kind==='glide')continue;
      if(o.kind==='finish'){
        w=finishSpan(course,o);key+=':'+w;
      } else if(o.kind==='weeds' || o.kind==='slick' || o.kind==='obstacle' || o.deployed){
        w=w??3.4;l=l??5.2;key+=':'+w+':'+l;
        if(o.feature)key+=':'+o.feature+':'+o.side;
      } else if(o.kind==='buoy') key+=':'+o.side;
      const b=isPickup(o.kind) && !o.deployed ? cases : model(key,o,w,l,h);
      if(b) {
        if(!b.items.length) visible.push(b);
        b.items.push(o);
      }
    }
    for(const b of batches.values()) if(b.mesh && (!pickupsOnly || b===cases || b.key==='doubloon')){
      b.mesh.visible=false;b.mesh.count=0;
    }
    for(const b of visible) {
      if(!b.mesh || b.mesh.instanceMatrix.count<b.items.length) {
        if(b.mesh){parent.remove(b.mesh);b.mesh.dispose();}
        const paint=b===cases?display.material:b.bed?.material ?? (b.kind==='doubloon'?pickupPaint:material);
        b.mesh=new THREE.InstancedMesh(b.geo,paint,Math.max(4,b.items.length*2));
        b.mesh.name=b.kind;b.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        b.mesh.frustumCulled=false; parent.add(b.mesh);
        if(b===cases)parent.parent?.userData.reflectRaceObject?.(b.mesh);
      }
      for(const [i,o] of b.items.entries()) {
        const phase=t*1.7+o.s*.43, bob=Math.sin(phase), kind=o.kind;
        dummy.position.set(o.x,0,-o.s);dummy.rotation.set(0,0,0);dummy.scale.set(1,1,1);
        if((isPickup(kind) || kind==='doubloon') && !o.deployed){
          pickupPose(dummy,o,state,t,course);
          if(o.hopHeight)dummy.position.y+=o.hopHeight;
        } else if(kind==='buoy'){
          dummy.position.y=.055*bob;dummy.rotation.z=.046*Math.sin(phase*.78);
        } else if(kind==='obstacle'){
          dummy.rotation.y=-(o.yaw??0)+(o.feature==='gator' && o.side>0?Math.PI:0);
          if(o.feature!=='lift' && o.feature!=='dock'){
            dummy.rotation.x=.026*bob;dummy.position.y=.035*bob-(o.feature==='gator'?.25:0)-.65*(o.dive??0);
          }
        } else if(o.deployed) {
          dummy.position.y=.043*bob+(o.heightAboveWater??0);
          if(o.throw)dummy.scale.setScalar(.26);
        }
        dummy.updateMatrix(); b.mesh.setMatrixAt(i,dummy.matrix);
      }
      b.bed?.update();
      b.mesh.visible=true;b.mesh.count=b.items.length; b.mesh.instanceMatrix.needsUpdate=true;
    }
  }
  function pickupGeometry(kind) {
    return (batches.get(kind) ?? model(kind,{kind})).geo;
  }
  function prepareReflection(renderer,camera) {
    rampModels.prepareAtlasPrograms(renderer,camera,parts.box,true);
    // Compile with the reflector's actual target, lights and instancing flags.
    const sample=new THREE.InstancedMesh(display.geometry,display.material,0);
    renderer.compile(sample,camera,parent.parent);
    sample.dispose();
    prepareGatorProgram(renderer,camera);
  }
  return {update,prepareAhead,pickupGeometry,prepareReflection,prepareGatorProgram,prepareMarkPrograms:rampModels.preparePrograms,dispose(){preparedBody?.material.dispose();rampModels.dispose();preparing.clear();display.material.dispose();pickupPaint.dispose();for(const b of batches.values()) {b.bed?.material.dispose();b.mesh?.dispose();}for(const a of animals.values())a.dispose();}};
}

// Read the frozen scene pose once. Dimensions include actual plated hull and
// head vertices, not rotated AABB corners, mounted props or the rear passenger.
function posedVertices(root) {
  root.updateWorldMatrix(true,true);
  const result=[],seen=new Set();
  root.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const pos=mesh.geometry.attributes.position,v=new THREE.Vector3();
    for(let i=0;i<pos.count;i++){
      v.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);
      const key=[v.x,v.y,v.z].map(n=>Math.round(n*10000)).join(',');
      if(!seen.has(key)){seen.add(key);result.push(v.clone());}
    }
  });
  return result;
}
function projectedBounds(points,camera) {
  const box=new THREE.Box2(),v=new THREE.Vector3();
  for(const p of points)box.expandByPoint(v.copy(p).project(camera));
  return box;
}
function copyShot(camera,frame){
  camera.fov=frame.fov;camera.position.copy(frame.position);camera.quaternion.copy(frame.quaternion);
  camera.updateProjectionMatrix();camera.updateMatrixWorld();camera.userData.shotChecks=frame.userData.shotChecks;
}

// Solve distance from the posed head and waist at this lens and horizon.
// The lightweight setup runs once per capture aspect, outside the ride loop.
function riderPortrait(actor,horizon,hipNdc) {
  const fov=66,tan=Math.tan(THREE.MathUtils.degToRad(fov/2));
  const pitch=Math.atan((1-2*horizon)*tan);
  const hip=actor.rider.getObjectByName('Waist').getWorldPosition(new THREE.Vector3());
  const heads=posedVertices(actor.rider.getObjectByName('Neck')).map(v=>v.sub(hip));
  const hull=posedVertices(actor.craft),frame=new THREE.PerspectiveCamera(fov,16/9,.08,1250);
  function place(yaw,hipX,span){
    const headNdc=hipNdc+span;
    const right=new THREE.Vector3(Math.cos(yaw),0,Math.sin(yaw));
    const forward=new THREE.Vector3(Math.sin(yaw)*Math.cos(pitch),-Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch));
    const up=right.clone().cross(forward);
    let distance=0;
    for(const v of heads)distance=Math.max(distance,(v.dot(up)/tan-headNdc*v.dot(forward))/span);
    frame.position.copy(hip).addScaledVector(forward,-distance)
      .addScaledVector(right,-distance*tan*frame.aspect*(2*hipX-1)).addScaledVector(up,-distance*tan*hipNdc);
    frame.lookAt(forward.add(frame.position));frame.updateProjectionMatrix();frame.updateMatrixWorld();
    const bounds=projectedBounds(hull,frame);
    return (bounds.max.x-bounds.min.x)*.5;
  }
  return {frame,hull,place,hip,heads};
}

function wildChaseCamera(actor,state,animal,action) {
  const horizon=action ? .25 : .29,{hull,place,frame,hip,heads}=riderPortrait(actor,horizon,action ? -.33 : -.25);
  const bankExtent=[...hull];
  if(animal){
    bankExtent.push(animal.localToWorld(new THREE.Vector3(-2.96,.28+animal.morphTargetInfluences[2],-.43)),
      animal.localToWorld(new THREE.Vector3(2.3,.39,0)));
  }
  // Face down the surveyed west toe. The house up-bank at station 856 lies
  // to the left of this axis; retain the broader shoulder angle on E7/E8.
  let bestYaw=-.35;
  if(!action){
    let error=Infinity;
    for(let i=0;i<=20;i++){
      const yaw=state.heading-.61-i*.061;
      const diff=Math.abs(place(yaw,.605,.50)-.27);
      if(diff<error){error=diff;bestYaw=yaw;}
    }
  }
  let aspect=0;
  return camera=>{
    if(aspect!==camera.aspect){
      aspect=frame.aspect=camera.aspect;
      let skiWidth;
      if(aspect>=1.1)skiWidth=place(bestYaw,action ? .66 : .605,.50);
      else {
        let hipX=.46,span=.48;
        for(let i=0;i<7;i++){
          skiWidth=place(action ? .05 : -.74,hipX,span);
          const box=projectedBounds(bankExtent,frame),width=box.max.x-box.min.x;
          if(box.min.x>-.96&&box.max.x<.96)break;
          hipX-=.24*(box.max.x+box.min.x);
          span*=Math.min(1,1.85/width);
        }
      }
      const vertex=new THREE.Vector3();
      let headTop=-Infinity;
      for(const v of heads)headTop=Math.max(headTop,vertex.copy(v).add(hip).project(frame).y);
      frame.userData.shotChecks={headToHip:(headTop-hip.clone().project(frame).y)*.5,skiWidth,horizon};
      if(action && animal){
        const tail=bankExtent.at(-2).clone().project(frame),jaw=bankExtent.at(-1).clone().project(frame);
        Object.assign(frame.userData.shotChecks,{tailX:(tail.x+1)*.5,jawX:(jaw.x+1)*.5});
      }
    }
    copyShot(camera,frame);
    return frame.userData.shotChecks.headToHip;
  };
}

function nightCamera(lead,rival,state) {
  const horizon=.33,{frame,place,hip}=riderPortrait(lead,horizon,-.25);
  const rivalHead=rival.rider.getObjectByName('Neck').getWorldPosition(new THREE.Vector3());
  let aspect=0;
  return camera=>{
    if(aspect!==camera.aspect){
      aspect=frame.aspect=camera.aspect;
      const span=Math.min(.46,.46*aspect/.95);
      place(Math.PI-.52,.49,span);
      const head=rivalHead.clone().project(frame),waist=hip.clone().project(frame);
      frame.userData.shotChecks={headToHip:span*.5,horizon,rivalX:(head.x+1)*.5,
        rivalY:(1-head.y)*.5,lateralSeparation:Math.abs(head.x-waist.x)*.5,
        raceGap:state.s-state.rival.s};
    }
    copyShot(camera,frame);return frame.userData.shotChecks;
  };
}

// Maximum crossing height visible across the hull's horizontal interval. Clip
// triangle edges in homogeneous coordinates so a kerb extending behind the
// camera cannot turn into a false horizon or hide a foreground railing.
function crossingTop(camera,meshes,left,right){
  let top=-1;
  const matrix=new THREE.Matrix4(),clip=new THREE.Vector4();
  for(const mesh of meshes){
    matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    const geo=mesh.geometry, pos=geo.attributes.position, projected=new Float64Array(pos.count*3);
    for(let i=0;i<pos.count;i++){
      clip.set(pos.getX(i),pos.getY(i),pos.getZ(i),1).applyMatrix4(matrix);
      projected[i*3]=clip.x;projected[i*3+1]=clip.y;projected[i*3+2]=clip.w;
    }
    const count=geo.index?.count??pos.count;
    for(let i=0;i<count;i+=3)for(let j=0;j<3;j++){
      const a=(geo.index?.getX(i+j)??i+j)*3,b=(geo.index?.getX(i+(j+1)%3)??i+(j+1)%3)*3;
      const x=projected[a],y=projected[a+1],w=projected[a+2],dx=projected[b]-x,dy=projected[b+1]-y,dw=projected[b+2]-w;
      let lo=0,hi=1;
      // left <= x/w <= right in the visible half-space.
      for(let side=0;side<3;side++){
        const from=side===0?x-left*w:side===1?right*w-x:w-camera.near;
        const change=side===0?dx-left*dw:side===1?right*dw-dx:dw;
        if(change>0)lo=Math.max(lo,-from/change);
        else if(change<0)hi=Math.min(hi,-from/change);
        else if(from<0){hi=-1;break;}
      }
      if(lo<=hi)top=Math.max(top,(y+dy*lo)/(w+dw*lo),(y+dy*hi)/(w+dw*hi));
    }
  }
  return top;
}

function jumpCamera(actor,state,ramp,scene,view,landedAt) {
  const hull=posedVertices(actor.craft),frame=new THREE.PerspectiveCamera();
  const crossing=['Dry street crossing','Asphalt wearing course','Broomed concrete and aggregate repairs',
    'Galvanized crossing pipework','Roadside ground'].map(name=>scene.getObjectByName(name)).filter(Boolean);
  for(const mesh of crossing)mesh.updateWorldMatrix(true,false);
  const lip=[-1,1].map(side=>new THREE.Vector3(ramp.x+side*ramp.width*.5,ramp.height,-ramp.lipS));
  const landing=landedAt?new THREE.Vector3(landedAt.x,landedAt.y,-landedAt.s):new THREE.Vector3(ramp.x,0,-ramp.landingStart);
  const body=posedVertices(actor.rider);
  const ray=new THREE.Raycaster(),aim=new THREE.Vector3();
  let aspect=0;
  return camera=>{
    if(aspect!==camera.aspect){
      aspect=frame.aspect=camera.aspect;frame.near=camera.near;frame.far=camera.far;
      // Sight across the near edge of the street. Both wet reaches and the
      // actual painted top must enter the frame together at the ridden apex.
      if(view==='lip'){
        frame.position.set(state.x+9.2,state.y+1.15,-state.s-5.2);
        frame.lookAt(state.x-.85,state.y+.35,-state.s+.65);
      }else if(view==='side'){
        frame.position.set(ramp.x+23,ramp.height+3.4,-ramp.lipS-11.8);
        frame.lookAt(ramp.x+12.4,state.y-.67,-ramp.lipS-11.6);
      }else if(view==='approach'){
        frame.position.set(ramp.x+17,ramp.height+7.05,-ramp.lipS+13);
        frame.lookAt(ramp.x-3.08,state.y-.8,-ramp.lipS-2.61);
      }else{
        frame.position.set(ramp.x+21.5,ramp.height+4.05,-ramp.lipS-2.4);
        frame.lookAt(ramp.x+10.1,state.y-.61,-ramp.lipS-7.6);
      }
      const lens=view==='side'||view==='approach'?65:58;
      const aperture=Math.tan(THREE.MathUtils.degToRad(lens/2));
      frame.fov=THREE.MathUtils.radToDeg(2*Math.atan(aperture*Math.max(1,(16/9)/aspect)));
      frame.updateProjectionMatrix();frame.updateMatrixWorld();
      const box=projectedBounds(hull,frame),edge=projectedBounds(lip,frame);
      const group=projectedBounds(body,frame).union(box);
      const road=crossingTop(frame,crossing,box.min.x,box.max.x);
      const wet=landing.clone().project(frame);
      ray.set(frame.position,aim.copy(landing).sub(frame.position).normalize());
      ray.far=frame.position.distanceTo(landing)-.05;
      const rampMesh=scene.getObjectByName(ramp.id+' wake wedge');
      if(rampMesh)rampMesh.updateWorldMatrix(true,false);
      const blocker=ray.intersectObjects(rampMesh?[...crossing,rampMesh]:crossing,false)[0];
      frame.userData.shotChecks={
        roadGap:(box.min.y-road)*.5, lipGap:(box.min.y-edge.max.y)*.5,
        lipInFrame:edge.min.x>=-1 && edge.max.x<=1 && edge.min.y>=-1 && edge.max.y<=1,
        touchdown:landedAt??null, landingScreen:wet.toArray().slice(0,2), landingOccluder:blocker?.object.name??null,
        landingVisible:!!landedAt && wet.z>-1 && wet.z<1 && Math.abs(wet.x)<1 && Math.abs(wet.y)<1 &&
          !blocker,
        lipWidth:(edge.max.x-edge.min.x)*.5, airHeight:state.y, groupHeight:(group.max.y-group.min.y)*.5,
        pitchDegrees:THREE.MathUtils.radToDeg(state.pitch),lens:frame.fov
      };
    }
    copyShot(camera,frame);return frame.userData.shotChecks;
  };
}

// Pass a fresh race to the pinned camera. The ordinary input edge, collision
// check, event log and visual animation all run on their normal clocks.
export function advanceToSignatureShot(race,kind='bash',poseAge) {
  if(kind!=='bash' && kind!=='kick') throw new RangeError('Expected bash or kick');
  race.step(.30,{throttle:true});
  const index=race.state.events.length;
  race.step(FIXED_STEP,{throttle:true,[kind]:true});
  const event=race.state.events.slice(index).find(e=>e.actor==='player' && e.kind==='strike-windup' && e.action===kind);
  if(!event) throw new Error('Race did not emit a player '+kind+' event');
  const age=poseAge??signatureContactAge(race.state.id,kind);
  const ticks=poseAge===undefined?Math.ceil(age/FIXED_STEP-1e-9):Math.round(age/FIXED_STEP);
  race.step(ticks*FIXED_STEP,{throttle:true});
  return race.state.events.slice(index).find(e=>e.actor==='player' && e.kind===kind)??event;
}

// The live rider scene includes the idle/countdown waves in its clock.
export function onWaveClock(event,offset) {
  const visual={...event,time:event.time+offset};
  if(event.startedAt!==undefined)visual.startedAt+=offset;
  if(event.contactAt!==undefined)visual.contactAt+=offset;
  return visual;
}

// Two tapered spray strokes. The heel sweeps up from the water and the
// hand sweeps down from above the shoulder. Leave the scoring point clear.
function strokeGeometry(){
  const positions=[],colors=[],indices=[];
  for(const size of [1,.63]){
    const first=positions.length/3;
    for(let i=0;i<=14;i++){
      const t=i/14,angle=t*1.43;
      const width=.069*size*Math.sin(Math.PI*t)**.65;
      for(const edge of [-1,1]){
        const radius=(size===1?.94:1.11)+edge*width;
        positions.push(radius*Math.cos(angle),radius*Math.sin(angle),0);
        colors.push(1,1,1,(1-t*t)*size);
      }
      const j=first+i*2;
      if(i)indices.push(j-2,j-1,j,j-1,j+1,j);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,4));
  g.setIndex(indices);
  return g;
}

function selectedModel(state,fallback) {
  const slot=state?.id??fallback;
  if(slot!=='euro')return slot;
  const style=state?.variant??(fallback?.startsWith('euro-')?fallback.slice(5):state?.modelId?.slice(5));
  return resolveRider(slot,style).modelId;
}

export function createRaceVisuals(scene,course,race,playerId,finishStore) {
  const initial=race?.state??race;
  const lookout={x:0,s:0,atlasCursor:{routeM:0,branch:'main'}};
  // Carlos can see an approaching exposed shelf before the actual rescue.
  // This samples the same shelf read-only and only changes his supporting hand.
  function approachingRoots(r){
    if(!r?.tide || !r.atlasCursor || !r.speed)return false;
    const ahead=.24*r.speed*.44704,heading=r.velocityHeading??r.heading;
    lookout.x=r.x+ahead*Math.sin(heading);
    lookout.s=r.s+ahead*Math.cos(heading);
    lookout.atlasCursor.routeM=r.atlasCursor.routeM+ahead;
    lookout.atlasCursor.branch=r.atlasCursor.branch;
    return tideContact(r.tide,lookout,r.time+.24);
  }
  const root=new THREE.Group();
  root.name='Course gameplay';
  scene.add(root);
  const parts={box:new THREE.BoxGeometry(),round:new THREE.CylinderGeometry(.5,.5,1,10),
    cup:new THREE.CylinderGeometry(.5,.34,1,12),pebble:new THREE.SphereGeometry(.5,9,5),
    tooth:new THREE.ConeGeometry(.5,1,4),transform:new THREE.Object3D()};
  const owned=new Set([parts.box,parts.round,parts.cup,parts.pebble,parts.tooth]);
  const paint=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.79,metalness:.025,flatShading:true});
  const waterDrops=new THREE.MeshLambertMaterial({flatShading:true});
  const ringPaint=lifeRingPaint(paint);
  const stale=new THREE.MeshStandardMaterial({color:0x5a6170,roughness:.92});
  function makeRings(colors){
    return colors.map((color,i)=>{
      const m=new Model(parts);lifeRing(m,i,color);const g=m.geometry();owned.add(g);return g;
    });
  }
  const rings=makeRings(ringColors);
  let shellRings;
  const sun=scene.getObjectByProperty('isDirectionalLight',true)?.color??new THREE.Color(0xffefce);
  const swell=course.waterType==='FRESH' && (course.source?.objectId===2113 || course.name==='Eureka Canal');
  const boostLines=slipstreamVisuals(root,initial?.boostMarks,swell);
  const fx=effects(root,parts,waterDrops,swell,sun), props=createProps(root,course,parts,paint,owned,fx,initial?.objects?.some(o=>o.kind==='gator'));
  const inventory=createPickupVisuals(root,parts,owned,paint,course,()=>new Model(parts),props.pickupGeometry);
  const specials=raceSpecialVisuals(root,initial,course);
  const castId=selectedModel(initial,playerId??'mick'), rivalDefault=castId==='gasparilla'?'chains':'gasparilla';
  const raceHulls=new Map(),mounts=new Map();
  const stroke=strokeGeometry();
  owned.add(stroke);
  const lost=[],contactPoint=new THREE.Vector3();
  let contactBeat=null;
  function actor(name,id,seed) {
    const group=new THREE.Group();
    group.name=name;group.rotation.order='YXZ';group.scale.setScalar(actorScale);root.add(group);
    // The demo water shader owns the two interacting wakes. Avoid compiling
    // the unused fallback foam program and uploading empty ribbons.
    const wake=course.demoLots && scene.userData.raceWakeSurface?.uniforms ? null : wakeTrail(root,seed,course);
    const a={group,id:null,seed,wake,rings:[],count:3,hitAt:-100,strikeAt:-100};
    const arc=a.arc=new THREE.Mesh(stroke,new THREE.MeshBasicMaterial({
      vertexColors:true,side:THREE.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true
    }));
    arc.name='Strike sweep';
    arc.visible=false;
    root.add(arc);
    owned.add(arc.material);
    if(course.id==='eureka-demo'){
      const shade=new THREE.Mesh(new THREE.CircleGeometry(1,12),
        new THREE.MeshBasicMaterial({color:0x041821,transparent:true,opacity:.52,depthWrite:false}));
      shade.scale.set(.79,1.65,1);shade.visible=false;root.add(shade);a.waterShade=shade;
      owned.add(shade.geometry);owned.add(shade.material);
    }
    mount(a,id);
    return a;
  }
  function mount(a,id) {
    specials?.releaseMount(a.rider);
    a.removeFinish?.();a.signature?.dispose();a.wake?.reset();a.group.clear();
    const ski=makeSki(id), rider=makeRider(id,{riding:true});
    rider.position.y=ski.userData.riderFeetY??.32;
    const signature=attachSignature(rider,id,{riding:true});
    const craft=ski.children.find(o=>o.geometry?.userData.raceHull)??ski.children.find(o=>o.isMesh);
    if(craft?.geometry.userData.raceHull?.flareStern){
      if(!raceHulls.has(id)){
        // Broader shoulders above the waterline, with a deeper keel below the
        // running boards. Work in full-size hull coordinates for the junior ski.
        const geo=craft.geometry.clone(), vertices=geo.attributes.position;
        const craftScale=rider.scale.y;
        for(let i=0;i<vertices.count;i++){
          const x=vertices.getX(i), y=vertices.getY(i), z=vertices.getZ(i);
          const station=z/craftScale,height=y/craftScale;
          const aft=THREE.MathUtils.smoothstep(-station,.43,1.04);
          const sidewall=1-THREE.MathUtils.smoothstep(height,.22,.48);
          const middle=1-THREE.MathUtils.smoothstep(Math.abs(station),.82,1.45);
          const keel=(1-THREE.MathUtils.smoothstep(height,-.03,.29))*middle;
          vertices.setXYZ(i,x*(1+.21*aft+.14*sidewall*middle),
            y+craftScale*(aft*clamp(height-.16,0,.18)*.40-.12*keel),z-.052*craftScale*aft*sidewall);
        }
        geo.computeVertexNormals();geo.computeBoundingSphere();geo.computeBoundingBox();
        raceHulls.set(id,geo);owned.add(geo);
      }
      craft.geometry=raceHulls.get(id);
    }
    let fit=mounts.get(craft?.geometry);
    if(!fit){
      fit=fitRaceMount(craft?.geometry,rider.scale.y,ski);
      mounts.set(craft?.geometry,fit);
      if(craft && fit.geometry!==craft.geometry)owned.add(fit.geometry);
    }
    if(craft)craft.geometry=fit.geometry;
    a.registration=mountRegistration(a.group,ski,rider,fit);
    a.flashMaterial?.dispose();
    a.dryHullMaterial=craft?.material;
    a.flashMaterial=a.dryHullMaterial?.clone();
    if(craft)craft.material=a.flashMaterial;
    const body=id==='couple'?rider.getObjectByName('Driver'):rider;
    // A brief reflected aqua edge lets dark leather separate from the
    // canal. Only the swinging leg changes, never the shared cast paint.
    const striker=id==='couple'?rider.getObjectByName('Passenger'):rider;
    a.bootLights?.flat().forEach(m=>{owned.delete(m);m.dispose();});
    a.bootLights=[-1,1].map(side=>['Knee ','Foot '].map(name=>{
      const mesh=striker.getObjectByName(name+side).children[0];
      mesh.material=mesh.material.clone();
      owned.add(mesh.material);
      return mesh.material;
    }));
    a.flailArms=[-1,1].map(side=>({shoulder:body.getObjectByName('Shoulder '+side),elbow:body.getObjectByName('Elbow '+side)}));
    if(craft&&!craft.geometry.boundingBox)craft.geometry.computeBoundingBox();
    const bounds=craft?.geometry.boundingBox;
    a.hull=bounds?{stern:(fit.centre-bounds.min.z)*fit.scale,chine:bounds.max.x*.82*fit.scale}:{...standardHull};
    // Seat each emitter on this hull's geometry. The variants differ in
    // stern length and beam; the lowest rear hardware is the pump outlet.
    const metrics=a.hull,vertices=craft?.geometry.attributes.position,point=new THREE.Vector3();
    const target=new THREE.Vector3(metrics.chine,.08,-.61*metrics.stern);
    const chine=target.clone();let error=Infinity,back=Infinity,low=.17,high=.17;
    for(let i=0;i<(vertices?.count??0);i++){
      point.fromBufferAttribute(vertices,i);point.z-=fit.centre;point.multiplyScalar(fit.scale);
      const diff=point.distanceToSquared(target);
      if(diff<error){error=diff;chine.copy(point);}
      if(Math.abs(point.x)>.19 || point.y>.40)continue;
      if(point.z<back-.001){back=point.z;low=high=point.y;}
      else if(Math.abs(point.z-back)<.001){low=Math.min(low,point.y);high=Math.max(high,point.y);}
    }
    metrics.group=a.registration.emitter;
    metrics.nozzle=new THREE.Vector3(0,(low+high)*.5,Number.isFinite(back)?back:-metrics.stern);
    if(a.group.name==='Player')scene.userData.raceWakeSurface?.setStern?.(0,-metrics.nozzle.z);
    metrics.chines=[chine,chine.clone().setX(-chine.x)];
    metrics.bow=craft?bowProfiles(craft,fit):[[],[]];
    const stack=new THREE.Group();stack.name='Stern life rings';
    stack.visible=!initial?.cleanDuel;
    const royal=id==='king-carlos';
    const hoops=royal && stack.visible?(shellRings??=makeRings([0x8b4c35,0xbda16e,0xd9d2b8])):rings;
    stack.position.fromArray(ski.userData.ringAnchor??[0,id==='snowbird'?.604:.402,-.82]);
    a.rings=hoops.map((geo,i)=>{
      const hoop=new THREE.Mesh(geo,ringPaint);hoop.name=['Inner red','Middle yellow','Outer green'][i];
      hoop.scale.setScalar(.78);hoop.position.y=i*.015;stack.add(hoop);return hoop;
    });
    a.cargo=inventory.mount(ski,rider.scale.y);
    ski.add(stack);a.group.add(ski,rider);
    if(a.group.name==='Player'){
      a.applyFinish=finish=>{a.removeFinish?.();a.removeFinish=applyFinish(ski,rider,finish);};
      a.removeFinish=applyFinish(ski,rider,readFinish(finishStore,id));
    }
    // The little reflection target resolves the jacket, head and hull.
    // Their common movement anchors the ski to the surface alongside its wake.
    for(const mesh of [craft,rider.getObjectByName('Jacket and insignia'),rider.getObjectByName('Face, hair and headwear')]) {
      if(mesh) scene.userData.reflectRaceObject?.(mesh);
    }
    Object.assign(a,{id,rider,craft,stack,signature,restAt:undefined,restAmount:undefined,lastLanding:-Infinity,trickPose:mountedTrickPose(rider),count:3,hitAt:-100,strikeAt:-100,impactAt:Infinity,reactionAt:-Infinity,reactionSide:0,reactionStrength:0,filmAt:-100,filmSide:0,
      poseState:{kind:null,side:1,age:Infinity,filming:0,tauntTime:0}});
  }
  // Slot identity stays fixed when a different ski moves into strike range.
  // Only the focus (wake and camera) changes. Never remount on an overtake.
  const lead=actor('Player',castId,3);
  const opponents=(initial?.rivals??[initial?.rival]).map((r,i)=>
    actor(i?'Rival '+(i+1):'Rival',selectedModel(r,rivalDefault),81+67*i));
  const actors=[lead,...opponents];
  let other=opponents[0];
  function opponent(id){
    return opponents.find(a=>a.state?.id===id)??other;
  }
  // Archived motors predate the shared navigation footprint.
  const footprint = course?.atlas && (race?.wakeFootprint ?? createAtlasNavigation(course).wakeFootprint);
  const playerWind=draftWind(root,course,footprint), rivalWind=draftWind(root,course,footprint);
  function shedRing(a,i,t,side) {
    let drop=lost.find(p=>!p.mesh.visible);
    if(!drop && lost.length<6) {
      drop={mesh:new THREE.Mesh(rings[i],paint)};lost.push(drop);root.add(drop.mesh);
    }
    if(!drop) return;
    const p=a.rings[i].getWorldPosition(new THREE.Vector3());
    root.worldToLocal(p);
    Object.assign(drop,{x:p.x,y:p.y,z:p.z,t,side});
    drop.mesh.geometry=a.rings[i].geometry;a.rings[i].getWorldScale(drop.mesh.scale);drop.mesh.visible=true;
  }
  // A hand-held swing can start lining up while the two skis close. The
  // motor alone decides whether it connects at the end of the wind-up.
  function aimTableware(a,time){
    const age=time-a.strikeAt;
    return a.poseState.kind==='bash' && (a.id==='euro-hans'||a.id==='euro-greta') &&
      age>=0 && age<=signatureContactAge(a.id,'bash');
  }
  function pose(a,s,t,speed,heading,lean,air,light,lowEffects) {
    const group=a.group;
    group.position.set(s.x,s.y??0,-s.s);
    // Cast models face +Z. A positive simulation heading sends the bow to world +X.
    group.rotation.set(-(s.pitch??0),Math.PI-heading,s.hullLean === undefined ? lean*.49 : s.hullLean*.245,'YXZ');
    if(course.id==='eureka-demo' && !air && !lowEffects){
      // Lean into the loaded chine as the pump pushes through the corner.
      group.rotation.z+=lean*.26*THREE.MathUtils.smoothstep(speed,22,58);
    }
    if(s.trick?.kind==='whip'){
      const swing=s.trick.side*trickEnvelope(s.trick);
      group.rotation.y-=.99*swing;group.rotation.z+=.29*swing;
    }
    if(s.wobbleTime>0)group.rotation.z+=.31*(s.wobbleTime/.55)*Math.cos((.55-s.wobbleTime)*24);
    const action=a.poseState;
    const fitContact=a.signature?.contactFits?.[action.kind];
    a.arc.visible=false;
    if(a.litBoot){
      for(const m of a.litBoot)m.emissive.setHex(0);
      a.litBoot=null;
    }
    const elapsed=t-a.reactionAt;
    const phase=elapsed/(a.reactionDuration||1);
    const recovering=phase>=0 && phase<1;
    const flail=recovering?Math.sin(Math.PI*phase)**.8:0;
    const recoil=recovering?(Math.exp(-8*elapsed)*Math.cos(18*elapsed)+flail*(.9*Math.sin(phase*2*Math.PI)+.45))*a.reactionSide*a.reactionStrength:0;
    if(a.flashMaterial){
      const immune=elapsed>=0 && elapsed<1.5;
      if(a.id==='king-carlos'){
        // Wet timber goes dark and catches the existing light in a sharper glint.
        const wet=immune?(lowEffects?.38:.54+.46*Math.cos(4*Math.PI*elapsed)):0;
        a.flashMaterial.color.copy(a.dryHullMaterial.color).multiplyScalar(1-.48*wet);
        a.flashMaterial.roughness=a.dryHullMaterial.roughness*(1-.68*wet);
      }else{
        const flash=immune?(lowEffects?.12:.32+.29*Math.cos(elapsed*12.56)):0;
        a.flashMaterial.emissive.copy(a.dryHullMaterial.emissive).addScalar(flash);
      }
    }
    const scale=lowEffects?.34:1;
    action.bodyRecoil=scale*recoil;
    group.rotation.z+=scale*recoil*.13;
    group.rotation.y+=scale*recoil*.11;
    if(action.kind){
      const phase=2*strikePhase(t-a.strikeAt,a.id,action.kind);
      if(phase>=0&&phase<2){
        const coil=Math.sin(Math.PI*clamp(phase/.92,0,1));
        const release=THREE.MathUtils.smoothstep(phase,.72,1.02)*(1-THREE.MathUtils.smoothstep(phase,1.20,2));
        // Keep the weight-bearing stance on a confirmed reach. Reduced effects
        // damp the victim's recoil and leave the camera level.
        const stance=action.connected&&fitContact?1:scale;
        const f=phase*.5,wind=windUp(f),past=overshoot(f),through=followThrough(f),check=rebound(f);
        // Transfer weight onto the outside rail, then let the bow chase
        // the swing. The rider and both footboards share the same pivot.
        group.rotation.y+=stance*action.side*(.17*coil-.16*release+.27*wind-.12*past-.29*through+.14*check);
        const bank=action.kind==='kick'&&fitContact ? .22 : .115;
        group.rotation.z+=stance*action.side*(.125*coil-bank*release+.22*wind-.18*past-.19*through+.12*check);
        group.rotation.x+=stance*(-.085*wind+.095*through-.04*check);
        if(!lowEffects&&f>.365&&f<.765){
          const arc=a.arc,kick=action.kind==='kick';
          const sweep=THREE.MathUtils.smoothstep(f,.365,.5);
          const finish=THREE.MathUtils.smoothstep(f,.50,.765);
          if(kick){
            a.litBoot=a.bootLights[action.side<0?0:1];
            a.litBoot[0].emissive.setHex(0x4cbfc0).multiplyScalar(sweep*(1-finish));
            a.litBoot[1].emissive.setHex(0xc6fff9).multiplyScalar(sweep*(1-finish));
          }
          arc.visible=true;
          arc.position.set(s.x,(s.y??0)+(kick?1.05:1.23),-s.s);
          const backhand=!kick&&a.id==='euro-hans'&&action.side>0;
          if(backhand){
            arc.position.x-=.39*Math.cos(heading);
            arc.position.z-=.39*Math.sin(heading);
          }
          const angle=(kick?-.56:.56)*(1-sweep)-.58*finish;
          arc.rotation.set(0,-heading,-action.side*angle,'YXZ');
          arc.scale.set(-action.side*(kick?1.1:backhand?.72:1.35),kick?-.85:backhand?.75:1.02,1);
          arc.material.color.setHex(kick?0x74fff2:0xffdc78);
          arc.material.opacity=.93*sweep*(1-finish);
        }
      }
    }
    action.tauntTime=s.tauntTime??0;
    if(a.id==='euro-hans'||a.id==='euro-greta')
      action.euroCruising=!s.trick && !s.airborne && !recovering && s.speed>8 && !s.finished &&
        !s.carveSide && s.surface!=='recovery' && s.surface!=='tow';
    if(a.id==='king-carlos'){
      const rescue=initial?.rootRescue??initial?.rival?.rootRescue;
      action.kingGather=s.trick?trickEnvelope(s.trick):0;
      const pulseReady=s.actionReady?.super && s.rival && Math.hypot(s.x-s.rival.x,s.s-s.rival.s)<27;
      const brace=pulseReady || approachingRoots(initial) || s.trick || s.airborne || recovering || rescue || s.waterPulse || s.superTime>0 ||
        s.wobbleTime>0 || s.tauntTime>0 || s.carveSide || s.finished || (s.surface && s.surface!=='water') ||
        (action.kind && t-a.strikeAt<strikeDuration(a.id,action.kind)) || t-(a.lastLanding??-Infinity)<.36;
      const target=brace?0:1-THREE.MathUtils.smoothstep(Math.abs(lean),.40,.82);
      // Advance once per displayed wave time, including interrupted transfers.
      // First draws and seeks take the current pose directly.
      const dt=t-(a.restAt??-Infinity);
      const step=dt/(target<a.restAmount? .16 : .26);
      a.restAmount=dt<0 || a.restAmount==null?target:a.restAmount+clamp(target-a.restAmount,-step,step);
      a.restAt=t;
      action.kingRest=a.restAmount;
      action.pulseAge=s.waterPulse?s.waterPulse.radius/32:Infinity;
      if(rescue && !s.waterPulse){
        const age=Math.max(0,initial.time-rescue.started);
        action.pulseAge=Math.min(.32,age)+Math.max(0,age-rescue.duration+.45);
      }
    }
    action.filming=a.filmSide*(1-THREE.MathUtils.smoothstep(t-a.filmAt,.18,1.25));
    const victim=a.victim??(a===lead?other:lead);
    function animateAt(time){
      action.age=time-a.strikeAt;
      const shoulders = s.hullLean === undefined ? -lean : lean - .78 * s.hullLean;
      a.trickPose.restore();
      a.registration.pose();
      a.rider.userData.animate?.(time,shoulders,0,action);
      a.trickPose.apply(s.trick);
      // The first contact frame keeps both grips. Then the free arm circles
      // up and back while its opposite grip and both footboards bear weight.
      if(flail){
        const side=a.reactionSide<0?-1:1, arm=a.flailArms[side<0?0:1];
        arm.shoulder.rotateZ(side*scale*flail*(1.8+.57*Math.sin(phase*TAU)));
        arm.shoulder.rotateX(-1.5*scale*flail*Math.cos(phase*TAU));
        arm.elbow.rotateX(.74*scale*flail*Math.sin(phase*TAU));
      }
      if(!fitContact||!victim.group.visible)return;
      const prepare=!action.connected && aimTableware(a,time);
      if(!action.connected&&!prepare)return;
      const beat=signatureContactAge(a.id,action.kind);
      let approach=1;
      if(prepare){
        const dx=victim.group.position.x-s.x,ds=-victim.group.position.z-s.s;
        const across=dx*Math.cos(heading)-ds*Math.sin(heading);
        if(across*action.side>=0)return;
        approach=1-THREE.MathUtils.smoothstep(Math.hypot(dx,ds),3.2,4.3);
      }
      // Let the lifted stein or tray finish winding up before aiming it.
      const weight=approach*THREE.MathUtils.smoothstep(action.age,beat*.68,beat)*
        (1-THREE.MathUtils.smoothstep(action.age,beat+.012,beat+.105));
      if(!weight)return;
      a.signature.contactPoint(action.kind,action.side,contactPoint);
      return fitContact(action.kind,action.side,weight,victim,contactPoint);
    }
    let sampled=false;
    // An input event starts the wind-up. Register the visual impact at the
    // prop tip or kicking foot, including the rear seat of the tandem.
    if(t+1e-9>=a.impactAt){
      const fitted=animateAt(a.impactAt);
      if(!fitted)a.signature.contactPoint(action.kind,action.side,contactPoint);
      root.worldToLocal(contactPoint);
      sampled=Math.abs(t-a.impactAt)<1e-8;

      // A fast crossing can separate the rigs after the simulation awards a
      // hit. Only a reachable fitted surface gets a contact burst or hit-stop.
      const reached=!fitted||fitted.gap<.04;
      if(reached){
        const hit=a.landed, p=hit.targetPose;
        const side=Math.sign((hit.x-p.x)*Math.cos(p.heading)-(hit.s-p.s)*Math.sin(p.heading))||-hit.side;
        const dx=side*Math.cos(p.heading),dz=side*Math.sin(p.heading);
        fx.hit(action.kind,p.x+dx*victim.hull.chine,p.y+.2,-p.s+dz*victim.hull.chine,
          a.impactAt,Math.floor(a.strikeAt*128)+23,null,{dx,dz});
      }
      if(a===lead || victim===lead)contactBeat={actorId:a.landed.actorId,signature:a.landed.signature,label:a.landed.label,targetId:a.landed.targetId,actor:a===lead?'player':'rival',target:victim===lead?'player':'rival',modelId:a.id,
        kind:action.kind,side:a.side,time:a.impactAt,age:action.age,point:contactPoint.toArray(),presented:sampled,reached,
        ...(fitted?{surface:fitted.surface,region:fitted.region,gapM:fitted.gap}:{})};
      a.impactAt=Infinity;
    }
    if(!sampled)animateAt(t);
    const count=elapsed<0?a.count:clamp(s.rings??3,0,3);
    if(count<a.count) {
      const side=Math.sign((a.attacker??(a===lead?other:lead)).group.position.x-s.x)||1;
      for(let i=count;i<a.count;i++) shedRing(a,i,t,-side);
      a.hitAt=t;
    }
    a.count=count;
    for(let i=0;i<3;i++) {
      a.rings[i].visible=count===0 || i<count;
      a.rings[i].material=count===0?stale:a.id==='king-carlos'?paint:ringPaint;
    }
    ringPaint.userData.clock.value=t;
    const dt=t-a.hitAt;
    const wobble=count>0 && dt>=0 && dt<.72 ? .16*Math.exp(-5*dt)*Math.cos(17*dt) : 0;
    a.stack.scale.set(1+wobble,1-wobble,1+wobble);
    const flying=course.id==='eureka-demo' && s.carveHopHeight>.16;
    if(a.waterShade){
      a.waterShade.visible=flying;
      if(flying){
        a.waterShade.position.set(s.x+.34*s.carveHopHeight,.105,-s.s+.4*s.carveHopHeight);
        a.waterShade.rotation.set(-Math.PI/2,-heading,0,'YXZ');
      }
    }
    a.wake?.update(s,t,speed,heading,lean,air||flying,light,scene.userData.raceWaveTime,a.hull);
    if(!flying && !air && s.surface!=='ramp' && !a.distant) fx.spray(s,t,effectSpeed(speed)*(course.id==='eureka-demo' && !lowEffects?1.36+.25*Math.abs(lean):1)*(s.wakeScale??1)*(s.surface==='slick'?.64:1),lean,a===lead?13:162+a.seed,scene.userData.raceWaveTime,a.hull,course.id==='eureka-demo' && !lowEffects,a!==lead && a!==other);
  }

  let lastTime=-Infinity,lastStation=NaN,eventTime=-Infinity,lastEventCount=0,lastEvents,disposed=false;
  const handled=new Set();
  function processEvents(state,t) {
    const events=state.events??[], simTime=state.time??t;
    let first=events.length;
    while(first>0 && events[first-1].time>=Math.max(eventTime,simTime-1.5)) first--;
    for(let i=first;i<events.length;i++){
      const e=events[i];
      if(e.time>simTime) continue;
      if(e.time>eventTime){eventTime=e.time;handled.clear();}
      const key=[e.kind,e.actorId??e.actor,e.objectId,e.targetId??e.target,e.side].join('/');
      if(handled.has(key)) continue;
      handled.add(key);
      const who=e.actor==='rival'?opponent(e.actorId):lead, at=who.state;
      if(!at || !who.group.visible) continue;
      const when=t-(simTime-e.time);
      let x=e.x??at.x,y=e.y??at.y??0,z=-(e.s??at.s);
      if(e.kind==='landing')who.lastLanding=when;
      if(e.kind==='carve-hop'){
        // Two brief fans leave the wet chines at the takeoff pose.
        const h=e.heading??at.heading;
        for(const side of [-1,1]){
          const dx=side*Math.cos(h), dz=side*Math.sin(h);
          fx.hit('carve-hop', x+dx*who.hull.chine, y, z+dz*who.hull.chine, when,
            Math.round(e.time*120)+23*side, null, {dx,dz});
        }
        continue;
      }
      if(e.kind==='filmed-wipeout'){
        who.filmAt=when;
        who.filmSide=-Math.sign((opponent(e.targetId).state?.x??x)-state.x);
        continue;
      }
      if(e.kind==='ball-release'){
        who.ballReleased=true;
        continue;
      }
      if(e.kind==='strike-windup') {
        who.victim=e.target==='rival'||who===lead?opponent(e.targetId):lead;
        if(who===lead && who.id==='coach-beard'){
          who.ballReleased=false;
          who.ballFoot=e.action==='kick'?who.rider.getObjectByName('Foot '+(-e.side)):null;
        }
        who.strikeAt=when;who.poseState.kind=e.action;who.poseState.connected=false;
        who.side=e.side;who.poseState.side=-e.side;who.impactAt=Infinity;
        continue;
      }
      const ballHit=e.kind==='ball-hit';
      if(e.kind==='bash' || e.kind==='kick' || e.kind==='stink-hit' || ballHit) {
        if(e.hit!==true)continue;
        const victim=e.target==='rival'||who===lead?opponent(e.targetId):lead;
        victim.attacker=who;
        if(e.kind==='stink-hit' || ballHit){
          const v=e.targetPose;
          victim.reactionAt=when;
          const cs=Math.cos(v.heading),sn=Math.sin(v.heading);
          // A thrown or kicked ball can arrive with the two hulls on different headings.
          const side=ballHit ? Math.sign((e.x-v.x)*cs-(e.s-v.s)*sn)||-e.side : -e.side;
          const dx=side*cs,dz=side*sn;
          fx.hit(e.kind,v.x+dx*victim.hull.chine,v.y+.2,-v.s+dz*victim.hull.chine,when,i,null,{dx,dz});
        }else{
          who.victim=victim;who.landed=e;who.poseState.connected=true;who.poseState.kind=e.kind;
          who.side=e.side;who.poseState.side=-e.side;
          who.strikeAt=when-(e.time-e.startedAt);
          who.impactAt=who.strikeAt+signatureContactAge(who.id,e.kind);
          victim.reactionAt=who.impactAt;
        }
        victim.reactionDuration=e.wobbleSeconds;
        victim.reactionSide=e.side;
        victim.reactionStrength=(ballHit ? e.action : e.kind)==='kick'?1.18:1;
        continue;
      } else if(e.kind==='post') {
        const o=state.objects?.find(o=>o.id===e.objectId);
        if(o){x=o.x;z=-o.s;} y=.47;
      } else if(!['head-on','landing','ram','super'].includes(e.kind)) continue;
      fx.hit(e.kind,x,Math.max(.09,y),z,when,Math.floor(e.time*128)+23,e.item);
    }
  }
  let cargoEventIndex=0;
  function syncCargo(state,t,options) {
    const events=state.events??[];
    for(;cargoEventIndex<events.length;cargoEventIndex++) {
      const e=events[cargoEventIndex],age=state.time-e.time;
      if((e.kind==='pickup'||e.kind==='doubloon') && age<.95){
        const a=e.actor==='rival'?opponent(e.actorId):lead;
        if(!a.group.visible || a.distant)continue;
        // Collection effects need the actual receiver, even after a focus change.
        const source=a===lead || a===other?state:{objects:state.objects,rival:a.state};
        inventory.collect(e,source,t-Math.min(age,.07));
      }
    }
    lead.cargo(state,options?.lowEffects);
    for(const a of opponents)if(a.group.visible)a.cargo(a.state);
    inventory.update(state,t,options?.lowEffects);
  }
  function syncPickupProps(state,t=state.waveTime,options) {
    if(disposed)return;
    syncCargo(state,t,options);
    props.update(state,t,lead.hull,opponents,true);
  }
  function update(state,t=state.time??0,options) {
    contactBeat=null;
    if(disposed) return;
    // Pinned and pre-start views may animate spray on a presentation clock.
    // The water material and both wake ribbons use the hull's simulation time.
    scene.userData.raceWaveTime=state.time??t;
    boostLines?.update(state,options?.lowEffects);
    const rival=state.rival;
    const playerModel=selectedModel(state,playerId??castId);
    lead.state=state;
    for(let i=0;i<opponents.length;i++){
      const a=opponents[i],r=a.state=state.rivals?.[i]??(i===0?rival:null);
      if(!r){a.group.visible=false;continue;}
      const model=selectedModel(r,rivalDefault);
      if(a.id!==model)mount(a,model);
      if(r===rival)other=a;
      const range2=opponents.length>1?(r.x-state.x)**2+(r.s-state.s)**2:0;
      a.distant=range2>62*62;
      const wasVisible=a.group.visible;
      a.group.visible=range2<160*160;
      if(!a.group.visible){
        a.arc.visible=false;
        if(a.waterShade)a.waterShade.visible=false;
        a.impactAt=Infinity;
        a.count=r.rings??3;
        if(wasVisible)a.wake?.reset();
      }
    }
    scene.userData.raceWakeSurface?.setStern?.(1,-other.hull.nozzle.z);
    const rewound=t<lastTime || Math.abs(state.s-lastStation)>40 || (state.events?.length??0)<lastEventCount;
    if(rewound || playerModel!==lead.id) {
      cargoEventIndex=0;inventory.clear();fx.clear();
      if(rewound || state.events!==lastEvents){handled.clear();eventTime=-Infinity;}
      for(const drop of lost) drop.mesh.visible=false;
      for(const a of actors) {
        a.wake?.reset();
        a.count=a.state?.rings??3;
        a.victim=a.attacker=null;
        a.restAt=a.restAmount=undefined;a.lastLanding=-Infinity;a.strikeAt=a.hitAt=a.filmAt=-100;
        a.impactAt=Infinity;a.reactionAt=-Infinity;a.poseState.kind=null;a.poseState.connected=false;
      }
    }
    if(lead.id!==playerModel)mount(lead,playerModel);
    specials?.restore();
    processEvents(state,t);
    // The rendered actor, victim, tip burst and feedback use one contact sample,
    // even when a display frame falls between two fixed simulation ticks.
    let hitter=lead;
    for(const a of opponents)if(a.impactAt<hitter.impactAt && a.victim===lead)hitter=a;
    const due=hitter.impactAt;
    const displayT=options?.sampleContact&&due<=t+1e-9&&due>=lastTime-1e-9?due:t;
    const fog=scene.fog?.color;
    const light=fog?clamp(.26+1.9*(fog.r*.21+fog.g*.72+fog.b*.07),.26,1):1;
    const stream=state.slipstream;
    fx.begin(light,stream?.wake);
    playerWind.update(state,stream?.rivalDraft??0,light,!!stream,lead.hull,stream?.wake.leader==='player'?stream.wake.side:0,1);
    if(rival)rivalWind.update(rival,stream?.draft??0,light,!!stream && other.group.visible,other.hull,stream?.wake.leader==='rival'?stream.wake.side:0,0);
    // A slow display may sample contact after the two skis have already split.
    // Reconstruct the collision tick for this single pose from the landed event.
    const pinned=options?.sampleContact && Number.isFinite(due) && displayT===due ? hitter.landed : null;
    const playerPose=pinned?{...state,...(hitter===lead?pinned.actorPose:pinned.targetPose)}:state;
    const heading=playerPose.heading??0;
    const poseLead=()=>pose(lead,playerPose,displayT,playerPose.speed??0,heading,playerPose.lean??0,!!state.airborne || state.surface==='ramp',light,options?.lowEffects);
    const fitLead=rival&&lead.signature?.contactFits?.[lead.poseState.kind]&&(lead.poseState.connected||aimTableware(lead,displayT))&&displayT-lead.strikeAt<signatureContactAge(lead.id,lead.poseState.kind)+.12;
    if(!fitLead)poseLead();
    for(const a of opponents) {
      if(!a.group.visible)continue;
      const r=a.state;
      const rivalPose=pinned && (a===hitter || a===hitter.victim)?{...r,...(a===hitter?pinned.actorPose:pinned.targetPose)}:r;
      const h=rivalPose.heading??heading, lean=rivalPose.lean??clamp(Math.sin(h)*.65,-1,1);
      pose(a,rivalPose,displayT,r.speed??state.speed??0,h,lean,!!r.airborne || r.surface==='ramp',light,options?.lowEffects);
    }
    if(fitLead)poseLead();
    if(lead.id==='coach-beard'){
      // The rack, kicking foot and projectile depict the same match ball.
      const action=lead.poseState, ball=lead.signature.prop;
      const striking=action.kind && action.age>=0 && action.age<strikeDuration(lead.id,action.kind);
      ball.visible=!state.balls?.length && !(lead.ballReleased && striking);
      if(striking && ball.visible && lead.ballFoot){
        lead.ballFoot.add(ball);
        ball.position.set(0,0,.18);
      }else ball.position.set(0,0,0);
    }
    specials?.update(state,lead,other,options?.lowEffects,options?.royalChase);
    syncCargo(state,t,options);
    props.update(state,t,lead.hull,opponents);fx.drawHits(displayT,options?.lowEffects);fx.end();
    for(const drop of lost){
      if(!drop.mesh.visible) continue;
      const age=t-drop.t;
      if(age>2.2){drop.mesh.visible=false;continue;}
      const ride=Math.max(.09,drop.y+2.8*age-5*age*age);
      drop.mesh.position.set(drop.x+drop.side*(1-Math.exp(-2.4*age))*2.3,ride,drop.z+age*2.2);
      drop.mesh.rotation.set(.14+Math.sin(age*9)*Math.exp(-2.7*age),age*1.5,drop.side*.90*Math.exp(-3*age));
    }
    lastTime=t;lastStation=state.s;lastEvents=state.events;lastEventCount=lastEvents?.length??0;
    return contactBeat;
  }
  function dispose() {
    if(disposed) return;
    specials?.dispose();
    boostLines?.dispose();
    disposed=true;lead.removeFinish?.();root.removeFromParent();
    delete scene.userData.raceWaveTime;
    for(const a of actors){a.signature?.dispose();a.flashMaterial?.dispose();a.wake?.dispose();}
    playerWind.dispose();rivalWind.dispose();fx.dispose();props.dispose();
    for(const g of owned) g.dispose();
    inventory.dispose();paint.dispose();waterDrops.dispose();ringPaint.dispose();stale.dispose();
  }
  if(initial && Number.isFinite(initial.s)) update(initial,initial.time??0);
  function potWindup(){
    const action=lead.poseState;
    if(lead.id!=='cafecito'||action.kind!=='bash')return null;
    const f=strikePhase(action.age,lead.id,action.kind);
    if(f<.23||f>.40)return null;
    const shoulder=lead.rider.getObjectByName('Shoulder '+action.side);
    const rim=lead.signature.contactPoint('bash',action.side,new THREE.Vector3());
    const joint=shoulder.getWorldPosition(new THREE.Vector3());
    return {age:action.age,rimAboveShoulderM:rim.y-joint.y,tip:rim.toArray()};
  }
  let preparedRenderer;
  function prepareAhead(state,camera,renderer) {
    if(renderer!==preparedRenderer){
      if(boostLines)renderer.compile(boostLines.mesh,camera,scene);
      inventory.preparePrograms(renderer,camera,lead.group);
      props.prepareMarkPrograms(renderer,camera,state.objects,parts.box);
      props.prepareGatorProgram(renderer,camera);
      if(course.demoLots){
        renderer.compile(playerWind.mesh,camera,scene);
        const inside=scene.getObjectByName('Montezuma inside wager');
        if(inside)renderer.compile(inside,camera,scene);
        // The last broken ring changes from illuminated paint to dull metal.
        renderer.compile(new THREE.Mesh(rings[0],stale),camera,scene);
      }
      preparedRenderer=renderer;
    }
    props.prepareAhead(state,camera,renderer);
  }
  return {player:lead.group,get rival(){return other.group;},rivals:opponents.map(a=>a.group),get royalSpirit(){return specials?.royalSpirit;},applyPlayerFinish:finish=>lead.applyFinish(finish),update,syncPickupProps,dispose,potWindup,prepareAhead,preparePickupReflection:props.prepareReflection,
    windCones:()=>({player:playerWind.active,rival:rivalWind.active}),
    wildChaseCamera:(state,action)=>wildChaseCamera(lead,state,root.getObjectByName('gator'),action),
    nightCamera:state=>nightCamera(lead,other,state),
    jumpCamera:(state,ramp,view,landedAt)=>jumpCamera(lead,state,ramp,scene,view,landedAt)};
}
