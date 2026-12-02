// Served at app/yacht-club-homes.js for the R149 A/B run.
import {Mesh} from '../vendor/three.module.js';
import {SurveyedHouseBatch} from './surveyed-house.js';
import homes from '../data/atlas/cup-shores/yacht-club-homes.json' with {type:'json'};

export function onFlamingoHomeParcel(x,s,contains) {
  return homes.some(home=>contains(x,s,home.parcel));
}

// The stock atlas serves the stucco and sash. On the sloped roof triangles
// UVs encode metre-based course and tile positions instead. The broad hips
// retain their surveyed outlines, with filtered tile relief at riding distance.
function courseRoof(ring,eave,pitch,tint,face,build) {
  build(ring,eave,pitch,tint,tri=>{
    const [a,b,c]=tri;
    const nx=(b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]);
    const nz=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    const across=Math.abs(nx)>Math.abs(nz)?2:0;
    face(tri,tint,tri.map(p=>[256+p[across]/.64,(p[1]-eave)/(pitch*.38)]));
  });
}

function flamingoMaterial(source,night){
  const material=source.clone();
  material.customProgramCacheKey=()=>night?'flamingo-roof-night':'flamingo-roof-day';
  material.onBeforeCompile=(shader,renderer)=>{
    source.onBeforeCompile(shader,renderer);
    shader.vertexShader='varying vec2 roofCourse;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nroofCourse=uv;');
    shader.fragmentShader='varying vec2 roofCourse;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      if(roofCourse.x>96.){
        vec2 fw=max(fwidth(roofCourse),vec2(.002));
        float row=floor(roofCourse.y);
        vec2 cell=vec2(roofCourse.x+.5*mod(row,2.),roofCourse.y);
        vec2 f=fract(cell);
        float toe=(1.-smoothstep(.015,.058+fw.y*.44,min(f.y,1.-f.y)))*clamp(1.-fw.y*.53,0.,1.);
        float joint=(1.-smoothstep(.007,.019+fw.x*.5,min(f.x,1.-f.x)))*clamp(1.-fw.x*.65,0.,1.);
        float variation=fract(sin(dot(floor(cell),vec2(12.13,48.27)))*4375.7)-.5;
        diffuseColor.rgb*=.99+.053*variation*(1.-smoothstep(.1,1.,max(fw.x,fw.y)))-.22*toe-.14*joint;
      }else{
        #include <map_fragment>
      }`);
  };
  return material;
}

function buildElevation(ring,eave,record,pin,night,face,floor) {
  const colonial=pin.variant===2;
  const plaster=colonial?0xedd9b5:0xc6dccf,shade=colonial?0xb5a185:0x96aaa0;
  const trim=colonial?0xf5ebcf:0xf3efe4,frame=colonial?0xe6ddc7:0x555f59;
  const stucco=[[.445,.54],[.035,.54],[.035,.94],[.445,.94]];

  const normal=(a,b)=>{const len=Math.hypot(b[0]-a[0],b[1]-a[1]);return [(b[1]-a[1])/len,(a[0]-b[0])/len]};
  const inside=ring.map((p,i)=>{
    const n=normal(ring[(i+ring.length-1)%ring.length],p),m=normal(p,ring[(i+1)%ring.length]);
    const d=.48/Math.max(.4,1+n[0]*m[0]+n[1]*m[1]);
    return [p[0]-d*(n[0]+m[0]),p[1]-d*(n[1]+m[1])];
  });
  for(let i=0;i<ring.length;i++){
    const next=(i+1)%ring.length,a=inside[i],b=inside[next],oa=ring[i],ob=ring[next];
    const n=normal(oa,ob),len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len<.04)continue;
    const p=(u,y,d=0)=>[a[0]+(b[0]-a[0])*u/len+n[0]*d,y,a[1]+(b[1]-a[1])*u/len+n[1]*d];
    const panel=(l,r,lo,hi,d,c,tex,light=0)=>face([p(r,lo,d),p(l,lo,d),p(l,hi,d),p(r,hi,d)],c,tex,light);
    const shelf=(l,r,h,front,back,c)=>face([p(l,h,front),p(r,h,front),p(r,h,back),p(l,h,back)],c);
    const jamb=(x,lo,hi,front,back,c)=>face([p(x,lo,front),p(x,hi,front),p(x,hi,back),p(x,lo,back)],c);
    const at=(v,h)=>[v[0],h,v[1]];
    face([at(ob,eave),at(oa,eave),at(oa,eave-.11),at(ob,eave-.11)],trim);
    face([at(ob,eave-.11),at(oa,eave-.11),at(oa,eave-.24),at(ob,eave-.24)],colonial?0x897a67:0x716b61);
    face([at(ob,eave-.24),at(oa,eave-.24),at(a,eave-.22),at(b,eave-.22)],0xa99b80);
    const gallery=n[0]<-.83 && len>5;
    const top=eave-.22,base=.17;
    const bays=Math.max(1,Math.round(len/(gallery?(colonial?3.5:4.9):5.4)));
    const slot=len/bays;
    panel(0,len,-.06,base,0,floor?shade:0x9e9887);
    if(gallery){
      // Shadow under a continuous slab, returned end piers, and a genuinely
      // recessed water-facing wall. The depth stays inside the plan.
      const depth=colonial?1.28:1.54,front=-.04,back=-depth;
      shelf(0,len,base,front,back,0xc6bca6);shelf(0,len,top,front,back,0x9c8971);
      panel(0,len,top-.26,top,.015,trim);
      panel(0,len,top-.31,top-.26,.015,0x80786c);
      for(let k=0;k<=bays;k++){
        const mid=k*slot,w=k===0||k===bays?.45:colonial?.22:.17;
        const l=Math.max(0,mid-w),r=Math.min(len,mid+w);
        panel(l,r,base,top-.26,front,trim);
        jamb(l,base,top-.26,front,back,shade);jamb(r,base,top-.26,front,back,shade);
      }
    }
    for(let k=0;k<bays;k++){
      const l=k*slot,r=l+slot,depth=gallery?(colonial?-1.28:-1.54):0;
      const wallColor=gallery?shade:plaster;
      if(slot<2.65){panel(l,r,base,top,depth,wallColor,stucco);continue}
      const span=gallery?slot*.78:Math.min(slot*.62,colonial?1.64:2.48);
      const center=(l+r)/2,lo=center-span/2,hi=center+span/2;
      const sill=gallery?.27:colonial?.82:.71,head=gallery?top-.43:top-.47;
      panel(l,lo,base,top,depth,wallColor,stucco);panel(hi,r,base,top,depth,wallColor,stucco);
      panel(lo,hi,head,top,depth,wallColor,stucco);panel(lo,hi,base,sill,depth,wallColor,stucco);
      const glazing=depth-(gallery?.13:.27);
      jamb(lo,sill,head,depth,glazing,0xbdb19a);jamb(hi,sill,head,depth,glazing,0x9c9785);
      shelf(lo,hi,head,depth,glazing,0x8e846e);shelf(lo-.05,hi+.05,sill,depth+.075,glazing,trim);
      panel(lo-.05,hi+.05,sill-.09,sill,depth+.075,trim);
      const panes=gallery&&!colonial?3:2,bar=gallery?.072:.058;
      for(let j=0;j<panes;j++){
        const left=lo+(hi-lo)*j/panes,right=lo+(hi-lo)*(j+1)/panes;
        const lit=night&&(record.oid+i+floor*3+k*2)%9===0;
        const x0=left+bar,x1=right-bar,y0=sill+bar,y1=head-bar;
        const open=gallery&&j===(k+floor)%panes;
        const light=lit?.36:0;
        panel(left,x0,sill,head,glazing,frame);panel(x1,right,sill,head,glazing,frame);
        panel(x0,x1,sill,y0,glazing,frame);panel(x0,x1,y1,head,glazing,frame);
        if(open){
          const room=glazing-.76;
          jamb(x0,y0,y1,glazing,room,0x8a8273);jamb(x1,y0,y1,glazing,room,0x797870);
          shelf(x0,x1,y0,glazing,room,0xa29985);shelf(x0,x1,y1,glazing,room,0x807763);
          panel(x0,x1,y0,y1,room,colonial?0x87715c:0x687674,undefined,light*.40);
          // The gathered linen at the sliding leaf stands clear of the rear
          // plaster. Its lit and shaded folds survive the oblique ride view.
          const width=(x1-x0)*.36;
          for(let f=0;f<4;f++){
            const x=x0+f*width/4,dx=width/8,d=room+.27;
            face([p(x,y0+.12,d),p(x+dx,y0+.11,d+.067),p(x+dx,y1-.08,d+.067),p(x,y1-.08,d)],0xded5ba);
            face([p(x+dx,y0+.11,d+.067),p(x+2*dx,y0+.12,d),p(x+2*dx,y1-.08,d),p(x+dx,y1-.08,d+.067)],0xa69e8a);
          }
        }else{
          const u0=.517+.447*(x0-lo)/span,u1=.517+.447*(x1-lo)/span;
          const glass=[[u1,.55],[u0,.55],[u0,.96],[u1,.96]];
          panel(x0,x1,y0,y1,glazing,lit?0xe5c69c:gallery?0xa4bec1:0xb6cbce,glass,light);
          if((i+k+floor)%3===1){
            const hem=y1-(y1-y0)*(colonial?.30:.21);
            panel(x0,x1,hem,y1,glazing+.014,colonial?0xc3b395:0xcdd0b9);
            panel(x0,x1,hem,hem+.036,glazing+.018,0x979984);
          }
        }
        if(colonial)panel(left,right,head-.52,head-.45,glazing+.017,frame);
      }
      if(gallery&&floor){
        // Low solid end panels and open metal pickets give a second depth
        // plane, with sky and dark glazing visible between the uprights.
        const d=-.13;panel(l,r,base,.38,d,trim);
        const posts=Math.ceil(slot/.32);
        for(let j=1;j<posts;j++){const u=l+j*slot/posts;panel(u-.022,u+.022,.38,1.06,d,colonial?trim:0x696b60)}
        panel(l,r,1.04,1.115,d,colonial?trim:0x777e76);
        shelf(l,r,1.115,d+.034,d-.046,trim);
      }
    }
  }
}

export function buildFlamingoHomes(ix,iz,tileSize,group,include,owned,homeMaterial,shore,night) {
  for(const home of homes){
    const [x,s]=home.center;
    if(Math.floor(x/tileSize)!==ix || Math.floor(s/tileSize)!==iz)continue;
    const batch=new SurveyedHouseBatch(),colonial=home.stories===3;
    const pin={oid:home.oid,x,s,heading:0,variant:colonial?2:3};
    const ground=shore.dryHeight(x,s),floorHeight=colonial?2.96:3.04;
    for(let floor=0;floor<home.stories;floor++){
      const ring=(floor?home.upper:home.roof).map(([east,north])=>[east-x,s-north]);
      const record={oid:home.oid,rings:[ring],aerial:{roofRGB:home.color}};
      const roofBuilder=floor===1&&colonial?()=>{}:(ring,eave,pitch,color,face,build)=>courseRoof(ring,eave,pitch*(floor?1:.65),color,face,build);
      batch.add(pin,record,ground+floor*floorHeight,night,{roofBuilder,
        wallBuilder:(...args)=>buildElevation(...args,floor)});
    }
    const geometry=batch.geometry(),material=flamingoMaterial(homeMaterial(),night);
    const mesh=new Mesh(geometry,material);
    mesh.name='Flamingo Canal footprint '+home.oid;
    group.add(mesh);include(mesh);owned.push(geometry,material);
  }
}
