import * as T from '../vendor/three.module.js';
import {Batch, v} from './cast-mesh.js';
import {dockTies, landingHeight, upperLandingHeight, portraitOffset, portraitYaw} from './dock-art.js';
import {dockFrontage} from './dock-frontage.js';
import {makeCruiser} from './dock-cruiser.js';

const material = (roughness, metalness = 0) => new T.MeshStandardMaterial({vertexColors:true, roughness, metalness});

// The front cleat on the wide apron takes Mick's work ski. In portrait he
// works the existing front mooring at the foot of the open stair.
export const workTie = {x:-.38, z:2.98, yaw:-2.32, cleatX:-1.40, cleatZ:1.57, height:0};

export function makeWorkingPainter(figure, ski, hook) {
  const waist=figure.getObjectByName('Waist'), neck=figure.getObjectByName('Neck');
  const poleArm=figure.getObjectByName('Shoulder -1'), lineArm=figure.getObjectByName('Shoulder 1');
  const lineElbow=figure.getObjectByName('Elbow 1'), fist=figure.getObjectByName('Hand 1');
  const wrapSteps=20, bightSteps=18;
  const rope=new T.InstancedMesh(new T.CylinderGeometry(1,1,1,7,1,true),
    new T.MeshStandardMaterial({color:0xe9c080,roughness:.94}),wrapSteps+bightSteps+8);
  rope.name='Mick’s working bow line';
  rope.instanceMatrix.setUsage(T.DynamicDrawUsage);
  rope.frustumCulled=false;
  const grip=new T.Vector3(), throat=new T.Vector3(), hand=new T.Vector3(), bow=new T.Vector3();
  const shaft=new T.Vector3(), across=new T.Vector3(), normal=new T.Vector3(), up=new T.Vector3(0,1,0);
  const basis=new T.Matrix4(), parentRotation=new T.Quaternion();
  const last=new T.Vector3(), next=new T.Vector3(), axis=new T.Vector3(), segment=new T.Object3D();
  let count=0;
  function to(x,y,z) {
    next.set(x,y,z);
    axis.subVectors(next,last);
    segment.position.copy(last).lerp(next,.5);
    segment.scale.set(.021,axis.length()+.008,.021);
    segment.quaternion.setFromUnitVectors(up,axis.normalize());
    segment.updateMatrix();
    rope.setMatrixAt(count++,segment.matrix);
    last.copy(next);
  }
  return {rope, update(x,y,z,t,yaw) {
    // All rope coordinates are measured from the cleat's saddle. The pulling
    // arm lifts as the horn takes the load; both boots stay on their contacts.
    const haul=.5+.5*Math.sin(t*1.53-.35), reach=1-haul;
    waist.rotation.x+=.17+.22*reach;
    waist.rotation.z-=.09+.10*reach;
    neck.rotation.x-=.12+.13*reach;
    neck.rotation.y+=.10*reach;
    poleArm.rotation.x-=.31+.24*reach;
    poleArm.rotation.z+=.30*reach;
    lineArm.rotation.x-=.16+.22*haul;
    lineElbow.rotation.z+=.24*haul;
    rope.position.set(x,y,z);
    rope.rotation.y=yaw;
    rope.updateWorldMatrix(true,false);

    // Aim the existing hand-held gaff at the lifted strand. Its opening stays
    // broadside to the apron; the line passes through the actual curved throat.
    hook.getWorldPosition(grip);
    rope.localToWorld(shaft.set(-.06-.18*haul,.07+.53*haul,.14+.18*haul)).sub(grip).normalize();
    normal.set(Math.sin(yaw),0,Math.cos(yaw));
    across.crossVectors(shaft,normal).normalize();
    normal.crossVectors(across,shaft);
    hook.parent.getWorldQuaternion(parentRotation);
    hook.quaternion.setFromRotationMatrix(basis.makeBasis(across,shaft,normal))
      .premultiply(parentRotation.invert());
    rope.worldToLocal(hook.localToWorld(throat.set(.067,.785,0)));
    rope.worldToLocal(fist.getWorldPosition(hand));
    rope.worldToLocal(ski.localToWorld(bow.set(0,.32,1.40)));

    count=0;
    last.copy(bow);
    const wide=.14+.27*reach, deep=.055+.115*reach;
    // One turn lies under the horns. Slack stands up as an open eye and then
    // draws down onto the neck. The loaded end always leads back to the bow.
    // Lead up over the timber lip before turning inboard to the horn.
    to(bow.x*.65+wide*.35,bow.y*.60-.035*reach,.25+(bow.z-.25)*.60);
    to(bow.x*.20+wide*.80,-.066,.25);
    to(wide,-.018,.012);
    for(let i=1;i<=wrapSteps;i++) {
      const a=i*Math.PI*2/wrapSteps, lift=(1-Math.cos(a))*.5;
      to(wide*Math.cos(a),-.018+lift*(.028+.20*reach)+.032*i/wrapSteps,.012+deep*Math.sin(a));
    }
    to((wide+throat.x)*.5,Math.max(.055,throat.y*.36),throat.z*.56);
    to(throat.x,throat.y,throat.z);
    to((throat.x+hand.x)*.5,(throat.y+hand.y)*.5-.10,Math.max(throat.z,hand.z)+.05);
    to(hand.x,hand.y,hand.z);
    // A doubled bight grows below the gathering fist; its free end hangs clear.
    for(let i=1;i<=bightSteps;i++) {
      const a=i*Math.PI*2/bightSteps;
      to(hand.x+(.085+.07*haul)*Math.sin(a)+.045*i/bightSteps,
        hand.y-(.16+.11*haul)*(1-Math.cos(a)),hand.z+.055*(1-Math.cos(a)));
    }
    to(hand.x+.08,hand.y-.21,hand.z+.06);
    rope.count=count;
    rope.instanceMatrix.needsUpdate=true;
  }};
}

