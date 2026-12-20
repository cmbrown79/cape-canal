import {reelFace} from './item-reel.js';
import * as T from '../vendor/three.module.js';
import {uploadPrefix} from './dynamic-buffer.js';
import {waveHeight} from './waves.js';

const colors={cafecito:0xffae67,doble:0xffbe47,citrus:0xffa529,stink:0xa0ff64,doubloon:0xffd14d};
export function pickupModel(m,kind) {
  if(kind==='doubloon'){
    // Stamped brass token with a skull, eye sockets and crossed bones on each face.
    m.round(0xb87418,0,0,0,.74,.13,.74,Math.PI/2);
    for(const side of [-1,1]){
      m.round(0xffcf49,0,0,.072*side,.66,.028,.66,Math.PI/2);
      m.round(0xdb9226,0,0,.093*side,.54,.023,.54,Math.PI/2);
      const z=.118*side;
      m.pebble(0xffe59a,0,.065,z,.28,.23,.038);
      m.box(0xffe59a,0,-.032,z,.15,.11,.04);
      for(const k of [-1,1]){
        m.box(0x945517,k*.062,.069,z+side*.023,.047,.052,.021);
        m.box(0xffdc77,0,-.15,z,.30,.036,.03,0,0,k*.31);
      }
    }
  } else if(kind==='cafecito'||kind==='doble'){
    // The boiler flares toward its foot, the collector toward its lid. The
    // gap under the D handle and the triangular pouring lip survive reduction.
    const sections=[[.00,.45,.38],[.09,.51,.42],[.52,.30,.28],[.59,.29,.27],
      [.66,.40,.34],[1.30,.52,.44],[1.37,.52,.44],[1.49,.17,.14]];
    const rings=sections.map(([y,rx,rz])=>Array.from({length:8},(_,i)=>{
      const angle=(i+.5)*Math.PI/4;
      return [rx*Math.cos(angle),y,rz*Math.sin(angle)];
    }));
    const metal=[0x56676b,0xc8d2d0,0x373d40,0xb32315,0xd02f1d,0x772519,0xf4e2c2];
    // Alternating metal planes keep the boiler and collector legible under
    // the pickup material's emission on the unlit night reach.
    const faceLight=[.95,.68,1.12,.77,.62,.88,1.07,.73],tint=new T.Color();
    for(let j=1;j<rings.length;j++)for(let i=0;i<8;i++){
      const n=(i+1)%8;
      tint.setHex(metal[j-1]).multiplyScalar(faceLight[i]);
      m.face([rings[j-1][i],rings[j][i],rings[j][n],rings[j-1][n]],tint.getHex());
    }
    m.face(rings[0],metal[0]);m.face([...rings.at(-1)].reverse(),metal.at(-1));
    for(const side of [-1,1]){
      const cheek=[[-.32,.97,.24*side],[-.96,1.53,.105*side],[-.43,1.35,.25*side]];
      m.face(side>0?cheek.reverse():cheek,0xe74825);
    }
    m.face([[-.96,1.53,-.105],[-.96,1.53,.105],[-.40,1.35,.25],[-.40,1.35,-.25]],0x3c2924);
    m.round(0x302c29,0,1.52,0,.19,.15,.17);
    m.round(0x282b2a,0,1.62,0,.39,.16,.31);
    const handle=[[.39,1.30,0],[.91,1.39,0],[1.04,1.23,0],[.92,.66,0],[.76,.56,0]];
    for(let j=1;j<handle.length;j++)m.beam(0x252928,handle[j-1],handle[j],.19,.22);
    m.beam(0x706b5c,[.54,1.413,.06],[.90,1.475,.06],.045,.12);
    if(kind==='doble'){
      for(const y of [.20,.32])m.round(0xffd058,0,y,0,.89-y*.64,.075,.75-y*.48);
    }
  } else if(kind==='citrus'){
    // A rolled lip runs all the way around a flat aluminium lid. Tilt the
    // world can toward the approach so its dark drinking hole and tab show.
    m.round(0xb8c5c5,0,.055,0,.92,.11,.92);
    m.round(0xff8b18,0,.82,0,.94,1.49,.94);
    m.round(0xc94e1e,0,.88,0,.95,.83,.95);
    m.round(0x16765a,0,.24,0,.955,.17,.955);
    m.round(0xffdd74,0,.36,0,.956,.058,.956);
    m.round(0x628085,0,1.52,0,.95,.10,.95);
    m.round(0xecf0da,0,1.59,0,1,.10,1);
    m.round(0x96aaa9,0,1.644,0,.83,.025,.83);
    m.pebble(0x25393c,0,1.663,.18,.34,.029,.24);
    const tab=[[-.15,1.681,-.03],[-.15,1.72,-.24],[.15,1.72,-.24],[.15,1.681,-.03],[-.15,1.681,-.03]];
    for(let i=1;i<tab.length;i++)m.beam(0xf8f4d7,tab[i-1],tab[i],.077,.068);
    // Print a segmented orange and its leaf on both sides of the sleeve.
    for(const face of [-1,1]){
      const stamp=(u,y)=>[.48*Math.sin(u/.48),y,face*(.51*Math.cos(u/.48)+.022)];
      const slice=(r,a)=>stamp(r*Math.cos(a),.90+r*Math.sin(a));
      for(let n=0;n<12;n++){
        const a=n*Math.PI/6,b=(n+1)*Math.PI/6;
        const rim=[slice(.39,a),slice(.39,b),stamp(0,.90)];
        m.face(face>0?rim:rim.reverse(),0xffedaa);
      }
      for(let n=0;n<6;n++){
        const a=n*Math.PI/3+.07,b=a+Math.PI/3-.14;
        const wedge=[slice(.32,a),slice(.32,(a+b)/2),slice(.32,b),slice(.065,(a+b)/2)];
        for(const v of wedge)v[2]+=.024*face;
        m.face(face>0?wedge:wedge.reverse(),n%2?0xff981d:0xf68115);
      }
      const leaf=[stamp(.01,1.24),stamp(.12,1.45),stamp(.36,1.46),stamp(.24,1.28)];
      m.face(face>0?leaf.reverse():leaf,0x257748);
    }
  } else {
    // A broken sky reflection follows the upper facets of the iron shell.
    // The underside stays dark and the outline remains spherical at every yaw.
    const shell=[13,35,54,72,90,108,126,145,167].map(degrees=>{
      const p=degrees*Math.PI/180,r=.60*Math.sin(p);
      return Array.from({length:16},(_,i)=>{
        const a=i*Math.PI/8;
        return [r*Math.cos(a),.60+r*Math.sin(a),.60*Math.cos(p)];
      });
    });
    for(let i=0;i<16;i++){
      const n=(i+1)%16;
      m.face([[0,.60,.60],shell[0][i],shell[0][n]],0x26333c);
      for(let j=1;j<shell.length;j++){
        const shoulder=i>=2&&i<=6;
        const glint=(j===3||j===6)&&i>=3&&i<=5;
        const color=glint?0xb8cbd4:shoulder&&j>=3&&j<=6?0x617684:0x26333c;
        m.face([shell[j-1][i],shell[j][i],shell[j][n],shell[j-1][n]],color);
      }
      m.face([shell.at(-1)[n],shell.at(-1)[i],[0,.60,-.60]],0x26333c);
    }
    // The collar sinks into the shoulder. The braid has shared cross-sections
    // through the elbow, and the ember overlaps its final section.
    // A pale stencilled skull and a burning cord distinguish the iron ball at range.
    for(const side of [-1,1]){
      m.pebble(0xd0e891,0,.66,.55*side,.62,.49,.15);
      m.box(0xcfdf92,0,.43,.55*side,.33,.18,.10);
      for(const x of [-.14,.14])m.pebble(0x26333c,x,.66,.62*side,.15,.15,.035);
      m.box(0x26333c,0,.54,.63*side,.075,.09,.024);
    }
    m.round(0x8a6138,.20,1.14,0,.34,.20,.34,0,0,-.33);
    m.round(0xe4bc7c,.23,1.24,0,.28,.12,.28,0,0,-.33);
    const path=[[.22,1.20],[.29,1.42],[.47,1.55],[.74,1.57],[.91,1.46]];
    const braid=path.map(([x,y],i)=>{
      const a=path[Math.max(0,i-1)],b=path[Math.min(path.length-1,i+1)];
      const heading=Math.atan2(b[1]-a[1],b[0]-a[0]);
      return Array.from({length:8},(_,k)=>{
        const angle=k*Math.PI/4,across=.099*Math.cos(angle);
        return [x-Math.sin(heading)*across,y+Math.cos(heading)*across,.085+.09*Math.sin(angle)];
      });
    });
    for(let j=1;j<braid.length;j++)for(let k=0;k<8;k++){
      const n=(k+1)%8;
      m.face([braid[j-1][k],braid[j-1][n],braid[j][n],braid[j][k]],k<4?0xffe7aa:0xaf723c);
    }
    m.pebble(0xff5a12,.94,1.45,.085,.29,.28,.25);
    m.pebble(0xffe89a,.95,1.47,.19,.15,.16,.10);
    for(const [dx,dy] of [[.22,.13],[-.06,.27],[.15,-.17]]){
      m.beam(0xffc738,[.94+dx*.55,1.45+dy*.55,.09],[.94+dx,1.45+dy,.09],.052);
    }
  }
}

