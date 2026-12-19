import {seawallCapY} from './canal-levels.js';
import * as T from '../vendor/three.module.js';

import {commercialBerths, commercialBerthParts, commercialGrade as grade} from './wet-structures.js';
const tau = Math.PI * 2;
const up = new T.Vector3(0, 1, 0);
const local = (x, z, yaw = 0) => ({x, z, yaw});
const pair = (a, b, t) => [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t];
const atHeight = ([x,z], y) => [x,y,z];

function contains(ring,x,z) {
  let odd=false;
  for (let j=ring.length-1,i=0; i<ring.length; j=i++) {
    const [ax,az]=ring[j], [bx,bz]=ring[i];
    if ((az>z)!==(bz>z) && x<ax+(bx-ax)*(z-az)/(bz-az)) odd=!odd;
  }
  return odd;
}

function edges(ring) {
  const area=ring.slice(1).reduce((sum,b,i)=>sum+ring[i][0]*b[1]-b[0]*ring[i][1],0);
  return ring.slice(1).map((b,i)=>{
    const a=ring[i],dx=b[0]-a[0],dz=b[1]-a[1];
    return {...local((a[0]+b[0])/2,(a[1]+b[1])/2,Math.atan2(dz*Math.sign(area),-dx*Math.sign(area))),
      length:Math.hypot(dx,dz), a,b};
  });
}

function flat(model, outline, y, tint) {
  const pts=outline.map(([x,z])=>new T.Vector2(x,z));
  if (pts[0].equals(pts.at(-1))) pts.pop();
  for (const tri of T.ShapeUtils.triangulateShape(pts,[]))
    model.face(tri.reverse().map(i=>[pts[i].x,y,pts[i].y]),tint);
}

function ribbon(model, a,b,width,y,color) {
  const dx=b[0]-a[0], dz=b[1]-a[1], d=Math.hypot(dx,dz);
  if (d<.001) return;
  const nx=-dz/d*width*.5,nz=dx/d*width*.5;
  model.face([[a[0]+nx,y,a[1]+nz],[b[0]+nx,y,b[1]+nz],[b[0]-nx,y,b[1]-nz],[a[0]-nx,y,a[1]-nz]],color);
}

// Metres in a facade's frame. +Z points out of the building on either winding.
function world(f,x,y,z) {
  const c=Math.cos(f.yaw),s=Math.sin(f.yaw);
  return new T.Vector3(f.x+x*c+z*s,grade+y,f.z-x*s+z*c);
}

// Folded sheet profiles are shared by the whole property. Each fold has its
// own crown, sloping face and dark return, with continuous tracks at the jambs.
function shutterSheet(folds) {
  const pos=[],colors=[],indices=[];
  for(let j=0;j<folds;j++) {
    const profile=[[0,0,.64],[.12,.04,.85],[.69,.039,1],[.85,.008,.91],[1,0,.66]];
    for(let k=1;k<profile.length;k++) {
      const b=pos.length/3;
      for(const [t,z,shade] of [profile[k-1],profile[k]]) for(const x of [-.5,.5]) {
        pos.push(x,(t+j)/folds-.5,z);colors.push(shade,shade,shade);
      }
      indices.push(b,b+1,b+2,b+1,b+3,b+2);
    }
  }
  const g=new T.BufferGeometry();g.name='shutters '+folds;
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();
  return g;
}

function fixtures(root) {
  const boxGeo=new T.BoxGeometry(), pipeGeo=new T.CylinderGeometry(1,1,1,8);
  boxGeo.name='joinery';pipeGeo.name='tube';
  const paint=new T.MeshLambertMaterial();
  const metal=new T.MeshStandardMaterial({roughness:.51,metalness:.18});
  const shutters=new Map();
  const enamel=new T.MeshStandardMaterial({vertexColors:true,roughness:.47,metalness:.12});
  const bins=new Map(), transform=new T.Object3D(), color=new T.Color();
  function add(geometry,material,tint) {
    const {x,z}=transform.position;
    const key=geometry.name+'/'+Math.floor((x+55)/130)+'/'+Math.floor((z+40)/125);
    let bin=bins.get(key);
    if (!bin) {bin={geometry,material,items:[]};bins.set(key,bin);}
    transform.updateMatrix();
    bin.items.push([transform.matrix.clone(),tint]);
  }
  return {
    shutter(f,x,gap,w,top,tint) {
      const folds=Math.round((top-gap)/.245);
      if(!shutters.has(folds)) shutters.set(folds,shutterSheet(folds));
      transform.position.copy(world(f,x,(gap+top)*.5,-.11));
      transform.scale.set(w,top-gap,1);transform.rotation.set(0,f.yaw,0);
      add(shutters.get(folds),enamel,tint);
    },
    box(f,x,y,z,w,h,d,tint,turn=0) {
      transform.position.copy(world(f,x,y,z));
      transform.scale.set(w,h,d); transform.rotation.set(0,f.yaw+turn,0);add(boxGeo,paint,tint);
    },
    pipe(f,a,b,r,tint) {
      const start=world(f,...a),end=world(f,...b),v=end.clone().sub(start);
      if (v.lengthSq()<.000001) return;
      transform.position.copy(start).lerp(end,.5);
      transform.scale.set(r,v.length(),r); transform.quaternion.setFromUnitVectors(up,v.normalize());add(pipeGeo,metal,tint);
    },
    flush() {
      for (const [name,{geometry,material,items}] of bins) {
        const mesh=new T.InstancedMesh(geometry,material,items.length);
        items.forEach(([m,tint],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,color.set(tint));});
        mesh.name='Commercial '+name;mesh.computeBoundingSphere();root.add(mesh);
      }
    }
  };
}

// Cut each horizontal strip against the surveyed opening. All strip boundaries
// include shoreline knots, so a narrow return or junction gets its true shape.
// Metre-scaled grain on the poured panels, tidal crust and the ground behind them.
// Project each face in its own plane, including the narrow underside of the cap.
function groundFinish() {
  const size=128,pixels=new Uint8Array(size*size*4);
  let seed=5813;
  for(let j=0;j<size;j++) for(let i=0;i<size;i++) {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    const grit=seed/4294967296,vein=Math.sin(tau*i/size+1.4*Math.sin(tau*j/size));
    const tone=Math.round(229+8*vein+14*grit-(grit<.085?31:0));
    const at=(j*size+i)*4;
    pixels[at]=tone;pixels[at+1]=tone;pixels[at+2]=tone;pixels[at+3]=255;
  }
  const map=new T.DataTexture(pixels,size,size);
  map.wrapS=map.wrapT=T.RepeatWrapping;map.magFilter=T.LinearFilter;
  map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;map.needsUpdate=true;
  const mat=new T.MeshLambertMaterial({map,vertexColors:true,side:T.DoubleSide});
  mat.addEventListener('dispose',()=>map.dispose());
  return mat;
}

function texturedGround(g,mat) {
  const {position:p,normal:n}=g.attributes,uv=[];
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const face=Math.abs(n.getY(i))<.65;
    uv.push((face && Math.abs(n.getX(i))>.65?z:x)/2.8,(face?y:z)/2.8);
  }
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  return new T.Mesh(g,mat);
}

