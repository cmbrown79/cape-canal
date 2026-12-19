import {hansStein,servingTray,carriedSteins,loadedServiceTray,distantStein,euroCarry} from './euro-riders.js';
import {strikeDuration,strikePhase} from './race-combat.js';
import {windUp,overshoot,followThrough,rebound} from './strike-motion.js';
export {signatureContactAge} from './race-combat.js';
import {fitCafecitoContact,fitTablewareContact} from './cast-contact.js';
import * as T from '../vendor/three.module.js';
import {Batch, joint, motif, v} from './cast-mesh.js';
import {servingPour,showInsulatedEdge} from './cast-carry.js';
import {iconProps} from './icon-riders.js';

const ink=0x273137, cream=0xffefd4, steel=0xa4bac0, cork=0xc29160;
const red=0xe44943, yellow=0xffca44, teal=0x1a969f;
const clamp=T.MathUtils.clamp, mix=T.MathUtils.lerp;

// Props follow the cast's centimetre-space construction. Each rigid piece
// shares a painted mesh across the dock, sheets, player and rival.
const pieces=new Map();
const finishes={
  coated:new T.MeshStandardMaterial({vertexColors:true,roughness:.34,metalness:.015}),
  metal:new T.MeshStandardMaterial({vertexColors:true,roughness:.38,metalness:.30}),
  brushedAluminum:new T.MeshStandardMaterial({vertexColors:true,roughness:.39,metalness:.16,emissive:0x24231e})
};
function piece(name,draw,finish,grip) {
  if(!pieces.has(name)) {
    const b=new Batch();
    draw(b);
    const mesh=b.mesh(name);
    if(grip)mesh.geometry.translate(-grip[0],-grip[1],-grip[2]);
    if(finish)mesh.material=finish;
    pieces.set(name,mesh);
  }
  return pieces.get(name).clone();
}
function tube(b,from,to,r,color,end=r) {
  b.limb(from,to,[[0,r,r],[1,end,end]],color);
}
function band(b,y,r,color,h=1.5) {
  b.loft([[y,r,r],[y+h,r,r]],color,.55);
}
// A ring in the XY plane with a genuinely open centre. Rotation around Y
// exposes the edge of the alternating links, guides and plastic knuckle bow.
function ring(b,x,y,z,rx,ry,thick,color,yaw=0) {
  const points=[];
  for(let i=0;i<=16;i++) {
    const a=i*Math.PI/8, dx=rx*Math.cos(a);
    points.push([x+dx*Math.cos(yaw),y+ry*Math.sin(a),z-dx*Math.sin(yaw)]);
  }
  b.line(points,thick,thick,color);
}
function plate(b,outline,front,back,color,edge=color) {
  const pts=outline.map(([x,y])=>new T.Vector2(x,y));
  const triangles=T.ShapeUtils.triangulateShape(pts,[]);
  const top=pts.map(p=>v(p.x,p.y,front)), bottom=pts.map(p=>v(p.x,p.y,back));
  for(const [i,j,k] of triangles) {
    b.face([top[i],top[j],top[k]],color);
    b.face([bottom[k],bottom[j],bottom[i]],color);
  }
  if(T.ShapeUtils.isClockWise(pts)){top.reverse();bottom.reverse();}
  for(let i=0;i<top.length;i++) {
    const j=(i+1)%top.length;
    b.face([top[i],bottom[i],bottom[j],top[j]],edge);
  }
}