const surface=(x,s,state,course)=>course.waterType==='FRESH'?waveHeight(x,-s,state.waveTime??0):0;
const clamp=T.MathUtils.clamp;
const mountedScale=.145;

export function pickupPose(dummy,o,state,t,course) {
  const phase=o.s*.43+t*2.2, bob=Math.sin(phase);
  const water=surface(o.x,o.s,state,course);
  const age=(state.raceTime??state.time)-(o.respawnTime??-10),grow=clamp(.16+age*2.8,.16,1);
  if(o.kind==='doubloon') {
    const u=clamp(((state.raceTime??state.time)-(o.spillTime??-10))/.38,0,1);
    const x=T.MathUtils.lerp(o.fromX??o.x,o.x,u),s=T.MathUtils.lerp(o.fromS??o.s,o.s,u);
    dummy.position.set(x,T.MathUtils.lerp((o.fromY??0)+.72,water+.55,u)+.76*4*u*(1-u)+.06*bob,-s);
    dummy.rotation.set(.13*bob,phase,0);
    dummy.scale.setScalar(1.3*grow);
    return;
  }
  const far=T.MathUtils.smoothstep(Math.hypot(o.s-state.s,o.x-state.x),8,74);
  const target=state.pickupTarget===o.id?state:state.rival?.pickupTarget===o.id?state.rival:null;
  const reach=target?clamp((5-Math.hypot(o.x-target.x,o.s-target.s))/3,0,1):0;
  dummy.position.y=water+.8+.08*bob;
  const range=target?Math.max(.01,Math.hypot(o.x-target.x,o.s-target.s)):1;
  // Lean in the world direction of the ski independently of the model's spin.
  const sightline=Math.atan2(state.x-o.x,o.s-state.s);
  const yaw=sightline+.34*Math.sin(phase*.49);
  dummy.rotation.set(target?reach*.24*(o.s-target.s)/range:0,yaw,
    target?reach*.24*(o.x-target.x)/range:.035*bob,'ZXY');
  dummy.scale.setScalar((1.14+.53*far)*(1+.13*reach)*grow);
}