function mownGround(holes,natural,mat) {
  const x0=-620,x1=620,z0=-650,z1=300;
  const levels=new Set([z0,z1]), segments=[];
  for(const ring of holes) for(let i=1;i<ring.length;i++){
    const a=ring[i-1],b=ring[i];
    levels.add(a[1]); levels.add(b[1]);
    if(a[1]!==b[1]) segments.push([a,b]);
  }
  for(let z=z0;z<z1;z+=z> -365 && z<115?5:24) levels.add(z);
  const rows=[...levels].sort((a,b)=>a-b),pos=[],colors=[],indices=[];
  const dark=new T.Color(natural?0x777c49:0x617a4a);
  const straw=new T.Color(natural?0xb6a874:0xa5a56b),tint=new T.Color();
  function vertex(x,z){
    const broad=Math.sin(x*.079+Math.sin(z*.14))+Math.sin(z*.093+x*.054)*.66;
    const cut=Math.sin(x*.41-z*.19+Math.sin(z*.27))*Math.cos(z*.35);
    tint.copy(dark).lerp(straw,T.MathUtils.clamp(.50+broad*.21+cut*.14,0,1));
    pos.push(x,grade,z);colors.push(tint.r,tint.g,tint.b);
  }
  for(let j=1;j<rows.length;j++) {
    const lo=rows[j-1],hi=rows[j],mid=(lo+hi)*.5;
    if(hi-lo<.000001) continue;
    const spans=[[x0,x0]];
    for(const [a,b] of segments) if((a[1]>mid)!==(b[1]>mid)) {
      const xAt=z=>a[0]+(b[0]-a[0])*(z-a[1])/(b[1]-a[1]);
      spans.push([xAt(lo),xAt(hi)]);
    }
    spans.push([x1,x1]);spans.sort((a,b)=>(a[0]+a[1])-(b[0]+b[1]));
    for(let k=1;k<spans.length;k+=2) {
      const [west,east]=spans.slice(k-1,k+1);
      const xMid=(west[0]+west[1])*.5, span=(east[0]+east[1])*.5-xMid;
      const stations=[0];
      for(const x of [-165,165]) if(x>xMid && x<xMid+span) stations.push((x-xMid)/span);
      stations.push(1);
      for(let section=1;section<stations.length;section++) {
        const start=stations[section-1],end=stations[section];
        const near=Math.abs(xMid+span*(start+end)*.5)<165 && mid> -365 && mid<115;
        const n=Math.max(1,Math.ceil((end-start)*span/(near?6.5:38)));
        for(let i=section===1?0:1;i<=n;i++) {
          const t=start+(end-start)*i/n,idx=pos.length/3;
          vertex(west[0]+(east[0]-west[0])*t,lo);vertex(west[1]+(east[1]-west[1])*t,hi);
          if(i) indices.push(idx-2,idx-1,idx,idx,idx-1,idx+1);
        }
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(indices);g.computeVertexNormals();
  return texturedGround(g,mat);
}

function offsetBank(ring,width) {
  const points=ring.slice(0,-1).map(p=>new T.Vector2(...p)),winding=Math.sign(T.ShapeUtils.area(points));
  function normal(a,b) {
    const v=b.clone().sub(a).normalize();
    return new T.Vector2(v.y,-v.x).multiplyScalar(winding);
  }
  const outer=points.map((p,i)=>{
    const a=normal(points[(i+points.length-1)%points.length],p),b=normal(p,points[(i+1)%points.length]);
    const n=a.add(b).normalize();
    return p.clone().addScaledVector(n,width/Math.max(.42,n.dot(b))).toArray();
  });
  return [...outer,outer[0]];
}

function banks(root,model,course,rand,mat) {
  const natural=course.commercial.kind==='storage',ring=course.polygons[0];
  const outer=offsetBank(ring,natural?2.7:.66);
  const holes=[outer];
  if(natural) holes.push([[-56,-249],[-20,-249],[-20,-73],[-56,-73],[-56,-249]]);
  const mesh=mownGround(holes,natural,mat);
  mesh.name='Measured canal opening and mown ground';root.add(mesh);

  const rubble=[0x716d50,0x8a8260,0x696d51,0x9e9677];
  for (let j=1;j<ring.length;j++) {
    const a=ring[j-1],b=ring[j],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const count=Math.max(1,Math.ceil(len/2.2));
    for(let k=0;k<count;k++) {
      const u=k/count,v=(k+1)/count,A=pair(a,b,u),B=pair(a,b,v);
      const C=pair(outer[j-1],outer[j],u),D=pair(outer[j-1],outer[j],v);
      const soil=natural && (A[0]<0 && A[1]<-59 || A[0]>0 && A[1]<-106 && A[1]>-140 || A[1]<-230);
      const strip=(off0,h0,off1,h1,low,high=low)=>{
        model.face([atHeight(pair(A,C,off0),h0),atHeight(pair(B,D,off0),h0),
          atHeight(pair(B,D,off1),h1),atHeight(pair(A,C,off1),h1)],low,high);
      };
      if (soil) {
        strip(0,-.34,.05,.16,0x393e2a,0x53543a);
        strip(.05,.16,.37,.63,0x615a3f,rubble[Math.floor(rand()*4)]);
        strip(.37,.63,1,grade,0x8d8853,0x8d985d);
        for(let h=0;h<7;h++) {
          const t=rand(),l=pair(A,B,t),r=pair(C,D,t),y=.4+rand()*.85;
          const pos=pair(l,r,(y*.76)**1.5),s=.11+rand()*.23;
          model.face([[pos[0]-s,y-.14,pos[1]],[pos[0]+s*.7,y-.13,pos[1]+s*.5],[pos[0],y+.11,pos[1]+s]],rubble[h%4]);
        }
      } else {
        const joint=(k%2===0), tint=joint?0xaea791:0xbab4a0;
        strip(0,-.42,0,.18,0x384c3d,0x6c7759);
        strip(0,.18,0,.38,0x6b7055,0x898a6a);
        // Tidal staining hangs at uneven levels across poured panel joints.
        const facePoint=(t,y,proud)=>{
          const l=pair(A,B,t),r=pair(C,D,t);
          return atHeight(pair(l,r,proud),y);
        };
        for(let q=0;q<4;q++) {
          const t=q*.25,lip=.22+rand()*.12,base=.04+rand()*.12;
          model.face([facePoint(t,base,-.012),facePoint(t+.25,base+.035,-.012),
            facePoint(t+.25,lip+.03,-.012),facePoint(t,lip,-.012)],0x566750,0x777b58);
        }
        if ((j+k)%5===1) {
          model.face([facePoint(.46,.66,-.014),facePoint(.53,.66,-.014),
            facePoint(.53,.74,-.014),facePoint(.46,.74,-.014)],0x535c51);
          model.face([facePoint(.44,.34,-.012),facePoint(.51,.34,-.012),
            facePoint(.52,.66,-.012),facePoint(.48,.66,-.012)],0x909178,0x737768);
        }
        strip(0,.38,0,1.12,tint,0xc9c2ac);
        strip(0,1.12,-.10,1.12,0x67695c);
        strip(-.10,1.12,-.10,seawallCapY,0xdad2ba);
        strip(-.10,seawallCapY,.54,seawallCapY,0xe1d8c2);
        strip(.54,seawallCapY,1,grade,0xc4b9a2,0xbabb99);
        if (!natural && a[1]<-235 && b[1]<-235) {
          // Form ties and mineral runoff beneath the coping of the terminal wall.
          const t=.27+.08*Math.sin(k*2.9), stop=.54+.17*Math.sin(k*3.8+j);
          model.face([facePoint(t,stop,-.009),facePoint(t+.020,stop,-.009),
            facePoint(t+.047,1.115,-.009),facePoint(t-.018,1.115,-.009)],0xa5a490,0x908c79);
          model.face([facePoint(t-.013,.91,-.016),facePoint(t+.020,.91,-.016),
            facePoint(t+.020,.966,-.016),facePoint(t-.013,.966,-.016)],0x696f61);
        }
        if (joint) {
          const e=pair(A,B,Math.min(.022/Math.max(len/count,.04),.3));
          const n=pair(A,C,-.013);
          model.face([[n[0],.23,n[1]],[e[0]+n[0]-A[0],.23,e[1]+n[1]-A[1]],
            [e[0]+n[0]-A[0],1.13,e[1]+n[1]-A[1]],[n[0],1.13,n[1]]],0x787a67);
        }
      }
    }
  }
}

const glyphs={
  A:'0e11111f111111',B:'1e11111e11111e',C:'0f10101010100f',D:'1e11111111111e',E:'1f10101e10101f',
  G:'0f10101711110f',H:'1111111f111111',I:'1f04040404041f',L:'1010101010101f',N:'11191915131311',
  O:'0e11111111110e',P:'1e11111e101010',R:'1e11111e141211',S:'0f10100e01011e',T:'1f040404040404',
  U:'1111111111110e',V:'11111111110a04',W:'1111111515150a','-':'0000000e000000'
};
function lettering(fit,f,text,cx,cy,z,p,tint) {
  const left=cx-(text.length*6-1)*p/2;
  [...text].forEach((ch,k)=>{
    const g=glyphs[ch];
    if (!g) return;
    for(let j=0;j<7;j++) {
      const bits=parseInt(g.slice(2*j,2*j+2),16);
      for(let n=0;n<5;) {
        if(!(bits&(16>>n))) {n++;continue;}
        const start=n++;
        while(n<5 && bits&(16>>n)) n++;
        fit.box(f,left+(k*6+(n+start)/2)*p,cy+(3-j)*p,z,(n-start)*p,p*1.014,.085,tint);
      }
    }
  });
}

function marquee(root,fit,f,storage) {
  const w=storage?17.7:15.9,h=storage?4.7:4.5,y=storage?7.48:8.61;
  const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=288;
  const c=canvas.getContext('2d');
  c.fillStyle=storage?'#14372e':'#11385b';c.fillRect(0,0,1024,288);
  c.fillStyle=storage?'#254c3c':'#185982';c.fillRect(0,0,1024,126);
  c.fillStyle=storage?'#ed8533':'#ffe15d';c.fillRect(18,130,988,5);
  c.textBaseline='middle';c.textAlign='center';c.lineJoin='round';
  function line(words,y,font,ink,width) {
    c.font=font;c.strokeStyle='#0c262f';c.lineWidth=8;
    c.strokeText(words,512,y+4,width);c.fillStyle=ink;c.fillText(words,512,y,width);
  }
  line(storage?'STOW-A-GATOR':'SPLASH N BASH',70,'italic 900 124px Arial, sans-serif',
    storage?'#fff4d5':'#ffe269',946);
  line(storage?'STORAGE':'CAR WASH',213,'900 149px Arial, sans-serif','#fffaf0',955);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const mat=new T.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.28,roughness:.54});
  mat.addEventListener('dispose',()=>map.dispose());
  const face=new T.Mesh(new T.PlaneGeometry(w-.28,h-.22),mat);
  face.name=storage?'Storage sign face':'Wash sign face';
  face.position.copy(world(f,0,y,.27));face.rotation.y=f.yaw;root.add(face);
  fit.box(f,0,y,0,w,h,.50,storage?0x43544b:0xe5ad2a);
  fit.box(f,0,y+h*.5,.01,w+.17,.13,.68,storage?0xc2c7af:0xffce4a);
  const base=storage?4.66:6.04,leg=y-h*.5-base;
  for(const x of [-w*.32,w*.32]) {
    fit.box(f,x,base+leg*.5,0,.21,leg,.31,0x66756e);
    fit.box(f,x,base+.05,0,.58,.10,.61,0x8b9892);
  }
}

function routeSurface(model,fit,layout) {
  for(const {surface,outline} of layout.pavement)
    flat(model,outline,grade+(surface==='asphalt'?.056:.082),surface==='asphalt'?0x626865:0xbbb9ab);
  for(const {path,width,mark} of layout.roads) for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    ribbon(model,a,b,width+1.3,grade+.025,0xb9b69c);ribbon(model,a,b,width,grade+.044,0x666b69);
    if(mark==='local') continue;
    for(let s=0;s+3<length;s+=10) ribbon(model,pair(a,b,s/length),pair(a,b,(s+3)/length),.15,grade+.052,0xe4debd);
  }
  for(const {width,path} of layout.walks) for(let i=1;i<path.length;i++)
    ribbon(model,path[i-1],path[i],width,grade+.094,0xc5c2ae);
  for(const {start:[x,z],count,step,side} of layout.parking) {
    const f=local(x,z);
    for(let j=0;j<=count;j++) fit.box(f,j*step,.105,side*2.35,.115,.025,4.75,0xe0dac7);
    for(let j=0;j<count;j++) {
      fit.box(f,(j+.5)*step,.15,side*.61,1.72,.19,.24,0xb1aea0);
      if (step>4) fit.box(f,(j+.5)*step,.11,side*2.65,.68,.025,2.3,0x535958);
    }
  }
}

