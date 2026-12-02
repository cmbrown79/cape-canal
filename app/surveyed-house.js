import * as T from '../vendor/three.module.js';
import survey from '../data/atlas/east-cape-homes.json' with {type:'json'};

const records=new Map(survey.homes.map(h=>[h.oid,h]));
export const houseSurvey=(course,oid)=>course===survey.course?records.get(oid):undefined;
const area=p=>p.reduce((sum,a,i)=>{const b=p[(i+1)%p.length];return sum+a[0]*b[1]-b[0]*a[1];},0)/2;
const mix=(a,b,t)=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
const length=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
const normal=(a,b)=>{const len=length(a,b);return [(b[1]-a[1])/len,(a[0]-b[0])/len];};
function dist2(p,a,b){
  const x=b[0]-a[0],z=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*z)/(x*x+z*z||1)));
  return (p[0]-a[0]-t*x)**2+(p[1]-a[1]-t*z)**2;
}
function contour(points){
  const ring=points.slice();
  // Ditch centimetre survey duplicates and points on the same straight wall.
  for(let i=0,kept=0;ring.length>3 && kept<ring.length;){
    const a=ring[(i+ring.length-1)%ring.length],b=ring[i],c=ring[(i+1)%ring.length];
    if(dist2(b,a,c)<.025**2){ring.splice(i,1);i%=ring.length;kept=0;}
    else {i=(i+1)%ring.length;kept++;}
  }
  return area(ring)>0?ring:ring.reverse();
}

function traceToWall(p,dir,ring){
  let hit;
  for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length],dx=b[0]-a[0],dz=b[1]-a[1];
    const den=dir[0]*dz-dir[1]*dx;
    if(Math.abs(den)<1e-8)continue;
    const x=a[0]-p[0],z=a[1]-p[1],t=(x*dz-z*dx)/den,u=(x*dir[1]-z*dir[0])/den;
    if(t>=0&&u>=0&&u<1&&(!hit||t<hit.t))hit={i,t,p:mix(a,b,u)};
  }
  return hit;
}
// A traced enclosure bounds positive aerial evidence inside a larger county outline.
// Open its outer end to the adjacent eave, retaining the wings on either side.
function openPatio(ring,quad){
  const q=contour(quad);let best;
  for(let i=0;i<q.length;i++){
    const a=q[i],b=q[(i+1)%4],dir=normal(a,b);
    const l=traceToWall(a,dir,ring),r=traceToWall(b,dir,ring);
    if(!l||!r||Math.max(l.t,r.t)>3)continue;
    const score=length(a,b)/(1+Math.max(l.t,r.t));
    if(!best||score>best.score)best={i,dir,score};
  }
  if(!best)return ring;
  const a=q[(best.i+2)%4],b=q[(best.i+3)%4],ha=traceToWall(a,best.dir,ring),hb=traceToWall(b,best.dir,ring);
  if(!ha||!hb)return ring;
  const loop=(l,r,innerR,innerL)=>{
    const pts=[l.p];let i=l.i;
    if(i!==r.i||length(ring[i],l.p)>length(ring[i],r.p)){
      do{i=(i+1)%ring.length;pts.push(ring[i]);}while(i!==r.i);
    }
    return [...pts,r.p,innerR,innerL];
  };
  const first=loop(ha,hb,b,a),second=loop(hb,ha,a,b);
  return contour(Math.abs(area(first))>Math.abs(area(second))?first:second);
}
export function housePlan(record){
  if(record.aerial?.roofOutline)return contour(record.aerial.roofOutline);
  let roof=contour(record.rings[0]);
  for(const patio of [...record.aerial?.screens??[],...record.aerial?.nonRoof??[]])roof=openPatio(roof,patio);
  return roof;
}

const colors=new Map(),neutral=[.98,.987];
function rgb(key){
  if(!colors.has(key))colors.set(key,new T.Color(key).toArray());
  return colors.get(key);
}

