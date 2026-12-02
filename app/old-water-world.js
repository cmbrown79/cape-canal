import * as T from '../vendor/three.module.js';
import {Model} from './world.js';
import {wetForkControls} from './atlas-navigation.js';

const tau=Math.PI*2;
function noise(a,b=0) {
  const v=Math.sin(a*127.1+b*311.7)*43758.5453;
  return v-Math.floor(v);
}

// The park documents >30 ft of relief. These two broad rises interpret its
// upland skyline. No individual archaeological feature is reconstructed.
export function moundHeight(center,x,s) {
  const dx=x-center[0],ds=s-center[1];
  if(Math.abs(dx)>360 || Math.abs(ds)>345)return 0;
  const hill=(a,b,w,d)=>Math.max(0,1-((dx-a)/w)**2-((ds-b)/d)**2)**1.65;
  return Math.max(9.5*hill(65,68,190,192),6.7*hill(-16,-138,160,124));
}

function limb(model,a,b,r0,r1,color,faces=5) {
  const dir=new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize();
  const u=new T.Vector3().crossVectors(dir,Math.abs(dir.y)<.88?new T.Vector3(0,1,0):new T.Vector3(1,0,0)).normalize();
  const v=new T.Vector3().crossVectors(dir,u);
  const pt=(p,r,k)=>p.map((val,i)=>val+r*(u.getComponent(i)*Math.cos(k*tau/faces)+v.getComponent(i)*Math.sin(k*tau/faces)));
  for(let k=0;k<faces;k++)model.face([pt(a,r0,k),pt(a,r0,k+1),pt(b,r1,k+1),pt(b,r1,k)],color);
}

function mangrove(variant,far=false) {
  const m=new Model(),wood=[0x635743,0x635543,0x705a44][variant];
  const leaves=[0x405b39,0x506537,0x425e41],tips=[0x6f8051,0x778449,0x6a804d];
  for(let j=0;j<(far?1:3);j++){
    const angle=j*tau/3+variant*.74,cs=Math.cos(angle),sn=Math.sin(angle);
    const trunk=[cs*.86,2.15,sn*.86],shoulder=[cs*1.4,3.75,sn*1.4],tip=[cs*2.45,4.55+j*.24,sn*2.45];
    limb(m,trunk,shoulder,.21,.17,wood);limb(m,shoulder,tip,.16,.075,wood);
    // Bent, branching prop roots leave the water and light visible between them.
    for(let k=0;k<(far?1:3);k++) {
      const t=angle+(k-1)*.88+.15*variant,dx=Math.cos(t),dz=Math.sin(t);
      const knee=[trunk[0]+dx*.78,1.55,trunk[2]+dz*.78];
      limb(m,trunk,knee,.14,.105,wood,4);
      limb(m,knee,[knee[0]+dx*.74,-.28,knee[2]+dz*.74],.105,.058,0x504637,4);
      if(k===1)limb(m,knee,[knee[0]+dx*.18-dz*.53,-.13,knee[2]+dz*.18+dx*.53],.09,.04,wood,4);
    }
  }
  for(let j=0;j<(far?4:7);j++){
    const a=j*2.39996+variant,dist=j?1.5+.62*noise(j,variant):0;
    const cx=Math.cos(a)*dist,cz=Math.sin(a)*dist,y=4.5+.78*noise(j+5,variant)+(j?0:.55);
    const radius=(far?1.17:1)*(1.5+.65*noise(j,variant+3)),segments=far?5:7,shade=leaves[(j+variant)%3];
    const ring=(k,r,dy)=>{const t=k*tau/segments+a;return [cx+Math.cos(t)*r*radius,y+dy,cz+Math.sin(t)*r*radius*.88];};
    for(let i=0;i<segments;i++){
      m.face([ring(i,.43,-.85),ring(i+1,.43,-.85),ring(i+1,1,-.16),ring(i,1,-.16)],0x293f32,shade);
      m.face([ring(i,1,-.16),ring(i+1,1,-.16),ring(i+1,.67,.61),ring(i,.67,.61)],shade,tips[(j+variant)%3]);
      m.face([ring(i,.67,.61),ring(i+1,.67,.61),[cx,y+.91,cz]],tips[(j+variant)%3]);
    }
  }
  return m.geometry();
}