function fenceRun(fit,style,path) {
  const h=style==='yard'?2.05:style==='screen'?1.85:1.68;
  for(let i=1;i<path.length;i++) {
    const a=path[i-1],b=path[i],d=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const f=local(a[0],a[1],Math.atan2(a[1]-b[1],b[0]-a[0]));
    const n=Math.ceil(d/2.9);
    for(let j=0;j<=n;j++) {
      fit.pipe(f,[d*j/n,0,0],[d*j/n,h+.14,0],.054,0x7f8981);
      if(style==='link' && j<n) {
        const span=d/n;
        // Galvanized diamond mesh. Individual wires thin out naturally in perspective.
        for(let k=-2;k<Math.ceil(span/.45);k++) for(let dir of [-1,1]) {
          const x0=Math.max(0,k*.45),x1=Math.min(span,k*.45+1.02);
          if(x1<=x0) continue;
          const y=x=>.13+(dir===1?(x-k*.45)/1.02:1-(x-k*.45)/1.02)*(h-.23);
          fit.pipe(f,[d*j/n+x0,y(x0),0],[d*j/n+x1,y(x1),0],.015,0x828d85);
        }
      }
    }
    fit.pipe(f,[0,h,0],[d,h,0],.045,0xb1b9ab);
    if(style!=='link') {
      for(let s=.11;s<d;s+=.28) fit.box(f,s,h/2,0,.25,h-.09,.10,style==='screen'?0x827e65:0x99937b);
      fit.box(f,d*.5,.55,.065,d,.12,.08,0x746f5f);
    }
  }
}

function vehicle(fit,f,x,z,paint,long=false) {
  // Parked scale cues. Projected wheel and sill shadows stay below the axles.
  fit.box(f,x,.13,z,1.85,.045,long?5.18:4.2,0x444b49);
  fit.box(f,x,.55,z,1.88,.61,long?5.05:4.36,paint);
  fit.box(f,x,.97,z+.17,1.63,.47,long?3.13:2.18,0x36505a);
  fit.box(f,x,1.27,z+.20,1.54,.14,long?2.88:1.85,paint);
  fit.box(f,x,.99,z+.18,.13,.45,1.98,paint,Math.PI/2);
  for(const sx of [-.94,.94]) for(const sz of [-1.37,1.37]) {
    fit.pipe(f,[x+sx*.9,.45,z+sz],[x+sx*1.05,.45,z+sz],.34,0x303b3c);
    fit.pipe(f,[x+sx*1.047,.45,z+sz],[x+sx*1.067,.45,z+sz],.17,0xa6b1aa);
  }
  for(const side of [-1,1]) {
    fit.box(f,x+side*.62,.60,z+(long?2.54:2.20),.41,.18,.06,0xe7e6c9);
    fit.box(f,x+side*.68,.60,z-(long?2.54:2.20),.33,.20,.06,0xa94331);
  }
}