// Board goods, soft gear and hardware are grouped by finish. Dimensions in the
// batches are centimetres, matching the character and PWC workshop.
function makeBench() {
  const joinery = new Batch(), hardware = new Batch(), gear = new Batch();
  const rubber = '#34484b', alloy = '#849b9e', pale = '#e4dbb9';
  // Slatted fillet bench beside the first cleat. The lower shelf has an open fish tote.
  const bx = 0, bz = 0;
  for (const x of [-23,23]) for (const z of [-64,64]) {
    hardware.box(bx+x,23,bz+z,5,46,5,alloy);
    hardware.box(bx+x,2,bz+z,9,4,9,rubber);
  }
  for (let i = 0; i < 5; i++) {
    joinery.box(bx-22+i*11,48,bz,10.3,4.4,158,['#baa181','#aa906e','#c6a98a'][i%3]);
  }
  for (const x of [-22,22]) hardware.box(bx+x,17,bz,3,4,131,alloy);
  for (const z of [-58,-30,0,30,58]) joinery.box(bx,19,bz+z,51,3,10,'#83725b');
  hardware.box(bx-22,61,bz-63,4,29,4,alloy);
  hardware.box(bx-22,61,bz+63,4,29,4,alloy);
  for (const y of [62,73]) joinery.box(bx-22,y,bz,4,8,157,'#aa8f70');
  gear.box(bx,22,bz+31,39,5,43,'#476c70');
  for (const x of [-18,18]) for (const h of [26,32]) gear.box(bx+x,h,bz+31,3,4,45,'#62969a');
  for (const z of [10,51]) for (const h of [26,32]) gear.box(bx,h,bz+z,39,4,3,'#56858b');
  // A striped terry towel folded over the seat with a short hanging end.
  gear.box(bx+4,51,bz-41,50,2.4,34,'#447a80');
  gear.box(bx+28.5,44,bz-41,2.4,14,34,'#39686c');
  for (const z of [-52,-47]) {
    gear.box(bx+4,52.5,bz+z,50,.8,2,pale);
    gear.box(bx+30,44,bz+z,.8,14,2,pale);
  }

  const bench = new T.Group();
  bench.add(joinery.mesh('Worn bench slats', material(.91)), hardware.mesh('Bench frame', material(.5,.22)),
    gear.mesh('Fish tote and folded towel', material(.90)));
  return bench;
}

