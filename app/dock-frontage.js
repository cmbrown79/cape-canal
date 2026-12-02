// Quays and porch additions along the SW-A seawalls. Coordinates are metres
// above the local water datum. Local +Z faces the water, +X runs along the lot.
import * as T from '../vendor/three.module.js';
import {Batch, v} from './cast-mesh.js';

const shell = '#f2dfb8', shadow = '#485958', wood = '#967455', brass = '#ac8961';
const slips = [
  // Station, bank X relative to the apron, inland direction, width, wall, shutter, roof.
  [44.4,-17.502,-1,8.2,'#e5a495','#548783','#a85745'],
  [66.6,-17.504,-1,10.5,'#8ccfc2','#396d70','#467c7d'],
  [80.2,-17.506,-1,8.8,'#ecc18d','#757a86','#ad6657'],
  [105,58.78,1,10.3,'#dab3ce','#63778e','#945a66']
];

// The resident straightens a folded towel at the rail, then lifts it in
// greeting as the supply ski rounds the far side of its run.
export function porchResident(atAudience=false) {
  const root=new T.Group(), figure=new T.Group(), chest=new T.Group(), shoulder=new T.Group(), elbow=new T.Group();
  const legs=new Batch(), body=new Batch(), sleeve=new Batch(), hand=new Batch();
  legs.box(0,39,0,19,70,22,'#395860');
  legs.box(0,6,6,22,12,33,'#634e40');
  const leg=legs.mesh(''), feet=new T.InstancedMesh(leg.geometry,leg.material,2), step=new T.Matrix4();
  feet.name='Resident at the rail'; feet.frustumCulled=false;
  feet.instanceMatrix.setUsage(T.DynamicDrawUsage);
  body.loft([[-5,18,12],[11,21,13],[49,29,17],[56,19,12]],'#d76549',.23);
  body.rod([-23,46,1],[-32,30,9],16,16,'#c65d47');
  body.rod([-32,30,9],[-13,33,20],12,12,'#ba805a');
  body.box(-11,33,20,13,11,12,'#cf9972');
  body.box(0,71,3,28,29,25,'#c38c66',.12);
  body.box(0,80,-8,32,16,14,'#585449');
  body.box(0,69,17,7,9,5,'#d8a375');
  body.loft([[84,29,23,2],[89,31,24,2],[92,18,15],[102,15,12]],'#e2bc79',.38);
  body.box(0,93,0,35,5,27,'#78604c');
  sleeve.rod([0,0,0],[23,0,2],17,18,'#d76549');
  sleeve.rod([22,0,2],[35,0,3],13,13,'#b78059');
  hand.rod([0,0,0],[29,0,3],12,12,'#c68e63');
  hand.box(35,0,4,15,12,8,'#daa170');
  hand.box(38,6,5,8,6,6,'#daa170',0,0,.35);
  // A towel pinched at one corner. The staggered ends open over
  // the rail on the outward stroke, with the hem hanging below the grip.
  const cloth=new Batch();
  for(const [x,y,w,h,color] of [[12,-14,25,30,'#fff1c5'],[36,-20,25,35,'#f5dfa9'],[61,-23,26,32,'#fff1c5']]) {
    cloth.box(x,y,0,w,h,4,color);
    cloth.box(x,y-h*.25,0,w,8,5,'#1c505c');
  }
  const towel=cloth.mesh('Striped porch towel');
  root.name='Resident on the working porch';
  chest.position.set(0,.75,-.045); chest.rotation.order='YXZ';
  chest.scale.x=-1; // The waving arm is on the open, canal-facing side.
  shoulder.position.set(.23,.46,.01); shoulder.rotation.order='YXZ'; elbow.position.set(.35,0,.03);
  // Shoe centres, in metres from the porch edge. The main floor, raised
  // nosing and first stair top sit at three different heights in this frontage.
  const stature=1.07;
  const steps=[[.34,0,-.98],[.13,0,-.65],[-.12,0,-.33],[-.33,.045,0],[-.54,-.01,.32]]
    .map(([x,y,z])=>new T.Vector3(x,y,z-.06*stature));
  figure.scale.setScalar(stature);
  root.add(figure);
  figure.add(feet,chest,towel);
  chest.add(body.mesh('Linen shirt and sun hat'),shoulder);
  shoulder.add(sleeve.mesh('Raised sleeve'),elbow);
  elbow.add(hand.mesh('Waving hand'));
  root.traverse(m=>{if(m.isMesh)m.castShadow=false;});
  if(atAudience){
    for(const [i,x] of [[0,-.14],[1,.14]])feet.setMatrixAt(i,step.makeTranslation(x,0,0));
    feet.instanceMatrix.needsUpdate=true;towel.visible=false;
    chest.rotation.x=-.06;shoulder.rotation.z=-1.26;elbow.rotation.z=.34;
    return {root};
  }
  const target=new T.Vector3();
  return {root, animate(t,boat) {
    const local=root.worldToLocal(target.copy(boat));
    const along=Math.abs(local.x), range=Math.hypot(local.x,local.z);
    // Walk from inside the porch to its open stair when the ski comes
    // abreast. Each shoe takes its turn and plants even on a pinned seek.
    const stride=(1-T.MathUtils.smoothstep(along,11,21))*(steps.length-1);
    const i0=Math.min(Math.floor(stride),steps.length-2), phase=stride-i0;
    const a=steps[i0], b=steps[i0+1];
    figure.position.lerpVectors(a,b,phase);
    for(let i=0;i<2;i++) {
      const halfStep=T.MathUtils.clamp(2*phase-i,0,1);
      const swing=T.MathUtils.smoothstep(halfStep,0,1);
      const offset=(swing-phase)/stature;
      const dx=(b.x-a.x)*offset, dz=(b.z-a.z)*offset;
      const lift=(b.y-a.y)*offset+.12*Math.sin(Math.PI*halfStep);
      step.set(1,-dx/.74,0,(i ? .14 : -.14)+dx, 0,1-lift/.74,0,lift, 0,-dz/.74,1,dz, 0,0,0,1);
      feet.setMatrixAt(i,step);
    }
    feet.instanceMatrix.needsUpdate=true;
    const notice=1-T.MathUtils.smoothstep(along,12,19);
    // Lower the cloth when the ski has drawn alongside the finger.
    const hail=(1-T.MathUtils.smoothstep(along,10,16))*T.MathUtils.smoothstep(range,6,11);
    const beat=Math.sin(t*Math.PI), idle=Math.sin(t*Math.PI*.35);
    chest.rotation.y=T.MathUtils.lerp(-.10,Math.atan2(local.x-figure.position.x,local.z-figure.position.z),notice);
    chest.rotation.x=.045+.018*idle+.14*notice;
    shoulder.rotation.set(.12,-1.13,T.MathUtils.lerp(-.85+.035*idle,.91+.55*beat,hail));
    elbow.rotation.set(.16,-.24,T.MathUtils.lerp(1.40,.61+.38*beat,hail));
    towel.position.set(.38,.025,.065);
    figure.worldToLocal(elbow.localToWorld(towel.position));
    towel.rotation.set(0,-1.36+.23*beat*hail,-.15+(.62*beat+.18)*hail,'YXZ');
    towel.scale.set(.23+1.03*hail,.44+.88*hail,1);
  }};
}