function stormInlet(fit,f,x,z) {
  fit.box(f,x,.113,z,1.67,.044,.80,0x494f49);
  for(let i=0;i<10;i++) fit.box(f,x-.72+i*.16,.144,z,.075,.037,.74,0x898d82);
}

function vacuum(fit,f,x,z,side) {
  fit.box(f,x,.16,z,1.35,.16,1.16,0xaaa99a);
  fit.pipe(f,[x,.24,z],[x,1.42,z],.36,0x1d709a);
  fit.pipe(f,[x,1.4,z],[x,1.56,z],.42,0xc1cdc4);
  for(const y of [.36,.67,1.28]) fit.pipe(f,[x,y,z],[x,y+.075,z],.38,0x8baeb8);
  fit.box(f,x,.99,z+.33,.34,.26,.12,0xc8d9d5);
  fit.box(f,x,.99,z+.405,.22,.14,.045,0x184564);
  fit.pipe(f,[x,.26,z],[x,3.42,z],.11,0x438eac);
  fit.pipe(f,[x,3.37,z],[x+.48,3.72,z+side*.82],.11,0x287fab);
  fit.pipe(f,[x+.48,3.72,z+side*.82],[x+.52,3.67,z+side*2.48],.12,0x287fab);
  const hose=[[x+.52,3.68,z+side*2.45],[x+.56,3.01,z+side*2.53],[x+.71,1.25,z+side*2.46],
    [x+.57,.67,z+side*2.13],[x+.25,.51,z+side*1.83],[x+.03,.77,z+side*1.49],[x+.02,1.48,z+side*1.44]];
  for(let i=1;i<hose.length;i++) fit.pipe(f,hose[i-1],hose[i],.066,0x324860);
  fit.pipe(f,[x+.02,1.48,z+side*1.44],[x+.02,1.63,z+side*1.19],.10,0x427f9b);
  for(const off of [-.72,.72]) fit.pipe(f,[x+off,.09,z],[x+off,.88,z],.083,0xf4bc3f);
}

function clothRoller(Model) {
  const m=new Model();
  const blues=[0x174b8c,0x2169b5,0x349bd4,0x73d3ef,0x294999];
  for(let k=0;k<15;k++) for(let j=0;j<17;j++) {
    const y=.29+k*.205,a=j*tau/17+k*.23;
    const r=.74+.47*Math.sin((k+1)*Math.PI/17);
    const p=(radius,h,angle)=>[Math.cos(angle)*radius,h,Math.sin(angle)*radius];
    m.face([p(.31,y+.29,a),p(.31,y+.29,a+.30),p(r,y-.17,a+.50),p(r*1.06,y-.20,a+.20)],
      blues[(k+j)%2],blues[(Math.floor(k/3)+j%2)%4+1]);
  }
  return m.geometry();
}

function washHall(root,model,fit,building,Model,material,moving) {
  const ring=building.footprint;
  flat(model,ring,grade+6.04,0xc8ccc3);
  flat(model,ring,grade+.19,0x929b97);
  for(const wall of edges(ring)) {
    const l=wall.length;
    fit.box(wall,0,5.64,0,l,.80,.18,0x1779a6);
    fit.box(wall,0,5.21,.03,l,.12,.44,0x243f4a);
    fit.box(wall,0,5.38,.12,l,.095,.12,0x65c5d7);
    fit.box(wall,0,6.01,.04,l+.025,.15,.26,0xd1dace);
    if(wall.z< -290 && Math.abs(Math.cos(wall.yaw))>.65) {
      fit.box(wall,0,2.68,0,l,5.36,.18,0x8aafb4);
      fit.box(wall,0,.48,.11,l,.94,.14,0x416b7a);
    }
  }
  const f=local(0,-283.4);
  // Backwall machines and pits are visible through the long glazed side.
  fit.box(f,7,2.55,-6.95,32,5.08,.32,0x486d75);
  fit.box(f,7,4.85,-5.62,33,.56,2.8,0x4b6164);
  fit.box(f,7,4.50,-.50,32,.37,.36,0x9aaea8);
  for(const x of [-8,-2,4,10,16,22,27]) {
    fit.box(f,x,2.64,.92,.45,5.27,.52,0xd9d9c5);
    fit.box(f,x,.39,1.02,.62,.73,.67,0x637579);
    fit.box(f,x,4.54,-2.67,.31,.42,7.9,0xd2d8ce);
    fit.box(f,x,4.02,1.18,.62,.17,.17,0x465b62);
    fit.box(f,x,4.00,1.29,.42,.105,.08,0xe8e4ba);
  }
  marquee(root,fit,local(7.1,-284.0),false);
  const geo=clothRoller(Model);
  const brushX=[-4.2,5.4,14.8,22.6], stages=[];
  for(const [j,x] of brushX.entries()) {
    // High-pressure arch over each conveyor stage. The fittings catch light
    // against the shaded cloth and the intake behind it.
    const arch=[[-2.76,.34],[-2.76,3.49],[-2.17,4.20],[2.17,4.20],[2.76,3.49],[2.76,.34]];
    for(let k=1;k<arch.length;k++) {
      const [a,ay]=arch[k-1],[b,by]=arch[k];
      fit.pipe(f,[x+a,ay,-.66],[x+b,by,-.66],.145,0x328eb4);
    }
    for(const s of [-1,1]) {
      fit.box(f,x+s*2.76,.35,-.66,.56,.37,.62,0xc6beb0);
      fit.pipe(f,[x+s*2.76,2.93,-.66],[x+s*2.76,3.11,-.66],.177,0xcad7ce);
      fit.pipe(f,[x+s*2.76,3.04,-.66],[x+s*2.51,2.93,-.71],.078,0xcfaa56);
    }
    fit.box(f,x,.22,-2.63,5.3,.09,5.35,0x596c71);
    fit.box(f,x,.289,-2.9,4.58,.04,1.65,0x819b9e);
    for(const d of [-3.95,-1.35]) fit.box(f,x,.33,d,5.94,.12,.16,0xdaaa40);
    for(let k=-3;k<=3;k++) fit.box(f,x+k*.44,.296,-.75,.20,.03,.58,0x2a4148);
    for(const d of [-4.70,-1.55]) {
      const offset=d< -4?.58:-.62;
      stages.push([x+offset,d]);
      fit.pipe(f,[x+offset,3.25,d],[x+offset,4.55,d],.13,0xb8c6bf);
      fit.box(f,x+offset,4.03,d,.67,.53,.69,0x1b6088);
    }
    fit.box(f,x,4.44,-3.06,.63,.35,4.63,0x2988ad);
    for(let k=0;k<7;k++) {
      const px=x-1.25+k*.44, dz=-1.1-Math.abs(Math.sin(j+k*1.9))*.56;
      fit.box(f,px,.35,dz,.26,.095+(k%3)*.045,.27,k%3?0xc4dcd8:0xa4c5c9);
    }
  }
  const rollers=new T.InstancedMesh(geo,material,stages.length);
  rollers.name='Oscillating wash cloth, four conveyor stages'; root.add(rollers);
  const tr=new T.Object3D();
  function turn(time) {
    stages.forEach(([x,z],i)=>{
      tr.position.copy(world(f,x,.25,z)); tr.rotation.y=time*(i%2?2.5:-2.5)+i;
      tr.updateMatrix();rollers.setMatrixAt(i,tr.matrix);
    });
    rollers.instanceMatrix.needsUpdate=true;
  }
  turn(0);rollers.computeBoundingSphere();moving.push(turn);
  fit.pipe(f,[-8,4.04,.47],[26,4.04,.47],.19,0x277caa);
  for(let x=-8;x<=26;x+=2.8) fit.pipe(f,[x,4.04,.47],[x+.17,4.04,.47],.228,0xa3b9bb);
  for(const x of [-8,26]) {
    fit.pipe(f,[x,4.04,.47],[x,3.71,.78],.16,0x277caa);
    fit.pipe(f,[x,3.71,.78],[x,.68,.78],.16,0x277caa);
  }
  for(const [x,z] of [[-4,-292],[16,-289]]) {
    const roof=local(x,z);
    fit.box(roof,0,6.15,0,2.3,.18,1.45,0x777f7c);
    fit.box(roof,0,6.53,0,1.97,.68,1.2,0xb1b5ad);
    for(let j=-2;j<=2;j++) fit.box(roof,j*.30,6.57,.61,.14,.36,.04,0x788681);
  }

  const yard=local(0,0);
  for (const [z,side] of [[-260.4,-1],[-279.1,1]]) {
    for(let i=0;i<10;i++) vacuum(fit,yard,-22.2+i*5.65,z,side);
    if(side===1) fit.pipe(yard,[-24,2.69,z],[31,2.69,z],.105,0x2878a3);
  }
  for(const [x,z,color] of [[-19,-263,0x9a533f],[3.8,-263,0xdbdcd0],[26.2,-263,0x536d78],[-2,-276,0x526273],[20.5,-276,0xc7cdbf]])
    vehicle(fit,yard,x,z,color);
  for(const x of [-16.5,-9.2,-1.9]) {
    fit.box(yard,x,.19,-298.7,1.18,.26,3.62,0xb4b5a9);
    fit.box(yard,x,1.12,-298.9,.55,1.72,.62,0x2b7592);
    fit.box(yard,x,1.45,-298.53,.38,.31,.07,0x233e48);
    fit.box(yard,x,2.15,-299.8,.18,3.86,.18,0xaeafa2);
    fit.box(yard,x,4.03,-299.0,3.23,.28,3.41,0x3a8099);
  }
  for(const x of [-35,37]) stormInlet(fit,yard,x,-267);
  fit.box(yard,-41.8,.77,-279.7,2.16,1.28,1.39,0x526856);
  fit.box(yard,-41.8,1.45,-279.7,2.27,.14,1.48,0x394f49);
}

