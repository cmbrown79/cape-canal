import { installSponsorBoards, disposeSponsorBoards } from './sponsor-boards.js';
import * as T from '../vendor/three.module.js';
import {lightStates,morningSun,weatherField,skyPanorama,skyVertex,skyFragment,waterVertex,waterFragment} from './world.js';
import {createFreshReflection} from './fresh-reflection.js';
import {createWakeSurface} from './wake-surface.js';
import {prepareAtlasWater} from './atlas-water-edges.js';
import {registerAtlasGround} from './atlas-ground.js';
import {createAtlasFurniture,isWeirNineTimingGate} from './atlas-furniture.js';
import {gatorLawnPlate,stitchGatorLawn} from './gator-lawn.js';
import {oldWaterFurniture,moundHeight,bankFire} from './old-water-world.js';

const weirTimingDye=`
  vec2 relative=vec2(vWorld.x,-vWorld.z)-weirFrame.xy;
  float inward=weirEdge-dot(relative,vec2(weirFrame.w,-weirFrame.z));
  float station=abs(dot(relative,weirFrame.zw));
  if(inward>=0.0 && inward<=7.35 && station<=2.55){
    float cap=min(min(inward,1.30-inward),2.55-station);
    float mainBar=min(min(inward-1.30,3.98-inward),1.04-station);
    float nearDash=min(min(inward-4.48,5.92-inward),.92-station);
    float farDash=min(min(inward-6.40,7.35-inward),.76-station);
    float coverage=smoothstep(0.0,.055,max(max(cap,mainBar),max(nearDash,farDash)));
    float cream=1.0-smoothstep(.53,.58,inward);
    cream=max(cream,step(4.48,inward)*(1.0-step(5.92,inward)));
    vec3 pigment=mix(vec3(.045,.59,.28),vec3(.98,.93,.72),cream);
    float grain=texture2D(field,relative*.46+vec2(time*.023,-time*.014)).g;
    float shade=mix(1.0,.60,night)*(.88+.12*grain);
    col=mix(col,pigment*shade,coverage*(.86+.11*grain));
  }
`;

const tileSize=192, stripSize=32, landY=.74;
const floor=Math.floor;
const soil=new T.Color(0x84775b),sedge=new T.Color(0x748052);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

function clipEdge(edge,x0,s0,x1,s1) {
  let a=0,b=1;
  for(const [v,d,lo,hi] of [[edge.x,edge.dx,x0,x1],[edge.s,edge.ds,s0,s1]]) {
    if(!d) {if(v<lo || v>hi)return null;continue;}
    const p=(lo-v)/d,q=(hi-v)/d;
    a=Math.max(a,Math.min(p,q));b=Math.min(b,Math.max(p,q));
  }
  return b>a?[a,b]:null;
}

