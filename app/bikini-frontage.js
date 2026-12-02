// Lee 2025 Bikini Canal and Basin frontage. Source registration is in cook/captures/r79/bank.
import * as T from '../vendor/three.module.js';
import {Model} from './world.js';
import {SurveyedHouseBatch} from './surveyed-house.js';
import source from '../data/atlas/bikini-frontage.json' with {type:'json'};

const ground=.74;
const groundCover={lawn:[.022,0x93925e],pavement:[.032,0x696a62],terrace:[.065,0xcec2a9],pool:[.088,0x679d9b]};
const center=ring=>ring.reduce(([x,s],p)=>[x+p[0]/ring.length,s+p[1]/ring.length],[0,0]);
const area=ring=>ring.reduce((v,a,i)=>{const b=ring[(i+1)%ring.length];return v+a[0]*b[1]-a[1]*b[0];},0);
function inside(x,s,ring){
  let hit=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j];
    if((a[1]>s)!==(b[1]>s)&&x<(b[0]-a[0])*(s-a[1])/(b[1]-a[1])+a[0])hit=!hit;
  }
  return hit;
}
export function hasBikiniParcel(x,s){
  return x>355&&x<1000&&s>810&&s<1180&&source.occupiedParcels.some(r=>inside(x,s,r));
}
function cap(m,ring,y,col){
  const outline=ring.map(p=>new T.Vector2(...p));
  for(const tri of T.ShapeUtils.triangulateShape(outline,[])){
    m.face(tri.map(i=>[ring[i][0],y,-ring[i][1]]),col);
  }
}
// Source roof edges and their four partition marks bound the two covered galleries.
// Room divisions, opening sizes, screen leaves and guard heights are artistic fittings.
function waterfrontRooms(m,glass,at,len,partitions,eave,night){
  const covered=partitions.length>0,back=covered?-1.85:0;
  const p=(x,y,d)=>at(x/len,y,d);
  const face=(l,r,b,t,d,col,top=col)=>m.face([p(l,b,d),p(r,b,d),p(r,t,d),p(l,t,d)],col,top);
  const shelf=(l,r,y,front,rear,col)=>m.face([p(l,y,rear),p(r,y,rear),p(r,y,front),p(l,y,front)],col);
  const cheek=(x,b,t,front,rear,col)=>m.face([p(x,b,front),p(x,b,rear),p(x,t,rear),p(x,t,front)],col);
  const split=eave*.49;
  if(covered){
    for(const [y,thick] of [[.19,.22],[split,.19],[eave,.18]]){
      shelf(0,len,y,0,back,0xcdc0ab);
      shelf(0,len,y-thick,0,back,0xb2a48e);
      face(0,len,y-thick,y,0,0xb6ab95,0xebe1cb);
    }
    for(const x of partitions){
      const l=Math.max(0,x-.14),r=Math.min(len,x+.14);
      face(l,r,.17,eave,0,0xe4dbca);
      cheek(l,.17,eave,0,back,0xaca496);cheek(r,.17,eave,0,back,0xc8bba4);
    }
  }
  face(0,len,-.13,.19,back,0xaaa18f);
  const bounds=covered?partitions:[0,len];
  for(let section=1;section<bounds.length;section++){
    const start=bounds[section-1],width=bounds[section]-start;
    const rooms=Math.max(1,Math.round(width/6.1)),bay=width/rooms;
    for(let i=0;i<rooms;i++){
      const l=start+i*bay,r=l+bay;
      for(let floor=0;floor<2;floor++){
        const y=floor?split:.19,ceiling=floor?eave:split-.19;
        const sliding=covered && (i+section)%3!==0;
        const sill=y+(sliding?.10:.79),head=y+(sliding?2.52:2.32);
        const left=l+bay*(sliding?.12:.17),right=r-bay*(sliding?.13:.21);
        const inset=sliding?.32:.24,depth=back-inset,frame=.085;
        // Leave a real hole in the stucco. The jambs, sill and lintel reach the sash.
        face(l,left,y,ceiling,back,0xdbd0bc,0xc4b9a6);
        face(right,r,y,ceiling,back,0xdbd0bc,0xc4b9a6);
        if(sill>y)face(left,right,y,sill,back,0xd9ceba);
        face(left,right,head,ceiling,back,0xe3d8c3,0xc1b6a4);
        cheek(left,sill,head,back,depth,0xc8bda6);cheek(right,sill,head,back,depth,0xafa58e);
        shelf(left,right,head,back,depth,0x898577);
        shelf(left-.07,right+.07,sill,back+.12,depth,0xe5dac5);
        face(left-.07,right+.07,sill-.07,sill,back+.12,0xb7ad98);
        face(left,right,sill,sill+frame,depth,0xc0bba8);
        face(left,right,head-frame,head,depth,0xaca999);
        const a=left+frame,b=right-frame,mid=(a+b)/2;
        face(left,a,sill+frame,head-frame,depth,0xd6cfbc);
        face(b,right,sill+frame,head-frame,depth,0xd6cfbc);
        face(mid-.045,mid+.045,sill+frame,head-frame,depth+.045,0xd1c9b8);
        const lit=night && (i+section+3*floor)%7===0;
        const pane=(x0,x1,d,base,upper)=>glass.face([p(x0,sill+frame,d),p(x1,sill+frame,d),
          p(x1,head-frame,d),p(x0,head-frame,d)],base,upper);
        // The overlapping screened leaf is in front of the clear slider.
        pane(a,mid-.045,depth+.018,lit?0xd1ab78:0x718b91,lit?0xc3a47b:0x9daeb5);
        pane(mid+.045,b,depth+.060,sliding?0x4c6264:0x788d90,sliding?0x718184:0x9baeb1);
        if(sliding){
          const rail=sill+.96;
          face(mid+.045,b,rail,rail+.045,depth+.075,0x929a92);
        }
      }
      if(covered){
        // Set the upper gallery guard inside the fascia. Open intervals retain the view to the doors.
        face(l,r,split+.93,split+1.01,-.13,0xc8c1ae);
        shelf(l,r,split+1.01,-.09,-.21,0xe3d7bf);
        face(l,r,split+.12,split+.175,-.13,0x9b9c90);
        for(let n=0;n<4;n++){
          const x=l+(n+.5)*bay/4;
          face(x-.025,x+.025,split+.14,split+.94,-.15,0xb9b6a6);
        }
      }
    }
  }
}

