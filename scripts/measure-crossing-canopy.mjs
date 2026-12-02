// Offline depth test of the production instances, county roofs and race sign.
// Terrain and fitted foliage occlude the structures. Sprays use their whole
// triangle envelope; the pixel shader's sub-leaf gaps require a parent capture.
// Raster units are source pixels / 4. No WebGL, screenshots or scratch images.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.js';
import {createWorld} from '../app/world.js';
import {setCrossingCamera} from '../app/crossing-camera.js';
import course from '../data/eureka.json' with {type:'json'};
import obs from '../data/authoring/eureka-canopy.json' with {type:'json'};

T.TextureLoader.prototype.load=()=>new T.Texture();
globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},strokeRect(){},fillText(){},drawImage(){}})})};
const W=330,H=440,scene=new T.Scene(),camera=new T.PerspectiveCamera(60,W/H,.08,1250);
const world=createWorld(scene,course,{billboard:'empty'});
const geomMatrix=new T.Matrix4(),viewMatrix=new T.Matrix4(),point=new T.Vector4();
const lane=10;
function bounds(mesh,matrix) {
  const p=mesh.geometry.attributes.position;
  const v=new T.Vector3();let min=Infinity,max=-Infinity;
  for(let j=0;j<p.count;j++) {
    v.fromBufferAttribute(p,j).applyMatrix4(matrix);
    assert(Number.isFinite(v.x+v.y+v.z),'Non-finite transformed foliage');
    min=Math.min(min,v.x);max=Math.max(max,v.x);
  }
  const s=-matrix.elements[14], rows=course.sections;
  const i=rows.findIndex(r=>r.s>=s),a=rows[i-1],b=rows[i];
  const mix=(s-a.s)/(b.s-a.s),mid=((a.left+a.right)*(1-mix)+(b.left+b.right)*mix)*.5;
  const side=matrix.elements[12]<mid?-1:1;
  assert(side<0?max<=mid-lane:min>=mid+lane,'Canopy crosses the riding lane');
  return mesh.geometry.index.count/3;
}
function raster(mesh,matrix,kind,depth,owner) {
  geomMatrix.multiplyMatrices(viewMatrix,matrix);
  const g=mesh.geometry,p=g.attributes.position,idx=g.index?.array;
  const projected=new Float64Array(p.count*3);
  for(let i=0;i<p.count;i++) {
    point.set(p.getX(i),p.getY(i),p.getZ(i),1).applyMatrix4(geomMatrix);
    projected[i*3]=W*(.5+.5*point.x/point.w); projected[i*3+1]=H*(.5-.5*point.y/point.w);
    projected[i*3+2]=1/point.w;
  }
  for(let t=0;t<(idx?.length??p.count);t+=3) {
    const a=(idx?.[t]??t)*3,b=(idx?.[t+1]??(t+1))*3,c=(idx?.[t+2]??(t+2))*3;
    const xa=projected[a],xb=projected[b],xc=projected[c],ya=projected[a+1],yb=projected[b+1],yc=projected[c+1];
    const za=projected[a+2],zb=projected[b+2],zc=projected[c+2];
    if(Math.min(za,zb,zc)<=0) continue;
    const u=xb-xa,v=yb-ya,q=xc-xa,r=yc-ya,den=u*r-v*q;
    if(Math.abs(den)<1e-8) continue;
    // In the county geometry roof triangles rise upward. The exterior walls
    // have constant horizontal normal and include the fascia immediately below.
    const id=kind===2 && Math.abs((p.getX(a/3)-p.getX(b/3))*(p.getZ(c/3)-p.getZ(b/3))
      -(p.getZ(a/3)-p.getZ(b/3))*(p.getX(c/3)-p.getX(b/3)))>1e-7?3:kind;
    for(let y=Math.max(0,Math.floor(Math.min(ya,yb,yc)));y<=Math.min(H-1,Math.ceil(Math.max(ya,yb,yc)));y++) {
      for(let x=Math.max(0,Math.floor(Math.min(xa,xb,xc)));x<=Math.min(W-1,Math.ceil(Math.max(xa,xb,xc)));x++) {
        const dx=x+.5-xa,dy=y+.5-ya,wb=(dx*r-dy*q)/den,wc=(u*dy-v*dx)/den;
        if(wb<0 || wc<0 || wb+wc>1) continue;
        const k=y*W+x,z=za+wb*(zb-za)+wc*(zc-za);
        if(z>depth[k]) {depth[k]=z;owner[k]=id;}
      }
    }
  }
}
function measure(shot) {
  if(shot==='approach') {
    camera.position.set(1,2.5,-505);camera.lookAt(0,1.7,-585);camera.fov=66;camera.aspect=16/9;
  } else {camera.aspect=W/H;setCrossingCamera(camera,course,shot);}
  camera.updateProjectionMatrix();camera.updateMatrixWorld();
  for(let i=0;i<9;i++) world.update(0,camera);
  scene.updateMatrixWorld(true);viewMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const owner=new Uint8Array(W*H),depth=new Float64Array(owner.length), matrix=new T.Matrix4();
  const counts=()=>Array.from({length:4},(_,i)=>owner.reduce((n,k)=>n+Number(k===i+1),0));
  scene.traverseVisible(m=>{
    if(m.name==='Race billboard') raster(m,m.matrixWorld,4,depth,owner);
    if(m.name==='County residential footprints') raster(m,m.matrixWorld,2,depth,owner);
    if(m.material?.map?.isCanvasTexture && m.parent?.name.startsWith('Banks ') && !m.isInstancedMesh)
      raster(m,m.matrixWorld,5,depth,owner);
  });
  const before=counts();
  let triangles=0,instances=0;
  scene.traverseVisible(m=>{
    if(!m.name.startsWith('crossing-')) return;
    assert(m.material.side===T.DoubleSide && m.material.vertexColors && m.instanceColor);
    for(let i=0;i<m.count;i++) {
      m.getMatrixAt(i,matrix);matrix.premultiply(m.matrixWorld);
      triangles+=bounds(m,matrix);instances++;
      raster(m,matrix,1,depth,owner);
    }
  });
  const after=counts();
  if(process.argv.includes('--detail') && shot!=='approach') {
    const residual={};
    owner.forEach((v,i)=>{
      if(v!==2 && v!==3 && v!==4) return;
      const x=i%W, y=Math.floor(i/W), key=[v,Math.floor(x/20)*80].join(' / ');
      const b=residual[key]??=[0,H,0];b[0]++;b[1]=Math.min(b[1],y);b[2]=Math.max(b[2],y);
    });
    console.log(shot,residual);
  }
  assert(after[0]>0 && instances>0);
  const result={shot,instances,triangles,canopyPixels:after[0],wallPixels:[before[1],after[1]],
    roofPixels:[before[2],after[2]],signPixels:[before[3],after[3]]};
  if(obs.views[shot]) {
    const view=obs.views[shot],errors=[];
    for(const [px,sky] of view.profile) {
      const x=Math.floor((px+view.registrationPx[0])/4);
      if(x<0 || x>=W || Math.abs(px-view.vanishingPointPx[0])<130) continue;
      const y=Array.from({length:H},(_,i)=>i).find(i=>owner[i*W+x]===1);
      if(y!=null) errors.push(Math.abs((y+.5)*4-view.registrationPx[1]-sky));
    }
    assert(errors.length>=40);
    errors.sort((a,b)=>a-b);
    result.columns=errors.length;result.medianSkyErrorPx=+errors[Math.floor(errors.length/2)].toFixed(1);
    result.p90SkyErrorPx=+errors[Math.floor(errors.length*.9)].toFixed(1);
  }
  return result;
}
try {
  console.log(JSON.stringify(['E1','E2','approach'].map(measure),null,2));
} finally {world.dispose();}
