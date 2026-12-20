// Additional city polygons in the same local metre frame as Eureka. The
// original home canal and its two mouths keep their detailed survey meshes.
import * as T from '../vendor/three.module.js';
import {stillWaterY} from './canal-levels.js';

const original=new Set(['city:2113:0','city:2113:2','city:2534:0','city:2735:1']);

// Slice along the longer axis. Preserve every city vertex, including the
// concave edges of Laurel Lake. Individual strips can have several wet spans.
function surface(ring,shelter){
  const xs=ring.map(p=>p[0]),ss=ring.map(p=>p[1]);
  const east=Math.max(...xs)-Math.min(...xs)>Math.max(...ss)-Math.min(...ss);
  const points=ring.map(([x,s])=>east?[-s,x]:[x,s]);
  const stations=[...new Set(points.map(p=>p[1]))].sort((a,b)=>a-b);
  const edges=points.map((p,i)=>[p,points[(i+1)%points.length]]);
  const at=([[x,s],[u,v]],y)=>x+(u-x)*(y-s)/(v-s);
  const xyz=[],indices=[],light=[];
  for(let i=1;i<stations.length;i++){
    const a=stations[i-1],b=stations[i],mid=(a+b)/2;
    const hits=edges.filter(([p,q])=>(p[1]<mid)!==(q[1]<mid)).sort((p,q)=>at(p,mid)-at(q,mid));
    for(let k=0;k<hits.length;k+=2){
      const left=hits[k],right=hits[k+1];
      const width=Math.max(at(right,a)-at(left,a),at(right,b)-at(left,b));
      const cols=Math.max(1,Math.ceil(width/2.9));
      const rows=Math.ceil(Math.max(b-a,Math.abs(at(left,b)-at(left,a)),Math.abs(at(right,b)-at(right,a)))/3);
      for(let j=0;j<=rows;j++){
        const y=a+(b-a)*j/rows,lo=at(left,y),hi=at(right,y);
        for(let n=0;n<=cols;n++){
          const u=lo+(hi-lo)*n/cols,x=east?y:u,z=east?u:-y;
          const l=xyz.length/3;
          xyz.push(x,stillWaterY,z);
          light.push(Math.round(255*shelter.shade(x,z)*T.MathUtils.smoothstep(Math.min(u-lo,hi-u),.4,7.5)));
          if(n && j)indices.push(l-cols-2,l-cols-1,l-1,l-cols-1,l,l-1);
        }
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('bankLight',new T.Uint8BufferAttribute(light,1,true));
  g.setIndex(indices);
  return g;
}

// Adjacent rings traverse the shared edge in opposite directions. Cancel
// those pairs before growing a bank so the turns stay completely open.
function perimeters(polygons){
  const edges=new Map();
  for(const polygon of polygons){
    const [ring]=polygon.rings;
    for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length];
      if(!edges.delete(b+'|'+a))edges.set(a+'|'+b,[a,b]);
    }
  }
  const next=new Map([...edges.values()].map(([a,b])=>[String(a),b]));
  const paths=[];
  for(const [start] of edges.values()){
    if(!next.has(String(start)))continue;
    const path=[start];
    let p=start;
    while(next.has(String(p))){
      const q=next.get(String(p));
      next.delete(String(p));
      path.push(q);
      p=q;
    }
    paths.push(path);
  }
  return paths;
}

// At jump height the rear parcels and the gaps between the two road
// shoulders are visible beyond the 64 m bank profiles. Cut all the water
// out of a single low ground mesh, including the untouched home reaches.
export function inlandGround(atlas){
  const holes=perimeters(atlas.water).map(ring=>ring.slice(0,-1).map(p=>new T.Vector2(...p)));
  const bounds=new T.Box2().setFromPoints(holes.flat()).expandByScalar(600);
  const {min:a,max:b}=bounds;
  const frame=[a,new T.Vector2(b.x,a.y),b,new T.Vector2(a.x,b.y)];
  const triangles=T.ShapeUtils.triangulateShape(frame,holes);
  const position=[],color=[],uv=[],earth=new T.Color(0x74764c);
  for(const {x,y:s} of [...frame,...holes.flat()]){
    const k=1.08+.17*Math.cos(x*.037-s*.023);
    position.push(x,stillWaterY-.05,-s);
    color.push(earth.r*k,earth.g*k,earth.b*k);
    uv.push(x*.052-s*.015,-s*.047-x*.008);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(position,3));
  g.setAttribute('color',new T.Float32BufferAttribute(color,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(triangles.flat());
  g.computeVertexNormals();
  return g;
}

export function extraReaches(atlas,shelter,water){
  const extra=atlas.water.filter(p=>!original.has(p.id));
  for(const p of extra)water(p.name,surface(p.rings[0],shelter),p.id);
  const paths=perimeters(extra).map(path=>path.map(([x,s])=>[x,-s]));
  // The old detailed north/south transects begin at s=0. Continue the two
  // edges of their actual southern cap back to the new street jump.
  const home=atlas.water.find(p=>p.id==='city:2113:2').rings[0];
  for(const side of [-1,1]){
    const edge=home.filter(([x,s])=>x*side>0 && s<13).sort((a,b)=>a[1]-b[1]);
    const i=edge.findIndex(p=>p[1]>=0),[x,s]=edge[i-1],[u,v]=edge[i];
    const path=edge.slice(0,i).map(([x,s])=>[x,-s]);
    path.push([x-s*(u-x)/(v-s),0]);
    paths.push(side>0?path:path.reverse());
  }
  return paths;
}

// Local u follows the street. v runs across the asphalt. The 2025
// orthophotos show a divided road at Kismet and one narrow paved strip
// at each of the two east-west canal crossings. Keep the three bridges
// in their own existing draws. No change to the motor's lip or flight.
export function streetDeck(model,{x,s,across,span}){
  const divided=!across;
  const pt=(u,y,v)=>across?[x+v,y,-s+u]:[x+u,y,-s+v];
  const box=(u,v,y,w,d,h,tint)=>model.box(...pt(u,y,v),across?d:w,h,across?w:d,tint);
  const strip=(u,v,w,d,y,tint)=>{
    const a=u-w/2,b=u+w/2,c=v-d/2,e=v+d/2;
    const quad=[pt(a,y,e),pt(b,y,e),pt(b,y,c),pt(a,y,c)];
    model.face(across?quad.reverse():quad,tint);
  };
  const edge=divided?10.15:3.35;
  const rim=span/2-3.2;
  // Under the two road edges are grass aprons and a narrower
  // concrete headwall at the water. Leave the receiving bank visible.
  box(0,0,.23,84,2*rim,.82,0x7b794d);
  for(const side of [-1,1]){
    box(0,side*(edge+.16),.701,84,.33,.05,0xaaa18a);
    const bed=rim-edge-.32;
    for(let i=-15;i<15;i++){
      const green=.5+.24*Math.cos(i*1.24+x)+.2*Math.sin(i*.49+side);
      strip((i+.5)*2.8,side*(rim-bed/2),2.8,bed,.69,
        new T.Color(0x706747).lerp(new T.Color(0x8d934f),green));
    }
    for(let i=-5;i<5;i++){
      const u=(i+.5)*3;
      box(u,side*(rim-.63),.72,2.97,1.24,.18,i%3?0xb2a48e:0xa39880);
      strip(u,side*(rim-1.44),3,.35,.705,0x504a38);
    }
    // Galvanized rail and the shaded foot of the retaining wall.
    const v=side*(edge+.68);
    strip(0,v,30,.63,.715,0x4c4839);
    for(let i=-7;i<=7;i++)box(2.05*i,v,1.053,.105,.13,.69,0x72716a);
    box(0,v,1.33,29,.095,.18,0xb2b8b1);
    box(0,v,1.44,29,.13,.045,0xe1dfd6);
    for(const i of [-1,1])box(i*14.4,v,1.33,.22,.2,.25,0xf2b84d);
  }
  for(const center of divided?[-6.5,6.5]:[0]){
    const half=divided?3.65:3.35;
    box(0,center,.665,84,half*2,.085,0x85837d);
    for(let i=-12;i<12;i++){
      const u=(i+.5)*3.5;
      strip(u,center,3.5,half*2,.711,new T.Color(0x878784).multiplyScalar(1+.045*Math.sin(i*3.4+s)));
    }
    for(const side of [-1,1]){
      strip(0,center+side*(half-.12),84,.14,.721,0x6b675d);
      if(divided)strip(0,center+side*(half-.36),84,.1,.723,side*center>0?0xe1dfd4:0xe5bd79);
    }
    if(divided)for(let n=-40;n<=40;n+=8)strip(n,center,3.25,.12,.723,0xe4e2d5);
  }
  if(divided){
    box(0,0,.69,84,5.69,.12,0x88864e);
    for(const side of [-1,1])box(0,side*2.74,.776,84,.21,.13,0xc1b9a7);
  }
  const geometry=model.geometry(),p=geometry.attributes.position,uv=[];
  for(let i=0;i<p.count;i++)uv.push(p.getX(i)*.19+p.getY(i)*.22,p.getZ(i)*.19);
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  // The shared granular bank texture multiplies linear vertex colors.
  const color=geometry.attributes.color;
  for(let i=0;i<color.count;i++)color.setXYZ(i,color.getX(i)*1.8,color.getY(i)*1.93,color.getZ(i)*2.28);
  return geometry;
}