// The registered deck and asymmetric pool share the parcel west of building 331163.
function poolTerrace(stone,water,{outline,coping,water:waterline}){
  const deckY=ground+.18,lipY=deckY+.035,waterY=ground+.042;
  const point=([x,s],y)=>[x,y,-s];
  const vector=ring=>ring.map(([x,s])=>new T.Vector2(x,s));
  const top=[...outline,...coping];
  for(const tri of T.ShapeUtils.triangulateShape(vector(outline),[vector(coping)])){
    stone.face(tri.map(i=>point(top[i],deckY)),0xd4c4a8);
  }
  function strip(model,a,b,ay,c,d,by,tint,other=tint){
    model.face([point(a,ay),point(b,ay),point(d,by),point(c,by)],tint,other);
  }
  for(let i=0;i<outline.length;i++){
    const a=outline[i],b=outline[(i+1)%outline.length];
    strip(stone,a,b,ground-.015,a,b,deckY,0x938c78,0xc4b79f);
  }
  const middle=center(waterline);
  const toward=(p,q,t)=>[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t];
  for(let i=0;i<coping.length;i++){
    const j=(i+1)%coping.length,a=coping[i],b=coping[j],c=waterline[i],d=waterline[j];
    const length=Math.hypot(a[0]-b[0],a[1]-b[1]),stones=Math.max(1,Math.round(length/.76));
    strip(stone,a,b,deckY,a,b,lipY,0xb6ab94,0xe1d5b9);
    for(let k=0;k<stones;k++){
      const t=k/stones,u=(k+1)/stones,cut=Math.min(u,t+.012/length);
      strip(stone,toward(a,b,t),toward(a,b,cut),lipY,toward(c,d,t),toward(c,d,cut),lipY,0xb9ae99);
      strip(stone,toward(a,b,cut),toward(a,b,u),lipY,toward(c,d,cut),toward(c,d,u),lipY,
        [0xe8dec8,0xe4d8c1,0xece2cf][(i+k)%3]);
    }
    strip(stone,c,d,lipY,c,d,lipY-.055,0xc9bfac);
    strip(stone,c,d,lipY-.055,c,d,waterY,0x9eb6ae,0x729e9e);
    // The pale submerged perimeter grades into the deeper water inside the freeform bowl.
    const ic=toward(c,middle,.22),id=toward(d,middle,.22);
    strip(water,c,d,waterY,ic,id,waterY,0xa7cfbf,0x72b9b3);
    water.face([point(ic,waterY),point(id,waterY),point(middle,waterY)],0x72b9b3,0x579fa6);
  }
}