export function dockFrontage() {
  const root = new T.Group(), solid = [], lights = [], roofs = new Batch();
  root.name = 'SW-A quay and porches';
  const pose = new T.Object3D(), local = new T.Object3D();
  const paint = new T.Color(), point = new T.Vector3(), cube = new T.BoxGeometry();
  let fan, resident;
  const bankLights=[];
  // The louvres break up the lower half of the beam across the boards. Both
  // fixtures use the same transmission mask and leave their upper beam open.
  const transmission=new Uint8Array(32*4);
  for(let i=0;i<32;i++) {
    const value=[5,6,12,13].includes(i) ? 54 : [4,7,11,14].includes(i) ? 156 : 255;
    transmission.set([value,value,value,255],i*4);
  }
  const louvres=new T.DataTexture(transmission,1,32);
  louvres.magFilter=T.LinearFilter; louvres.needsUpdate=true;

  for (const [i, [station,bank,side,width,stucco,shutter,tile]] of slips.entries()) {
    // Surveyed water edge is effectively straight over these four lots. A narrow
    // addition meets the existing inland house. Only its veranda projects over water.
    pose.position.set(bank,0,30-station);
    pose.rotation.y = -side*Math.PI/2;
    pose.updateMatrix();
    const half = width/2, floor = 1.40, top = i===1 ? 4.94 : 4.45;
    function box(x,y,z,w,h,d,col,rx=0,ry=0,rz=0,night=null) {
      local.position.set(x,y,z); local.scale.set(w,h,d); local.rotation.set(rx,ry,rz);
      local.updateMatrix();
      (night ? lights : solid).push([new T.Matrix4().multiplyMatrices(pose.matrix,local.matrix),col,night]);
    }
    function face(points,col) {
      roofs.face(points.map(p=>v(...p).applyMatrix4(pose.matrix).multiplyScalar(100)),col);
    }
    function roof(cx,base,cz,w,d,rise,hip) {
      const L=cx-w/2,R=cx+w/2,F=cz+d/2,B=cz-d/2;
      const ridge=w/2-(hip?Math.min(d*.41,w*.28):.04);
      const ring=t=>[[L+(w/2-ridge)*t,base+rise*t,F-d*.5*t],
        [R-(w/2-ridge)*t,base+rise*t,F-d*.5*t],
        [R-(w/2-ridge)*t,base+rise*t,B+d*.5*t],
        [L+(w/2-ridge)*t,base+rise*t,B+d*.5*t]];
      box(cx,base-.12,cz,w,.23,d,shell);
      box(cx,base-.25,cz,w-.09,.065,d-.09,shadow);
      // Broad overlapping courses give the roof a lip and shaded cut edges.
      for (let j=0;j<5;j++) {
        const a=ring(j/5),b=ring((j+1)/5);
        for(let k=0;k<4;k++) {
          const n=(k+1)%4, edge=p=>[p[0],p[1]-.065,p[2]];
          face([edge(a[k]),edge(a[n]),a[n],a[k]],shutter);
          face([a[k],a[n],b[n],b[k]],tile);
        }
      }
      if(!hip) for(const sign of [-1,1]) {
        const xx=cx+sign*(w/2-.07), tri=[[xx,base,B],[xx,base,F],[xx,base+rise,cz]];
        face(sign>0?tri.reverse():tri,stucco);
      }
      box(cx,base+rise,cz,ridge*2+.15,.13,.26,tile);
    }
    function casement(x,y,z,w,h) {
      box(x,y,z,w+.18,h+.19,.15,shell);
      box(x,y,z+.085,w,h,.075,shadow);
      for(const s of [-1,1]) {
        box(x+s*w*.246,y,z+.139,w*.45,h-.12,.045,
          s<0?'#739b9c':'#587c80',0,0,0,s<0?'#f3bd7e':'#d39863');
        // A half-drawn shade and a meeting rail break the luminous rectangles.
        box(x+s*w*.246,y+h*.33,z+.17,w*.45,h*(s<0?.23:.14),.048,'#ab9b80');
        box(x+s*(w*.50+.27),y,z+.10,.36,h+.08,.12,shutter);
        for(let j=0;j<5;j++) box(x+s*(w*.50+.27),y+(j-2)*h*.167,z+.17,.32,.052,.075,'#809a90',-.21);
      }
      box(x,y+.02,z+.18,w,.067,.06,shell);
      box(x,y-h/2-.12,z+.10,w+.37,.14,.35,shell);
    }
    function rail(x1,x2,z,y) {
      const m=(x1+x2)/2,w=x2-x1;
      box(m,y+.92,z,w+.09,.10,.14,shell);
      box(m,y+.20,z,w,.09,.09,wood);
      const n=Math.ceil(w/.41);
      for(let j=0;j<n;j++) box(x1+(j+.5)*w/n,y+.56,z,.064,.66,.078,'#c5c7ad');
    }
    const front = i===1 ? 1.22 : .34;
    const gallery = front+2.34;
    // Two-tone apron on wet pilings, salt line, plinth, lap board and rusticated corners.
    box(0,floor-.17,(gallery-4.70)/2,width+.40,.32,gallery+4.7,'#c8baa1');
    box(0,floor-.24,gallery,width+.48,.20,.19,shadow);
    box(0,floor-.02,gallery,width+.51,.11,.25,shell);
    box(0,(floor+top)/2,(front-4.55)/2,width,top-floor,front+4.55,stucco);
    for(const x of [-half+.16,0,half-.16]) {
      box(x,.39,gallery-.18,.27,1.78,.28,wood);
      box(x,.08,gallery-.18,.285,.37,.29,'#526c5c');
      box(x,(top+floor)/2,front+.09,.17,top-floor,.18,shell);
    }
    for(let j=0;j<7;j++) box(0,floor+.26+j*.41,front+.025,width-.16,.042,.09,stucco);
    // A wraparound end bay can be read from down-canal as well as from the water.
    for(const sign of [-1,1]) {
      const x=sign*(half+.035);
      box(x,floor+1.48,-1.72,.16,1.84,2.30,shell);
      box(x+sign*.10,floor+1.49,-1.72,.065,1.60,2.06,'#5c8889',0,0,0,'#e8ae71');
      box(x+sign*.16,floor+1.48,-1.72,.075,1.66,.12,shell);
      box(x+sign*.16,floor+1.49,-1.72,.075,.10,2.11,shell);
      box(x+sign*.23,floor+2.40,-1.72,.68,.14,2.72,shutter,0,0,sign*-.20);
    }
    for(const sign of [-1,1]) casement(sign*width*.305,floor+1.57,front+.10,1.70,1.51);
    box(0,floor+1.16,front+.12,1.43,2.32,.15,shell);
    box(0,floor+1.10,front+.22,1.19,2.20,.11,shutter);
    box(0,floor+1.49,front+.29,.89,.91,.06,'#426766',0,0,0,'#b88860');
    box(.42,floor+1.01,front+.36,.08,.10,.09,brass);
    roof(0,top+.13,(front-4.55)/2,width+.82,front+5.4,1.28,i!==1);
    // Deep soffit with exposed ends, porch shadow band, painted tapered column bases.
    const eave = top-.38, back = front+.14;
    box(0,eave-.07,(gallery+back)/2,width+.53,.19,gallery-back+.74,'#b69d79',.105);
    box(0,eave+.045,(gallery+back)/2,width+.59,.10,gallery-back+.80,tile,.105);
    box(0,eave-.29,gallery+.32,width+.59,.20,.18,shell);
    box(0,top-.36,front+.056,width,.52,.065,shutter);
    for(let x=-half+.20;x<half;x+=.62) box(x,eave-.36,gallery+.19,.095,.15,.46,wood,.105);
    for(const x of [-half+.13,-1.13,1.13,half-.13]) {
      box(x,(eave+floor)/2-.10,gallery,.145,eave-floor-.20,.18,shell);
      box(x,floor+.46,gallery,.30,.92,.33,stucco);
      box(x,floor+.94,gallery,.36,.11,.39,shell);
      box(x,eave-.55,gallery,.30,.13,.30,shutter);
      box(x+Math.sign(x)*.20,eave-.53,gallery,.11,.69,.13,shell,0,0,-Math.sign(x)*.68);
    }
    rail(-half+.18,-1.13,gallery,floor); rail(1.13,half-.18,gallery,floor);
    for(const sign of [-1,1]) {
      const x=sign*(half-.13);
      for(const h of [.25,.92]) box(x,floor+h,(front+gallery)/2,.12,.10,gallery-front,shell);
      for(const dz of [.55,1.07,1.65]) box(x,floor+.55,front+dz,.08,.64,.07,'#c5c7ad');
    }
    for(let j=0;j<3;j++) box(0,floor-.11-j*.17,gallery+.32+j*.31,1.81,.18,.34,'#b7a285');
    // Exterior sconces, a cone of warm plaster beneath each one and a dark hood.
    for(const x of [-.92,.92]) {
      box(x,floor+1.97,front+.15,.27,.45,.15,shadow);
      box(x,floor+1.96,front+.25,.19,.28,.14,'#d7bd87',0,0,0,'#ffdc92');
      box(x,floor+2.15,front+.24,.33,.085,.32,shutter);
    }
    if(i===1) {
      // The open stair leads from the turquoise cottage to the courier's outer berth.
      resident=porchResident();
      resident.root.position.copy(point.set(0,floor-.01,gallery).applyMatrix4(pose.matrix));
      resident.root.rotation.y=pose.rotation.y;
      root.add(resident.root);
    }
    if(i===1 || i===3) {
      // Clerestory over the gallery. The two levels overlap in plan with open
      // space between the upper rail and eave; no false painted-on balcony.
      const cx=-.82,cz=-1.58, upper=top+.72, w=width*.56;
      box(cx,upper+1.30,cz,w,2.60,3.60,stucco);
      casement(cx,upper+1.47,cz+1.83,2.8,1.54);
      box(cx,upper+.07,cz+2.12,w+.48,.22,1.41,shell);
      rail(cx-w/2,cx+w/2,cz+2.72,upper+.19);
      for(const sign of [-1,1]) box(cx+sign*w*.48,upper+1.50,cz+2.67,.14,2.62,.14,shell);
      roof(cx,upper+2.89,cz+.46,w+.71,5.44,.98,true);
      const color=i===1 ? 0x31ffdf : 0xff53aa;
      const fixtureX=cx-w*.36;
      box(fixtureX,upper+2.5,cz+2.67,.15,.56,.19,shadow);
      const housing=new T.Group(), hood=new Batch();
      hood.box(0,0,0,68,29,29,'#46615e');
      hood.box(0,15,12,74,5,39,shutter,-.10);
      for(const h of [-8,-3]) hood.box(0,h,18,61,1.9,9,shadow,-.20);
      housing.add(hood.mesh('Louvred gallery light'));
      const lens=new T.Mesh(new T.BoxGeometry(.62,.21,.018),new T.MeshBasicMaterial());
      lens.position.z=.153; housing.add(lens);
      housing.position.copy(point.set(fixtureX,upper+2.24,cz+2.72).applyMatrix4(pose.matrix));
      const light=new T.SpotLight(color,0,0,.05,.58,2);
      light.name=i===1 ? 'Teal port gallery' : 'Pink starboard gallery';
      light.map=louvres;
      light.position.copy(housing.position);
      root.add(housing,light);
      const bounce=new T.PointLight(light.color.clone().multiply(new T.Color('#c5b8a6')),0,8);
      bounce.name=light.name+' reflected off timber';
      bankLights.push({housing,light,lens,color,bounce});
    }
    if(i===1 || i===0) {
      // The folding chair and enamel basin stay downstairs.
      const ax=width*.30,az=front+1.22;
      box(ax,floor+.43,az,.66,.14,.72,'#ba8869');
      box(ax,floor+.74,az-.28,.67,.76,.10,'#cda582',-.15);
      for(const side of [-1,1]) for(const dz of [-.26,.27])
        box(ax+side*.26,floor+.21,az+dz,.072,.42,.075,shadow);
      box(ax-1.15,floor+.48,az+.16,.75,.09,.69,wood);
      box(ax-1.15,floor+.24,az+.16,.15,.47,.17,shadow);
      box(ax-1.15,floor+.60,az+.17,.41,.16,.34,'#84afae');
      const tx=-width*.31;
      box(tx,floor+.76,gallery+.083,.72,.38,.048,i?'#dca06a':'#6eaaae');
      for(const offset of [-.21,.21]) box(tx+offset,floor+.76,gallery+.110,.055,.38,.012,shell);
      // Pendant illuminates the chair independently of the windows.
      box(ax,eave-.48,az,.039,.50,.039,brass);
      box(ax,eave-.74,az,.38,.13,.35,shutter);
      box(ax,eave-.83,az,.24,.12,.22,'#dbbc89',0,0,0,'#ffdf9d');
      if(i===1) {
        fan = new T.Group();
        fan.position.copy(point.set(-2.08,eave-.58,az).applyMatrix4(pose.matrix));
        box(-2.08,eave-.36,az,.065,.46,.065,shadow);
        const b=new Batch();
        b.loft([[-5,14,14],[3,15,15],[7,10,10]],brass);
        for(let j=0;j<4;j++) {
          const a=j*Math.PI/2+.33;
          b.box(43*Math.cos(a),0,-43*Math.sin(a),72,4,14,'#ad8461',.12,a,0);
        }
        const blades=b.mesh('Turning veranda fan');blades.castShadow=false;
        fan.add(blades);
      }
    }
    // Working finger reaching out from the open stair. Cross planks, white
    // piling caps and tide-stained piles have different silhouettes at water level.
    const end=gallery+(i===1?5.5:2.82);
    box(0,.79,(gallery+end)/2,1.71,.24,end-gallery,wood);
    for(let z=gallery+.19;z<end;z+=.38) box(0,.93,z,1.83,.07,.363,'#b49a77');
    for(const z of [gallery+.9,end-.29]) for(const x of [-.93,.93]) {
      box(x,.46,z,.23,2.18,.24,wood);
      box(x,.12,z,.24,.43,.25,'#52685f');
      box(x,1.60,z,.27,.09,.29,shell);
    }
  }
  function mesh(boxes,name,mat) {
    const m=new T.InstancedMesh(cube,mat,boxes.length);
    m.name=name;
    boxes.forEach(([matrix,col],i)=>{m.setMatrixAt(i,matrix);m.setColorAt(i,paint.set(col));});
    root.add(m);
    return m;
  }
  const masonry=new T.MeshStandardMaterial({roughness:.82});
  mesh(solid,'Pier cottages, gallery rails and residents',masonry);
  const roofMesh=roofs.mesh('Lapped roofs and gable ends',new T.MeshStandardMaterial({roughness:.88,vertexColors:true}));
  roofMesh.castShadow=roofMesh.receiveShadow=false;
  root.add(roofMesh,fan);
  const windows=mesh(lights,'Shaded sashes and porch lamps',new T.MeshBasicMaterial());
  root.userData.animate=(t,boat)=>{ fan.rotation.y=t*.92; resident.animate(t,boat); };
  root.userData.aimLights=(dock,phone)=>{
    for(const [i,{housing,light,bounce}] of bankLights.entries()) {
      const target=light.target;
      if(target.parent!==dock) dock.add(target,bounce);
      if(phone) target.position.set(i ? 2.53 : -2.95,i ? 2.25 : 2.60,i ? -3.67 : -3.30);
      else target.position.set(i ? 4.38 : -4.00,.93,i ? .38 : -.29);
      target.getWorldPosition(point);
      housing.lookAt(point);
      const source=light.getWorldPosition(new T.Vector3());
      const distance=source.distanceTo(point);
      const axis=new T.Vector3().subVectors(point,source).normalize();
      const radius=phone ? (i ? 1.75 : 1.86) : (i ? 1.82 : 2.00);
      light.angle=Math.atan2(radius,distance);
      light.intensity=distance*distance*(i ? 10.5 : 12.0);
      // Approximate the illuminated patch as a diffuse return. Sample the
      // actual gallery beam at the apron (the upper landing in portrait).
      bounce.position.set(i ? 4.62 : -4.48,0,i ? 1.34 : 1.28);
      if(phone) bounce.position.set(i ? 2.72 : -2.69,1.36,-2.95);
      const surface=bounce.getWorldPosition(new T.Vector3());
      const ray=new T.Vector3().subVectors(surface,source);
      const inverseSquare=1/ray.lengthSq();
      ray.normalize();
      const cone=T.MathUtils.smoothstep(ray.dot(axis),Math.cos(light.angle),Math.cos(light.angle*(1-light.penumbra)));
      light.shadow.updateMatrices(light);
      const v=T.MathUtils.clamp(surface.applyMatrix4(light.shadow.matrix).y,0,1);
      const slat=transmission[Math.round(v*31)*4]/255;
      bounce.intensity=light.intensity*inverseSquare*Math.max(0,-ray.y)*cone*slat*2.7;
      bounce.position.y-=.025;
    }
  };
  root.userData.setNight=night=>{
    for(const {light,lens,color,bounce} of bankLights) {
      light.visible=bounce.visible=night;
      lens.material.color.setHex(night ? color : 0xd4d3bb);
    }
    lights.forEach((entry,i)=>windows.setColorAt(i,paint.set(entry[night?2:1])));
    windows.instanceColor.needsUpdate=true;
  };
  return root;
}