function stake(forked=false) {
  const m=new Model();
  limb(m,[0,-.8,0],[.07,2.35,0],.16,.12,0x65533b);
  // Pale transverse shell bands make the paired timber marks readable in shade.
  for(let j=0;j<3;j++)limb(m,[.05,1.62+j*.19,0],[.05,1.72+j*.19,0],.16,.15,0xead9ac,7);
  if(forked) {
    // A split, pale head distinguishes an optional gate against the mangroves.
    for(const side of [-1,1]) {
      limb(m,[.07,2.0,0],[side*.64,2.89,0],.12,.10,0xddcfad,6);
      limb(m,[side*.64,2.89,0],[side*.72,3.07,0],.10,.06,0xa18a63,6);
    }
  }
  return m.geometry();
}

function gate(open) {
  const m=new Model();
  for(const side of [-1,1]){
    const inside=open?8.0:.28,outer=10.8;
    for(let i=0;i<9;i++) {
      const u=i/8,x=side*(inside+(outer-inside)*u),h=2.65+u*.55+.23*Math.cos(i*.91);
      limb(m,[x,-.5,0],[x+.07,h,0],.14,.095,0x665038);
    }
    for(const h of [.75,1.47,2.24])limb(m,[inside*side,h,0],[outer*side,h+.23,0],.11,.11,0x917550);
    for(const x of [10.8,13.2])limb(m,[side*x,-.6,0],[side*(x+.16),4.3,0],.28,.21,0x7c6344,6);
    limb(m,[side*10.45,3.45,0],[side*13.56,3.78,0],.20,.18,0xb39666,6);
    for(let j=0;j<4;j++){
      const y=1.9+j*.22;
      limb(m,[side*10.87,y,0],[side*10.88,y+.11,0],.26,.26,0xdcc69b,7);
    }
  }
  return m.geometry();
}
// A fictional arrival at Mound Key. Solís de Merás describes joined canoes,
// decking, hoops and matting. Dimensions and the resting place are interpreted.
function courtBoat(boat){
  const m=new Model();
  for(const cx of boat.centers){
    // Each hollowed log keeps its own bottom, pale cut rim and swept ends.
    const sections=boat.sections.map(([z,w,rim,keel])=>{
      const low=keel+.15,well=Math.max(keel+.20,rim-.45);
      return [[-w*.3,keel],[w*.3,keel],[w*.76,low],[w,rim],[w*.78,rim+.012],
        [w*.50,well],[-w*.50,well],[-w*.78,rim+.012],[-w,rim],[-w*.76,low]]
        .map(([x,y])=>[cx+x,y,z]);});
    const tints=[0x544136,0x674a37,0x89634a,0xc09a6c,0x76553b,
      0x65503e,0x785b41,0xc09a6c,0x8d694f,0x674a37];
    for(let j=1;j<sections.length;j++){
      const a=sections[j-1],b=sections[j];
      for(let k=0;k<a.length;k++){const n=(k+1)%a.length;m.face([a[k],a[n],b[n],b[k]],tints[k]);}
    }
    for(const end of [sections[0],sections.at(-1)]){
      const p=[cx,end[0][1]+.07,end[0][2]];
      for(let k=0;k<end.length;k++)m.face([p,end[k],end[(k+1)%end.length]],0x957253);
    }
  }
  // Beams bear on both gunwales. The ends beyond the deck stay visibly hollow.
  for(const z of boat.beams){
    limb(m,[-boat.beamHalfSpan,.46,z],[boat.beamHalfSpan,.46,z],.105,.099,0x8b6b4d,6);
    for(const side of [-1,1])for(const x of [.62,1.54]){
      const xx=x*side;
      limb(m,[xx-.045,.355,z-.075],[xx+.045,.545,z+.065],.038,.038,0x5b4b35,4);
    }
  }
  const first=-.5*(boat.boardCount-1)*boat.boardPitch;
  for(let i=0;i<boat.boardCount;i++)m.box(first+i*boat.boardPitch,.591,0,boat.boardWidth,.09,boat.boardLength,i%3===0?0xb39772:0xa48a65);
  const hoops=[-1.79,-.61,.61,1.79],steps=10;
  const arch=(k,z,cover=0)=>{
    const a=k*Math.PI/steps;return [(1.36+cover)*Math.cos(a),.637+(1.56+cover)*Math.sin(a),z];
  };
  for(const z of hoops)for(let i=0;i<steps;i++)limb(m,arch(i,z),arch(i+1,z),.045,.045,0x96764f,5);
  // Thin mat panels span the hoop crowns. Both ends and the lower sides stay open.
  for(let k=2;k<8;k++)for(let j=0;j<9;j++){
    const z=-1.86+j*.413,far=z+.414;
    m.face([arch(k,z,.06),arch(k+1,z,.06),arch(k+1,far,.06),arch(k,far,.06)],
      [0xcfb078,0xd4b983,0xc4a571][(j+Math.floor(k/2))%3]);
  }
  for(const k of [2,8])limb(m,arch(k,-1.89,.06),arch(k,1.89,.06),.036,.036,0x846643,5);
  return m.geometry();
}


