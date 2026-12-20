import {Color,Ray,ShapeUtils,Vector2,Vector3} from '../vendor/three.module.js';

const palettes=[
  [0xe3cfaf,0x897966],[0xe1c9ab,0x96775c],[0xc8d8c9,0x737a78],
  [0xe1d1c8,0x9a7868],[0xd5d7cf,0x77838b],[0xedd9bd,0x8e7060]
];

// Vertices are surveyed in the same course coordinates as the footprint.
function drawRoofPlanes(model, roof, eave) {
  const top = roof.points.map(([x, rise, z]) => [x, eave + rise, z]);
  const underside = top.map(([x, , z]) => [x, eave - .16, z]);
  for (const [i, j, k, color] of roof.faces)
    model.face([top[i], top[j], top[k]], color);
  for (const [i, j, k] of roof.soffit)
    model.face([underside[i], underside[j], underside[k]], roof.soffitColor);
  for (const loop of roof.eaves) {
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i], b = loop[(i + 1) % loop.length];
      // An eave vertex may sit above the main wall on an attached wing.
      const underA = [top[a][0], top[a][1] - .16, top[a][2]];
      const underB = [top[b][0], top[b][1] - .16, top[b][2]];
      model.face([underA, underB, top[b], top[a]], roof.trim, roof.trim);
    }
  }
}

const houseEave = house => 2.32 + 2.78 * (house.stories || 1);

// The footprint can include re-entrant corners and attached wings. Each
// sampled roof point rises with its distance to the closest outside wall,
// so an L-shaped building gets hips and a valley inside its own outline.
export function surveyHouse(model,building,surveyedRoof,openings) {
  const ring=building.footprint.map(([x,z])=>new Vector2(x,z));
  if(ring[0]?.equals(ring.at(-1)))ring.pop();
  if(ring.length<3)return;
  const seed=Math.abs(Math.round(building.s)),[stucco,defaultRoof]=palettes[seed%palettes.length];
  const roof=building.parcel===549575?0xe4e2d9:
    [0x58544e,0x76695d,0x969387,0xd9d3c6][building.roofTone]??defaultRoof;
  const eave=houseEave(building);
  const segments=ring.map((a,i)=>{
    const b=ring[(i+1)%ring.length], dx=b.x-a.x,dz=b.y-a.y;
    return {a,b,dx,dz,denom:dx*dx+dz*dz || 1};
  });
  const ground=0x9f997e, fascia=0xdfd4bd;
  const traced=surveyedRoof && building.x===surveyedRoof.centerX && openings?.daylight;
  const roofLoops=traced && surveyedRoof.eaves.map(loop=>loop.map(i=>surveyedRoof.points[i]));
  const winding=Math.sign(ShapeUtils.area(ring));
  for(const [index,{a,b}] of segments.entries()) {
    const wall=openings?.get(index+1);
    if(wall) drawWindowWall(model,wall,eave-.22,ground,stucco,roofLoops);
    else if(roofLoops){
      const length=a.distanceTo(b);
      if(length>0) drawWindowWall(model,{mx:(a.x+b.x)/2,mz:(a.y+b.y)/2,
        dx:b.x-a.x,dz:b.y-a.y,nx:winding*(b.y-a.y)/length,nz:winding*(a.x-b.x)/length,
        length,bays:0,lift:0,heightScale:1},eave-.22,ground,stucco,roofLoops);
    } else model.face([[a.x,-.15,a.y],[b.x,-.15,b.y],[b.x,eave-.22,b.y],[a.x,eave-.22,a.y]],ground,stucco);
    model.face([[a.x,eave-.22,a.y],[b.x,eave-.22,b.y],[b.x,eave,b.y],[a.x,eave,a.y]],0x776e61,fascia);
  }
  if (surveyedRoof && building.x === surveyedRoof.centerX) {
    drawRoofPlanes(model, surveyedRoof, eave);
    return;
  }
  function height(x,z){
    let nearest=Infinity;
    for(const {a,dx,dz,denom} of segments) {
      const t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.y)*dz)/denom));
      nearest=Math.min(nearest,(x-a.x-t*dx)**2+(z-a.y-t*dz)**2);
    }
    return eave+.01+Math.min(2.38,Math.sqrt(nearest)*(.32+.035*(seed%3)));
  }
  for(const face of ShapeUtils.triangulateShape(ring,[])) {
    const [a,b,c]=face.map(i=>ring[i]),rows=[],steps=building.front===false?2:8;
    for(let j=0;j<=steps;j++){
      const row=[];
      for(let i=0;i<=steps-j;i++){
        const x=a.x+(b.x-a.x)*i/steps+(c.x-a.x)*j/steps;
        const z=a.y+(b.y-a.y)*i/steps+(c.y-a.y)*j/steps;
        row.push([x,height(x,z),z]);
      }
      rows.push(row);
    }
    for(let j=0;j<steps;j++)for(let i=0;i<steps-j;i++){
      const p=rows[j], q=rows[j+1];
      // These two screened bays sit inside the county polygons. Keep
      // their cooler roof panels inside the original outlines as well.
      const screen=(building.parcel===176799 && p[i][0]>-136 && p[i][2]>-1499)
        || (building.parcel===548617 && p[i][2]<-1445.8);
      const panel=screen?0x536e6a:roof;
      model.face([p[i],q[i],p[i+1]],panel);
      if(i+1<q.length)model.face([p[i+1],q[i],q[i+1]],panel);
    }
  }
}