function storeBay(fit,wall,x,w,i,open) {
  const top=3.57,gap=open?1.82:.18;
  fit.shutter(wall,x,gap,w,top,i%5===0?0xfd943e:0xf37a29);
  for(const side of [-1,1]) {
    fit.box(wall,x+side*(w*.5+.16),1.79,-.25,.34,3.58,.71,0xe0d4b8);
    fit.box(wall,x+side*(w*.5-.03),1.79,-.04,.115,3.57,.20,0x797e74);
  }
  fit.box(wall,x,gap+.01,-.042,w,.098,.14,0x4a463f);
  fit.box(wall,x+w*.32,Math.max(1,gap+.17),-.018,.25,.12,.11,0xd4cabb);
  fit.box(wall,x,top+.10,-.05,w+.18,.20,.47,0x6b6558);
  fit.box(wall,x,top+.19,.16,w+.34,.13,.43,0xd5c5a9);
  fit.box(wall,x,top+.48,.17,.73,.34,.06,0x3b4846);
  fit.box(wall,x,top+.48,.21,.54,.14,.04,0xd7d6c0);
  if(open) {
    fit.box(wall,x,.10,-.71,w,.14,2.4,0x929085);
    for(const [dx,y,c] of [[-.7,.50,0xbc9667],[.45,.50,0x9f805b],[-.57,1.17,0xc9a779]]) {
      fit.box(wall,x+dx,y,-.64,.93,.66,.88,c);
      fit.box(wall,x+dx,y,-.19,.13,.65,.018,0xd3bd92);
    }
    fit.box(wall,x+w*.30,.31,.65,.66,.14,.87,0x465b60);
    for(const dx of [-.27,.27]) {
      fit.pipe(wall,[x+w*.30+dx,.29,.30],[x+w*.30+dx,1.35,.14],.047,0xf7bf3f);
      fit.pipe(wall,[x+w*.30+dx-.065,.21,.35],[x+w*.30+dx+.065,.21,.35],.145,0x3f4441);
    }
    fit.pipe(wall,[x+w*.30-.27,1.35,.14],[x+w*.30+.27,1.35,.14],.050,0xf7bf3f);
  }
}

function storageRows(root,model,fit,buildings) {
  const front=buildings.reduce((a,b)=>Math.max(...a.footprint.map(p=>p[0]))>Math.max(...b.footprint.map(p=>p[0]))?a:b);
  for(const b of buildings) {
    const h=4.68;
    flat(model,b.footprint,grade+h,0xc8cac0);
    for(const wall of edges(b.footprint)) {
      const l=wall.length;
      const yardSide=!(b===front && Math.sin(wall.yaw)>.7) && wall.x> -145 && wall.z> -307 && wall.z< -135;
      const count=Math.floor((l-.8)/4.38);
      if(yardSide && count>0) {
        fit.box(wall,0,(h+3.57)/2,0,l,h-3.57,.31,0xdacdb3);
        fit.box(wall,0,1.80,-1.49,l,3.60,.21,0x423f39);
        for(const end of [-1,1]) fit.box(wall,end*(l/2-.25),1.8,-.25,.50,3.60,.69,0xd9c9a8);
      } else {
        fit.box(wall,0,h*.5,0,l,h,.20,0xdacdb3);
        fit.box(wall,0,.19,.10,l,.35,.13,0xaca487);
      }
      fit.box(wall,0,h-.50,.12,l,.32,.29,0xb8552f);
      fit.box(wall,0,h-.21,.14,l+.08,.23,.33,0xe6dac2);
      fit.box(wall,0,h+.02,.10,l+.12,.15,.40,0x999d95);
      fit.box(wall,0,.073,.48,l,.14,1.01,0xbdb6a4);
      if(count<1) continue;
      for(let j=0;j<count;j++) {
        const bay=(l-.8)/count, x=(j+.5)*bay-(l-.8)/2;
        if(yardSide) storeBay(fit,wall,x,bay-.64,j,j===4 && b!==front);
        else {
          // This wall fronts a hedge. Broad painted panels and relief pilasters
          // face the canal. Drive-up doors belong to the interior access aisles.
          fit.box(wall,x,2.23,.135,bay-.27,3.51,.09,j%4?0xd1bda2:0xc9b49b);
          fit.box(wall,x-bay*.5,2.18,.22,.24,4.12,.24,0xe3d7c0);
          fit.box(wall,x,1.03,.21,bay-.25,.18,.09,0xbd7047);
          if(j%6===2) {
            fit.box(wall,x,1.36,.23,1.13,2.52,.12,0x807968);
            fit.box(wall,x,1.34,.31,.94,2.35,.08,0xb3a78e);
            fit.box(wall,x+.30,1.25,.37,.17,.07,.10,0x574f43);
            for(const s of [-1,1]) fit.pipe(wall,[x+s*.77,.07,.65],[x+s*.77,.90,.65],.078,0xe8a82c);
          }
        }
        if(j%4===0) {
          fit.box(wall,x,3.99,.30,.49,.21,.28,0x6b6f66);
          fit.box(wall,x,3.94,.47,.36,.09,.06,0xe8dbb5);
          fit.pipe(wall,[x-bay*.46,.28,.27],[x-bay*.46,4.38,.27],.092,0xa5a694);
        }
      }
      if(b===front && Math.sin(wall.yaw)>.8 && l>100) {
        // Double-post roof cabinet at the street corner. Its oblique face
        // serves both approaches while every drive-up door keeps its aisle.
        const corner=world(wall,-l*.5+11.5,0,-6.5);
        marquee(root,fit,local(corner.x,corner.z,wall.yaw-.58),true);
        lettering(fit,wall,'STORAGE',l*.27,2.83,.35,.215,0x7d482e);
      }
      if(b===front && Math.cos(wall.yaw)>.8 && l>9)
        lettering(fit,wall,'STORAGE',0,3.04,.38,.24,0x78432c);
    }
    // Metal roofing ribs follow the mapped roof's long axis, clipped at every return.
    const zs=b.footprint.map(v=>v[1]);
    for(let z=Math.min(...zs)+1;z<Math.max(...zs);z+=1.8) {
      const cuts=[];
      for(const [j,a] of b.footprint.slice(0,-1).entries()) {
        const c=b.footprint[j+1];
        if((a[1]>z)!==(c[1]>z)) cuts.push(a[0]+(c[0]-a[0])*(z-a[1])/(c[1]-a[1]));
      }
      cuts.sort((a,b)=>a-b);
      for(let k=1;k<cuts.length;k+=2)
        fit.box(local((cuts[k]+cuts[k-1])/2,z),0,h+.055,0,cuts[k]-cuts[k-1],.09,.07,0xa5aaa2);
    }
  }
  const f=local(-144,-190);
  for(const x of [-.4,2.8]) {
    fit.box(f,x,.84,0,2.45,1.38,1.53,0x556a5d);
    fit.box(f,x,1.57,0,2.55,.14,1.67,0x3c4f45);
  }
  vehicle(fit,local(-129,-194,Math.PI/2),0,0,0xeff0db,true);
  vehicle(fit,local(-94,-152),0,0,0x466c78);
}