function poolPaint(){
  const material=new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,shininess:65,specular:0x99a9a5});
  // Small undulations break up sky and sun reflections on the inset surface.
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 poolXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n poolXZ=position.xz;');
    shader.fragmentShader='varying vec2 poolXZ;\n'+shader.fragmentShader
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec2 p=poolXZ-vec2(816.,-935.);
        vec2 slope=vec2(.044*cos(6.1*p.x+3.3*p.y),.036*cos(2.7*p.x-5.2*p.y));
        normal=normalize(normal+mat3(viewMatrix)*vec3(slope.x,0.,slope.y));`)
      .replace('#include <opaque_fragment>',`#if defined(USE_FOG) && NUM_HEMI_LIGHTS > 0
        float incidence=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
        float reflection=.028+.65*pow(1.-incidence,5.);
        outgoingLight=mix(outgoingLight,fogColor*.82+hemisphereLights[0].skyColor*.075,reflection);
        #endif
        #include <opaque_fragment>`);
  };
  return material;
}


function glazingPaint(paint){
  const material=paint.clone();
  // A rough environmental reflection for these recessed panes only. Use the scene's
  // horizon and hemisphere light so the reflection tracks dusk and night without a probe.
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>', `
      #if defined(USE_FOG) && NUM_HEMI_LIGHTS > 0
        vec3 eye=normalize(vViewPosition);
        vec3 bounce=reflect(-eye,normal);
        float altitude=dot(bounce,hemisphereLights[0].direction);
        vec3 sky=mix(fogColor,hemisphereLights[0].skyColor*.48,smoothstep(.015,.35,altitude));
        vec3 water=hemisphereLights[0].skyColor*vec3(.09,.17,.20);
        vec3 outside=mix(water,sky,smoothstep(-.075,.036,altitude));
        float grazing=1.-clamp(dot(eye,normal),0.,1.);
        outgoingLight+=outside*(.12+.32*grazing*grazing)*diffuseColor.g;
      #endif
      #include <opaque_fragment>`);
  };
  return material;
}

