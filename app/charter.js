import * as T from '../vendor/three.module.js';
// A local center-console at idle speed. Hull stations flare above the chine.
export function charter(scene,origin) {
 const boat=new T.Group(),vertices=[],normals=[],colors=[],col=new T.Color();
 const face=(a,b,c,tint)=>{const norm=new T.Vector3().subVectors(new T.Vector3(...b),new T.Vector3(...a)).cross(new T.Vector3().subVectors(new T.Vector3(...c),new T.Vector3(...a))).normalize();col.set(tint);for(const p of [a,b,c]){vertices.push(...p);normals.push(norm.x,norm.y,norm.z);colors.push(col.r,col.g,col.b)}};
 const quad=(a,b,c,d,color)=>{face(a,b,c,color);face(c,d,a,color)};
 const stations=[[-4.2,.02,1.19],[-3.35,.85,1.12],[-2.2,1.28,.95],[.2,1.43,.90],[2.62,1.37,.83],[3.70,1.22,.79]];
 for(let i=1;i<stations.length;i++){const[a,w,h]=stations[i-1],[z,v,k]=stations[i];for(const side of [-1,1]){
  const row=(s,width,top)=>[[0,-.31,s],[side*width*.80,-.04,s],[side*width*.96,top-.24,s],[side*width,top-.14,s],[side*width,top,s],[0,top,s]];
  const p=row(a,w,h),q=row(z,v,k);['#667f80','#e4e4d3','#277080','#faf4de','#d1c6a5'].forEach((color,j)=>quad(p[j],p[j+1],q[j+1],q[j],color))
 }}
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 boat.add(new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.36})));
 const blocks=[],matrix=new T.Object3D();function box(x,y,z,w,h,d,color,tilt=0){matrix.position.set(x,y,z);matrix.rotation.set(tilt,0,0);matrix.scale.set(w,h,d);matrix.updateMatrix();blocks.push([matrix.matrix.clone(),color])}
 box(0,1.32,.2,1.55,.92,1.22,'#e4e0c7');box(0,1.96,-.31,1.45,.63,.11,'#476e72',-.12);
 box(0,1.61,1.45,1.83,.27,.69,'#d9ba8d');box(0,1.82,1.75,1.83,.51,.13,'#dfc597');
 for(const side of [-1,1]){for(const z of [-.86,1.38])box(side*.97,2.14,z,.067,2.46,.067,'#a4bdba');
 box(side*.40,3.20,-.16,.053,2.7,.056,'#49564f',-.52);box(side*.41,.68,3.79,.48,1.24,.59,'#313e40')}
 box(0,3.35,.28,2.38,.105,3.27,'#d9e0ce');box(0,3.43,.28,2.24,.09,3.16,'#39a1a6');
 box(0,3.56,-.12,.83,.22,.31,'#ededde');box(.35,3.72,.81,.038,.72,.038,'#a8aaa0');
 box(0,1.44,-2.32,1.12,.75,1.04,'#e9dfc1');box(0,1.7,-2.02,1.22,.14,1.05,'#cdb58d');
 const inst=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.52}),blocks.length);
 blocks.forEach(([m,c],i)=>{inst.setMatrixAt(i,m);inst.setColorAt(i,new T.Color(c))});boat.add(inst);scene.add(boat);
 return t=>{const phase=t*.038;boat.position.set(origin+10.3+1.20*Math.sin(phase),.035*Math.sin(t*1.44),-53.5-.92*Math.cos(phase));boat.rotation.set(.011*Math.cos(t),.94+.06*Math.sin(phase),.018*Math.sin(t*1.57))};
}