const sashHead = 3.30+1.57/2;
const sillBottom = 2.53-.11/2;

// Fit the depth of an opening to the existing head and sill. The wall and
// its returns go into the same static residential mesh as the rest of the house.
// Distance from a wall point to the first traced eave along its exterior normal.
// Odd crossings place the origin inside the roof. Outside a traced wing the
// overhang is zero, regardless of another roof edge farther along the ray.
function roofProjection(x,z,nx,nz,loops) {
  let distance=Infinity,crossings=0;
  for(const loop of loops)for(let i=0;i<loop.length;i++){
    const [ax,,az]=loop[i],[bx,,bz]=loop[(i+1)%loop.length];
    const a=(ax-x)*nz-(az-z)*nx,b=(bx-x)*nz-(bz-z)*nx;
    if((a>0)===(b>0))continue;
    const t=a/(a-b),depth=(ax+(bx-ax)*t-x)*nx+(az+(bz-az)*t-z)*nz;
    if(depth>0){crossings++;distance=Math.min(distance,depth);}
  }
  return crossings%2 ? distance : 0;
}

function drawWindowWall(model,wall,top,ground,stucco,roofLoops) {
  const {mx,mz,dx,dz,nx,nz,length,bays,night,rooms}=wall;
  const point=(u,y,depth=0)=>[mx+u*dx/length+depth*nx,y,mz+u*dz/length+depth*nz];
  const fit=y=>y+wall.lift+(sashHead-y)*(1-wall.heightScale);
  const low=fit(2.585), high=fit(sashHead);
  const start=-length/2,end=length/2,outer=.825,inner=.749;
  const earth=new Color(ground),plaster=new Color(stucco);
  const tint=y=>earth.clone().lerp(plaster,(y+.15)/(top+.15)).getHex();
  const face=(l,r,b,t,depth,bottomColor,topColor=bottomColor)=>
    model.face([point(l,b,depth),point(r,b,depth),point(r,t,depth),point(l,t,depth)],bottomColor,topColor);
  // Preserve the original vertical stucco gradient across the masonry piers.
  if(bays)face(start,end,-.15,low,0,ground,tint(low));
  const base=bays?high:-.15;
  if(roofLoops) {
    // Diffuse sky occlusion diminishes over roughly the local projection.
    // The actual soffit, fascia, roof points and their colours stay registered.
    const sections=Math.ceil(length/2);
    const band=u=>{
      const [x,,z]=point(u,top);
      const reach=Math.min(top-base,roofProjection(x,z,nx,nz,roofLoops)*1.35);
      return {u,y:top-reach};
    };
    const shade=new Color(stucco).multiplyScalar(.49).getHex();
    let left=band(start);
    for(let j=1;j<=sections;j++){
      const right=band(start+length*j/sections),edgeTint=tint((left.y+right.y)/2);
      const a=point(left.u,left.y),b=point(right.u,right.y);
      model.face([point(left.u,base),point(right.u,base),b,a],tint(base),edgeTint);
      if(left.y<top || right.y<top)
        model.face([a,b,point(right.u,top),point(left.u,top)],edgeTint,shade);
      left=right;
    }
  } else face(start,end,base,top,0,tint(base),stucco);
  if(!bays)return;
  let last=start;
  for(let n=0;n<bays;n++) {
    const u=((n+.5)/bays-.5)*length;
    face(last,u-outer,low,high,0,tint(low),tint(high));
    last=u+outer;
    const depth=-.235, insideLow=fit(2.63),insideHigh=fit(3.97);
    const left=u-outer,right=u+outer,il=u-inner,ir=u+inner;
    model.face([point(left,low),point(il,insideLow,depth),point(il,insideHigh,depth),point(left,high)],0x938775,0xb2a492);
    model.face([point(ir,insideLow,depth),point(right,low),point(right,high),point(ir,insideHigh,depth)],0x938775,0xb2a492);
    model.face([point(left,high),point(il,insideHigh,depth),point(ir,insideHigh,depth),point(right,high)],0x69665d);
    model.face([point(left,low),point(right,low),point(ir,insideLow,depth),point(il,insideLow,depth)],0xbcb29d);
    // Two sliding lights overlap at the meeting stile. Sky light grades
    // toward the dark room below; after dark the room supplies the light.
    const exposed=nx*(-.47)+nz*(-.34)>0;
    const sky=night?0x455963:exposed?0xafc1bc:0x9eafb0;
    const room=rooms[n];
    const interior=night?0x192426:room.shaded?0x293431:0x455251;
    const mid=u;
    face(il,ir,insideLow,insideHigh,depth,0x9d9986);
    face(il+.045,mid,fit(2.68),fit(3.92),-.221,interior,sky);
    face(mid,ir-.045,fit(2.68),fit(3.92),-.184,night?0x1d292b:0x454e47,night?0x39494d:0x869d9b);
    if(room.shaded) face(il+.045,mid,fit(3.59),fit(3.92),-.216,0x756e5e,0x999382);
  }
  face(last,end,low,high,0,tint(low),tint(high));
}