function apartment(m,glass,h,night){
  const ring=area(h.roof)>0?h.roof:[...h.roof].reverse();
  const eave=h.oid===328046?7.8:6.65,fascia=.22;
  cap(m,ring,ground+eave,h.roofRGB);
  for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length],lx=b[0]-a[0],ls=b[1]-a[1],len=Math.hypot(lx,ls);
    if(len<.01)continue;
    const nx=ls/len,ns=-lx/len;
    const at=(t,y,offset)=>[a[0]+lx*t+nx*offset,ground+y,-(a[1]+ls*t+ns*offset)];
    const panel=(lo,hi,bot,top,d,color)=>m.face([at(lo,bot,d),at(hi,bot,d),at(hi,top,d),at(lo,top,d)],color);
    // The pale roof band above each long waterside wing shelters a recessed face.
    // The two partition returns on each wing are fixed by the 2025 plate.
    const covered=h.coveredEdges?.find(edge=>edge.ends.every(p=>
      Math.min(Math.hypot(p[0]-a[0],p[1]-a[1]),Math.hypot(p[0]-b[0],p[1]-b[1]))<.06));
    // Short transverse walls and the stepped centre keep the registered roof outline.
    // Only the long enclosed recess between the two sheltered wings shares their openings.
    const centreReturn=h.coveredEdges && ns<-.96 && len>8 &&
      (a[0]+b[0])*.5>h.coveredEdges[0].ends[1][0] && (a[0]+b[0])*.5<h.coveredEdges[1].ends[0][0];
    if(covered || centreReturn){
      const stations=covered?[0,...covered.returns.map(p=>((p[0]-a[0])*lx+(p[1]-a[1])*ls)/len),len].sort((a,b)=>a-b):[];
      waterfrontRooms(m,glass,at,len,stations,eave,night);
      panel(0,1,eave-.18,eave+fascia,.03,0xddd8c8);
      continue;
    }
    panel(0,1,-.13,eave,0,0xded7c7);
    panel(0,1,0,.28,.014,0x9b9a88);panel(0,1,eave-.44,eave-.18,.025,0x8b8d7e);
    panel(0,1,eave-.18,eave+fascia,.03,0xddd8c8);
    if(len<3.25)continue;
    const n=Math.max(1,Math.round(len/4.85)),du=1/n;
    for(let j=0;j<n;j++){
      const mid=(j+.5)*du,half=Math.min(1.38/len,du*.33);
      for(let k=0;k<2;k++){
        const sill=.75+k*(eave-.6)/2,head=sill+1.62,warm=night&&(i+j+k)%7===0;
        panel(mid-half,mid+half,sill-.075,head+.09,.033,0xb3ac96);
        panel(mid-half+.07/len,mid+half-.07/len,sill,head,.048,warm?0xccaa65:0x536e70);
        panel(mid-.038/len,mid+.038/len,sill,head,.060,0xddd7c6);
      }
    }
  }
  // Compact service equipment. Count and plan follow the distinct roof returns.
  for(const [x,s] of h.units??[])m.box(x,ground+eave+.27,-s,.80,.54,1.06,0xa4a499);
}
// R79 basin-2025 Lee plate. The existing ring supplies the eaves. Interior
// ridges follow visible slope breaks. Vertical dimensions and openings are art.
function courtyardRoof(h) {
  const [cx,cs]=center(h.roof);
  return (ring,eave,pitch,color,face)=>{
    const corners=h.roof.map(([x,s])=>[x-cx,3.48,cs-s]);
    const rise=(x,y,height)=>[corners[0][0]+(x-679)*.166677,3.48+height,corners[0][2]+(y-132)*.16587];
    const vertices=[...corners,rise(723,176,3.15),rise(840,176,3.15),rise(723,228,3.15),
      rise(865,201,1.62),rise(910,204,1.62),rise(910,241,1.62)];
    for(const indices of [[0,1,11,10],[1,2,13,11],[2,3,14,13],[3,4,15,14],
      [4,5,15],[5,6,13,14,15],[6,7,10,11,13],[7,8,12,10],[8,9,12],[9,0,10,12]]){
      const points=indices.map(i=>vertices[i]),a=points[0],b=points[1];
      const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
      const along=p=>((p[0]-a[0])*dx+(p[2]-a[2])*dz)/len;
      const spans=points.map(along),lo=Math.min(...spans),width=Math.max(...spans)-lo;
      const uv=p=>[.012+.47*(along(p)-lo)/width,.018+.40*(p[1]-3.48)/3.15];
      const triangles=T.ShapeUtils.triangulateShape(points.map(([x,,z])=>new T.Vector2(x,z)),[]);
      for(const tri of triangles){const pts=tri.reverse().map(i=>points[i]);face(pts,color,pts.map(uv));}
    }
  };
}