function shop(model,fit,b) {
  const ring=b.footprint,h=b.kind==='education'?5.65:5.02;
  flat(model,ring,grade+h,0xc4c2b5);
  for(const wall of edges(ring)) {
    const w=wall.length;
    fit.box(wall,0,h/2,0,w,h,.18,0xc8bfaa);
    fit.box(wall,0,h-.29,.12,w,.52,.30,0xd9d2b9);
    fit.box(wall,0,h-.59,.15,w,.105,.30,0x858d82);
    if(w<8) continue;
    const n=Math.min(10,Math.floor(w/5.0));
    for(let k=0;k<n;k++) {
      const x=(k+.5)*w/n-w/2;
      fit.box(wall,x,2.1,.115,2.83,2.15,.13,0x7b8e8e);
      fit.box(wall,x,2.1,.19,.09,2.15,.08,0xcacfc4);
    }
  }
}

function sliceHouse(ring,x,side) {
  const output=[];
  for(let i=1;i<ring.length;i++) {
    const a=ring[i-1],b=ring[i],da=(a[0]-x)*side,db=(b[0]-x)*side;
    if(da>=0) output.push(a);
    if(da*db<0) output.push(pair(a,b,da/(da-db)));
  }
  return output.length>=3?[...output,output[0]]:null;
}

function poolDeck(model,fit,pool,screen) {
  const [x,z,w,d]=pool,f=local(x,z);
  if(screen) flat(model,screen,grade+.11,0xd1c5ac);
  fit.box(f,0,.12,0,w+.89,.17,d+.89,0xc6cbb9);
  fit.box(f,0,.22,0,w,.05,d,0x72abad);
  fit.box(f,-w*.5+.42,.26,0,.45,.03,d-.45,0x8ebdbc);
  if(!screen) return;
  // The county exterior includes some screened patios. Their narrow framing
  // retains this section of the survey envelope without a solid roof over a pool.
  for(const wall of edges(screen)) {
    const n=Math.max(1,Math.ceil(wall.length/2.85));
    fit.box(wall,0,2.87,0,wall.length,.10,.10,0x717b73);
    fit.box(wall,0,1.01,0,wall.length,.08,.09,0x8d978c);
    for(let j=0;j<n;j++) fit.box(wall,(j+.5)*wall.length/n-wall.length/2,1.45,0,.085,2.83,.085,0x6f7d75);
  }
  for(let j=-.35*d;j<.48*d;j+=2.9) {
    fit.pipe(f,[-w*.52,2.87,j],[0,3.46,j],.052,0x89938b);
    fit.pipe(f,[0,3.46,j],[w*.52,2.87,j],.052,0x89938b);
  }
}

function nearHouse(model,fit,surveyHouse,b,layout,pool) {
  const ring=b.footprint, z=-b.s;
  const xs=ring.map(p=>p[0]),x=(Math.min(...xs)+Math.max(...xs))/2;
  const side=Math.sign(x),doorColours=[0x879c95,0x727d76,0x65817e,0x819a99];
  let body=ring;
  if(pool) {
    const cut=pool[0]+side*(pool[2]/2+.66);
    const shortened=sliceHouse(ring,cut,side),screen=sliceHouse(ring,cut,-side);
    if(shortened && screen) {body=shortened;poolDeck(model,fit,pool,screen);}
    else poolDeck(model,fit,pool,null);
  }
  surveyHouse(model,{...b,footprint:body});
  const nearby=Math.abs(x)<68 && z>-338 && z<110;
  for(const wall of edges(body)) {
    if(wall.length<1.1) continue;
    fit.box(wall,0,3.64,.13,wall.length+.08,.23,.34,0xc6c3b0);
    if(!nearby || wall.length<3.3) continue;
    const facesWater=side*Math.sin(wall.yaw)<-.70;
    const count=Math.min(4,Math.floor(wall.length/(facesWater?3.74:4.8)));
    for(let n=0;n<count;n++) {
      const px=(n+.5)*wall.length/count-wall.length*.5,glazed=facesWater && n===0;
      const width=glazed?2.45:1.42,h=glazed?2.15:1.14,y=glazed?1.20:1.96;
      fit.box(wall,px,y,.132,width+.16,h+.16,.17,0xdfd9c4);
      fit.box(wall,px,y,.232,width,h,.05,doorColours[Math.abs(Math.round(z)+n)%4]);
      fit.box(wall,px,y,.271,.075,h+.06,.06,0xc8cdc0);
      fit.box(wall,px,y-h/2-.07,.22,width+.23,.10,.28,0xc4bdab);
      if(!glazed && n%2===1) for(const s of [-1,1])
        fit.box(wall,px+s*(width*.5+.22),y,.182,.23,h+.16,.095,0x849183);
    }
    if(facesWater && wall.length>6) {
      fit.box(wall,wall.length*.43,1.8,.23,.096,3.5,.12,0xa2a799);
      fit.box(wall,wall.length*.43,.13,.42,.14,.22,.47,0x92998b);
    }
  }
  // Connect the land-facing entrance to a nearby residential street only.
  if(!nearby) return;
  let best=null;
  for(const road of layout.roads) for(let i=1;i<road.path.length;i++) {
    const a=road.path[i-1],end=road.path[i],dx=end[0]-a[0],dz=end[1]-a[1];
    const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)));
    const curb=pair(a,end,t),dist=Math.hypot(curb[0]-x,curb[1]-z);
    if(curb[0]*side<=x*side || best && dist>=best.dist) continue;
    best={curb,dist};
  }
  if(best && best.dist<47) {
    const start=[side>0?Math.max(...xs):Math.min(...xs),z];
    ribbon(model,start,best.curb,3.55,grade+.053,0xbbbaa9);
  }
}