export function createPickupVisuals(root,parts,owned,paint,course,newModel,geometry) {
  const dummy=new T.Object3D(),color=new T.Color();
  const cargoPaint=paint.clone();
  cargoPaint.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*.55;');
  };
  const heldMeshes=new WeakMap();
  const rack=newModel();
  for(const side of [-1,1]){
    // Bolt the outboard trays into the aft deck, clear of the steering hand.
    for(const z of [-.63,-.49])rack.beam(0x415057,[side*.31,.31,z],[side*.54,.46,z],.028);
    rack.box(0x6d7780,side*.51,.475,-.56,.20,.034,.23);
    rack.box(0x34383d,side*.51,.495,-.56,.17,.012,.20);
  }
  const rackGeometry=rack.geometry();owned.add(rackGeometry);
  function mount(ski,scale) {
    const cargo=new T.Group();
    cargo.name='Offside cargo rack';cargo.scale.setScalar(scale);ski.add(cargo);
    const held=new T.Mesh(geometry('cafecito'),cargoPaint);
    held.name='Mounted pickup';held.position.set(-.51,.50,-.56);held.scale.setScalar(mountedScale);
    const pile=new T.InstancedMesh(geometry('doubloon'),cargoPaint,10);
    pile.name='Ski doubloon pile';pile.frustumCulled=false;
    for(let i=0;i<10;i++) {
      dummy.position.set(.47+(i%2)*.07,.513+Math.floor(i/2)*.024,-.58+(i%2)*.048);
      dummy.rotation.set(Math.PI/2,i*.32,0);dummy.scale.setScalar(.13);
      dummy.updateMatrix();pile.setMatrixAt(i,dummy.matrix);
    }
    const bracket=new T.Mesh(rackGeometry,paint);bracket.name='Bolted deck trays';
    cargo.add(held,pile,bracket);
    return (rider,low)=>{
      heldMeshes.set(rider,held);
      held.position.y=.50;held.scale.setScalar(mountedScale);
      bracket.visible=!!(rider.held || rider.doubloons);
      held.visible=!!rider.held;
      if(rider.held){
        const face=rider.hasPickedUp && rider.rival ? reelFace(rider.held,rider.time-rider.heldAt,low) : rider.held;
        held.geometry=geometry(face);
      }
      pile.count=rider.doubloons??0;pile.visible=pile.count>0;
    };
  }
  const sprayRing=new T.TorusGeometry(1,.063,4,24);
  sprayRing.rotateX(-Math.PI/2);
  owned.add(sprayRing);
  const sprayPaint=new T.MeshBasicMaterial();
  const meshes=[];
  function batch(name,geo,material,n) {
    const mesh=new T.InstancedMesh(geo,material,n);
    mesh.name=name;mesh.frustumCulled=false;mesh.count=0;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    meshes.push(mesh);root.add(mesh);return mesh;
  }
  const waves=batch('Pickup spray rings',sprayRing,sprayPaint,32);
  const flecks=batch('Pickup square splash',parts.box,sprayPaint,512);
  // One triangular pane per instance. Its local axes span two adjacent
  // perimeter points, so the panes tile a square at the instant of impact.
  const splinter=new T.BufferGeometry(),vertices=[],rgba=[];
  const corner=[[0,0],[1,0],[0,1]],inset=[[.04,.04],[.86,.04],[.04,.86]];
  function facet(points,alpha){
    for(const [x,y] of points){
      vertices.push(x-1/3,y-1/3,0);
      rgba.push(1-.65*y,1-.36*y,1,alpha);
    }
  }
  facet(inset,.36);
  for(let j=0;j<3;j++){
    const k=(j+1)%3;
    facet([corner[j],corner[k],inset[k],corner[j],inset[k],inset[j]],j===1?1:.78);
  }
  splinter.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  splinter.setAttribute('color',new T.Float32BufferAttribute(rgba,4));
  owned.add(splinter);
  const cutPaint=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,side:T.DoubleSide});
  cutPaint.forceSinglePass=true;
  const shards=batch('Case shards',splinter,cutPaint,96);
  shards.renderOrder=2;
  const rim=[[-1,-1],[-.31,-1],[1,-1],[1,.43],[1,1],[.24,1],[-.56,1],[-1,1],[-1,.15],[-1,-.41]];
  const pane=new T.Matrix4();
  function fracture(b,level,age,low,scale){
    const u=age/.39;
    if(u>=1 || shards.count===shards.instanceMatrix.count)return;
    const sn=Math.sin(b.heading),cs=Math.cos(b.heading);
    for(let j=0;j<(low?rim.length:rim.length*2);j++){
      const rear=j>=rim.length;
      const [x,y]=rim[j%rim.length],[X,Y]=rim[(j+1)%rim.length];
      const side=(x+X)/3,up=(y+Y)/3;
      const across=side*(1.36+u*(3+j%5))+.29*u*Math.sin(17*j);
      const forward=(rear?.63:-.63)+age*(2+j%9);
      const rise=level+b.lift+2+up*(1.36+u*1.9)+age*(2+j%5)-18*age*age;
      if(rise<level)continue;
      dummy.position.set(b.x+sn*forward+cs*across,rise,-b.s-cs*forward+sn*across);
      dummy.rotation.set(u*up*6,-b.heading+u*side*8,u*Math.sin(j*13)*3,'YXZ');
      dummy.scale.setScalar(scale*1.24*(rear?.84:1)*(1-u*u));
      dummy.updateMatrix();
      pane.set(x,X,0,0, y,Y,0,0, 0,0,1,0, 0,0,0,1);
      shards.setMatrixAt(shards.count,dummy.matrix.multiply(pane));
      shards.setColorAt(shards.count++,color.setHex(j%3?0xeaffff:0x8ffaff));
      if(shards.count===shards.instanceMatrix.count)return;
    }
  }
  function instance(mesh,hex,intensity=1) {
    if(mesh.count===mesh.instanceMatrix.count)return;
    dummy.updateMatrix();mesh.setMatrixAt(mesh.count,dummy.matrix);
    mesh.setColorAt(mesh.count++,color.setHex(hex).multiplyScalar(intensity));
  }
  const bursts=[],tosses=[];
  function collect(e,state,at) {
    const o=state.objects.find(p=>p.id===e.objectId);
    if(!o) return;
    bursts.push({at,x:o.x,s:o.s,lift:o.hopHeight??0,heading:(e.actor==='rival'?state.rival:state).heading,item:e.sourceItem??e.item,
      receiver:e.kind==='pickup'?(e.actor==='rival'?state.rival:state):null,held:e.item});
    if(e.discarded) {
      const rider=e.actor==='rival'?state.rival:state;
      let toss=tosses.find(f=>!f.mesh.visible);
      if(!toss){
        toss={mesh:new T.Mesh(geometry(e.discarded),cargoPaint)};
        toss.mesh.name='Discarded pickup';root.add(toss.mesh);tosses.push(toss);
      }
      Object.assign(toss,{at,x:e.x,s:e.s,y:e.y,heading:rider.heading});
      toss.mesh.geometry=geometry(e.discarded);toss.mesh.visible=true;toss.mesh.scale.setScalar(mountedScale*1.68);
      bursts.push({at:at+.42,x:e.x+2.3*Math.cos(rider.heading),s:e.s-2.3*Math.sin(rider.heading),item:e.discarded});
    }
  }
  function clear() {
    bursts.length=0;for(const toss of tosses)toss.mesh.visible=false;
  }
  function update(state,t,low) {
    for(const mesh of meshes)mesh.count=0;
    for(const toss of tosses) {
      if(!toss.mesh.visible)continue;
      const u=clamp((t-toss.at)/.42,0,1);
      toss.mesh.visible=u<1;
      toss.mesh.position.set(toss.x+u*2.3*Math.cos(toss.heading),
        (1-u)*(toss.y+1)+4*u*(1-u)*1.5,-toss.s+u*2.3*Math.sin(toss.heading));
      toss.mesh.rotation.set(u*4,u*5,u*3);
    }
    for(let i=bursts.length-1;i>=0;i--) {
      const b=bursts[i],age=t-b.at;
      if(age>.58){bursts.splice(i,1);continue;}
      if(age<0)continue;
      if(b.receiver && b.receiver.held===b.held){
        const held=heldMeshes.get(b.receiver);
        if(held){
          const lift=Math.sin(Math.PI*Math.min(age/.46,1));
          held.position.y=.50+(low?.14:.34)*lift;
          held.scale.setScalar(mountedScale*(1+(low?.22:.6)*lift));
        }
      }
      const level=surface(b.x,b.s,state,course),radius=.56+age*4;
      dummy.position.set(b.x,level+.085,-b.s);dummy.rotation.set(0,0,0);
      dummy.scale.set(radius,1-age,radius);
      instance(waves,b.receiver?0xc6fafa:colors[b.item]);
      if(b.receiver){
        // Keep a distant opponent visible through the broken glass.
        const distant=b.receiver!==state && (b.x-state.x)**2+(b.s-state.s)**2>14*14;
        fracture(b,level,age,low || distant,distant?.5:1);
        continue;
      }
      for(let j=0;j<(low?10:24);j++) {
        const a=j*2.39996+b.s, speed=1.6+(j%7)*.53;
        const r=(.25+(j%4)*.09)+age*speed;
        const y=level+.83+age*(1.2+(j%6)*.48)-5.6*age*age;
        if(y<level)continue;
        const w=(.10+.025*(j%4))*(1-age);
        dummy.position.set(b.x+Math.sin(a)*r,y,-b.s+Math.cos(a)*r);
        dummy.rotation.set(a,age*4,a+age*3);dummy.scale.setScalar(w);
        instance(flecks,j%5?colors[b.item]:0xfff4cc);
      }
    }
    for(const mesh of meshes) {
      mesh.visible=mesh.count>0;
      if(mesh.visible) {
        uploadPrefix(mesh.instanceMatrix,mesh.count);
        uploadPrefix(mesh.instanceColor,mesh.count);
      }
    }
  }
  function preparePrograms(renderer,camera,actor) {
    // The actual effects draw with instanceColor; Three allocates it lazily.
    for(const mesh of [flecks,shards]){
      if(!mesh.instanceColor)mesh.setColorAt(0,color.setHex(0xffffff));
      renderer.compile(mesh,camera,root.parent);
    }
    for(const name of ['Bolted deck trays','Mounted pickup','Ski doubloon pile']){
      renderer.compile(actor.getObjectByName(name),camera,root.parent);
    }
  }
  return {mount,collect,clear,update,preparePrograms,dispose(){
    for(const mesh of meshes)mesh.dispose();
    root.traverse(o=>{if(o.name==='Ski doubloon pile')o.dispose();});
    cargoPaint.dispose();sprayPaint.dispose();cutPaint.dispose();
  }};
}