// Junction banks are static, double-sided strips in course coordinates.
// Bound short runs of adjoining triangles once so a vertical sill probe
// only visits the few metres under that window. Keep the topmost hit.
const strips=new WeakMap();
function bankHeight(geometry){
  if(strips.has(geometry))return strips.get(geometry);
  const positions=geometry.attributes.position,indices=geometry.index.array;
  const runs=[],ray=new Ray(new Vector3(),new Vector3(0,-1,0));
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),hit=new Vector3();
  for(let start=0;start<indices.length;start+=3*48){
    const end=Math.min(start+3*48,indices.length);
    let west=Infinity,east=-Infinity,north=Infinity,south=-Infinity;
    for(let i=start;i<end;i++){
      const x=positions.getX(indices[i]),z=positions.getZ(indices[i]);
      west=Math.min(west,x);east=Math.max(east,x);
      north=Math.min(north,z);south=Math.max(south,z);
    }
    runs.push({start,end,west,east,north,south});
  }
  function height(x,z){
    ray.origin.set(x,1000,z);
    let y=-Infinity;
    for(const run of runs){
      if(x<run.west || x>run.east || z<run.north || z>run.south)continue;
      for(let i=run.start;i<run.end;i+=3){
        a.fromBufferAttribute(positions,indices[i]);
        b.fromBufferAttribute(positions,indices[i+1]);
        c.fromBufferAttribute(positions,indices[i+2]);
        if(ray.intersectTriangle(a,b,c,false,hit))y=Math.max(y,hit.y);
      }
    }
    return y;
  }
  strips.set(geometry,height);
  return height;
}