function deckGear(dock) {
  const hardware = new Batch(), gear = new Batch(), chest = new Batch();
  const rope = '#c7ac75', rubber = '#34484b', alloy = '#849b9e', pale = '#e4dbb9';

  // The official's ice chest sits outside the line of boots. Its hinges, latches
  // and moulded side handles cast real shadows onto the shell.
  const cx = 0, cz = 0;
  chest.loft([[2,30,19,cz,cx],[7,34,21,cz,cx],[39,36,22,cz,cx]],'#448e92',.15);
  chest.loft([[2,30,19,cz,cx],[6,33,21,cz,cx]],'#385b62',.14);
  chest.loft([[38,36,22,cz,cx],[41,37.5,23.5,cz,cx],[46,36,22,cz,cx]],'#f5e7c3',.13);
  chest.box(cx,46.8,cz,58,1.5,30,'#dad3b5');
  for (const s of [-1,1]) {
    chest.box(cx+s*19,37,cz+22.6,5,9,2.2,rubber);
    chest.box(cx+s*19,40,cz+23.9,3.1,2.6,1.2,alloy);
    chest.line([[cx+s*35,30,cz-8],[cx+s*37.5,24,cz-8],[cx+s*37.5,24,cz+8],[cx+s*35,30,cz+8]],2.3,2.8,pale);
  }

  // One continuous hawser: four widening turns, a loose bight, then the cleat.
  const line = [];
  for (let i = 0; i <= 84; i++) {
    const a = i / 84 * Math.PI * 8, r = 10 + i * .22;
    line.push([151 + Math.cos(a)*r*1.20,2.3,122 + Math.sin(a)*r*.86]);
  }
  line.push([191,2.6,117],[203,3.3,128],[211,8.3,149],[204,12,155],[195,11,155]);
  gear.line(line,3.7,3.7,rope);

  for (const {cleatX, cleatZ, height} of [...dockTies, workTie]) {
    const dx = cleatX*100, dz = cleatZ*100, h = height*100;
    hardware.loft([[h+.4,17,6,dz,dx],[h+2.3,18,6.5,dz,dx]],'#697778',.30);
    for (const s of [-1,1]) {
      hardware.rod([dx+s*9,h+2,dz],[dx+s*12,h+9,dz],4.2,4.2,alloy);
      hardware.rod([dx+s*10,h+9,dz],[dx+s*23,h+12,dz],5,5,pale);
    }
    hardware.box(dx,h+9,dz,26,4.8,5.6,alloy);
  }
  // Hung fenders have raised collars, vertical flutes and a line at the eye.
  for (const [x,z] of [[-355,180],[-32,180],[325,180],[410,-180]]) {
    const side = Math.sign(z), fz = z+side*5;
    gear.line([[x,4,z-side*18],[x,4,z-side*4],[x,-15,fz]],2.4,2.4,rope);
    gear.loft([[-58,4,4,fz,x],[-54,8,7,fz,x],[-49,10,9,fz,x],[-24,10,9,fz,x],[-18,7,6,fz,x],[-15,3,3,fz,x]],'#e5dec1',.29);
    for (const y of [-49,-27]) gear.loft([[y,10.2,9.2,fz,x],[y+3,10.2,9.2,fz,x]],'#48697b',.29);
    for (const dx of [-5,0,5]) gear.box(x+dx,-38,fz+side*8.8,1.3,18,1.6,'#babba7');
  }

  // A hooded work light on the gangway gives the warm night key a visible source.
  hardware.box(-522,5,106,19,10,19,rubber);
  hardware.rod([-522,8,106],[-522,319,106],5.2,5.2,'#749092');
  hardware.rod([-522,317,106],[-492,340,117],4.5,4.5,alloy);
  hardware.box(-489,336,118,25,10,22,rubber,0,0,-.16);
  const lamp = new Batch();
  lamp.box(-487.5,331,118,20,3.5,17,pale,0,0,-.16);
  const lens = lamp.mesh('Gangway work light', new T.MeshStandardMaterial({vertexColors:true}));
  const bench = makeBench();
  const cooler = chest.mesh('Ice chest and latches', material(.52,.03));
  dock.add(bench, cooler, hardware.mesh('Pier hardware',material(.42,.26)), gear.mesh('Fenders and coiled line',material(.82)), lens);
  function arrange(phone) {
    bench.position.set(phone ? 2.16 : -4.62, 0, phone ? .54 : .16);
    cooler.position.set(phone ? 1.08 : 3.12, 0, phone ? .17 : -.87);
  }
  arrange(false);
  return {lamp: lens.material, arrange};
}