// Keep the visible seam between the staggered pavilions. For the long covered
// strip by the western enclosure, the plate shows a low single roof plane.
function dividedRoof(h) {
  const [cx,cs]=center(h.roof);
  const px=([x,y])=>[551.662+(x-679)*.166677-cx,cs-1095.958+(y-132)*.16587];
  const shed=h.oid===219343;
  const seam=shed?[[249,684],[285,790]]:h.oid===325061?[[525,150],[615,175]]:[[264,832],[288,940]];
  const [a,b]=seam.map(px),dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
  const distance=p=>((p[0]-a[0])*dz-(p[1]-a[1])*dx)/len;
  function clip(ring,sign){
    const result=[];
    for(let i=0;i<ring.length;i++){
      const p=ring[i],q=ring[(i+1)%ring.length],u=sign*distance(p),v=sign*distance(q);
      if(u>=0)result.push(p);
      if(u*v<0)result.push(p.map((n,k)=>n+(q[k]-n)*u/(u-v)));
    }
    return result;
  }
  return (ring,eave,pitch,color,face,hip)=>{
    const land=clip(ring,-1),water=clip(ring,1);
    hip(land,eave,h.oid===325061?.54:.47,color,face);
    if(!shed){hip(water,eave,h.oid===2882?.57:.43,color,face);return;}
    const crest=p=>eave+.85-.105*distance(p);
    for(const tri of T.ShapeUtils.triangulateShape(water.map(p=>new T.Vector2(...p)),[])){
      const pts=tri.reverse().map(i=>water[i]);
      face(pts.map(p=>[p[0],crest(p),p[1]]),color,
        pts.map(p=>[.03+.42*((p[1]-a[1])/25+.2),.025+.07*distance(p)]));
    }
    for(let i=0;i<water.length;i++){
      const p=water[i],q=water[(i+1)%water.length];
      face([[p[0],eave-.15,p[1]],[q[0],eave-.15,q[1]],[q[0],crest(q),q[1]],[p[0],crest(p),p[1]]],0xcfbea3);
    }
  };
}