function courtEdge() {
  // Fictional shell bank with an openwork timber face along the two basins.
  const m=new Model();
  for(let j=0;j<5;j++){
    const x=-3.5+j*1.7;
    limb(m,[x,-.38,0],[x+.08,1.25+.2*noise(j),0],.12,.085,0x66513b);
    m.face([[x-.9,-.1,.75],[x+.9,-.1,.75],[x+.9,.62,-.22],[x-.9,.62,-.22]],0xa79778,0xd8c7a6);
    m.face([[x-.9,.62,-.22],[x+.9,.62,-.22],[x+.9,.18,-1.4],[x-.9,.18,-1.4]],0xc7b795,0x8d7857);
    for(let i=0;i<6;i++){
      const px=x+(noise(j,i)-.5)*1.45,y=.13+.35*noise(i,j+7),z=.75-y*1.3;
      m.face([[px-.13,y,z],[px+.16,y-.045,z+.06],[px+.11,y+.07,z-.04]],0xeaddc2);
    }
  }
  for(const h of [.32,.7,.99])limb(m,[-4,h,0],[3.85,h+.12,0],.055,.045,0xa28c67,4);
  return m.geometry();
}
function beacon(firelit){
  const m=new Model();
  limb(m,[0,-.6,0],[0,2.35,0],.20,.16,0x7c684f);
  for(let k=0;k<5;k++){
    const a=k*tau/5;
    limb(m,[0,2,0],[.34*Math.cos(a),2.65,.34*Math.sin(a)],.095,.065,0xb18b58,4);
  }
  const geometry=m.geometry();
  return firelit?fireBasket(geometry):geometry;
}
function flame(){
  const m=new Model();
  for(let k=0;k<7;k++){
    const a=k*tau/7,b=(k+1)*tau/7;
    const p=t=>[.23*Math.cos(t),2.48,.23*Math.sin(t)];
    m.face([p(a),p(b),[.10,3.19,-.06]],0xf99238,0xd35224);
    m.face([[.29*Math.cos(a),2.48,.29*Math.sin(a)],[.29*Math.cos(b),2.48,.29*Math.sin(b)],[-.08,2.87,.11]],0xffdd85,0xffbd4e);
  }
  return m.geometry();
}

