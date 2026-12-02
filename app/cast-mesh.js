import * as THREE from '../vendor/three.module.js';

const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78, metalness: .04 });
const pigments = new Map();
function pigment(hex) {
  if (!pigments.has(hex)) pigments.set(hex, new THREE.Color(hex));
  return pigments.get(hex);
}
export const v = (x,y,z) => new THREE.Vector3(x,y,z);
export const point = a => new THREE.Vector3(...a);

// Counterclockwise octagonal outlines. Clipped corners leave broad planes for
// cheekbones, cloth, soles and trim. Hard normals preserve each cut in the light.
function outline(x,y,z,w,d,cut=.25) {
  return [[-w*(1-cut),d],[w*(1-cut),d],[w,d*(1-cut)],[w,-d*(1-cut)],
    [w*(1-cut),-d],[-w*(1-cut),-d],[-w,-d*(1-cut)],[-w,d*(1-cut)]]
    .map(([dx,dz]) => v(x+dx,y,z+dz));
}
export class Batch {
  constructor() { this.positions=[]; this.colors=[]; this.indices=[]; }
  face(points, color) {
    const base=this.positions.length/3, c=pigment(color);
    for (const p of points) { this.positions.push(p.x*.01,p.y*.01,p.z*.01); this.colors.push(c.r,c.g,c.b); }
    for (let i=1;i+1<points.length;i++) this.indices.push(base,base+i,base+i+1);
  }
  solid(rings, color, paint) {
    this.face([...rings[0]].reverse(),color);
    for (let j=1;j<rings.length;j++) {
      const a=rings[j-1], b=rings[j];
      for(let i=0;i<a.length;i++) {
        const n=(i+1)%a.length;
        this.face([a[i],a[n],b[n],b[i]],paint?.(j-1,i) || color);
      }
    }
    this.face(rings.at(-1),color);
  }
  // Retain a geometric registration for the closed shell while its source
  // rings are available. Other solids in the same painted batch are fittings.
  hull(rings,color,paint) {
    const firstVertex=this.positions.length/3,firstIndex=this.indices.length;
    this.solid(rings,color,paint);
    const vertexCount=this.positions.length/3-firstVertex,indexCount=this.indices.length-firstIndex;
    const byPoint=new Map();
    for(let i=firstVertex;i<firstVertex+vertexCount;i++)
      byPoint.set([this.positions[3*i],this.positions[3*i+1],this.positions[3*i+2]].join(','),i);
    const stations=rings.map(ring=>ring.map(p=>byPoint.get([p.x*.01,p.y*.01,p.z*.01].join(','))));
    return {firstVertex,vertexCount,firstIndex,indexCount,stations};
  }
  // Sections are [height, half-width, half-depth, centre-z, centre-x].
  loft(sections,color,cut=.25,paint) {
    this.solid(sections.map(([y,w,d,z=0,x=0])=>outline(x,y,z,w,d,cut)),color,paint);
  }
  box(x,y,z,w,h,d,color,rx=0,ry=0,rz=0) {
    const e=new THREE.Euler(rx,ry,rz), centre=v(x,y,z);
    const rings=[-h/2,h/2].map(hy => [[-w/2,d/2],[w/2,d/2],[w/2,-d/2],[-w/2,-d/2]]
      .map(([hx,hz])=>v(hx,hy,hz).applyEuler(e).add(centre)));
    this.solid(rings,color);
  }
  // Tapered cross sections perpendicular to a bone. Local width runs across
  // the limb, even at a bent elbow or knee.
  limb(from,to,sections,color,paint,profile) {
    const a=point(from), b=point(to), axis=b.clone().sub(a).normalize();
    const ref=Math.abs(axis.x)>.94 ? v(0,0,1) : v(1,0,0);
    const z=ref.clone().cross(axis).normalize(), x=axis.clone().cross(z);
    this.solid(sections.map(([t,w,d])=>{
      const center=a.clone().lerp(b,t);
      if(profile) return profile.map(([u,v])=>center.clone().addScaledVector(x,w*u).addScaledVector(z,d*v));
      return outline(0,0,0,w,d,.3).map(p=>center.clone().addScaledVector(x,p.x).addScaledVector(z,p.z));
    }),color,paint);
  }
  rod(a,b,w,d,color) { this.limb(a,b,[[0,w/2,d/2],[1,w/2,d/2]],color); }
  line(points,w,d,color) {
    for(let i=1;i<points.length;i++) this.rod(points[i-1],points[i],w,d,color);
  }
  mesh(name,finish=material) {
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.positions,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));
    g.setIndex(this.indices); g.computeVertexNormals(); g.computeBoundingSphere();
    const mesh=new THREE.Mesh(g,finish);
    mesh.name=name; mesh.castShadow=true; mesh.receiveShadow=true;
    return mesh;
  }
}

export function joint(parent,name,x,y,z) {
  const g=new THREE.Group(); g.name=name; g.position.set(x*.01,y*.01,z*.01); parent.add(g); return g;
}
// Rectilinear bas relief for embroidery, jacket patches, crests and printing.
// Runs of adjacent stitches share a single block.
export function motif(b,rows,palette,x,y,z,p,back=false,depth=.55) {
  const facing=back ? -1 : 1;
  rows.forEach((row,j)=>{
    for(let i=0;i<row.length;) {
      const char=row[i]; let end=i+1;
      while(end<row.length && row[end]===char) end++;
      if(palette[char]) b.box(x+facing*((i+end)/2-row.length/2)*p,y+((rows.length-1)/2-j)*p,z,
        (end-i)*p,p,depth,palette[char]);
      i=end;
    }
  });
}