// Clip the photographed dark fields onto each sloping roof face. This keeps
// their stepped plan and carries them across actual changes in roof pitch.
function paintedRoof(fields,face){
  const triangles=fields.flatMap(({ring,color})=>{
    const loop=ring.map(([x,z])=>new T.Vector2(x,z));
    return T.ShapeUtils.triangulateShape(loop,[]).map(indices=>{
      const points=indices.map(i=>ring[i]);
      return {points,color,x0:Math.min(...points.map(p=>p[0])),x1:Math.max(...points.map(p=>p[0])),
              z0:Math.min(...points.map(p=>p[1])),z1:Math.max(...points.map(p=>p[1]))};
    });
  });
  const side=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
  return (vertices,color,tex)=>{
    face(vertices,color,tex);
    const flat=vertices.map(([x,y,z])=>[x,z]),[a,b,c]=flat;
    const signed=side(a,b,c),xs=flat.map(v=>v[0]),zs=flat.map(v=>v[1]);
    const x0=Math.min(...xs),x1=Math.max(...xs),z0=Math.min(...zs),z1=Math.max(...zs);
    const place=p=>{
      const h=(side(b,c,p)*vertices[0][1]+side(c,a,p)*vertices[1][1]+side(a,b,p)*vertices[2][1])/signed;
      return [p[0],h+.035,p[1]];
    };
    for(const t of triangles){
      if(t.x1<x0||t.x0>x1||t.z1<z0||t.z0>z1)continue;
      let poly=t.points;
      for(let i=0;i<3 && poly.length;i++){
        const l=flat[i],r=flat[(i+1)%3],next=[];
        for(let j=0;j<poly.length;j++){
          const p=poly[j],q=poly[(j+1)%poly.length];
          const d=side(l,r,p)*Math.sign(signed),e=side(l,r,q)*Math.sign(signed);
          if(d>=0)next.push(p);
          if(d*e<0)next.push(mix(p,q,d/(d-e)));
        }
        poly=next;
      }
      if(area(poly)>0)poly.reverse();
      for(let j=1;j+1<poly.length;j++){
        if(Math.abs(side(poly[0],poly[j],poly[j+1]))>1e-7)
          face([poly[0],poly[j],poly[j+1]].map(place),t.color);
      }
    }
  };
}
export class SurveyedHouseBatch{
  constructor(){this.positions=[];this.colors=[];this.uv=[];this.lights=[];this.index=[];this.ids=[];}
  add(pin,record,y,night,{roofBuilder=buildRoof,wallBuilder=buildWalls}={}){
    const cs=Math.cos(pin.heading),sn=Math.sin(pin.heading),{positions,colors,uv,lights,index}=this;
    const face=(points,color,tex,light=0)=>{
      const start=positions.length/3,c=rgb(color);
      for(let i=0;i<points.length;i++){
        const [x,h,z]=points[i];positions.push(pin.x+cs*x-sn*z,y+h,-pin.s+sn*x+cs*z);
        colors.push(...c);uv.push(...(tex?.[i]??neutral));lights.push(light);
      }
      index.push(start,start+1,start+2);
      if(points.length===4)index.push(start,start+2,start+3);
    };
    const v=pin.variant,roof=housePlan(record),eave=[3.12,3.30,2.96,3.04][v];
    const pitch=[.34,.38,.36,.32][v],roofColor=record.aerial?.roofRGB??[0xa99d8e,0x99958b,0xb39f88,0x858983][v];
    if(record.aerial?.roofOutline){
      paving(record.rings[0],.075,0xb5ae9d,face);
      if(record.aerial.terrace)paving(record.aerial.terrace,.13,0xc4bfb0,face);
      if(record.aerial.pool)paving(record.aerial.pool,.145,record.aerial.poolColor,face);
    }
    const roofFace=record.aerial?.roofFields?.length?paintedRoof(record.aerial.roofFields,face):face;
    roofBuilder(roof,eave,pitch,roofColor,roofFace,buildRoof);
    wallBuilder(roof,eave,record,pin,night,face);
    for(const q of record.aerial?.screens??[])screenCage(q,face);
    this.ids.push(pin.oid);
  }
  geometry(){
    const g=new T.BufferGeometry();
    for(const [name,data,stride] of [['position',this.positions,3],['color',this.colors,3],['uv',this.uv,2],['roomLight',this.lights,1]])
      g.setAttribute(name,new T.Float32BufferAttribute(data,stride));
    g.setIndex(this.index);g.computeVertexNormals();g.computeBoundingSphere();return g;
  }
}