// A county footprint can split a continuous facade across several edges.
function sideWindows(points, orientation, eave, groundAt, adjoiningBanks) {
  const walls = [], runs = [];
  const continuous = (a, b) => a.nx*b.nx + a.nz*b.nz > Math.cos(2*Math.PI/180);
  for (let i = 0; i < points.length; i++) {
    const [x,z] = points[i], [ex,ez] = points[(i+1)%points.length];
    const dx = ex-x, dz = ez-z, length = Math.hypot(dx,dz);
    if (!length) continue;
    const nx = orientation*dz/length, nz = -orientation*dx/length;
    const wall = {i:i+1, dx, dz, length, mx:(x+ex)/2, mz:(z+ez)/2,
      nx, nz, bays:Math.abs(nz)>.52 ? Math.floor((length-.6)/3.65) : 0, lift:0, heightScale:1};
    if (!walls.length || !continuous(walls.at(-1),wall)) runs.push([]);
    walls.push(wall);
    runs.at(-1).push(wall);
  }
  if (runs.length>1 && continuous(walls.at(-1),walls[0])) runs[0].push(...runs.pop());
  if (!groundAt) return walls;

  // Side-canal banks can overlap the main yard. These static meshes are
  // sampled only during house construction; the main grade still sets the head.
  const heights=adjoiningBanks.map(bank=>bankHeight(bank.geometry));
  for (const run of runs) {
    let yard = -Infinity, sillYard = -Infinity;
    for (const {dx,dz,length,mx,mz,nx,nz,bays} of run) {
      for (let n=0; n<bays; n++) {
        // Sample the middle and ends of the existing 1.81 m sill.
        for (const offset of [-.905,0,.905]) {
          const t = (n+.5)/bays-.5 + offset/length;
          for (const depth of [.02,.17,.32]) {
            const x=mx+t*dx+depth*nx, z=mz+t*dz+depth*nz;
            const h=groundAt(x,z);
            if (Number.isFinite(h)) {
              sillYard=Math.max(sillYard,h);
              if (depth===.17) yard=Math.max(yard,h);
            }
            for(const height of heights)sillYard=Math.max(sillYard,height(x,z));
          }
        }
      }
    }
    if (sillYard < sillBottom) continue;
    // Clear the yard by an authored 0.85 m where the modeled wall permits.
    // Reserve the 0.22 m fascia and 0.20 m of wall above the window frame.
    const lift = yard < sillBottom ? 0 : Math.min(yard+.85-sillBottom, Math.max(0,eave-.22-.20-sashHead));
    // When even the capped sill intersects the yard, shorten the whole row
    // from its fixed head. Keep 12 cm under the lowest part of the sill.
    const clearance = sillBottom+lift-sillYard;
    const heightScale = clearance >= 0 ? 1 :
      Math.max(0, (sashHead+lift-sillYard-.12)/(sashHead-sillBottom));
    for (const wall of run) {
      wall.lift = lift;
      wall.heightScale = heightScale;
    }
  }
  return walls;
}