// A purpose-built residency client for the atlas tile scheduler. The charted
// shoreline controls both rows of roots. Gates and fire are race fiction.
export function oldWaterFurniture(course,shore,tileSize,firelit=false) {
  const {atlas,oldWater,circuit}=course,sites=new Map(),prototypes=new Map();
  const lit=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const fire=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  const key=(x,s)=>Math.floor(x/tileSize)+','+Math.floor(s/tileSize);
  function add(x,s,site){const id=key(x,s);if(!sites.has(id))sites.set(id,[]);sites.get(id).push({x,s,...site});}
  for(const polygon of atlas.water)for(const ring of polygon.rings){
    let remaining=3,count=0;
    for(let j=0;j<ring.length;j++){
      const a=ring[j],b=ring[(j+1)%ring.length],dx=b[0]-a[0],ds=b[1]-a[1],length=Math.hypot(dx,ds);
      if(!length)continue;
      while(remaining<length) {
        const u=remaining/length,x=a[0]+u*dx,s=a[1]+u*ds;
        add(x,s,{type:'shore',nx:ds/length,ns:-dx/length,seed:noise(x,s)});
        remaining+=5.8+3.1*noise(++count,a[0]);
      }
      remaining-=length;
    }
  }
  const placeGate=(g,type,advance=0)=>{
    const x=g.x+advance*g.nx,s=g.s+advance*g.ns,h=Math.atan2(g.nx,g.ns);
    if(type==='closed'||type==='open')add(x,s,{type,h});
    if(type==='closed' && oldWater.arrivalBeacons){
      for(const [bx,bs] of oldWater.arrivalBeacons)add(bx,bs,{type:'beacon',h});
      return;
    }
    for(const side of [-1,1]){
      const post=type==='stake'||type==='forkStake';
      const distance=post?g.width*.5+(type==='forkStake'?.16:0):type==='beacon'?8.2:12;
      add(x+side*distance*g.ns,s-side*distance*g.nx,{type:post?type:'beacon',h});
    }
  };
  for(const g of circuit.gates.slice(0,-1))placeGate(g,'stake');
  for(const g of wetForkControls(course))placeGate(g,'forkStake');
  const last=circuit.gates.at(-1);
  placeGate(last,oldWater.entry==='inside'?'open':'closed',oldWater.entry==='inside'?0:15);
  const berth=oldWater.courtBoat;
  if(berth)add(berth.x,berth.s,{type:'courtBoat',h:berth.heading});
  if(oldWater.entry==='inside') {
    const at=circuit.gates.filter(g=>g.routeM>=oldWater.geographicEndM);
    if(at.length)placeGate(at[0],'open');
    at.slice(1,-1).forEach(g=>placeGate(g,'beacon'));
  }
  const bankFires=[];
  if(firelit)for(const list of sites.values())for(const spot of list){
    if(spot.type!=='beacon'||Math.hypot(spot.x-last.x,spot.s-last.s)<13)continue;
    if(shore.nearestWetBank(spot.x,spot.s,8))bankFires.push(spot);
  }
  function geometry(type) {
    if(!prototypes.has(type)){
      const model=type.startsWith('tree')?mangrove(Number(type.at(-1)),type.startsWith('treeFar')):type==='forkStake'?stake(true):type==='stake'?stake():type==='flame'?flame():type==='beacon'?beacon(firelit):type==='courtBoat'?courtBoat(berth):type==='courtEdge'?courtEdge():gate(type==='open');
      prototypes.set(type,model);
    }
    return prototypes.get(type);
  }
  function prepare(ix,iz,group,include) {
    const meshes=[],crowns=[],batches=new Map(),pose=new T.Object3D();
    let far;
    function put(type,x,y,s,h,size){
      if(!batches.has(type))batches.set(type,[]);
      pose.position.set(x,y,-s);pose.rotation.y=-h;pose.scale.setScalar(size);pose.updateMatrix();
      batches.get(type).push(pose.matrix.clone());
    }
    function* build(){
      let count=0;
      for(const spot of sites.get(ix+','+iz)??[]){
        if((++count%16)===0)yield;
        const {type,x,s,h,seed}=spot;
        if(type!=='shore'){
          put(type,x,0,s,h,1);
          if(type==='beacon')put('flame',x,0,s,h,1);
          continue;
        }
        const {nx,ns}=spot;
        let sign=1;
        if(shore.wetAt(x+nx*.9,s+ns*.9))sign=-1;
        if(!shore.wetAt(x-sign*nx*.9,s-sign*ns*.9))continue;
        const court=(oldWater.courts??[]).some(({center,radii,angleDeg})=>{
          const dx=x-center[0],ds=s-center[1],a=angleDeg*Math.PI/180;
          const lx=dx*Math.cos(a)+ds*Math.sin(a),ls=-dx*Math.sin(a)+ds*Math.cos(a);
          const r=(lx/radii[0])**2+(ls/radii[1])**2;
          return r>.82 && r<1.20;
        });
        if(court){
          const px=x+nx*sign*.8,ps=s+ns*sign*.8;
          put('courtEdge',px,shore.dryHeight(px,ps),ps,Math.atan2(-nx*sign,-ns*sign)+Math.PI,.98);
        }
        for(let row=court?2:0;row<3;row++){
          const inset=2.1+row*(4.4+seed*2),px=x+nx*sign*inset,ps=s+ns*sign*inset;
          if(shore.wetAt(px,ps))continue;
          const variant=Math.min(2,Math.floor(noise(x+row,s)*3));
          put('tree'+variant,px,shore.dryHeight(px,ps),ps,tau*noise(s,x+row),
            (.89+.41*row)*(.75+.47*noise(s-row,x)));
        }
      }
      // Interior crowns maintain the island silhouette behind the tidal roots.
      for(let x=ix*tileSize+9;x<(ix+1)*tileSize;x+=15){
        yield;
        for(let s=iz*tileSize+8;s<(iz+1)*tileSize;s+=15){
          const px=x+8*noise(x,s),ps=s+8*noise(s,x);
          if(shore.wetAt(px,ps))continue;
          const ground=shore.dryHeight(px,ps,.70);
          if(ground===null)continue;
          put('tree'+Math.floor(noise(x+11,s)*3),px,ground,ps,tau*noise(x+1,s),1.35+.78*noise(x,s+1));
        }
      }
      for(const [type,matrices] of batches){
        yield;
        const mesh=new T.InstancedMesh(geometry(type),type==='flame'?fire:lit,matrices.length);
        mesh.name='Old water '+(type.startsWith('tree')?'prop-root mangroves '+type.at(-1):type);
        matrices.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));mesh.computeBoundingSphere();
        group.add(mesh);include(mesh);meshes.push(mesh);
        if(type.startsWith('tree'))crowns.push([mesh,type]);
      }
    }
    const steps=build();
    function update(t,x,s){
      const dx=Math.max(0,Math.abs(x-(ix+.5)*tileSize)-tileSize/2);
      const ds=Math.max(0,Math.abs(s-(iz+.5)*tileSize)-tileSize/2);
      const distant=dx*dx+ds*ds>(far?140:175)**2;
      for(const [mesh,type] of crowns)mesh.geometry=geometry(distant?'treeFar'+type.at(-1):type);
      far=distant;
    }
    return {steps,update,dispose(){steps.return();meshes.forEach(m=>m.dispose());}};
  }
  return {prepare,bankFires,dispose(){prototypes.forEach(g=>g.dispose());lit.dispose();fire.dispose();}};
}