const swaleX=[-56,-53,-50,-47,-44,-41,-34,-20],swaleDepth=[0,.09,.27,.36,.22,.08,.02,0];
function swaleHeight(x,z) {
  const end=Math.min(1,(z+249)/(176/15),(-73-z)/(176/15));
  let i=1;
  while(i<swaleX.length-1 && x>swaleX[i]) i++;
  const t=(x-swaleX[i-1])/(swaleX[i]-swaleX[i-1]);
  return grade-end*T.MathUtils.lerp(swaleDepth[i-1],swaleDepth[i],t);
}

function fieldSwale(model,rand) {
  // Shallow grassed drainage hollow in the open setback between street and bank.
  // Its perimeter is the matching hole in the turf sheet.
  let previous;
  for(let j=0;j<=45;j++) {
    const z=-249+176*j/45,row=swaleX.map(x=>[x,swaleHeight(x,z),z]);
    if(previous) for(let i=0;i<row.length-1;i++) {
      const tints=[0x9d9769,0xb3a97c,0xa69f74,0x959262,0xa6a173,0xb1a877,0x9ea06b];
      const tint=new T.Color(tints[i]).multiplyScalar(.90+rand()*.14);
      model.face([previous[i],row[i],row[i+1],previous[i+1]],tint);
    }
    previous=row;
  }
}

function ditchAndStreet(fit,model,site) {
  const mast=site.kind==='carwash';
  const f=local(0,0);
  // Curb inlets at the access street, kept separate from the wash reclaim pit.
  for(const z of (mast?[-246,-296]:[-104,-178,-296])) stormInlet(fit,f,mast?53:-67,z);
  const poles=mast?[[56,-258],[55,-304],[79,-304],[55,-202],[56,-138],[57,-74],[58,-11],[-66,-251],[-60,-311],[93,-311]]:
    [[-67,-117],[-68,-179],[-69,-246],[-69,-302],[-155,-184],[-155,-248],[51,-98],[51,-177],[46,-304]];
  for(const [j,[x,z]] of poles.entries()) {
    const h=j%3===0?7.6:6.55,dir=x>0?1:-1;
    fit.box(f,x,.25,z,.53,.48,.53,0xb4b3a2);
    fit.pipe(f,[x,.36,z],[x,h,z],.102,0x8f9c96);
    fit.pipe(f,[x,h-.35,z],[x+dir*1.15,h+.28,z],.084,0x9fa9a3);
    fit.box(f,x+dir*1.35,h+.24,z,.72,.16,.31,0x737f7e);
    fit.box(f,x+dir*1.36,h+.14,z,.57,.06,.25,0xe6e3c7);
  }
  if(mast) {
    // Street crossing behind the business, visible past its roof and vacuum court.
    for(const x of [54,78]) {
      fit.pipe(f,[x,.25,-312],[x,7.25,-312],.16,0x98a5a1);
      fit.pipe(f,[x,7.18,-312],[x,6.95,-324],.13,0xb2bbb2);
      for(const z of [-319,-323]) {
        fit.box(f,x,6.50,z,.38,.98,.35,0x75664b);
        for(let k=0;k<3;k++) fit.box(f,x,6.76-k*.26,z+.20,.21,.16,.08,[0xaa583a,0x887648,0x577a63][k]);
      }
    }
  } else {
    for(const z of [-19,-79,-110,-170,-230]) {
      const x=-57.5;
      ribbon(model,[x,z],[x,z-5],.65,grade+.032,0xb0a585);
    }
  }
}

function plantPrototypes(Model) {
  const grass=new Model(),brush=new Model(),pad=new Model();
  for(let k=0;k<11;k++) {
    const a=k*2.39996,rad=(k%4)*.087,x=Math.cos(a)*rad,z=Math.sin(a)*rad;
    const h=.36+(k%5)*.115,dx=.13*Math.cos(a),dz=.13*Math.sin(a);
    grass.face([[x-dz,0,z+dx],[x+dz,0,z-dx],[x+dx*1.7,h,z+dz*1.7]],0x57673a,k%4===0?0xb19e5e:0x83904e);
  }
  for(let k=0;k<7;k++) {
    const a=k*2.39996,dx=Math.cos(a),dz=Math.sin(a),x=dx*.48,z=dz*.48,h=.68+(k%3)*.11;
    const p=(j,r,y)=>[x+Math.cos(j*tau/5+a)*r,y,z+Math.sin(j*tau/5+a)*r];
    for(let j=0;j<5;j++) {
      brush.face([p(j,.32,.06),p(j+1,.32,.06),p(j+1,.68,h*.65),p(j,.68,h*.65)],0x394f34,0x577043);
      brush.face([p(j,.68,h*.65),p(j+1,.68,h*.65),p(j+1,.34,h),p(j,.34,h)],0x506b40,0x7c894d);
      brush.face([p(j,.34,h),p(j+1,.34,h),[x,h+.10,z]],0x718249);
    }
  }
  for(let k=0;k<5;k++) {
    const x=Math.cos(k*2.4)*.46,z=Math.sin(k*2.4)*.39,r=.13+(k%3)*.05;
    for(let j=0;j<6;j++) {
      const a=.22+j*.92,b=a+.93;
      pad.face([[x,.04,z],[x+Math.cos(a)*r,.06,z+Math.sin(a)*r],[x+Math.cos(b)*r,.06,z+Math.sin(b)*r]],k%2?0x677b47:0x869458);
    }
  }
  return [grass.geometry(),brush.geometry(),pad.geometry()];
}