// Per-polygon odd/even fill preserves islands on either winding. Where source
// footprints overlap, the last source wins, as in the motor's water index.
// Connector air corridors override the hydrography in the same metric frame.
function shoreline(atlas,mound,lawnPlate) {
  const polygons=atlas.water.slice();
  for(const st of atlas.structures)if(st.kind==='berth' && st.outline?.length)
    polygons.push({type:'BERTH',rings:[st.outline]});
  for(const area of atlas.obstructions??[])polygons.push({type:'DRY',rings:area.rings});
  for(const c of atlas.connectors) {
    const [x,s]=c.from,dx=c.to[0]-x,ds=c.to[1]-s,scale=.5*c.width/Math.hypot(dx,ds);
    const right=ds*scale,south=-dx*scale;
    polygons.push({type:'DRY',rings:[[[x+right,s+south],[x+dx+right,s+ds+south],
      [x+dx-right,s+ds-south],[x-right,s-south]]]});
  }
  const rows=new Map();
  polygons.forEach(({rings},id)=>{
    for(const ring of rings)for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
      const [x,s]=ring[j],[ex,es]=ring[i],dx=ex-x,ds=es-s;
      if(!dx && !ds)continue;
      const e={id,x,s,dx,ds,loX:Math.min(x,ex),hiX:Math.max(x,ex),loS:Math.min(s,es),hiS:Math.max(s,es)};
      for(let k=floor(e.loS/stripSize);k<=floor(e.hiS/stripSize);k++) {
        let row=rows.get(k);if(!row)rows.set(k,row=[]);row.push(e);
      }
    }
  });
  const rowAt=s=>rows.get(floor(s/stripSize))??[];
  const xAt=(e,s)=>e.x+e.dx*(s-e.s)/e.ds;
  function toggle(ids,id) {if(ids.has(id))ids.delete(id);else ids.add(id);}
  function type(ids) {
    let last=-1;for(const id of ids)last=Math.max(last,id);
    return last<0?'DRY':polygons[last].type;
  }
  function kindAt(x,s) {
    const ids=new Set();
    for(const e of rowAt(s)) if(e.loS<=s && s<e.hiS && e.hiX>x && xAt(e,s)>x)toggle(ids,e.id);
    return type(ids);
  }
  const wetAt=(x,s)=>{const kind=kindAt(x,s);return kind==='FRESH'||kind==='SALT';};
  const moundBankWidth=24;
  function groundHeight(distance,relief,minimumBank=0) {
    const bank=.09+(landY-.09)*T.MathUtils.smoothstep(distance,0,2.8);
    if(bank<minimumBank)return null;
    return relief ? bank+relief*T.MathUtils.smoothstep(distance,0,moundBankWidth) : bank;
  }
  function nearby(x0,s0,x1,s1) {
    const out=new Set();
    for(let k=floor(s0/stripSize);k<=floor(s1/stripSize);k++)
      for(const e of rows.get(k)??[])if(e.loX<=x1 && e.hiX>=x0 && e.hiS>=s0 && e.loS<=s1)out.add(e);
    return [...out];
  }
  // Distance from an already dry planting site to the closest actual wet edge.
  // Coincident or buried survey boundaries do not constrain a plant.
  function nearestWetBank(x,s,radius) {
    let best=null,limit=radius;
    for(const e of nearby(x-radius,s-radius,x+radius,s+radius)) {
      const length=Math.hypot(e.dx,e.ds);
      const t=clamp(((x-e.x)*e.dx+(s-e.s)*e.ds)/(length*length),0,1);
      const dx=x-e.x-t*e.dx,ds=s-e.s-t*e.ds,distance=Math.hypot(dx,ds);
      if(distance>=limit)continue;
      const nx=e.ds/length,ns=-e.dx/length;
      // Test inside the segment at a shared vertex to identify its wet side.
      const inset=Math.min(.5,.02/length),u=clamp(t,inset,1-inset);
      const px=e.x+u*e.dx,ps=e.s+u*e.ds;
      const wet=wetAt(px+.02*nx,ps+.02*ns);
      if(wet===wetAt(px-.02*nx,ps-.02*ns))continue;
      const side=wet?-1:1;
      best={distance,nx:distance>1e-5?dx/distance:side*nx,ns:distance>1e-5?ds/distance:side*ns};
      limit=distance;
    }
    return best;
  }
  function bankRay(x,s,dx,ds,limit) {
    let best=limit,hit=null;
    for(const e of nearby(Math.min(x,x+dx*limit),Math.min(s,s+ds*limit),Math.max(x,x+dx*limit),Math.max(s,s+ds*limit))) {
      const det=dx*e.ds-ds*e.dx;if(Math.abs(det)<1e-9)continue;
      const ex=e.x-x,es=e.s-s,t=(ex*e.ds-es*e.dx)/det,u=(ex*ds-es*dx)/det;
      if(u<0 || u>1 || t<=0 || t>=best)continue;
      const px=x+dx*t,ps=s+ds*t;
      if(kindAt(px+dx*.3,ps+ds*.3)==='DRY' && kindAt(px-dx*.3,ps-ds*.3)!=='DRY') {
        best=t;hit={x:px,s:ps,distance:t};
      }
    }
    return hit;
  }
  // Cut the strip at every change in edge order, including intersections
  // between overlapping source layers. Each remaining interval is a trapezoid.
  function* surface(ix,iz,step) {
    const x0=ix*tileSize,s0=iz*tileSize,x1=x0+tileSize,s1=s0+tileSize;
    const upland=mound && Math.abs(x0+tileSize/2-mound[0])<430 && Math.abs(s0+tileSize/2-mound[1])<430;
    const cuts=new Set([s0,s1]),edges=[],walls=[];
    const bankEdges=nearby(x0-8,s0-8,x1+8,s1+8);
    const buckets={FRESH:buffer(),SALT:buffer(),DRY:buffer(),BERTH:buffer()};
    for(let s=s0+step;s<s1;s+=step)cuts.add(s);
    let scanned=0;
    for(const e of bankEdges) {
      if((++scanned & 15)===0)yield;
      const range=clipEdge(e,x0,s0,x1,s1);if(!range)continue;
      edges.push(e);
      const [a,b]=range.map(t=>[e.x+t*e.dx,e.s+t*e.ds]);
      cuts.add(clamp(a[1],s0,s1));cuts.add(clamp(b[1],s0,s1));
      if(Math.abs(e.ds)<.2*Math.abs(e.dx))for(const offset of [-3,3])
        cuts.add(clamp((a[1]+b[1])*.5+offset,s0,s1));
      const len=Math.hypot(e.dx,e.ds),nx=e.ds/len,ns=-e.dx/len;
      const px=(a[0]+b[0])/2,ps=(a[1]+b[1])/2;
      if((kindAt(px+nx*.08,ps+ns*.08)==='DRY')!==(kindAt(px-nx*.08,ps-ns*.08)==='DRY')) {
        walls.push(a[0],-.42,-a[1],b[0],-.42,-b[1],a[0],.095,-a[1],
          b[0],-.42,-b[1],b[0],.095,-b[1],a[0],.095,-a[1]);
      }
    }
    // Most offshore and inland tiles have no boundary. Emit a shared grid
    // directly, without re-sweeping distant county edges for every row.
    if(!edges.length && !bankEdges.length){
      const kind=kindAt(x0+tileSize/2,s0+tileSize/2),buf=buckets[kind];
      const n=kind==='DRY'?(upland?8:1):Math.ceil(tileSize/step);
      if(kind==='SALT' || kind==='FRESH')buf.gridSegments=n;
      for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
        const x=x0+i*tileSize/n,s=s0+j*tileSize/n;
        buf.pos.push(x,kind==='DRY'?(upland?dryHeight(x,s):landY):0,-s);
        if(kind==='DRY')buf.shades.push(sedge.r,sedge.g,sedge.b);
        if(kind==='FRESH')buf.margin.push(8);
        if(i && j){
          const v=j*(n+1)+i;buf.idx.push(v-n-2,v-n-1,v-1,v-n-1,v,v-1);
        }
      }
      return {buckets,walls};
    }
    for(let i=0;i<edges.length;i++) {
      if((i & 15)===15)yield;
      for(let j=i+1;j<edges.length;j++) {
        const a=edges[i],b=edges[j];
        if(a.id===b.id || a.hiX<b.loX || b.hiX<a.loX || a.hiS<=b.loS || b.hiS<=a.loS)continue;
        const det=a.dx*b.ds-a.ds*b.dx;if(!det)continue;
        const x=b.x-a.x,s=b.s-a.s,t=(x*b.ds-s*b.dx)/det,u=(x*a.ds-s*a.dx)/det;
        if(t<=0 || t>=1 || u<=0 || u>=1)continue;
        const xx=a.x+t*a.dx,ss=a.s+t*a.ds;
        if(xx>x0 && xx<x1 && ss>s0 && ss<s1)cuts.add(ss);
      }
    }
    const levels=[...cuts].sort((a,b)=>a-b);
    for(let i=1;i<levels.length;i++) {
      if((i & 7)===0)yield;
      const lo=levels[i-1],hi=levels[i];if(hi-lo<1e-7)continue;
      const mid=(hi+lo)/2,inside=new Set(),crossings=[];
      for(const e of rowAt(mid)) {
        if(e.loS>mid || mid>=e.hiS || e.loX>x1)continue;
        const x=xAt(e,mid);
        if(x<=x0)toggle(inside,e.id);
        else if(x<x1)crossings.push({x,e});
      }
      crossings.sort((a,b)=>a.x-b.x);
      let left=null,kind=type(inside);
      function span(right) {
        const edgeX=(e,s,fallback)=>e?clamp(xAt(e,s),x0,x1):fallback;
        const a=edgeX(left,lo,x0),b=edgeX(right,lo,x1),c=edgeX(left,hi,x0),d=edgeX(right,hi,x1);
        if(b-a+d-c<1e-6)return;
        const buf=buckets[kind],y=kind==='DRY'?landY:0;
        const spanWidth=Math.max(b-a,d-c);
        const n=kind==='DRY'?(bankEdges.length?Math.max(1,Math.ceil(spanWidth/28)):1):Math.max(1,Math.ceil(spanWidth/step));
        const start=buf.pos.length/3;
        const regular=Array.from({length:n+1},(_,k)=>k/n);
        if(kind==='DRY' && spanWidth>6) {
          if(left)regular.push(2.8/spanWidth);
          if(right)regular.push(1-2.8/spanWidth);
          regular.sort((a,b)=>a-b);
        }
        for(let k=0;k<regular.length;k++){
          const u=regular[k],xx=a+(b-a)*u,xx2=c+(d-c)*u;
          buf.pos.push(xx,y,-lo,xx2,y,-hi);
          if(k){const v=start+2*k;buf.idx.push(v-2,v,v-1,v,v+1,v-1);}
        }
      }
      for(const {e} of crossings) {
        toggle(inside,e.id);const next=type(inside);
        if(next!==kind){span(e);kind=next;left=e;}
      }
      span(null);
    }
    // Capillary wind shadow follows the true nearest edge in two dimensions.
    // The shader saturates at 7.5 m, so distant edges never enter this search.
    const gridWidth=tileSize/16,cells=Array.from({length:gridWidth*gridWidth},()=>[]);
    const cell=v=>clamp(floor(v/16),0,gridWidth-1);
    // The dry slope reaches inland. The water shader still samples only its
    // original eight-metre band, including on tiles shared with the court.
    const radius=upland?moundBankWidth:8;
    const terrainEdges=upland?nearby(x0-radius,s0-radius,x1+radius,s1+radius):bankEdges;
    for(const e of terrainEdges){
      for(let j=cell(e.loS-s0-radius);j<=cell(e.hiS-s0+radius);j++)for(let i=cell(e.loX-x0-radius);i<=cell(e.hiX-x0+radius);i++)
        cells[j*gridWidth+i].push(e);
    }
    for(const kind of ['DRY','FRESH']){
      const {pos,margin}=buckets[kind];
      for(let i=0;i<pos.length;i+=3){
        if(i && i%768===0)yield;
        const x=pos[i],s=-pos[i+2];
        const relief=kind==='DRY' && upland ? moundHeight(mound,x,s) : 0;
        const reach=relief?moundBankWidth:8;
        let min=reach*reach;
        for(const e of cells[cell(s-s0)*gridWidth+cell(x-x0)]){
          if(x<e.loX-reach||x>e.hiX+reach||s<e.loS-reach||s>e.hiS+reach)continue;
          const t=clamp(((x-e.x)*e.dx+(s-e.s)*e.ds)/(e.dx*e.dx+e.ds*e.ds),0,1);
          min=Math.min(min,(x-e.x-t*e.dx)**2+(s-e.s-t*e.ds)**2);
        }
        const distance=Math.sqrt(min);
        if(kind==='FRESH')margin.push(distance);
        else {
          const high=T.MathUtils.smoothstep(distance,0,2.8);
          pos[i+1]=groundHeight(distance,relief);
          const sun=.92+.065*Math.sin(x*.046+s*.051)+.035*Math.cos(s*.126-x*.068);
          buckets.DRY.shades.push((soil.r+(sedge.r-soil.r)*high)*sun,
            (soil.g+(sedge.g-soil.g)*high)*sun,(soil.b+(sedge.b-soil.b)*high)*sun);
        }
      }
    }
    if(lawnPlate)stitchGatorLawn(buckets.DRY,lawnPlate,x0,s0,tileSize);
    return {buckets,walls};
  }
  function dryHeight(x,s,minimumBank=0) {
    const relief=mound?moundHeight(mound,x,s):0,radius=relief?moundBankWidth:2.8;
    let distance=radius;
    for(const e of nearby(x-radius,s-radius,x+radius,s+radius)){
      const t=clamp(((x-e.x)*e.dx+(s-e.s)*e.ds)/(e.dx*e.dx+e.ds*e.ds),0,1);
      distance=Math.min(distance,Math.hypot(x-e.x-t*e.dx,s-e.s-t*e.ds));
    }
    return groundHeight(distance,relief,minimumBank);
  }
  function wetPatch(points) {
    const xs=points.map(p=>p[0]),ss=points.map(p=>p[1]);
    if(!wetAt(xs[0],ss[0]))return false;
    const x0=Math.min(...xs),x1=Math.max(...xs),s0=Math.min(...ss),s1=Math.max(...ss);
    const sides=points.map(([x,s],i)=>{
      const q=points[(i+1)%points.length];return {x,s,dx:q[0]-x,ds:q[1]-s};
    });
    const winding=Math.sign(sides.reduce((v,e)=>v+e.x*e.ds-e.s*e.dx,0));
    // Clip every nearby surveyed edge against the actual convex foam cell.
    // Its enclosing box alone can reach across a diagonal dry crest.
    return !nearby(x0,s0,x1,s1).some(e=>{
      let lo=0,hi=1;
      for(const q of sides){
        const v=winding*(q.dx*(e.s-q.s)-q.ds*(e.x-q.x));
        const slope=winding*(q.dx*e.ds-q.ds*e.dx);
        if(!slope){if(v<0)return false;continue;}
        const t=-v/slope;
        if(slope>0)lo=Math.max(lo,t);else hi=Math.min(hi,t);
        if(lo>hi)return false;
      }
      return true;
    });
  }
  return {surface,wetAt,wetPatch,bankRay,dryHeight,nearestWetBank};
}
function buffer(){return {pos:[],idx:[],margin:[],shades:[]};}