function courtyardWalls(m,glass,h,night) {
  const eave=3.48,corners=h.roof.map(([x,s])=>[x,ground+eave,-s]),corner=i=>corners[i];
  for(let i=0;i<corners.length;i++){
    const a=corner(i),b=corner((i+1)%corners.length);
    const len=Math.hypot(b[0]-a[0],b[2]-a[2]),dx=(b[0]-a[0])/len,dz=(b[2]-a[2])/len;
    // Intersect neighbouring setback lines so each return meets its eave
    // exactly, including at the slightly oblique east corner.
    const miter=(c,prev,next)=>{
      const ax=c[0]-prev[0],az=c[2]-prev[2],bx=next[0]-c[0],bz=next[2]-c[2];
      const al=Math.hypot(ax,az),bl=Math.hypot(bx,bz),sum=1+(ax*bx+az*bz)/(al*bl);
      return [(-az/al-bz/bl)/sum,(ax/al+bx/bl)/sum];
    };
    const start=miter(a,corner((i+corners.length-1)%corners.length),b);
    const end=miter(b,a,corner((i+2)%corners.length));
    const pt=(u,y,d)=>{
      const t=u/len;
      return [a[0]+dx*u+d*(start[0]*(1-t)+end[0]*t),ground+y,a[2]+dz*u+d*(start[1]*(1-t)+end[1]*t)];
    };
    const panel=(model,l,r,lo,hi,d,tint,top=tint)=>model.face([pt(l,lo,d),pt(l,hi,d),pt(r,hi,d),pt(r,lo,d)],tint,top);
    const shelf=(l,r,y,d,e,col)=>m.face([pt(l,y,d),pt(r,y,d),pt(r,y,e),pt(l,y,e)],col);
    const cheek=(u,b,t,d,e,col)=>m.face([pt(u,b,d),pt(u,t,d),pt(u,t,e),pt(u,b,e)],col);
    const porch=[4,6,8].includes(i),depth=porch?2.05:.34;
    const bays=Math.max(1,Math.round(len/(porch?5.8:6.5)));
    shelf(0,len,eave-.19,0,depth+.25,porch?0xa7967f:0xb9ab96);
    panel(m,0,len,eave-.20,eave,0,0xc8b7a1,0xece0c9);
    panel(m,0,len,-.13,.23,depth,0xac9e8e);
    if(porch){
      shelf(0,len,.22,0,depth+.28,0xd3bfa4);
      panel(m,0,len,.015,.22,0,0xb6a586);
      panel(m,0,len,eave-.43,eave-.2,.06,0xdcc9a6);
      for(let j=0;j<=bays;j++){
        const u=.30+(len-.60)*j/bays,l=u-.19,r=u+.19;
        panel(m,l,r,.22,eave-.40,.16,0xd9c7a6,0xf2e1c0);
        cheek(l,.22,eave-.40,.16,.57,0xb0a18a);cheek(r,.22,eave-.40,.16,.57,0xc2b196);
        panel(m,l-.055,r+.055,.22,.62,.12,0xc2ab88);
      }
    }
    cheek(0,.20,eave-.2,.29,depth+.24,0xbdab91);cheek(len,.20,eave-.2,.29,depth+.24,0xb5a48c);
    for(let j=0;j<bays;j++){
      const l=j*len/bays,r=(j+1)*len/bays;
      const openL=l+(r-l)*(porch?.10:.25),openR=r-(r-l)*(porch?.12:.22);
      const sill=porch?.27:.89,head=porch?2.77:2.50;
      const stucco=porch?0xd4b393:0xead3ad;
      panel(m,l,openL,.23,eave-.18,depth,stucco);
      panel(m,openR,r,.23,eave-.18,depth,stucco);
      panel(m,openL,openR,.23,sill,depth,stucco);
      panel(m,openL,openR,head,eave-.18,depth,stucco);
      shelf(openL,openR,sill,depth-.06,depth+.25,0xddd3bb);
      shelf(openL,openR,head,depth,depth+.25,0x9c917c);
      cheek(openL,sill,head,depth,depth+.24,0xa69984);cheek(openR,sill,head,depth,depth+.24,0xb2a48e);
      const panes=porch?3:2;
      for(let k=0;k<panes;k++){
        const x=openL+k*(openR-openL)/panes,end=openL+(k+1)*(openR-openL)/panes;
        const lit=night&&(i+j+k)%5===0;
        panel(glass,x,end-.072,sill,head,depth+.24,lit?0xcb9867:0x526c73,lit?0xe3bd87:0x92a5a8);
        panel(m,end-.072,end,sill,head,depth+.20,0xe4dbc6);
        // A shaded leaf and a lower kick rail give the sliders a scale at speed.
        if(porch&&k===0)panel(m,x,end-.072,sill,head,depth+.18,0x796e60,0xab997f);
        if(!porch)panel(m,x,end-.072,head-.35,head,depth+.17,0xb8aa92);
        panel(m,x,end-.072,sill+.61,sill+.677,depth+.16,0xcec2ac);
      }
    }
  }
}

// Divide county outlines which include both a roof and its waterside outdoor
// space. Interpolating along the existing end edges keeps every corner on the
// issued plan. The dark aluminum frames are open between members.
function basinOutdoor(h) {
  const ring=h.roof, mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
  const cut=(front,back,t)=>mix(ring[front],ring[back],t);
  if(h.oid===325061){
    // Four cage corners on the same plate as the issued roof.
    const q=[[511,224],[609,252],[598,287],[501,260]];
    const origin=ring[0];
    return {roof:ring,screens:[q.map(([x,y])=>[origin[0]+(x-546)*.166677,origin[1]-(y-101)*.16587])]};
  }
  if(h.oid===219343||h.oid===219342||h.oid===2882){
    const last=ring.length-1,t=h.oid===219343?.235:h.oid===219342?.20:.155;
    const a=cut(0,1,t),b=cut(last,last-1,t);
    const roof=[a,...ring.slice(1,last),b],court=[ring[0],ring[last],b,a];
    if(h.oid!==2882)return {roof,screens:[court]};
    return {roof,terrace:court,pool:court.map((p,i)=>mix(p,court[(i+2)%4],.12))};
  }
}