function gaff(b) {
  tube(b,[0,-11,0],[0,67,0],2.2,0xddd9b7,1.7);
  for(const y of [-9,-6,-3,0,3,6,9]) band(b,y,2.7,ink,2.3);
  band(b,47,2.15,0xed7932,10); band(b,62,2.2,steel,4);
  b.line([[0,65,0],[0,72,0],[2,78,0],[7,81,0],[12,79,0],[14,74,0],[13,68,0]],3.1,3.2,steel);
  tube(b,[13,68,0],[11,65,0],1.4,cream,.45);
}
function cane(b) {
  tube(b,[0,0,0],[0,74,0],1.85,0xc08b64,1.55);
  for(const y of [10,13,61,64]) band(b,y,2,0xebd9b6,1.15);
  b.line([[0,5,0],[0,-2,0],[2,-7,0],[6,-9,0],[10,-8,0],[12,-5,0],[12,-1,0]],4.4,4.8,0x623d32);
  band(b,72,2.45,ink,4.2); band(b,76,2.65,0x56565a,1.3);
}
function cutlass(b) {
  // Broad moulded festival blade, witness line, toy-gold guard and ticket.
  plate(b,[[-3,7],[4,7],[7,27],[14,45],[19,52],[19,55],[17,56],[8,52],[1,44],[-4,27]],1.3,-1.3,0xc9e6e3,0x80acba);
  for(const z of [-1.38,1.38]) b.line([[1,10,z],[3,28,z],[8,42,z],[15,51,z]],.65,.6,cream);
  tube(b,[0,-9,0],[0,8,0],2.6,0xa34f74);
  for(const y of [-7,-3,1,5]) band(b,y,2.8,0xf1b546,1);
  b.line([[-6,8,0],[10,8,0],[13,6,0],[12,-2,0],[7,-10,0],[0,-11,0]],3,3.3,yellow);
  band(b,-11,3.3,yellow,2.2);
  b.line([[7,7,0],[9,1,2],[10,-1,2]],.75,.75,cream);
  b.box(10,-4,2,5.4,6.8,1.1,0xf87879,0,0,.16);
  motif(b,['.xx.','xxxx','.xx.'],{x:cream},10,-4,2.7,1);
}
function moka(b) {
  const x=21, aluminum=[0xb4c0bd,0x819599,0xdadcd1,0x9cacaa,0xd3d8cc,0x89999c,0xe8e5d6,0xb0bbb6];
  const facets=(_,i)=>aluminum[i];
  // Two spun octagons meet at a narrow screw joint. The oversized handle
  // leaves daylight between the gripping hand and both chambers of the pot.
  b.loft([[-18,10.8,10.8,0,x],[-16,13.1,12.7,0,x],[-13.6,13.1,12.7,0,x],
    [-2,6.6,6.6,0,x],[-.9,6.0,6.0,0,x]],0xced2c6,.57,facets);
  b.loft([[-1,6.4,6.4,0,x],[1.5,6.4,6.4,0,x]],0x3c4950,.57);
  b.loft([[1.5,6.4,6.4,0,x],[3,7.0,7,0,x],[16.7,12.5,11.9,0,x],[18.8,12.7,12.1,0,x]],
    0xdce1d3,.57,facets);
  for(const sign of [-1,1]){
    b.box(x,-8.6,sign*10.1,3.3,3.0,1.8,cork,0,0,.8);
    b.box(x,11.6,sign*10.6,5,4.1,1.2,red);
  }
  // Three sloping faces and an open, dark mouth give the pouring beak depth.
  const lip=[v(x+10.2,18.8,-5.2),v(x+22.3,24.8,-2.7),v(x+22.3,24.8,2.7),v(x+10.2,18.8,5.2)];
  const keel=v(x+11,11.8,0),nose=v(x+20.8,22.0,0);
  b.face([keel,nose,lip[1],lip[0]],0x95a6a4);b.face([lip[3],lip[2],nose,keel],0xc7cebf);
  b.face([lip[2],lip[1],nose],cream);b.face([lip[3],lip[2],lip[1],lip[0]],0x435052);
  b.loft([[18.8,13.2,12.6,0,x],[20.4,13.1,12.5,0,x],[26.9,3.8,3.8,0,x]],
    cream,.55,(_,i)=>i%3===1?0xb0bcb7:0xe4e6d7);
  b.loft([[26.5,2.1,2.1,0,x],[29,3.7,3.3,0,x],[32.5,3.8,3.4,0,x],[33.5,2.9,2.6,0,x]],ink,.37);
  b.box(x-11.3,20.3,0,5.2,4.2,5.4,steel);
  tube(b,[x-12,21.3,-3.1],[x-12,21.3,3.1],1.45,ink);
  b.line([[x-10.6,17,0],[2.3,18,0],[-3,14.3,0],[-3.5,4,0],[-2.4,-4.8,0],[2.3,-7.1,0],[6.1,-5.6,0]],
    5.6,6.1,0x342e2b);
  b.line([[-3,10,2.9],[-2.8,1,2.9],[-1.6,-3.5,2.9]],1.1,.7,0x8f735d);
}
function noodle(b) {
  const path=[[0,-11,0],[0,8,0],[2,28,1],[5,47,1],[9,65,-1],[15,79,-4],[20,85,-6]];
  // Continuous foam extrusion with a dark axial bore at both cut ends.
  const rings=path.map(([x,y,z],i)=> {
    const a=path[Math.max(i-1,0)], c=path[Math.min(i+1,path.length-1)];
    const tilt=Math.atan2(c[0]-a[0],c[1]-a[1]);
    return Array.from({length:10},(_,j)=>{
      const u=j*Math.PI/5, r=5.65*Math.cos(u);
      return v(x+r*Math.cos(tilt),y-r*Math.sin(tilt),z-5.65*Math.sin(u));
    });
  });
  b.solid(rings,0xff756c,(_,i)=>i<3?0xffa779:i<7?0xff735f:0xe85255);
  for(const [x,y,z,dy] of [[0,-11,0,-.2],[20,85,-6,.3]]) {
    b.loft([[y+dy,2.05,2.05,z,x],[y+dy+.15,2.05,2.05,z,x]],0x944348,.5);
  }
}
// Flex the free length of the noodle while its lower grip stays rigid. The
// backward bend lags the wrist, then snaps past straight on the follow-through.
function noodleBend(prop){
  const geometry=prop.geometry;
  if(!geometry.morphAttributes.position){
    const base=geometry.attributes.position, bends=[];
    for(const sign of [-1,1]){
      const attr=base.clone();
      for(let i=0;i<attr.count;i++){
        const y=base.getY(i),length=Math.max(0,y-.085),angle=sign*length*.84;
        attr.setXYZ(i,base.getX(i),y-length+length*Math.cos(angle),base.getZ(i)+length*Math.sin(angle));
      }
      bends.push(attr);
    }
    geometry.morphAttributes.position=bends;geometry.computeBoundingBox();geometry.computeBoundingSphere();
  }
  prop.updateMorphTargets();
  return (lag,rebound)=>{prop.morphTargetInfluences[0]=lag;prop.morphTargetInfluences[1]=rebound;};
}
function stickGrip(b) {
  tube(b,[0,-8,0],[0,20,0],2.1,ink);
  for(const y of [-6,-3,0,3,6]) band(b,y,2.45,0x61566e,1.2);
  band(b,17,2.4,0xe46b96,3);
  b.box(0,7,2.1,1.7,2.7,.65,red);
  ring(b,0,-12,0,2.7,5,.85,ink);
}
function selfieBoom(grip) {
  // Each metal sleeve slides inside the previous one. The clamp and phone
  // keep their dimensions when the stick retracts.
  const outer=piece('Selfie stick chrome sleeve',b=>{
    tube(b,[0,0,0],[0,25,0],1.72,steel,1.65);band(b,22.6,1.9,ink,2.4);
  },finishes.metal);
  const inner=piece('Selfie stick satin sleeve',b=>{
    tube(b,[0,0,0],[0,24,0],1.45,0xd8e6df,1.37);band(b,21.9,1.55,0x715c79,2.1);
  },finishes.metal);
  const end=piece('Selfie stick ball head',b=>{
    tube(b,[0,0,0],[0,24,0],1.16,steel,1.04);
    b.loft([[23.2,2,2],[25.4,2.9,2.9],[27.1,1.7,1.7]],ink,.50);
  });
  const phone=piece('Clamped portrait phone',b=>{
    const bezel=[[-7,2],[-8.3,3.4],[-8.3,27.5],[-6.5,29.2],[6.5,29.2],[8.3,27.5],[8.3,3.4],[7,2]];
    plate(b,bezel,1.65,-1.65,0xb45f79,0xe18a91);
    b.box(0,15.6,-1.85,15.3,25.1,.85,ink);
    b.box(0,16.0,-2.35,13.6,21.7,.45,0x5089b3);
    b.box(0,11.7,-2.65,13.6,12.5,.36,0x44847d);
    b.box(-2,21.5,-2.68,5.8,3.2,.38,red);
    b.box(4.1,24.1,-2.66,2.8,1.4,.4,cream);
    b.box(0,4.5,-2.60,5.7,.95,.6,cream);
    b.box(-4,24,2,5.6,7.2,1.35,ink);
    for(const y of [22,25.5])tube(b,[-4,y,2.5],[-4,y,3.7],1.45,0x81b9cf);
    b.box(0,1.7,2.2,10.2,3.7,4.8,ink);
    b.line([[-8.6,12,.2],[-8.6,12,3.9],[8.6,12,3.9],[8.6,12,.2]],2.0,2.0,ink);
    b.box(0,6.4,4.1,3.0,12.7,2.7,0x47434f);
  },finishes.coated);
  grip.add(outer);outer.add(inner);inner.add(end);end.add(phone);
  function update(extension,roll){
    outer.position.y=mix(.025,.182,extension);
    inner.position.y=mix(.025,.226,extension);
    end.position.y=mix(.025,.218,extension);
    phone.position.y=.257;phone.rotation.set(-.16,.24,-.68*roll);
  }
  return {update,contactPoint(out){return phone.localToWorld(out.set(0,.23,0));}};
}
function tablet(b) {
  const outline=[[-17,-4],[-20,-1],[-20,20],[-17,23],[17,23],[20,20],[20,-1],[17,-4]];
  plate(b,outline,2.0,-2.4,0x26c3b5,0x177b86);
  for(const x of [-18,18]) for(const y of [-1.5,20.5]) b.box(x,y,0,5.3,5.5,5.7,0xffac4b,0,0,x*y>0?.15:-.15);
  b.box(0,9,-2.55,34,22,.9,ink);
  b.box(0,9,-3.12,31,19,.6,0x5ccad7);
  b.box(0,14.7,-3.55,31,7.5,.45,0x8499df);
  b.box(5.7,14.9,-3.9,4.1,3.9,.4,0xffdc80);
  motif(b,['...xx.....','..xxxx....','.xxxxxx.xx','xxxxxxxxxx'],{x:0x3c8582},0,7.4,-3.7,2.7,true,.5);
  b.box(0,1.3,-3.8,9,1,.4,cream);
  b.box(13.6,19,2.5,3.4,3.4,1,ink);
  b.line([[-6,-2,2.3],[-6,-2,7],[6,-2,7],[6,-2,2.3]],2.7,2.7,0x186b73);
}
function paddle(b) {
  tube(b,[0,-9,0],[0,11,0],2.45,ink);
  for(const y of [-8,-4,0,4]) band(b,y,2.65,cream,1.2);
  const rim=[[-3,9],[-9,15],[-13,20],[-13,34],[-10,39],[-6,41],[7,41],[12,38],[14,34],[14,21],[10,16],[3,9]];
  plate(b,rim,1.25,-1.25,0x124f65,ink);
  const face=rim.map(([x,y])=>[x*.91,25+(y-25)*.93]);
  plate(b,face,1.4,-1.4,teal);
  for(const z of [-1.6,1.6]) {
    b.line([[-10,22,z],[-1,30,z],[10,31,z]],2.2,.65,0xbde957);
    b.line([[-10,26,z],[-2,33,z],[10,34,z]],1.3,.65,cream);
  }
}
function placard(b) {
  b.box(0,15,0,3.6,57,3.6,0x9d6c48);
  b.box(0,35,0,46,25,3.2,cream);
  for(const s of [-1,1]) {
    b.box(0,35,s*1.7,43,22,.6,0xc23e32);
    motif(b,['xxx.xxx.x...xx.','x...x.x.x...x.x','xxx.x.x.x...x.x','..x.x.x.x...x.x','xxx.xxx.xxx.xx.'],{x:cream},0,35,s*2.2,2.35,s<0);
  }
}
function fishingRod(b) {
  tube(b,[0,-12,0],[0,15,0],2.3,cork);
  band(b,-11,2.5,ink,2.5);band(b,5,2.5,ink,5);
  const path=[[0,12,0],[0,49,0],[2,80,0],[6,104,0],[12,120,0]];
  for(let i=1;i<path.length;i++) tube(b,path[i-1],path[i],2.1-(i-1)*.33,0x374f59,2.1-i*.33);
  const guides=[[2,19,0],[2,49,0],[4,80,0],[8,104,0],[13.5,120,0]];
  for(const [x,y,z] of guides) ring(b,x,y,z,1.3,1.8,.75,steel);
  b.line(guides,.65,.65,0xe0dec5);
  b.line([[1,9,0],[6,10,0],[8,6,0]],2.3,2.3,steel);
  b.loft([[1,4,4,0,8],[3,4.6,4.6,0,8],[8,3.4,3.4,0,8],[10,4.4,4.4,0,8]],0xa2b8ac,.5);
  b.line([[8,4,2],[11,2,4],[11,0,6]],1.4,1.4,ink);
}
function lid(b) {
  const rim=[[-26,-7],[-29,-3],[-29,28],[-24,34],[24,34],[29,28],[29,-3],[26,-7]];
  const white=0xf5e9cf,gasket=0x37565b,marine=0x4ca5a3;
  // Triangulate the outer skin around two actual recessed drink wells.
  const outline=rim.map(([x,y])=>new T.Vector2(x,y));
  const holes=[-14,14].map(x=>Array.from({length:12},(_,i)=>{
    const a=i*Math.PI/6;return new T.Vector2(x+6.7*Math.cos(a),20+6.7*Math.sin(a));
  }));
  const verts=outline.concat(...holes).map(p=>v(p.x,p.y,4.2));
  for(const [i,j,k] of T.ShapeUtils.triangulateShape(outline,holes))b.face([verts[i],verts[j],verts[k]],white);
  for(const loop of holes){
    const x=loop.reduce((n,p)=>n+p.x,0)/loop.length;
    const lip=loop.map(p=>v(p.x,p.y,4.2)),floor=loop.map(p=>v(x+(p.x-x)*.78,20+(p.y-20)*.78,-.2));
    for(let i=0;i<lip.length;i++){
      const j=(i+1)%lip.length;b.face([lip[i],lip[j],floor[j],floor[i]],0xc1b796);
    }
    b.face(floor,0xc7bfa3);ring(b,x,20,4.35,7.1,7.1,.95,cream);
  }
  // A foam core showing through a broken corner, a continuous dark rubber
  // seal on the underside, and an inset insulated plug with moulded ribs.
  for(let i=0;i<rim.length;i++){
    const [x,y]=rim[i],[xx,yy]=rim[(i+1)%rim.length];
    b.face([v(x,y,4.2),v(xx,yy,4.2),v(xx,yy,-2.9),v(x,y,-2.9)],i===2?0xd3bd93:0xe1d1ad);
  }
  plate(b,rim,-2.89,-3.5,white);
  const insert=rim.map(([x,y])=>[x*.92,13+(y-13)*.86]);
  plate(b,insert,-3.55,-4.95,gasket);
  plate(b,insert.map(([x,y])=>[x*.925,13+(y-13)*.885]),-4.95,-5.95,white,0xd6c7a6);
  for(const x of [-17,0,17]) b.box(x,18,-6.25,2.0,14,1.3,0xd8cbae);
  // Two barrels on the hinge edge, with separated knuckles and exposed pins.
  for(const x of [-18,18]){
    b.box(x,31.7,4.4,11.5,5,1.85,marine);
    tube(b,[x-7.1,34.9,2.2],[x+7.1,34.9,2.2],1.1,steel);
    for(const dx of [-4.2,4.2])tube(b,[x+dx-2.35,34.9,2.2],[x+dx+2.35,34.9,2.2],2.25,marine);
    for(const dx of [-3.9,3.9])b.box(x+dx,31.1,5.5,1.1,1.1,.55,ink);
  }
  b.box(0,-4.3,4.7,10.6,4.7,2.8,0x334d54);
  tube(b,[-5.9,-5.9,5.7],[5.9,-5.9,5.7],1.38,steel);
  b.line([[-4,-5.9,5.7],[-4,-11,5.9],[-2.7,-12.1,5.9],[3,-12.1,5.9],[4,-11,5.9],[4,-5.9,5.7]],2.0,2.2,marine);
  // Weathered rental tag matches the number on the vest and rental ski.
  const rental=['xx..xxx.x.x.xxx..x..x..','x.x.x...xxx..x..x.x.x..','xx..xx..xxx..x..xxx.x..','x.x.xxx.x.x..x..x.x.xxx'];
  const eight=['xxx.xxx','x.x.x.x','x.x.xxx','x.x.x.x','xxx.xxx'];
  for(const sign of [-1,1]){
    const z=sign>0?4.6:-6.7;
    b.box(0,5.0,z,49.3,11.3,1.0,marine);
    motif(b,rental,{x:cream},(sign>0?-8.4:8.4),5.3,z+sign*.7,1.23,sign<0);
    motif(b,eight,{x:0x223e48},(sign>0?16.1:-16.1),5.3,z+sign*.8,1.75,sign<0);
    b.box(-23,7.8,z+sign*.65,2.4,.8,.5,white,0,0,.25);
    b.box(21.4,1.5,z+sign*.65,3.8,.72,.5,white,0,0,-.13);
  }
}