function coveredLift(dock) {
  // A narrow flats boat on the bank-side lift: visible chine, outboard skeg and
  // canvas crown form a different silhouette to the moving centre-console.
  const lift = new T.Group();
  lift.position.set(-12.45, -.81, -12.8);
  lift.scale.set(1.10,1.19,1.10);
  lift.rotation.y = .54;
  const hull = new Batch(), frame = new Batch(), cloth = new Batch();
  const stations = [[-195,63,55],[-136,74,58],[8,76,63],[115,60,73],[178,34,86],[202,5,90]];
  hull.solid(stations.map(([z,w,h]) => [[-w*.92,h],[-w,h-3],[-w*.98,h-9],[-w*.79,24],[-w*.27,9],[0,5],
    [w*.27,9],[w*.79,24],[w*.98,h-9],[w,h-3],[w*.92,h]].map(([x,y])=>v(x,y+18,z))),
    '#d5d4b6',(_,i)=>['#f1e5c7','#334f59','#648f8b','#acb2a2','#68767b','#586e76','#9ca69b','#72a29c','#354f5b','#f1e5c7','#c5c3a5'][i]);
  hull.box(0,88,130,65,8,55,'#ebe2bd');
  hull.box(0,95,16,48,31,48,'#dedcc7');
  hull.box(0,122,11,47,24,7,'#63898c',-.19);
  hull.box(0,91,-99,86,12,33,'#ad8569');
  hull.loft([[51,14,15,-206],[69,21,21,-211],[91,21,19,-209],[99,14,12,-207]],'#344454');
  hull.box(0,33,-213,9,38,11,'#495864');
  hull.box(0,19,-213,27,4,27,'#47575c');
  for (const s of [-1,1]) {
    for (const z of [-162,149]) {
      frame.box(s*113,84,z,16,299,16,'#756749');
      frame.box(s*113,15,z,16.6,53,16.6,'#506556');
      frame.box(s*113,228,z,20,10,20,'#b4ad95');
      frame.rod([s*101,220,z],[s*85,270,z],5,5,'#d1d4ba');
      frame.rod([s*88,180,z],[s*88,17,z],2.5,2.5,'#877f6d');
      if (s === 1) frame.box(0,17,z,195,9,10,'#909e9c');
    }
    frame.box(s*109,194,-5,11,18,348,'#c8cabb');
    frame.box(s*128,61,-3,35,13,406,'#997b57');
    frame.box(s*140,58,-3,4,11,407,'#755f4c');
  }
  // Flat-cut fabric panels wrap from eave to ridge, including their end faces.
  const arch = [[-135,242],[-105,259],[-57,272],[0,277],[57,272],[105,259],[135,242]];
  const fabric = ['#36696d','#4f8787','#639c99','#73a6a0','#58908d','#427879'];
  for (let j = 0; j < arch.length-1; j++) {
    const [x,y] = arch[j], [nx,ny] = arch[j+1];
    cloth.face([v(x,y,-214),v(x,y,214),v(nx,ny,214),v(nx,ny,-214)],fabric[j]);
    for (const z of [-214,214]) {
      const q=[v(x,239,z),v(nx,239,z),v(nx,ny,z),v(x,y,z)];
      cloth.face(z>0?q:q.reverse(),z>0?'#457476':'#365c62');
    }
  }
  for (const s of [-1,1]) {
    cloth.box(s*134,238,0,3.4,9,429,'#31595f');
    cloth.box(s*135,234,0,3.6,2,430,'#e0d5ad');
  }
  lift.add(hull.mesh('Flats boat on cradles',material(.38,.09)),frame.mesh('Boat lift and catwalks',material(.74)),
    cloth.mesh('Sea-green canvas canopy',material(.95)));
  // The lift is beyond the shadow camera. Its geometry still takes the shared canal light.
  lift.traverse(o=>{if(o.isMesh)o.castShadow=false;});
  dock.add(lift);
}