function house(batch,h,night,builders){
  const [x,s]=center(h.roof),ring=h.roof.map(p=>[p[0]-x,s-p[1]]);
  const water=[h.waterward[0]-x,s-h.waterward[1]];
  const best=ring.map((a,i)=>{const b=ring[(i+1)%ring.length];return [Math.hypot((a[0]+b[0])/2-water[0],(a[1]+b[1])/2-water[1]),i];}).sort((a,b)=>a[0]-b[0])[0][1];
  const outdoor=basinOutdoor(h);
  const local=([px,ps])=>[px-x,s-ps];
  const screens=(outdoor?.screens??h.screens)?.map(q=>q.map(local));
  const aerial={roofRGB:h.roofRGB};
  if(outdoor || screens)aerial.roofOutline=(outdoor?.roof??h.roof).map(local);
  if(screens)aerial.screens=screens;
  if(outdoor?.pool){
    aerial.terrace=outdoor.terrace.map(local);
    aerial.pool=outdoor.pool.map(local);
    aerial.poolColor=0x70a8a2;
  }
  batch.add({x,s,oid:h.oid,heading:0,variant:h.oid%4},{oid:h.oid,rings:[ring],waterfront:{edge:[best,(best+1)%ring.length],shore:water},aerial},ground,night,builders);
}
export function* buildBikiniFrontage(ix,iz,size,group,include,owned,paint,homePaint,night,put){
  const tile=p=>Math.floor(p[0]/size)===ix&&Math.floor(p[1]/size)===iz;
  if((ix+1)*size<390||ix*size>925||(iz+1)*size<850||iz*size>1150)return;
  const solid=new Model(),glass=new Model(),batch=new SurveyedHouseBatch();
  for(const h of source.houses){
    if(!tile(center(h.roof)))continue;
    yield;
    if(h.oid===333414)house(batch,h,night,{roofBuilder:courtyardRoof(h),wallBuilder:()=>courtyardWalls(solid,glass,h,night)});
    else if([325061,219343,2882].includes(h.oid))house(batch,h,night,{roofBuilder:dividedRoof(h)});
    else if(h.kind==='flat')apartment(solid,glass,h,night);else house(batch,h,night);
  }
  let poolWater;
  for(const d of source.details){
    if(!tile(center(d.outline)))continue;
    if(d.kind==='pool terrace'){
      poolWater??=new Model();
      poolTerrace(solid,poolWater,d);
      continue;
    }
    if(d.kind==='parking shelter'){
      cap(solid,d.outline,ground+2.58,0xcac8b8);
      for(const [x,s] of d.outline)solid.box(x,ground+1.29,-s,.11,2.58,.11,0x999e98);
      continue;
    }
    const [height,tint]=groundCover[d.kind];
    cap(solid,d.outline,ground+height,tint);
  }
  for(const [i,p] of source.palms.entries())if(tile(p)){
    const scale=.8+.05*(i%5);put('Bikini surveyed sabal',p[0],ground,p[1],i*2.36,scale,scale,scale);
  }
  function emit(g,material,name){
    const mesh=new T.Mesh(g,material);mesh.name=name;group.add(mesh);include(mesh);owned.push(g);
  }
  if(solid.i.length)emit(solid.geometry(),paint,'Bikini registered waterfront blocks and grounds');
  if(poolWater){
    const material=poolPaint();owned.push(material);
    emit(poolWater.geometry(),material,'Bikini residential pool water');
  }
  if(glass.i.length){
    const material=glazingPaint(paint);owned.push(material);
    emit(glass.geometry(),material,'Bikini recessed waterfront glazing');
  }
  if(batch.ids.length)emit(batch.geometry(),homePaint(),'Bikini registered basin homes');
}