const designs={
  ...iconProps,
  mick:['Fishing gaff',gaff], chains:['Swing chain',b=>band(b,-1,2.5,0xae782f,5)],
  snowbird:['Crook-handled cane',cane],gasparilla:['Festival souvenir cutlass',cutlass,finishes.coated],
  cafecito:['Stovetop cafetera',moka,finishes.metal,[-.03,0,0]],couple:['Hollow pool noodle',noodle],
  influencer:['Telescoping selfie stick',stickGrip],ipadkid:['Padded tablet case',tablet],
  pickleball:['Pickleball paddle',paddle],realtor:['Double-sided SOLD sign',placard],
  charter:['Spinning rod and reel',fishingRod],'euro-hans':['Salt-glazed beer stein',hansStein,finishes.coated],
  'euro-greta':['Spun serving tray',servingTray,finishes.metal],springbreaker:['Foam cooler lid',lid,undefined,[0,-.121,.059]]
};

function swingChain(prop) {
  const link=piece('Oval chain link',b=>ring(b,0,0,0,2.7,4.5,1.75,0xf4c36c),finishes.metal);
  const links=new T.InstancedMesh(link.geometry,link.material,12);
  links.name='Interlocking chain links'; links.castShadow=true; links.frustumCulled=false; prop.add(links);
  links.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const linkPose=new T.Object3D(), up=v(0,1,0), segment=v(), center=v();
  return {
    update(t,extension,riding){
      center.set(0,0,0);
      for(let i=0;i<links.count;i++){
        const f=i/(links.count-1);
        const drape=riding?.24+f*3.25:-.58*(1-f)+.16*Math.sin(t*1.74-f*2);
        const angle=mix(drape,.14*Math.sin(f*2.3-t*8),extension);
        segment.set(Math.sin(angle),Math.cos(angle),.09*Math.sin(t*2-f*3)).normalize();
        linkPose.position.copy(center).addScaledVector(segment,.031);
        linkPose.quaternion.setFromUnitVectors(up,segment);
        linkPose.rotateY(i%2?1.2:.12);
        linkPose.updateMatrix(); links.setMatrixAt(i,linkPose.matrix);
        center.addScaledVector(segment,.064);
      }
      links.instanceMatrix.needsUpdate=true;links.boundingBox=null;links.boundingSphere=null;
    },
    contactPoint(out){
      links.getMatrixAt(links.count-1,linkPose.matrix);
      return links.localToWorld(out.set(0,.045,0).applyMatrix4(linkPose.matrix));
    },
    dispose(){links.dispose();}
  };
}
function castLine(prop) {
  const strand=piece('Fishing line segment',b=>tube(b,[0,0,0],[0,100,0],.48,0xe5eccf));
  const line=new T.InstancedMesh(strand.geometry,strand.material,12);
  line.name='Fishing line from the tip';line.frustumCulled=false;line.instanceMatrix.setUsage(T.DynamicDrawUsage);prop.add(line);
  const float=piece('Red and white casting float',b=>{
    b.loft([[-3,1.3,1.3],[0,2.5,2.5],[2.5,2.3,2.3]],cream,.48);
    b.loft([[2.4,2.3,2.3],[5,1.4,1.4]],red,.48);
  });
  prop.add(float);
  const start=v(.135,1.20,0),end=v(),control=v(),p=v(),prev=v(),dir=v(),up=v(0,1,0),node=new T.Object3D();
  return {
    update(t,extension){
      end.set(.25+.04*Math.sin(t*2.4),.63,0).lerp(control.set(.28,1.99,.12),extension);
      control.set(.15+.28*extension,.80+.75*extension,-.12*Math.sin(t*2.3));
      prev.copy(start);
      for(let i=0;i<line.count;i++){
        const u=(i+1)/line.count;
        p.copy(start).multiplyScalar((1-u)**2).addScaledVector(control,2*u*(1-u)).addScaledVector(end,u*u);
        dir.subVectors(p,prev);node.position.copy(prev);node.scale.y=dir.length();
        node.quaternion.setFromUnitVectors(up,dir.normalize());node.updateMatrix();
        line.setMatrixAt(i,node.matrix);prev.copy(p);
      }
      line.instanceMatrix.needsUpdate=true;line.boundingBox=null;line.boundingSphere=null;float.position.copy(end);
    },
    contactPoint(out){return float.getWorldPosition(out);},
    dispose(){line.dispose();}
  };
}
function chestPhone(spine) {
  const mount=spine.getObjectByName('Chest Mount');
  const phone=piece('Chest phone and camera lenses',b=>{
    b.box(0,0,1.5,20.7,12.6,2.9,ink);
    b.box(0,0,3.1,19.8,11.7,1,0xa9a1c1);
    b.box(-5.7,1.4,4,6.6,6.5,1.5,0x3b4050);
    for(const [x,y] of [[-7,3],[-7,-.1],[-4.3,1.5]])tube(b,[x,y,4.4],[x,y,5.5],1.36,0x7db6c9);
    b.box(6.2,2.8,4.1,3.2,1.8,1,red);
    b.box(0,-5.2,4,3.6,3.5,1.2,ink);
    b.line([[0,-3,0],[0,-6,1],[0,-9,3]],2,2,ink);
    ring(b,0,0,2.8,12.5,12.5,2.2,ink);
  });
  const lamp=mount.getObjectByName('Wearable ring light');
  lamp.position.z=.044;lamp.scale.setScalar(1.70);
  lamp.material=new T.MeshStandardMaterial({color:cream,emissive:0xffe6d8,emissiveIntensity:.04});
  const glow=new T.PointLight(0xffe5da,0,.82);
  glow.name='Ring light spill';glow.position.set(0,.12,.14);
  mount.add(phone,glow);
  function update(t,look){
    mount.rotation.y=.045*Math.sin(t*.85)+look*.88;
    let scene=spine;
    while(scene.parent)scene=scene.parent;
    const night=scene.fog?.color.g<.08;
    lamp.material.emissiveIntensity=night?1.7:.04;
    glow.intensity=night?.23:0;glow.visible=night;
  }
  return {update,dispose(){lamp.material.dispose();glow.dispose();}};
}
function sandals(rider) {
  return [-1,1].map(s=>{
    const foot=rider.getObjectByName('Foot '+s);
    const shoe=piece('Chancleta with V-strap',b=>{
      b.loft([[-9.1,7.7,14.1,4],[-6.4,8.05,14.3,4],[-5.8,7.8,14.1,4]],0xe78558,.31);
      b.loft([[-8.65,7.94,14.25,4],[-7.1,7.98,14.29,4]],cream,.31);
      for(const side of [-1,1]) b.line([[side*7.5,-5.8,8],[side*6.5,-2.9,11],[side*2.2,-1.9,14.8],[0,-3.6,15.6]],2.5,3.0,0x77c5af);
      for(const z of [-5,0,5,10,15]) b.box(0,-9.2,z,10.8,.65,.92,0x975137,0,.13);
    });
    shoe.position.set(0,.04,-.04);foot.add(shoe);
    return foot;
  });
}