// County data supplies these wall edges. Screen frames, glass, and light use
// are original art, fitted to the house rather than projected onto the bank.
export function residentialFront(put, house, channelX, night, groundAt, adjoiningBanks=[], lot) {
  const pts = house.footprint;
  // The canal turns through two side arms. The lot normal points inland
  // in X,S. Reverse it and flip S to render Z for the waterfront glazing.
  const tx=lot ? -lot.toe[2] : Math.sign(channelX-house.x), tz=lot ? lot.toe[3] : 0;
  if (pts.length < 3) return;
  // The county importer can omit the repeated closing vertex. Include the
  // final wall in both winding and frontage; its sash belongs outdoors too.
  const [originX, originZ] = pts[0];
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x,z] = pts[i], [ex,ez] = pts[(i+1) % pts.length];
    area += (x-originX)*(ez-originZ) - (ex-originX)*(z-originZ);
  }
  const orientation = Math.sign(area);
  if (!orientation) return;
  const openings=new Map();
  openings.daylight=!night;
  let face, best = -Infinity;
  for(const wall of sideWindows(pts,orientation,houseEave(house),groundAt,adjoiningBanks)) {
    const {i,dx,dz,length,mx,mz,nx,nz,bays,lift,heightScale}=wall;
    if(length<3.5)continue;
    const sideYaw=Math.atan2(nx,nz);
    if(bays>0 && heightScale>0) {
      wall.night=night;wall.rooms=[];
      openings.set(i,wall);
    }
    for(let n=0;heightScale>0 && n<bays;n++){
      const t=(n+.5)/bays-.5, px=mx+t*dx,pz=mz+t*dz;
      const front=(key,u,y,depth,w,h,d,color)=>{
        const fittedY=y+lift+(sashHead-y)*(1-heightScale);
        put(key,px+u*dx/length+nx*depth,fittedY,pz+u*dz/length+nz*depth,w,h*heightScale,d,sideYaw,color);
      };
      // Adjacent bays can share a room. Keep its night exposure steady as
      // the rider moves and the bank streams through the scene.
      const room=Math.abs(Math.round(house.s/3)+Math.floor((mx+t*dx)/7)+Math.floor((mz+t*dz)/7));
      const shaded=room%3===0;
      wall.rooms.push({shaded});
      front('block',0,4.035,.045,1.65,.10,.205,0xb8ad97);
      front('block',0,3.30,-.068,.062,1.36,.065,0xe2d4b9);
      front('block',0,3.35,-.066,1.50,.062,.065,0xe2d4b9);
      front('block',0,2.53,.17,1.81,.11,.30,0xcfc1a1);
      if(night && (n+i+Math.round(house.s))%3!==0) {
        front('lamp',0,3.30,-.133,1.45,1.34,.018,0xeab786);
      }
    }
    if(nx*tx+nz*tz<.64)continue;
    const outset=(mx-house.x)*tx+(mz+house.s)*tz;
    if(outset<0)continue;
    const score=length*.67+outset;
    if(score>best){best=score;face={x:mx,z:mz,dx:dx/length,dz:dz/length,length,nx,nz};}
  }
  if(!face) return openings;
  const {x,z,dx,dz,length,nx,nz}=face;
  const yaw=Math.atan2(nx,nz);
  const room=(key,u,y,depth,w,h,d,color)=>put(key,x+u*dx+depth*nx,y,z+u*dz+depth*nz,w,h,d,yaw,color);
  const seed=Math.abs(Math.round(house.s)), span=Math.min(length-1.0,9.8);
  const count=Math.max(2,Math.round(span/1.52)), pane=span/count;
  const warm=[0xffcd80,0xeeb692,0xe9bf85,0xb5d9d6][seed%4];
  const frame=seed%3===0?0x505c5b:0xd1c9ad;
  room('block',0,3.26,.035,span+.40,2.58,.18,0x413e3b);
  for(let i=0;i<count;i++) {
    const u=(i+.5)*pane-span/2;
    const lit=night && (i+seed)%5!==0;
    room(lit?'lamp':'block',u,3.31,.14,pane-.08,2.12,.06,lit?warm:0x77918a);
    room('block',u,3.98,.19,pane-.08,.65,.05,seed%2?0x969184:0xc1b799);
    room('block',u+pane*.5,3.30,.23,.075,2.25,.08,frame);
  }
  room('block',0,2.12,.23,span+.35,.14,.27,frame);
  room('block',0,4.56,.30,span+.72,.16,.74,0xd8ceaf);
  if(night){
    const tint=seed%4===1?0xf599a4:0xffcc86;
    room('lamp',0,4.43,.59,span*.69,.055,.06,tint);
    room('spill',0,1.58,2.9,span*1.17,1,5.7,tint);
  }
  return openings;
}

// Both approaches to the temporary timing pier carry low festoon bulbs on
// the race equipment. Keep the light sources on land and below the treetops.
export function timingLights(put,bank,station,side,night) {
  const span=17.5, color=side<0?0x5ee3cd:0xffa2a1;
  const pegs=[-1,0,1].map((offset,i)=>{
    const s=station+offset*span/2, x=bank(s)+side*.52, z=-s, y=i===1?3.12:3.48;
    put('block',x,y/2+.35,z,.102,y-.7,.102,0,0x726156);
    return {x,z,y};
  });
  for(let k=1;k<pegs.length;k++) {
    const a=pegs[k-1], b=pegs[k], steps=12;
    for(let i=0;i<steps;i++){
      const t=(i+.5)/steps, x=a.x+(b.x-a.x)*t, z=a.z+(b.z-a.z)*t;
      const y=a.y+(b.y-a.y)*t-.38*4*t*(1-t);
      put('block',x,y+.075,z,.052,.052,span/(2*steps)+.045,Math.atan2(b.x-a.x,b.z-a.z),0x494945);
      if(i%2) continue;
      put(night?'lamp':'block',x,y-.026,z,.13,.20,.13,0,night?color:0xc1bda5);
      if(night)put('halo',x,y-.06,z,1.24,1.24,1,side*.40,color);
    }
  }
}