export function createAtlasWorld(scene,course,{state='day',racing=false,billboard}={}) {
  const atlas=course.atlas,shore=shoreline(atlas,course.oldWater?.moundCenter,gatorLawnPlate(course)),root=new T.Group();
  root.name=course.name+' atlas';scene.add(root);
  const sponsorBoards=course.oldWater?null:installSponsorBoards(root,course,billboard);
  const night=state==='night',dusk=state==='sunset',dawn=state==='dawn';
  const light=lightStates[state]??lightStates.day;
  const startFresh=atlas.water.some(p=>p.type==='FRESH');
  const clear=startFresh && !night && !dusk && !dawn;
  const oldFog=scene.fog,oldBackground=scene.background;
  const fog=new T.FogExp2(clear?0x768680:light.fog,clear?.00096:night?.0052:.00365);
  const background=new T.Color(light.horizon);
  scene.fog=fog;scene.background=background;
  const sunDir=dawn?morningSun(course):new T.Vector3(...light.direction).normalize();
  const sun=new T.DirectionalLight(light.sun,light.key),hemi=new T.HemisphereLight(light.sky,light.ground,light.fill);
  sun.position.copy(sunDir).multiplyScalar(80);root.add(sun,hemi);
  const field=weatherField(),clouds=skyPanorama('../data/gulf-clouds.png'),upper=skyPanorama('../data/gulf-upper.png');
  const ripples=startFresh?new T.TextureLoader().load(new URL('../data/ripple-slopes.png?v=3',import.meta.url).href):null;
  if(ripples){ripples.wrapS=ripples.wrapT=T.RepeatWrapping;ripples.anisotropy=8;}
  const wake=racing?createWakeSurface():null;
  if(wake)scene.userData.raceWakeSurface=wake;
  const u=value=>({value}),color=hex=>u(new T.Color(hex));
  const common={field:u(field),time:u(0),weather:u(0),night:u(+night),sunDir:u(sunDir),
    sunColor:color(light.sun),horizon:color(light.horizon),fresh:u(+startFresh)};
  const mirrorUniforms={mirrorMatrix:u(new T.Matrix4()),mirrorInvW:u(new T.Vector4()),
    mirrorReady:u(0),depthReady:u(0),mirrorMap:u(null),mirrorDepth:u(null)};
  const mirror=createFreshReflection(scene,mirrorUniforms);
  if(racing)scene.userData.reflectRaceObject=mirror.include;
  if(course.oldWater) {
    const gate=course.circuit.gates.at(-1),advance=course.oldWater.entry==='inside'?0:15;
    const beacons=course.oldWater.arrivalBeacons??[-1,1].map(side=>[
      gate.x+advance*gate.nx+side*12*gate.ns,gate.s+advance*gate.ns-side*12*gate.nx]);
    for(const [x,s] of beacons){
      const fire=new T.PointLight(0xffa056,36,23,2);
      fire.position.set(x,2.9,-s);
      root.add(fire);mirror.include(fire);
    }
  }
  const skyMat=new T.ShaderMaterial({vertexShader:skyVertex,fragmentShader:skyFragment,
    side:T.BackSide,depthFunc:T.LessEqualDepth,depthWrite:false,defines:dawn?{CAPE_DAWN:1}:{},
    uniforms:{...common,cumulus:u(clouds),highField:u(upper),dusk:u(+dusk),
      topColor:color(light.top),cloudShade:color(light.shade),cloudColor:color(light.cloud)}});
  const sky=new T.Mesh(new T.BoxGeometry(2,2,2),skyMat);
  sky.name='Gulf sky';sky.frustumCulled=false;sky.renderOrder=10000;root.add(sky);
  for(const item of [sky,sun,hemi])mirror.include(item);
  const materials={DRY:new T.MeshLambertMaterial({vertexColors:true}),
    wall:new T.MeshLambertMaterial({color:0x695e48,side:T.DoubleSide})};
  for(const type of new Set(atlas.water.map(p=>p.type))) {
    const fresh=type==='FRESH';
    materials[type]=new T.ShaderMaterial({vertexShader:waterVertex,fragmentShader:waterFragment,
      defines:{...(fresh && {FRESH_WATER:1,ATLAS_BANKS:1}),...(fresh && (dawn||dusk) && {FRESH_TWILIGHT:1}),
        ...(dawn && {CAPE_DAWN:1}),...(racing && {RACE_WAKE:1})},
      uniforms:{...common,...mirrorUniforms,...wake?.uniforms,fresh:u(+fresh),capillaries:u(ripples),
        body:color(night?0x153657:fresh?0x292e20:dawn?0x397782:dusk?0x41747a:0x07899e),
        fogColor:color(light.fog),berth:u(Array.from({length:4},()=>new T.Vector3())),
        berthColor:u(Array.from({length:4},()=>new T.Color(0)))}});
  }
  const timingGate=course.circuit.gates.find(g=>isWeirNineTimingGate(course,g));
  if(timingGate){
    // A temporary race marking on the actual displaced freshwater surface.
    // The standard material still supplies the wake, reflections and fog.
    const water=materials.FRESH,g=timingGate;
    const fragment=water.fragmentShader
      .replace('varying vec3 vWorld;', 'uniform vec4 weirFrame; uniform float weirEdge;\nvarying vec3 vWorld;')
      .replace('  // Reflected banks already carry', weirTimingDye+'  // Reflected banks already carry');
    materials.weirTiming=new T.ShaderMaterial({vertexShader:water.vertexShader,fragmentShader:fragment,
      defines:water.defines,uniforms:{...water.uniforms,weirFrame:u(new T.Vector4(g.x,g.s,g.nx,g.ns)),weirEdge:u(g.width/2-.40)}});
    materials.weirTiming.name='Weir 9 temporary course dye';
  }
  if(atlas.structures.some(st=>st.kind==='berth')){
    // Berth exclusions are occupied water. Show the same reflected water
    // between hulls and finger piers, with no racing displacement or wake.
    const salt=materials.SALT;
    materials.BERTH=new T.ShaderMaterial({vertexShader:waterVertex,fragmentShader:waterFragment,
      uniforms:salt.uniforms,defines:dawn?{CAPE_DAWN:1}:{}});
  }
  // Use Three's ordinary mapped Lambert program for both cameras. Ground
  // texture coordinates remain anchored in metres as tiles stream in.
  const soilPixels=field.image.data.slice();
  for(let i=0;i<soilPixels.length;i+=4){
    const v=Math.round(168+.24*soilPixels[i]+.13*soilPixels[i+1]);
    soilPixels[i]=soilPixels[i+1]=soilPixels[i+2]=v;
  }
  const grain=new T.DataTexture(soilPixels,field.image.width,field.image.height);
  grain.wrapS=grain.wrapT=T.RepeatWrapping;grain.magFilter=T.LinearFilter;
  grain.minFilter=T.LinearMipmapLinearFilter;grain.generateMipmaps=true;grain.needsUpdate=true;
  materials.DRY.map=grain;
  materials.DRY.name='Atlas dry ground';
  const groundStatus={course:course.id,ready:false,applied:false};
  scene.userData.atlasGround=groundStatus;
  const unregister=registerAtlasGround(materials.DRY,atlas.originWGS84,atlas.groundCourse??course.id,(material,patch,key)=>{
    const previous=material.onBeforeCompile,previousKey=material.customProgramCacheKey;
    const base=previousKey.call(material);
    material.onBeforeCompile=function(shader,renderer){previous.call(this,shader,renderer);patch(shader);};
    material.customProgramCacheKey=()=>base+'|'+key;
    groundStatus.ready=true;groundStatus.key=key;
    performance.mark('atlas-ground-ready',{detail:{course:course.id}});
    return ()=>{material.onBeforeCompile=previous;material.customProgramCacheKey=previousKey;};
  });
  const checkedPrograms=new Set(),diagnostics=[];
  const furniture=course.oldWater?oldWaterFurniture(course,shore,tileSize,night && course.id==='kings-watercourt'):createAtlasFurniture(course,shore,night,tileSize,materials.DRY);
  const tiles=new Map();
  let revision=0,disposed=false;
  function setSurfaceMesh(group,kind,bucket,tx,tz) {
    const name='Atlas '+kind,previous=group.getObjectByName(name);
    if(!bucket?.pos.length){
      if(previous){group.remove(previous);previous.geometry.dispose();}
      return;
    }
    const {pos,idx,margin,shades}=bucket;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    if(idx)g.setIndex(idx);
    if(shades?.length){
      const uv=new Float32Array(pos.length/3*2);
      for(let i=0;i<uv.length/2;i++){uv[2*i]=pos[3*i]/39;uv[2*i+1]=pos[3*i+2]/39;}
      g.setAttribute('uv',new T.BufferAttribute(uv,2));
      g.setAttribute('color',new T.Float32BufferAttribute(shades,3));
    }
    if(margin?.length)g.setAttribute('bankDistance',new T.Float32BufferAttribute(margin,1));
    const wet=kind==='FRESH'||kind==='SALT'||kind==='BERTH';
    if(!wet)g.computeVertexNormals();
    if(kind==='DRY'&&furniture.bankFires?.length)bankFire(g,furniture.bankFires,tx,tz,tileSize);
    if(previous){
      const old=previous.geometry;
      previous.geometry=g;old.dispose();
      return;
    }
    const marked=kind==='FRESH'&&timingGate&&tx===floor(timingGate.x/tileSize)&&tz===floor(timingGate.s/tileSize);
    const m=new T.Mesh(g,marked?materials.weirTiming:materials[kind]);m.name=name;
    if(wet)m.renderOrder=1;else mirror.include(m);
    group.add(m);
  }
  function neighborsOf({ix,iz}){
    return {west:tiles.get((ix-1)+','+iz),east:tiles.get((ix+1)+','+iz),
      south:tiles.get(ix+','+(iz-1)),north:tiles.get(ix+','+(iz+1))};
  }
  function fitWater(tile,neighbors,initial=false){
    const changed=tile.water.fit({west:neighbors.west?.water,east:neighbors.east?.water,
      south:neighbors.south?.water,north:neighbors.north?.water});
    // A fresh LOD may no longer contain a previously visible wet kind.
    if(initial){
      setSurfaceMesh(tile.surface,'FRESH',changed.get('FRESH'),tile.ix,tile.iz);
      setSurfaceMesh(tile.surface,'SALT',changed.get('SALT'));
    }else for(const [kind,bucket] of changed)setSurfaceMesh(tile.surface,kind,bucket,tile.ix,tile.iz);
  }
  function clearSurface(group) {
    for(const mesh of group.children)mesh.geometry.dispose();
    group.clear();
  }
  function* streamTile({id,tx,tz,detail}) {
    let tile=tiles.get(id);
    if(!tile || detail<tile.detail) {
      // The old mesh remains drawable until the finer shoreline is complete.
      const {buckets,walls}=yield* shore.surface(tx,tz,detail);
      const water=racing ? yield* prepareAtlasWater(buckets,tx,tz,tileSize) : null;
      if(!tile) {
        const group=new T.Group(),surface=new T.Group();
        group.name='Atlas tile '+id;
        group.add(surface);root.add(group);
        tile={ix:tx,iz:tz,group,surface,decor:null,detail};
        tiles.set(id,tile);
      }
      // Commit both ends of every resident join in this generator resume.
      // Until preparation finishes, render and reflection see the previous LOD.
      if(water){
        tile.water=water;
        const neighbors=neighborsOf(tile);
        fitWater(tile,neighbors,true);
        for(const other of Object.values(neighbors))if(other)fitWater(other,neighborsOf(other));
      }else{
        // Static atlas water has no vertex displacement.
        setSurfaceMesh(tile.surface,'FRESH',buckets.FRESH,tx,tz);
        setSurfaceMesh(tile.surface,'SALT',buckets.SALT);
      }
      setSurfaceMesh(tile.surface,'DRY',buckets.DRY,tx,tz);
      setSurfaceMesh(tile.surface,'BERTH',buckets.BERTH);
      setSurfaceMesh(tile.surface,'wall',{pos:walls});
      tile.detail=detail;revision++;
    }
    if(!tile.decor) {
      // Furniture is independent of the water grid. Keep its instance buffers,
      // ramps and surveyed road geometry for the full residency of the tile.
      const group=new T.Group();
      tile.decor=furniture.prepare(tx,tz,group,mirror.include);
      yield* tile.decor.steps;
      tile.group.add(group);revision++;
    }
  }
  function evict(tile) {
    tile.group.removeFromParent();clearSurface(tile.surface);tile.decor?.dispose();
  }
  let active=null;
  let pending=[],lastKey='',climateX=Infinity,climateS=Infinity;
  let cumulative=0;
  const legs=[];
  for(let i=1;i<atlas.line.length;i++){
    const [x,s]=atlas.line[i-1],dx=atlas.line[i][0]-x,ds=atlas.line[i][1]-s,length=Math.hypot(dx,ds);
    if(!length)continue;
    legs.push({x,s,dx,ds,length,start:cumulative});cumulative+=length;
  }
  function atmosphere(x,s) {
    let distance=Infinity,m=0;
    for(const leg of legs) {
      const t=clamp(((x-leg.x)*leg.dx+(s-leg.s)*leg.ds)/(leg.length*leg.length),0,1);
      const d=(leg.x+t*leg.dx-x)**2+(leg.s+t*leg.ds-s)**2;
      if(d<distance){distance=d;m=leg.start+t*leg.length;}
    }
    const reach=atlas.bankRuns.find(r=>m>=r.fromM && m<=r.toM),fresh=m<atlas.freshUntilM;
    const inPass=/matlacha pass|north spreader|west gator|caloosahatchee/i.test(reach?.name??'');
    const offshore=/gulf approach|san carlos bay/i.test(reach?.name??'');
    const clearFresh=fresh && !night && !dusk && !dawn;
    common.fresh.value=+fresh;
    fog.color.setHex(clearFresh?0x768680:light.fog);
    fog.density=course.oldWater?(night?.00265:.0021):clearFresh?.00096:night?.0052:offshore?.0019:.00365;
    if(materials.SALT)materials.SALT.uniforms.body.value.setHex(course.oldWater?(night?0x192d36:0x36594d):night?0x153657:
      dusk?0x41747a:dawn?0x397782:offshore?0x237c94:inPass?0x457c78:0x07899e);
    climateX=x;climateS=s;
  }
  function update(t,camera,renderer,prepareReflection) {
    if(disposed)return;
    common.time.value=t;
    const front=.5+.5*Math.sin(t*.031+.83*Math.sin(t*.013)-1.08);
    common.weather.value=front;
    sun.intensity=light.key*(1-.17*front);hemi.intensity=light.fill*(1+.04*front);
    const [startX,startS]=atlas.line[0];
    const x=camera?.position.x??startX,s=camera?-camera.position.z:startS;
    if(Math.abs(x-climateX)+Math.abs(s-climateS)>24)atmosphere(x,s);
    const ix=floor(x/tileSize),iz=floor(s/tileSize),key=ix+','+iz;
    if(key!==lastKey) {
      lastKey=key;pending=[];
      if(active && Math.max(Math.abs(active.tx-ix),Math.abs(active.tz-iz))>4) {
        active.steps.return();active=null;
      }
      const exposed=racing?new Set():null;
      for(const [id,tile] of tiles)if(Math.max(Math.abs(tile.ix-ix),Math.abs(tile.iz-iz))>4) {
        if(exposed){
          exposed.delete(tile);
          for(const other of Object.values(neighborsOf(tile)))if(other)exposed.add(other);
        }
        evict(tile);tiles.delete(id);
      }
      if(exposed?.size){
        for(const tile of exposed)fitWater(tile,neighborsOf(tile));
        revision++;
      }
      for(let ds=-3;ds<=3;ds++)for(let dx=-3;dx<=3;dx++){
        const tx=ix+dx,tz=iz+ds,id=tx+','+tz,r=Math.max(Math.abs(dx),Math.abs(ds));
        const detail=r===0?4:r===1?12:48;
        if(!tiles.has(id)||tiles.get(id).detail>detail)
          pending.push({id,tx,tz,detail,distance:Math.hypot((tx+.5)*tileSize-x,(tz+.5)*tileSize-s)});
      }
      pending.sort((a,b)=>a.distance-b.distance);
    }
    const deadline=performance.now()+2.5;
    while(active || pending.length) {
      if(!active) {
        active=pending.shift();
        active.steps=streamTile(active);
      }
      if(active.steps.next().done)active=null;
      // A grid load or teleport must show the surface under the eye immediately.
      if(performance.now()>=deadline && tiles.has(key))break;
    }
    for(const tile of tiles.values())tile.decor?.update(t,x,s);
    mirror.update(t,camera,renderer,revision+clouds.version+upper.version,prepareReflection);
    if(renderer && groundStatus.ready && !groundStatus.applied){
      const current=renderer.properties.get(materials.DRY).currentProgram;
      if(current?.cacheKey.includes(groundStatus.key)){
        groundStatus.applied=true;
        performance.mark('atlas-ground-applied',{detail:{course:course.id}});
      }
    }
    if(renderer?.debug.checkShaderErrors){
      const program=renderer.properties.get(materials.DRY).currentProgram;
      if(program && !checkedPrograms.has(program)){
        checkedPrograms.add(program);
        const gl=renderer.getContext(),report={material:materials.DRY.name,registered:groundStatus.applied,
          linked:gl.getProgramParameter(program.program,gl.LINK_STATUS),
          vertexCompiled:gl.getShaderParameter(program.vertexShader,gl.COMPILE_STATUS),
          fragmentCompiled:gl.getShaderParameter(program.fragmentShader,gl.COMPILE_STATUS),
          log:gl.getProgramInfoLog(program.program)};
        diagnostics.push(report);scene.userData.atlasShaderDiagnostics=diagnostics;
        performance.mark('atlas-ground-program',{detail:report});
        console.info('Atlas ground program',JSON.stringify(report));
      }
    }
  }
  const streamStatus=()=>({loaded:tiles.size,pending:pending.length,building:!!active});
  return {update,streamStatus,roadsidePlants:null,dispose(){
    if(disposed)return;disposed=true;
    if(sponsorBoards)disposeSponsorBoards(sponsorBoards);
    active?.steps.return();active=null;pending=[];
    for(const tile of tiles.values())evict(tile);tiles.clear();furniture.dispose();
    scene.remove(root);unregister();mirror.dispose();
    if(scene.userData.atlasGround===groundStatus)delete scene.userData.atlasGround;
    if(scene.userData.atlasShaderDiagnostics===diagnostics)delete scene.userData.atlasShaderDiagnostics;
    if(scene.fog===fog)scene.fog=oldFog;if(scene.background===background)scene.background=oldBackground;
    if(scene.userData.reflectRaceObject===mirror.include)delete scene.userData.reflectRaceObject;
    if(scene.userData.raceWakeSurface===wake)delete scene.userData.raceWakeSurface;
    sky.geometry.dispose();skyMat.dispose();Object.values(materials).forEach(m=>m.dispose());
    for(const t of [field,clouds,upper,ripples,grain,wake?.texture])t?.dispose();
  }};
}