// Solve the released hand in rider space. The rest of the rig stays on the
// cast's own throttle, breathing and lean animation.
function armReach(rider,side) {
  const shoulder=rider.getObjectByName('Shoulder '+side), elbow=rider.getObjectByName('Elbow '+side);
  const wrist=rider.getObjectByName('Wrist '+side), palm=wrist.getObjectByName('Hand '+side);
  const upper=elbow.position.clone(),lower=wrist.position.clone(),a=upper.length(),b=lower.length();
  upper.normalize();lower.normalize();
  const target=v(),axis=v(),bend=v(),wristPoint=v(),q=new T.Quaternion(),rootQ=new T.Quaternion();
  const gripQ=new T.Quaternion();
  function reach(to,weight=1,orientation,pole){
    if(weight<=0)return;
    // The target is the palm in rider space. Preserve the exact handlebar IK
    // result while blending to the draw and back again.
    gripQ.identity();
    if(orientation)gripQ.slerp(orientation,weight);
    target.copy(palm.position).applyQuaternion(gripQ).negate().add(to);
    rider.localToWorld(target);
    wrist.getWorldPosition(wristPoint).lerp(target,weight);
    shoulder.parent.worldToLocal(wristPoint).sub(shoulder.position);
    const length=clamp(wristPoint.length(),Math.abs(a-b)+.0001,a+b-.0001);
    axis.copy(wristPoint).normalize();wristPoint.copy(axis).multiplyScalar(length);
    const along=(a*a-b*b+length*length)/(2*length);
    if(pole)bend.copy(pole);
    else if(orientation)bend.set(side*.80,-.88,-.48-1.5*clamp(-wristPoint.z*4,0,1));
    else bend.set(side*.73,-.80,-.48);
    bend.addScaledVector(axis,-bend.dot(axis)).normalize()
      .multiplyScalar(Math.sqrt(Math.max(0,a*a-along*along))).addScaledVector(axis,along);
    shoulder.quaternion.setFromUnitVectors(upper,axis.copy(bend).normalize());
    axis.subVectors(wristPoint,bend).applyQuaternion(q.copy(shoulder.quaternion).invert()).normalize();
    elbow.quaternion.setFromUnitVectors(lower,axis);
    elbow.getWorldQuaternion(q);rider.getWorldQuaternion(rootQ);
    wrist.quaternion.copy(q.invert()).multiply(rootQ).multiply(gripQ);
  }
  return {palm,reach};
}