export function makeDeck(scene,x,y,z,night) {
  const harbor = new T.Group(); harbor.position.set(x,y,z); scene.add(harbor);
  const landing = new T.Group(); landing.position.y=-y; harbor.add(landing);
  const dock = new T.Group(); dock.name='Roster landing'; dock.position.y=y; landing.add(dock);
  const geo = new T.BoxGeometry(), wood = new T.TextureLoader().load(new URL('./dock-timber.webp',import.meta.url).href);
  wood.colorSpace = T.SRGBColorSpace;
  wood.anisotropy = 4;
  const boards=[], fasteners=[], posts=[], lenses=[];
  const o = new T.Object3D();
  function push(set,x,y,z,w,h,d,tint) {
    o.position.set(x,y,z); o.scale.set(w,h,d); o.updateMatrix(); set.push([o.matrix.clone(),tint]);
  }
  const shades = ['#a18b70','#b4a188','#ae9476','#bea98e','#ac997e','#a78b70','#b5a089'];
  for (let i=-70;i<=18;i++) {
    const dx=i*.314, len=dx < -5.8 ? 1.55 : 3.55;
    push(boards,dx,-.09,0,.306,.18,len,shades[(i+70)*11%7]);
    for (const side of [-1,1]) for (const offset of [-.064,.064])
      push(fasteners,dx+offset,.004,side*(len/2-.13),.020,.009,.020,'#57594d');
  }
  // Three timber treads lead from the apron up to the parallel landing.
  // The official and the back row use the same physical landing in portrait.
  for (let i=0;i<16;i++) {
    const dx=-2.30+i*.312;
    push(boards,dx,landingHeight-.055,-1.28,.306,.11,.98,shades[(i+1)%7]);
    push(boards,dx,.285,-.68,.306,.11,.27,shades[(i+4)%7]);
    push(boards,dx,.115,-.44,.306,.11,.25,shades[(i+2)%7]);
    for (const dz of [-1.68,-.90])
      push(fasteners,dx,landingHeight+.003,dz,.021,.007,.021,'#5c6056');
  }
  for (const [dz,top] of [[-.31,.16],[-.54,.33],[-.79,landingHeight],[-1.75,landingHeight]])
    push(boards,.04,top/2-.018,dz,4.98,top-.036,.045,'#89765e');
  for (const dx of [-2.46,2.54])
    push(boards,dx,landingHeight*.46,-1.28,.055,landingHeight*.92,.96,'#8e7e65');
  for (const s of [-1,1]) {
    push(boards,-.02,-.27,s*1.63,11.55,.29,.15,'#83735d');
    push(boards,-13.9,-.25,s*.65,16.7,.28,.18,'#776956');
    push(fasteners,-.02,-.18,s*1.735,11.54,.07,.065,'#596564');
  }
  for (const dx of [-20,-14,-8,-5.6,1.3,5.62]) for (const side of [-1,1]) {
    const dz=side*(dx<-6?.71:1.55), tall=dx===5.62||dx===-5.6||dx<-6;
    push(posts,dx,-.4,dz,.25,tall?2.8:1.18,.25,'#907f62');
    push(posts,dx,-.68,dz,.258,.43,.258,'#495e52');
    if (!tall) continue;
    push(fasteners,dx,.75,dz,.257,.075,.257,'#69716a');
    for(let j=0;j<3;j++)push(fasteners,dx,.54+j*.045,dz,.267,.032,.267,'#bfaf89');
    if(dx===5.62||dx===-5.6) {
      push(fasteners,dx,1.06,dz,.29,.10,.29,'#364c49');
      push(fasteners,dx,1.31,dz,.32,.065,.32,'#344945');
      push(lenses,dx,1.19,dz,.18,.22,.18,'#ffe9b5');
    }
  }
  // The narrow view looks over the apron toward a fixed, higher boarding dock.
  // An open flight joins the existing landing and leaves water visible at its sides.
  const upperBoards=[], upperMetal=[];
  for (let i=0;i<20;i++) {
    const dx=-2.91+i*.31;
    push(upperBoards,dx,upperLandingHeight-.065,-3.56,.303,.13,1.46,shades[(i+2)%7]);
  }
  for (const dz of [-2.86,-4.25])
    push(upperBoards,.035,upperLandingHeight-.17,dz,6.20,.18,.09,'#897963');
  for (const dx of [-2.88,.05,2.94]) for(const dz of [-2.93,-4.17]) {
    push(upperBoards,dx,-.02,dz,.16,2.61,.16,'#87795d');
    push(upperBoards,dx,-.72,dz,.168,.40,.168,'#4b6054');
  }
  for(let step=1;step<=4;step++) {
    const y=landingHeight+step*.17, dz=-1.64-step*.27;
    push(upperBoards,-.19,y-.055,dz,1.5,.11,.29,shades[step]);
    push(upperBoards,-.19,y-.12,dz+.125,1.48,.11,.035,'#826e59');
  }
  // An eye and pair of horns at the outside corner take the rear ski's painter.
  push(upperMetal,1.42,upperLandingHeight+.025,-4.21,.26,.05,.10,'#788884');
  push(upperMetal,1.42,upperLandingHeight+.075,-4.21,.15,.08,.06,'#879795');
  push(upperMetal,1.42,upperLandingHeight+.11,-4.21,.36,.042,.065,'#d1d0b5');
  const upperDock=new T.Group();dock.add(upperDock);upperDock.visible=false;
  const beacon=new T.MeshStandardMaterial();
  const plankFinish=new T.MeshStandardMaterial({map:wood,roughness:.91});
  const hardwareFinish=new T.MeshStandardMaterial({roughness:.57});
  for(const [items,mat,parent] of [[boards,plankFinish,dock],
    [posts,new T.MeshStandardMaterial({map:wood,roughness:.76}),dock],[fasteners,hardwareFinish,dock],[lenses,beacon,dock],
    [upperBoards,plankFinish,upperDock],[upperMetal,hardwareFinish,upperDock]]) {
    const inst=new T.InstancedMesh(geo,mat,items.length);
    items.forEach(([matrix,tint],i)=>{inst.setMatrixAt(i,matrix);inst.setColorAt(i,new T.Color(tint));});
    inst.castShadow=inst.receiveShadow=true; parent.add(inst);
  }
  const {lamp,arrange}=deckGear(dock);
  const cruiser=makeCruiser();
  cruiser.root.name='Moored Gulf cruiser';
  cruiser.root.scale.setScalar(1.24);
  const frontage=dockFrontage();
  frontage.position.y=-y;
  harbor.add(cruiser.root,frontage);
  coveredLift(harbor);
  harbor.userData.landing=landing;
  harbor.userData.animate=frontage.userData.animate;
  harbor.userData.arrange=phone=>{
    // Turn the whole portrait group, including its camera, toward the reach.
    // The charter, cruiser and both surveyed banks stay in canal coordinates.
    landing.rotation.y=phone ? -.33 : 0;
    dock.position.x=phone ? portraitOffset : 0;
    dock.rotation.y=phone ? portraitYaw : 0;
    cruiser.root.position.set(phone ? -7.8 : -7.45,-y,phone ? -25.8 : -21.5);
    cruiser.root.rotation.y=phone ? -.62 : -1.02;
    arrange(phone);
    upperDock.visible=phone;
    frontage.userData.aimLights(dock,phone);
  };
  harbor.userData.arrange(false);
  harbor.userData.setNight=value=>{
    frontage.userData.setNight(value);
    cruiser.setNight(value);
    for (const m of [beacon,lamp,cruiser.lamps]) {
      m.emissive.setHex(value?0xffca84:0xac997d);
      m.emissiveIntensity=value?1.75:.12;
    }
  };
  harbor.userData.setNight(night);
  return harbor;
}