// Cross sections of the distance to the eave produce hips on projecting wings and
// valleys inside returns. Each section is shared by its two strips, including at
// a concave corner where a single span splits in two.
function buildRoof(ring,eave,pitch,color,face){
  const corners=[...new Set(ring.map(p=>p[0]))].sort((a,b)=>a-b),xs=[corners[0]];
  for(let i=1;i<corners.length;i++){
    const a=corners[i-1],b=corners[i],n=Math.ceil((b-a)/2.45);
    for(let j=1;j<=n;j++)xs.push(j===n?b:a+(b-a)*j/n);
  }
  const rows=xs.map(()=>new Map()),strips=[];
  const height=(x,z)=>eave+pitch*Math.sqrt(Math.min(...ring.map((a,i)=>dist2([x,z],a,ring[(i+1)%ring.length]))));
  function section(i,lo,hi){
    const row=rows[i],x=xs[i];
    const points=[],n=Math.max(2,2*Math.ceil((hi-lo)/1.8));
    for(let j=0;j<=n;j++){const z=j===n?hi:lo+(hi-lo)*j/n;points.push([x,height(x,z),z]);}
    // Straight slopes need only their endpoints. Preserve slope breaks to ~4 cm.
    function keep(a,b){
      row.set(points[a][2],points[a]);row.set(points[b][2],points[b]);
      let worst=.038,split;
      for(let j=a+1;j<b;j++){
        const delta=Math.abs(points[j][1]-points[a][1]-(points[b][1]-points[a][1])*(j-a)/(b-a));
        if(delta>worst){split=j;worst=delta;}
      }
      if(split!==undefined){keep(a,split);keep(split,b);}
    }
    keep(0,n);return [lo,hi];
  }
  for(let i=0;i<xs.length-1;i++){
    const x=xs[i],end=xs[i+1],mid=(x+end)/2,intersections=[];
    for(let j=0;j<ring.length;j++){
      const a=ring[j],b=ring[(j+1)%ring.length];
      if((a[0]>mid)===(b[0]>mid))continue;
      const at=u=>a[1]+(b[1]-a[1])*(u-a[0])/(b[0]-a[0]);
      intersections.push([at(x),at(end)]);
    }
    intersections.sort((a,b)=>a[0]+a[1]-b[0]-b[1]);
    for(let j=0;j<intersections.length;j+=2){
      const a=intersections[j],b=intersections[j+1];
      strips.push([i,section(i,a[0],Math.max(a[0],b[0])),section(i+1,a[1],Math.max(a[1],b[1]))]);
    }
  }
  const sorted=rows.map(row=>[...row.values()].sort((a,b)=>a[2]-b[2]));
  const zMin=Math.min(...ring.map(p=>p[1])),zMax=Math.max(...ring.map(p=>p[1]));
  function triangle(a,b,c){
    const ux=b[0]-a[0],uz=b[2]-a[2],vx=c[0]-a[0],vz=c[2]-a[2];
    if(Math.abs(ux*vz-uz*vx)<1e-8)return;
    const alongX=Math.abs(ux*(c[1]-a[1])-vx*(b[1]-a[1]))>=Math.abs(uz*(c[1]-a[1])-vz*(b[1]-a[1]));
    const pts=[a,b,c],tex=pts.map(([x,h,z])=>[.015+.45*(alongX?(x-xs[0])/(xs.at(-1)-xs[0]):(z-zMin)/(zMax-zMin)),.018+Math.min(.43,(h-eave)*.102)]);
    face(pts,color,tex);
  }
  for(const [i,l,r] of strips){
    const within=(row,[a,b])=>row.filter(p=>p[2]>=a-1e-8&&p[2]<=b+1e-8);
    const left=within(sorted[i],l),right=within(sorted[i+1],r);
    let a=0,b=0;
    while(a<left.length-1||b<right.length-1){
      if(b===right.length-1||a<left.length-1&&(left[a+1][2]-l[0])*(r[1]-r[0])<=(right[b+1][2]-r[0])*(l[1]-l[0])){
        triangle(left[a],left[a+1],right[b]);a++;
      }else{triangle(left[a],right[b+1],right[b]);b++;}
    }
  }
}