// Each stroke has its own wind-up elevation, contact height, forward reach
// and tool angles. Rods cast overhead, boards lead broadside, the pot hooks up.
const swings={
  // wind height, contact height, contact Z, wind pitch, contact pitch, contact roll
  mick:        [.90,.83,.27,1.95,.57,1.43],
  chains:      [1.12,.92,.05,-1.38,-.26,1.60],
  snowbird:    [.83,.79,.18,1.85,.08,1.55],
  gasparilla:  [1.22,.94,.18,-.59,.51,1.28],
  cafecito:    [.78,1.04,.14,.40,-.25,.54],
  couple:      [.92,1.02,.04,-.82,-.27,1.42],
  influencer:  [.91,.94,.35,.80,.33,1.35],
  ipadkid:     [1.13,.93,.20,-.22,-.39,.91],
  pickleball:  [.88,1.04,.22,-1.18,.73,1.28],
  realtor:     [1.16,.90,.09,-.23,-.65,1.05],
  charter:     [1.22,1.06,.30,-1.35,.48,1.23],
  euro:        [.95,.85,.34,1.53,.28,1.59],
  springbreaker:[1.13,.86,.09,-.75,-.98,1.18]
};
const swingFor=id=>swings[id]||swings.euro;
const eased=n=>{n=clamp(n,0,1);return n*n*(3-2*n);};
// The clip opens behind the shoulder blades. Both hands can draw the same
// prop around their own shoulder before it tips outboard into the stroke.
const fittedClips={
  cafecito:[0,28,-30], couple:[0,32,-26], springbreaker:[0,30,-32]
};
function drawFromClip(spine,rack,prop,id) {
  const point=v(),up=v(0,1,0),radial=v(),out=v(),shaft=v(),edge=v(),gripAxis=v(),approach=v(),cross=v();
  const wrist=new T.Quaternion(),tool=new T.Quaternion(),basis=new T.Matrix4();
  const palmDirection=new T.Quaternion().setFromAxisAngle(v(1,0,0),-Math.atan2(.04,-.05));
  const foam=id==='couple',lid=id==='springbreaker',pot=id==='cafecito';
  const under=foam?.75:0;
  const inset=foam?.055:pot?.033:lid?.031:.035;
  const butt=foam?.092:0;
  return (f,side,hand)=>{
    if(f===0&&prop.parent===rack)return;
    const pickup=.13, release=.87,held=f>=pickup&&f<release;
    // The pot pauses high and aft, then travels forward across the gap.
    const wind=eased((f-pickup)/(pot?.10:.17));
    const sweep=pot?eased((f-.40)/.10):eased((f-.37)/.13);
    const follow=eased((f-.50)/.13),recover=eased((f-.63)/(release-.63));
    const travel=wind*(1-recover);
    const load=windUp(f),past=overshoot(f),through=followThrough(f);
    const angle=travel*((pot?1.22+.91*sweep-.40*follow:Math.PI*.49+.28*sweep-.48*follow)
      -.16*load-.12*past+.16*through);
    const sin=Math.sin(angle),cos=Math.cos(angle);
    radial.set(side*sin,0,-cos);
    const tilt=.46+travel*((pot?-.68+.66*sweep+.24*follow:-.20+(lid?.59:.86)*sweep+.12*follow)
      -.47*load+.32*past+.36*through);
    out.copy(radial).multiplyScalar(Math.cos(tilt)).addScaledVector(up,-Math.sin(tilt));
    shaft.copy(up).multiplyScalar(Math.cos(tilt)).addScaledVector(radial,Math.sin(tilt));
    edge.crossVectors(out,shaft);
    if(lid)tool.setFromRotationMatrix(basis.makeBasis(edge,shaft,cross.copy(out).negate()));
    else tool.setFromRotationMatrix(basis.makeBasis(out,shaft,edge));
    approach.copy(out).multiplyScalar(Math.cos(under)).addScaledVector(shaft,Math.sin(under));
    // Reach across the back of the clip from the outside of the shoulder.
    // At impact the palm bears on the side or butt of the released handle.
    const across=.50*(1-travel)**3;
    approach.multiplyScalar(1-across).addScaledVector(edge,-side*across).normalize();
    gripAxis.copy(lid?edge:shaft);
    gripAxis.addScaledVector(approach,-gripAxis.dot(approach)).normalize().multiplyScalar(side);
    cross.crossVectors(gripAxis,approach);
    wrist.setFromRotationMatrix(basis.makeBasis(gripAxis,approach,cross)).multiply(palmDirection);
    // All coordinates above are in waist space. armReach expects carrier space.
    point.copy(rack.position);
    point.x=side*(.60+.045*sweep-.035*follow)*sin;
    point.y+=travel*(pot?.35-.15*sweep-.14*follow:-.04+.19*sweep-.12*follow);
    point.z=point.z*cos-.12*Math.sin(2*angle)+.035*travel;
    if(pot)point.z-=.23*travel*(1-sweep);
    point.x+=side*travel*(.39*load+.37*past+.55*through);
    point.y+=travel*((pot?.25:.50)*load-.22*through);
    point.z-=travel*(.18*past+.29*through);
    point.addScaledVector(approach,-inset).applyQuaternion(spine.quaternion).add(spine.position);
    tool.premultiply(spine.quaternion);wrist.premultiply(spine.quaternion);
    const weight=eased(f/pickup)*(1-eased((f-release)/(1-release)));
    point.x+=side*1.48*(1-weight);
    point.z-=.61*(1-weight);
    if(foam)point.y-=.84*(1-weight);
    hand.reach(point,weight,wrist);
    if(held){
      if(prop.parent!==hand.palm)hand.palm.add(prop);
      prop.quaternion.copy(wrist.invert()).multiply(tool);
      prop.position.set(0,butt,0).applyQuaternion(prop.quaternion);
      prop.position.addScaledVector(hand.palm.position,inset/hand.palm.position.length());
    }else{
      if(prop.parent!==rack)rack.add(prop);
      prop.quaternion.copy(spine.quaternion).invert().multiply(tool);
      prop.position.set(0,butt,0).applyQuaternion(prop.quaternion);
    }
  };
}
const attached=new WeakMap();