// Bake the fire's diffuse response into existing linear-light material colours.
const radius=8, outer=10;
const clamp=v=>Math.min(1,Math.max(0,v));
function smooth(a,b,x){const t=clamp((x-a)/(b-a));return t*t*(3-2*t);}
function warm(colors,i,light){
  colors.setXYZ(i,colors.getX(i)*(1+4.8*light),colors.getY(i)*(1+1.24*light),colors.getZ(i)*(1+.09*light));
}
export function fireBasket(geometry){
 const p=geometry.attributes.position,n=geometry.attributes.normal,c=geometry.attributes.color;
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i),dx=.025-x,dy=2.76-y,dz=-.035-z;
  const distance=Math.hypot(dx,dy,dz);
  // A broad flame base over a narrow post also lights the rim-facing facets.
  const facing=clamp((dx*n.getX(i)+dy*n.getY(i)+dz*n.getZ(i)+.17)/distance);
  const exposure=(.16+.84*facing)*(1-smooth(.50,2.02,distance))/(.7+distance*distance);
  warm(c,i,Math.min(1.35,exposure));
 }
 return geometry;
}
export function bankFire(geometry,sites,tx,tz,size){
 const p=geometry.attributes.position,n=geometry.attributes.normal,c=geometry.attributes.color;
 const index=geometry.index;
 const lights=sites.filter(({x,s})=>x>tx*size-radius&&x<(tx+1)*size+radius&&s>tz*size-radius&&s<(tz+1)*size+radius);
 for(const f of lights){
  const x=f.x,z=-f.s,y=2.72;
  const distance=i=>Math.hypot(x-p.getX(i),y-p.getY(i),z-p.getZ(i));
  const r=new Float32Array(p.count),blocked=new Set();
  const key=i=>p.getX(i)+','+p.getZ(i);
  for(let i=0;i<p.count;i++)r[i]=distance(i);
  // A coarse triangle can carry an interpolated tint far inland. Its vertices
  // and their coincident copies must stay cold if it leaves the local envelope.
  for(let k=0;k<index.count;k+=3){
   const a=index.getX(k),b=index.getX(k+1),d=index.getX(k+2);
   if(Math.min(r[a],r[b],r[d])>=radius||Math.max(r[a],r[b],r[d])<=outer)continue;
   for(const i of [a,b,d])if(r[i]<radius)blocked.add(key(i));
  }
  for(let i=0;i<p.count;i++){
   const dist=r[i];if(dist>=radius||blocked.has(key(i)))continue;
   const dx=x-p.getX(i),dy=y-p.getY(i),dz=z-p.getZ(i);
   const incidence=Math.max(0,(n.getX(i)*dx+n.getY(i)*dy+n.getZ(i)*dz)/dist);
   const irradiance=14*incidence*(1-smooth(4.4,radius,dist))/(1+dist*dist);
   warm(c,i,Math.min(1.0,irradiance));
  }
 }
}