function vegetation(root,course,ctx,rand) {
  const site=course.commercial,layout=site.layout,mast=site.kind==='carwash',ring=course.polygons[0];
  const {Model,palm,oak,material}=ctx,[grass,brush,pad]=plantPrototypes(Model);
  const bins=new Map(),tr=new T.Object3D();
  function plant(geo,x,y,z,sx,sy,sz) {
    const key=geo.id+'/'+Math.floor((z+50)/110);
    if(!bins.has(key)) bins.set(key,{geo,matrices:[]});
    tr.position.set(x,y,z);tr.scale.set(sx,sy,sz);tr.rotation.y=rand()*tau;tr.updateMatrix();
    bins.get(key).matrices.push(tr.matrix.clone());
  }
  const bounds=site.buildings.map(b=>{
    const xs=b.footprint.map(p=>p[0]),zs=b.footprint.map(p=>p[1]);
    return [Math.min(...xs),Math.max(...xs),Math.min(...zs),Math.max(...zs),b.footprint];
  });
  function clear(x,z) {
    if(contains(ring,x,z) || layout.pavement.some(s=>contains(s.outline,x,z))) return false;
    if(bounds.some(([l,r,t,b,fp])=>x>l && x<r && z>t && z<b && contains(fp,x,z))) return false;
    for(const road of layout.roads) for(let i=1;i<road.path.length;i++) {
      const a=road.path[i-1],b=road.path[i],dx=b[0]-a[0],dz=b[1]-a[1];
      const t=T.MathUtils.clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz),0,1);
      if(Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz)<road.width*.5+.55) return false;
    }
    return true;
  }
  for(const [x,z,rx,rz] of layout.groves) {
    const n=Math.max(2,Math.round(rx*rz*.19));
    for(let i=0;i<n;i++) {
      const r=Math.sqrt(rand()),a=rand()*tau,px=x+Math.cos(a)*rx*r,pz=z+Math.sin(a)*rz*r;
      if(!clear(px,pz)) continue;
      const s=.70+rand()*.67;
      const low=!mast && Math.abs(px)<19 && pz< -60 && pz> -240;
      if(i%4===0 && !low) {
        // Narrow planting pockets between the storage fence and sidewalk
        // accommodate small street trees; preserve the surveyed grove centres.
        const size=!mast && x< -69 && x> -75?Math.min(s,rx*.25):s;
        plant(i%8===0?oak:palm,px,grade,pz,size,size*1.09,size);
      }
      else plant(brush,px,grade,pz,s*1.8,s*(low?.79:1.35),s*1.65);
    }
  }
  // Residential canopy behind the measured foreground. Leave open land and access roads clear.
  for(const [left,right,top,bottom] of bounds) {
    const w=right-left,d=bottom-top;
    if(w>52 || d>52 || rand()<.28) continue;
    const x=left-2.5-rand()*2.5,z=top+d*(.18+.68*rand());
    if(!clear(x,z)) continue;
    const s=.82+rand()*.57;
    plant(rand()<.56?palm:oak,x,grade,z,s,s*(1+rand()*.35),s);
    if(rand()<.54) plant(brush,x+1.1,grade,z+.9,1.55,1,1.29);
  }
  const walls=edges(ring);
  for(const wall of walls) {
    const natural=!mast && (wall.x<0 && wall.z< -60 || wall.z< -225 || wall.x>0 && wall.z< -106 && wall.z> -140);
    if(!natural || wall.x>190) continue;
    for(let k=0;k<wall.length*3.3;k++) {
      const p=pair(wall.a,wall.b,rand()),d=.65+rand()*2.55,s=.55+rand()*.71;
      const nx=Math.sin(wall.yaw),nz=Math.cos(wall.yaw);
      plant(grass,p[0]+d*nx,Math.min(grade,.1+d*.45),p[1]+d*nz,s,s,s);
      if(k%6===0) plant(pad,p[0]-nx*(.3+rand()*1.3),.012,p[1]-nz*(.25+rand()*1.5),s*1.3,.68,s*1.3);
    }
  }
  if(!mast) for(let k=0;k<850;k++){
    const x=-54+rand()*33,z=-249+rand()*176,s=.24+rand()*.37;
    plant(grass,x,swaleHeight(x,z),z,s*1.25,s,s*1.25);
  }
  if(!mast) for(let z=-307;z< -133;z+=1.7){
    const s=1.2+rand()*.43;plant(brush,-73.6+rand()*.5,grade,z,s*.85,s*.93,s);
  }
  for(const {geo,matrices} of bins.values()) {
    const mesh=new T.InstancedMesh(geo,material,matrices.length);
    matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));
    mesh.name=geo===pad?'Floating leaves at the Highlander margin':'Planted canal and residential verge';
    mesh.computeBoundingSphere();root.add(mesh);
  }
}

function contactShadows(root,course) {
  const positions=[],rgba=[];
  const key=root.children.find(o=>o.isDirectionalLight);
  const sun=key?.position??new T.Vector3(-.47,.75,-.34);
  const clamp=Math.max(.65*Math.hypot(sun.x,sun.z),sun.y,.01);
  const dx=-sun.x/clamp,dz=-sun.z/clamp,site=course.commercial;
  const put=(p,a)=>{positions.push(p[0],grade+.119,p[1]);rgba.push(.11,.15,.13,a);};
  function skirt(ring,h) {
    for(const wall of edges(ring)) {
      const side=dx*Math.sin(wall.yaw)+dz*Math.cos(wall.yaw);
      if(side<=0 || wall.length<.13) continue;
      const a=wall.a,b=wall.b,c=[a[0]+dx*h,a[1]+dz*h],d=[b[0]+dx*h,b[1]+dz*h];
      if(contains(course.polygons[0],c[0],c[1]) || contains(course.polygons[0],d[0],d[1])) continue;
      put(a,.38);put(b,.38);put(d,.16);put(a,.38);put(d,.16);put(c,.16);
    }
  }
  for(const b of site.buildings) skirt(b.footprint,b.kind==='carwash'?5.7:b.kind==='storage'?4.4:3.75);
  function shadowBar(a,b,width,opacity) {
    const x=b[0]-a[0],z=b[1]-a[1],len=Math.hypot(x,z);
    if(len<.01) return;
    const u=z/len*width*.5,v=-x/len*width*.5;
    const corners=[[a[0]+u,a[1]+v],[b[0]+u,b[1]+v],[b[0]-u,b[1]-v],[a[0]-u,a[1]-v]];
    for(const k of [0,1,2,0,2,3]) put(corners[k],opacity);
  }
  if(site.kind==='carwash') for(const [z,side] of [[-260.4,-1],[-279.1,1]]) for(let i=0;i<10;i++) {
    const x=-22.2+i*5.65;
    skirt([[x-.37,z-.37],[x+.37,z-.37],[x+.37,z+.37],[x-.37,z+.37],[x-.37,z-.37]],1.51);
    const foot=[x,z],elbow=[x+dx*3.42,z+dz*3.42],tip=[x+.52+dx*3.67,z+side*2.48+dz*3.67];
    shadowBar(foot,elbow,.19,.44);shadowBar(elbow,tip,.21,.38);
  }
  if(!positions.length) return;
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgba,4));
  const mat=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,depthWrite:false});
  const mesh=new T.Mesh(geometry,mat);mesh.name='Directional eave and equipment shadows';root.add(mesh);
}

export function buildCommercialShore(root,course,ctx) {
  const {Model,surveyHouse,material,random}=ctx;
  const site=course.commercial,layout=site.layout,model=new Model(),fit=fixtures(root),moving=[];
  const rand=random(course.source.objectId);
  const surfaces=new Model(),finish=groundFinish();
  banks(root,surfaces,course,rand,finish);
  if(site.kind==='storage') fieldSwale(surfaces,rand);
  routeSurface(surfaces,fit,layout);
  const ground=texturedGround(surfaces.geometry(),finish);
  ground.name='Commercial waterline, banks and pavement';root.add(ground);
  for(const fence of layout.fences) fenceRun(fit,fence.style,fence.path);
  for(const berth of commercialBerths(course)) commercialBerthParts(berth,fit);
  ditchAndStreet(fit,model,site);
  const stores=site.buildings.filter(b=>b.kind==='storage'),enclosed=new Set();
  if(stores.length) storageRows(root,model,fit,stores);
  for(const b of site.buildings) {
    if(b.kind==='carwash') washHall(root,model,fit,b,Model,material,moving);
    else if(b.kind==='residential') {
      const pool=layout.pools.find(p=>contains(b.footprint,p[0],p[1]));
      if(pool) enclosed.add(pool);
      nearHouse(model,fit,surveyHouse,b,layout,pool);
    } else if(b.kind!=='storage') shop(model,fit,b);
  }
  for(const p of layout.pools) if(!enclosed.has(p)) poolDeck(model,fit,p,null);
  const solid=new T.Mesh(model.geometry(),material);
  solid.name=course.canalName+' mapped neighborhood';root.add(solid);
  fit.flush();contactShadows(root,course);vegetation(root,course,ctx,rand);
  return time=>{for(const update of moving) update(time);};
}