// Called once per constructed actor by dock, sheet and race. The existing
// animate(t,lean,kick) contract survives; the race passes real event age and
// local side in the optional fourth parameter. Moretti keeps his original rig.
export function attachSignature(rider,modelId,{riding=false}={}) {
  if(modelId==='moretti')return;
  if(attached.has(rider))return attached.get(rider);
  const loaded=riding&&modelId==='euro-greta';
  const prop=loaded?piece('Loaded service tray',loadedServiceTray,finishes.metal):piece(...designs[modelId]);
  if(riding&&modelId==='cafecito'){
    prop.scale.setScalar(1.16);
    prop.material=finishes.brushedAluminum;
  }
  // Driver and passenger have identically named joints inside their own rigs.
  // Resolve every prop attachment, strike target and contact in the carrier.
  const tandem=modelId==='couple', carrier=tandem?rider.getObjectByName('Passenger'):rider;
  const right=armReach(carrier,-1), left=armReach(carrier,1);
  const arm=s=>s<0?right:left;
  if(modelId==='mr-o'){
    const spare=piece(...iconProps['mr-o']);
    spare.name='Second maple drumstick';
    if(riding){carrier.getObjectByName('Waist').add(spare);spare.position.set(.15,.26,-.19);spare.rotation.z=-.24;}
    else {left.palm.add(spare);spare.rotation.z=-.18;}
  }
  if(modelId==='king-carlos'){
    const wrist=carrier.getObjectByName('Wrist -1');
    wrist.add(prop);prop.position.y=.05;
    const grip=right.palm.children[0],open=rider.getObjectByName('Open pulse hand');
    const hideFolds=carrier.getObjectByName('Jacket and insignia').morphTargetInfluences;
    const target=v(-.34,.99,.43),animate=rider.userData.animate;
    rider.userData.animate=(t,lean=0,kick=0,state)=>{
      animate(t,lean,kick,state?.tauntTime,state?.bodyRecoil);
      if(!riding)return;
      const age=state?.pulseAge??(state?.kind==='water-pulse'?state.age:Infinity);
      const strength=eased(age/.14)*(1-eased((age-.44)/.33));
      if(strength>0)right.reach(target,strength);
      open.visible=strength>.2;grip.visible=!open.visible;
      const resting=state?.kingRest??0;
      rider.userData.restLeft(resting);
      const tuck=Math.max(Math.min(1,Math.abs(kick)*2),state?.kingGather??0,Math.min(1,Math.abs(state?.bodyRecoil??0)*1.8));
      hideFolds[0]=tuck;
      hideFolds[1]=(1-tuck)*(1-T.MathUtils.smoothstep(resting,.82,1));
    };
    const controller={prop,contactPoint:(kind,side,out)=>right.palm.getWorldPosition(out),dispose(){}};
    attached.set(rider,controller);return controller;
  }
  const tabletMode=modelId==='ipadkid', spine=carrier.getObjectByName('Waist');
  const phone=modelId==='influencer'?chestPhone(spine):null;
  const boom=phone?selfieBoom(prop):null;
  const bendNoodle=tandem?noodleBend(prop):null;
  const kickLegs=riding?[-1,1].map(side=>{
    const hip=carrier.getObjectByName('Hip '+side), knee=carrier.getObjectByName('Knee '+side);
    const ankle=carrier.getObjectByName('Ankle '+side);
    return {hip,knee,ankle,hipRest:new T.Quaternion(),kneeRest:new T.Quaternion(),ankleRest:new T.Quaternion()};
  }):null;
  let extendedLeg;
  const flex=modelId==='chains'?swingChain(prop):modelId==='charter'?castLine(prop):null;
  const shoes=modelId==='cafecito'?sandals(rider):null;
  const dockSide=['chains','charter','ipadkid','couple'].includes(modelId)?1:-1;
  const tabletGrip=v(.32,.67,.39),handoff=v();
  const home=tabletMode?v(.23,1.04,.32):v();
  const clipPosition=fittedClips[modelId];
  const euro=modelId.startsWith('euro-')?euroCarry(carrier,modelId,riding,prop,right,left,
    !riding&&modelId==='euro-greta'?piece('Two hooked stoneware steins',carriedSteins,finishes.coated):null,
    riding&&modelId==='euro-hans'?piece('Foam and stoneware',distantStein,finishes.coated):null):null;
  const rack=riding&&!tabletMode&&!euro?joint(spine,'Signature clip',...(clipPosition??[-12,30,-18])):null;
  const draw=rack&&clipPosition?drawFromClip(spine,rack,prop,modelId):null;
  if(rack){
    if(draw)rack.add(piece('Harness backing '+modelId,b=>{
      const depth=-clipPosition[2]-12;
      for(const side of [-1,1]){
        b.line([[side*8,4,depth],[side*5,1,5],[side*2,-2,1.8]],2.6,2.2,ink);
      }
    }));
    rack.add(piece('Harness spring clip',b=>{
      b.line([[-3,0,0],[-3,-3,0],[3,-3,0],[3,0,0]],1.3,2.3,ink);
      b.box(0,-2.5,0,2.2,1.7,3.8,steel);
      b.box(0,-2,2.7,4.2,1.8,5,ink);
    }));
  }
  const duration=strikeDuration(modelId,'bash'), kickDuration=strikeDuration(modelId,'kick');
  const [windY,contactY,contactZ,windPitch,contactPitch,contactRoll]=swingFor(modelId);
  const carryPitch=tabletMode?-.38:modelId==='chains'?-.12:-.23;
  const carryRoll=tabletMode?-.14:modelId==='chains'?2.93:modelId==='cafecito'?.08:tandem?-.74:-.62;
  const target=v(),wind=v(),contact=v(),followPoint=v(),rotation=v(),restRot=v(carryPitch,0,carryRoll);
  function hold(parent) {if(prop.parent!==parent)parent.add(prop);}
  function ridePose(t,state){
    if(euro){
      const age=state?.age??Infinity;
      euro(t,state?.kind==='bash'&&age>=0&&age<duration?strikePhase(age,modelId,'bash'):0,state?.side<0?-1:1,
        !!state?.euroCruising && !(state.kind && age>=0 && age<=duration));
      return;
    }
    if(draw){
      const age=state?.age??Infinity;
      const f=state?.kind==='bash'&&age>=0&&age<duration?strikePhase(age,modelId,'bash'):0;
      const side=state?.side<0?-1:1;
      draw(f,side,arm(side));
      bendNoodle?.(eased((f-.27)/.17)*(1-eased((f-.48)/.13)),
        eased((f-.49)/.13)*(1-eased((f-.66)/.20)));
      return;
    }
    if(rack){
      rack.quaternion.copy(spine.quaternion).invert();
      carrier.worldToLocal(rack.getWorldPosition(home));
    }
    const age=state?.age??Infinity;
    const active=state?.kind==='bash'&&age>=0&&age<duration;
    const f=active?strikePhase(age,modelId,'bash'):0, side=state?.side<0?-1:1;
    const hand=arm(side),held=active&&f>=.13&&f<.87;
    if(tabletMode&&(!active||side<0)){
      const readWeight=!active?1:1-eased((f-.14)/.16)+eased((f-.71)/.15);
      // During a hand-to-hand pass the original hand releases the case and
      // settles back on its grip until the striking hand returns it.
      arm(1).reach(handoff.copy(tabletGrip).lerp(home,readWeight));
    }
    if(active){
      const lift=eased((f-.13)/.15),sweep=eased((f-.36)/.14);
      const follow=eased((f-.50)/.18),recover=eased((f-.73)/.14);
      wind.set(side*1.04,windY+.65,-.12);
      contact.set(side*.65,contactY,contactZ);
      target.copy(home).lerp(wind,lift).lerp(contact,sweep)
        .lerp(followPoint.set(side*.90,contactY-.36,-.31),follow).lerp(home,recover);
      const past=overshoot(f);
      target.x+=side*.31*past;
      target.y+=.12*past;
      const reachWeight=tabletMode&&side===1?1:eased(f/.13)*(1-eased((f-.87)/.13));
      hand.reach(target,reachWeight);
      rotation.set(mix(mix(mix(carryPitch,windPitch,lift),contactPitch,sweep),contactPitch+.24,follow),
        side*(.39*lift-.62*sweep+.32*follow),
        mix(mix(mix(carryRoll,-side*.36,lift),-side*contactRoll,sweep),-side*(contactRoll+.25),follow)).lerp(restRot,recover);
      rotation.z-=side*.25*past;
      prop.rotation.set(rotation.x,rotation.y,rotation.z);
      const extension=eased((f-.25)/.22)*(1-eased((f-.62)/.24));
      // Roll the working face out past the knuckles as the arm extends.
      // The narrow cartridge and the clipper guard need different grips.
      if(modelId==='haji'){
        prop.rotation.x-=.91*extension;
        prop.rotation.z+=side*1.58*extension;
      }else if(modelId==='lokolou'){
        prop.rotation.x-=1.09*extension;
        prop.rotation.z-=side*.25*extension;
      }
      if(modelId==='cafecito'&&side<0)prop.rotation.y+=Math.PI*lift*(1-recover);
      flex?.update(t,extension,true);
      boom?.update(extension,rotation.z);
      bendNoodle?.(eased((f-.27)/.17)*(1-eased((f-.48)/.13)),
        eased((f-.49)/.13)*(1-eased((f-.66)/.20)));
    } else {
      prop.rotation.set(carryPitch,0,carryRoll);
      flex?.update(t,0,true);
      boom?.update(0,carryRoll);bendNoodle?.(0,0);
    }
    hold(held?hand.palm:tabletMode?arm(1).palm:rack);
  }
  const serve=!riding&&modelId==='cafecito'?servingPour(rider,prop,arm(1)):null;
  if(!riding&&modelId==='springbreaker') showInsulatedEdge(prop);
  function dockPose(t) {
    if(euro)return euro(t,0,-1);
    const breath=Math.sin(t*1.72);
    hold(arm(dockSide).palm);
    const down=modelId==='snowbird'||modelId==='chains';
    const tilt=modelId==='charter'?.68:modelId==='mick'?.49:modelId==='couple'?.55:.20;
    prop.rotation.set(tabletMode?-.39:down?.035:.12+.027*breath,tabletMode?-.25:.14,
      tabletMode?-.08:down?Math.PI+dockSide*.07:-dockSide*(tilt+.04*breath));
    if(modelId==='haji')prop.rotation.set(-.26,.25,-1.14+.06*breath);
    if(modelId==='lokolou')prop.rotation.set(.54,.39,-.57+.04*breath);
    if(serve){
      const pour=.5+.5*Math.cos(t*1.5);
      prop.rotation.set(.02,-.20,-.10-.55*pour);
      serve(pour);
    }
    if(modelId==='springbreaker') prop.rotation.set(.44+.05*breath,.84+.08*breath,.58);
    flex?.update(t,0,false);
    boom?.update(.42+.07*breath,prop.rotation.z);bendNoodle?.(0,.08+.07*breath);
  }
  // Rotate existing bones toward a high chamber and a long heel sweep.
  // Work in pelvis space so the camera can see the knee and the boot
  // separately, even with the outside rail down.
  const direction=v(),goal=v(),turn=new T.Quaternion(),inverse=new T.Quaternion();
  function pointBone(bone,child,weight,x,y,z,parent){
    if(!weight)return;
    direction.copy(child.position).applyQuaternion(bone.quaternion).normalize();
    goal.set(x,y,z).normalize();
    if(parent)goal.applyQuaternion(inverse.copy(parent.quaternion).invert());
    turn.setFromUnitVectors(direction,goal);
    bone.quaternion.premultiply(turn.slerp(identity,1-weight));
  }
  const identity=new T.Quaternion();
  const animate=rider.userData.animate;
  rider.userData.animate=(t,lean=0,kick=0,state)=>{
    const age=state?.age??Infinity;
    const kicking=state?.kind==='kick'&&age>=0&&age<kickDuration;
    const f=kicking?strikePhase(age,modelId,'kick'):0;
    const phase=eased(f/.5)*(1-eased((f-.5)/.5));
    const signedKick=kicking?state.side*phase:kick;
    if(extendedLeg){
      const l=extendedLeg;
      l.hip.quaternion.copy(l.hipRest);l.knee.quaternion.copy(l.kneeRest);l.ankle.quaternion.copy(l.ankleRest);
      extendedLeg=null;
    }
    animate?.(t,lean,kickLegs&&kicking?0:signedKick,state?.tauntTime,state?.bodyRecoil);
    if(kickLegs&&kicking){
      const side=state.side<0?-1:1, l=kickLegs[side<0?0:1];
      l.hipRest.copy(l.hip.quaternion);l.kneeRest.copy(l.knee.quaternion);l.ankleRest.copy(l.ankle.quaternion);
      const chamber=eased(f/.22)*(1-eased((f-.27)/.23));
      const snap=eased((f-.27)/.23)*(1-eased((f-.53)/.47));
      const sweep=eased((f-.50)/.17)*(1-eased((f-.67)/.33));
      const load=windUp(f),past=overshoot(f),through=followThrough(f),check=rebound(f);
      l.hip.rotateX(-.58*chamber-.24*snap+.34*sweep-.65*load+.54*through-.18*check);
      l.hip.rotateZ(side*(.48*chamber+1.11*snap+.39*load+.48*past+.21*through));
      l.knee.rotateX(.67*chamber+.18*sweep+.56*load+.33*through);
      l.knee.rotateY(-side*(1.19*snap+.36*past));
      l.ankle.rotateX(.32*snap-.18*chamber+.23*past-.19*through);
      // Finish unfolding on the hit. Cafecito's fitted sandal keeps
      // the authored ankle pose used by the thigh contact solver.
      const impact=modelId==='cafecito'?0:eased((f-.35)/.15)*(1-eased((f-.5)/.08));
      const extend=Math.min(1,impact+past+through);
      pointBone(l.hip,l.knee,load,side*.30,.27,.04);
      pointBone(l.knee,l.ankle,load,side*.025,-.19,-.34,l.hip);
      pointBone(l.hip,l.knee,extend,side*.37,.10+.08*impact-.13*through,.12);
      pointBone(l.knee,l.ankle,extend,side*.37,.04+.12*impact-.31*through,-.13,l.hip);
      extendedLeg=l;
    }
    shoes?.forEach((foot,i)=>{
      const flick=kicking&&i===(state.side<0?0:1)?phase:0;
      foot.rotation.set(-flick*.12,0,(i*2-1)*flick*.12);
    });
    if(riding)ridePose(t,state);else dockPose(t);
    phone?.update(t,state?.filming||0);
  };
  // Query the same deformed vertex used by the visible strike. The rigid
  // mesh shares the choice of vertex between actors, including both poses.
  const outward=v(),vertex=v(),facing=new T.Quaternion(),meshFacing=new T.Quaternion();
  function leadingVertex(mesh,side,out){
    carrier.getWorldQuaternion(facing);mesh.getWorldQuaternion(meshFacing);
    outward.set(side,0,0).applyQuaternion(facing).applyQuaternion(meshFacing.invert());
    const count=mesh.geometry.attributes.position.count;
    let max=-Infinity;
    for(let i=0;i<count;i++){
      mesh.getVertexPosition(i,vertex);
      const extent=vertex.dot(outward);
      if(extent>max){max=extent;out.copy(vertex);}
    }
    return mesh.localToWorld(out);
  }
  function contactPoint(kind,side,out){
    if(kind==='kick'){
      const foot=carrier.getObjectByName('Foot '+side);
      return leadingVertex(foot.getObjectByName('Chancleta with V-strap')??foot.children[0],side,out);
    }
    if(draw||euro)return leadingVertex(prop,side,out);
    if(boom)return boom.contactPoint(out);
    if(flex)return flex.contactPoint(out);
    const geo=prop.geometry, vertices=geo.attributes.position;
    if(geo.userData.tipIndex===undefined){
      let farthest=-1;
      for(let i=0;i<vertices.count;i++){
        const distance=out.fromBufferAttribute(vertices,i).lengthSq();
        if(distance>farthest){farthest=distance;geo.userData.tipIndex=i;}
      }
    }
    return prop.localToWorld(prop.getVertexPosition(geo.userData.tipIndex,out));
  }
  const controller={prop,contactPoint,dispose(){flex?.dispose();phone?.dispose();}};
  if(riding&&modelId==='cafecito'){
    const fit=fitCafecitoContact(carrier,prop,arm);
    controller.contactFits={bash:fit,kick:fit};
  }
  if(riding&&euro)controller.contactFits={bash:fitTablewareContact(carrier,prop,right)};
  attached.set(rider,controller);rider.userData.animate(0);
  return controller;
}