function buildWalls(ring,eave,record,pin,night,face){
  const style=pin.variant,wall=[0xe7d7be,0xd9dfcd,0xebd8c3,0xe0dfd5][style],trim=0xe4dfcc;
  const edge=record.waterfront.edge.map(i=>record.rings[0][i]),water=record.waterfront.shore;
  const inset=ring.map((p,i)=>{
    const a=normal(ring[(i+ring.length-1)%ring.length],p),b=normal(p,ring[(i+1)%ring.length]);
    const m=.30/Math.max(.55,1+a[0]*b[0]+a[1]*b[1]);
    return [p[0]-m*(a[0]+b[0]),p[1]-m*(a[1]+b[1])];
  });
  const patios=[...record.aerial?.screens??[],...record.aerial?.nonRoof??[]];
  for(let i=0;i<ring.length;i++){
    const a=inset[i],b=inset[(i+1)%ring.length],oa=ring[i],ob=ring[(i+1)%ring.length],n=normal(oa,ob),len=length(a,b);
    const p=(t,h,d=0)=>[a[0]+(b[0]-a[0])*t/len+n[0]*d,h,a[1]+(b[1]-a[1])*t/len+n[1]*d];
    const strip=(l,r,lo,hi,col,d=0,tex,lit)=>{if(r-l>.003&&hi>lo)face([p(r,lo,d),p(l,lo,d),p(l,hi,d),p(r,hi,d)],col,tex,lit);};
    const mid=mix(a,b,.5),patio=patios.some(q=>q.some((c,j)=>dist2(mid,c,q[(j+1)%q.length])<.95**2));
    const waterFace=dist2(mid,...edge)<1.0||n[0]*(water[0]-mid[0])+n[1]*(water[1]-mid[1])>2;
    const pt=(a,y)=>[a[0],y,a[1]];
    face([pt(ob,eave),pt(oa,eave),pt(oa,eave-.19),pt(ob,eave-.19)],0xc9c2ad);
    face([pt(ob,eave-.19),pt(oa,eave-.19),pt(a,eave-.22),pt(b,eave-.22)],0x827d70);
    if(len<.01)continue;
    const top=eave-.20;
    strip(0,len,-.18,.23,0xa09c8d);
    strip(0,len,top-.19,top,0xb2ad9c);
    const stucco=(l,r,lo,hi)=>strip(l,r,lo,hi,wall,0,[[.454,.535],[.026,.535],[.026,.925],[.454,.925]]);
    const count=len<3.6?0:Math.min(waterFace?3:2,Math.max(1,Math.floor(len/(waterFace?5.8:7))));
    const sill=patio ? .30 : waterFace ? .76 : 1.04,head=Math.min(top-.31,2.37);
    let end=0;
    for(let j=0;j<count;j++){
      const span=len/count,c=(j+.5)*span,w=Math.min(patio?3.9:waterFace?2.8:1.86,span*.68),l=c-w/2,r=c+w/2;
      stucco(end,l,.23,top-.19);stucco(l,r,.23,sill);stucco(l,r,head,top-.19);
      const back=patio?-.51:-.21,frame=style%2?0xb9c1b5:0xe4daca;
      // The sloped return incorporates the outer trim and the recessed sash in
      // one surface per side. No coplanar painted strips over the glass.
      const gl=l+.085,gr=r-.085,gb=sill+.075,gt=head-.085;
      face([p(l,sill),p(l,head),p(gl,gt,back),p(gl,gb,back)],frame);
      face([p(r,head),p(r,sill),p(gr,gb,back),p(gr,gt,back)],frame);
      face([p(l,head),p(r,head),p(gr,gt,back),p(gl,gt,back)],0x8a877a);
      face([p(r,sill),p(l,sill),p(gl,gb,back),p(gr,gb,back)],trim);
      const lit=night&&((record.oid+3*i+j)%7===0);
      const glass=lit?0xe2c6a4:0x8babb1;
      strip(gl,c-.044,gb,gt,glass,back,[[.742,.544],[.516,.544],[.516,.96],[.742,.96]],lit ? .40 : 0);
      strip(c-.044,c+.044,gb,gt,frame,back);
      strip(c+.044,gr,gb,gt,glass,back,[[.972,.544],[.746,.544],[.746,.96],[.972,.96]],lit ? .40 : 0);
      end=r;
    }
    stucco(end,len,.23,top-.19);
  }
}

// Ear-clipping retains concave pool and terrace corners on the surveyed lots.
function paving(ring,height,color,face){
  const points=contour(ring),loop=points.map(([x,z])=>new T.Vector2(x,z));
  for(const [a,b,c] of T.ShapeUtils.triangulateShape(loop,[]))
    face([c,b,a].map(i=>[points[i][0],height,points[i][1]]),color);
}

// Slender aluminium cage around the positively identified framed area. The mesh
// is open between the members, including the view through to the recessed wall.
function screenCage(points,face){
  const q=contour(points),frame=0x616561,light=0x8d9187;
  if(length(q[0],q[1])<length(q[1],q[2]))q.push(q.shift());
  const p=(q,y)=>[q[0],y,q[1]],cap=2.30,peak=2.77;
  function rail(a,b,r,color){
    const axis=new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize();
    const u=new T.Vector3().crossVectors(axis,Math.abs(axis.y)<.95?new T.Vector3(0,1,0):new T.Vector3(1,0,0)).normalize().multiplyScalar(r);
    const v=new T.Vector3().crossVectors(axis,u);
    const offsets=[u,v,u.clone().negate(),v.clone().negate()];
    const pt=(q,o)=>[q[0]+o.x,q[1]+o.y,q[2]+o.z];
    offsets.forEach((o,i)=>{const n=offsets[(i+1)%4];face([pt(a,o),pt(a,n),pt(b,n),pt(b,o)],color);});
  }
  face(q.map(v=>p(v,.135)).reverse(),0xc0b9a8);
  const crest=(a,b)=>p(mix(a,b,.5),peak);
  const n=Math.ceil(length(q[0],q[1])/2.75);
  for(let i=0;i<=n;i++){
    const a=mix(q[0],q[1],i/n),b=mix(q[3],q[2],i/n),top=crest(a,b);
    for(const end of [a,b]){
      rail(p(end,.14),p(end,cap),.041,frame);rail(p(end,cap),top,.043,light);
    }
  }
  for(let i=0;i<4;i++){
    const a=q[i],b=q[(i+1)%4];rail(p(a,1.03),p(b,1.03),.032,frame);rail(p(a,cap),p(b,cap),.045,frame);
  }
  rail(crest(q[0],q[3]),crest(q[1],q[2]),.045,light);
}
