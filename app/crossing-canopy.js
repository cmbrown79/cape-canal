// Closed crowns, forked wood and folded leaves in the surveyed world frame.
// The two oblique photographs supply angles and colour samples at authoring time.
import * as T from '../vendor/three.module.js';
import {approachHalfWidth} from './crossing-collision.js';
import {eurekaLandings} from './wet-structures.js';
import observations from '../data/authoring/eureka-canopy.json' with {type:'json'};

const tau=Math.PI*2;

function model(seed,kind,far) {
  function rand() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  const p=[],colors=[],index=[],uv=[],surface=[];
  function vertex(x,y,z,light,red=1,blue=1,face=-1,u=0,v=0) {
    uv.push(u,v);surface.push(face);
    colors.push(red*light,light,blue*light);
    p.push(x,y,z);
    return p.length/3-1;
  }
  // Compact, closed clusters share an irregular outer rim with the smaller
  // leaf sprays. Local radial shading keeps their underside in contact shadow.
  function lobe(x,y,z,rx,ry,rz,light,turn) {
    const sides=far?5:7;
    const rings=[];
    for(const [width,h] of [[.63,-.75],[1,-.05],[.53,.72]]) {
      const ring=[];
      for(let i=0;i<sides;i++) {
        const a=tau*i/sides+turn+.13*h, wobble=.82+.16*Math.sin(a*3+turn)+.25*rand();
        const shade=light*(.72+.37*h+.33*rand()+.16*Math.cos(a+turn));
        ring.push(vertex(x+rx*width*wobble*Math.cos(a),y+ry*(h+.19*(rand()-.5)),
          z+rz*width*wobble*Math.sin(a),shade,1.02+h*.03,1-h*.12,0));
      }
      if(rings.length) {
        const last=rings.at(-1);
        for(let i=0;i<sides;i++) {
          const j=(i+1)%sides;
          index.push(last[i],ring[i],last[j],last[j],ring[i],ring[j]);
        }
      }
      rings.push(ring);
    }
    const cap=vertex(x+.08*rx,y+ry,z-.16*rz,light*1.23,1,1,0);
    const bottom=vertex(x,y-ry,z,light*.31,1,1,0);
    for(let i=0;i<sides;i++) {
      const j=(i+1)%sides;
      index.push(rings[2][i],cap,rings[2][j],rings[0][i],rings[0][j],bottom);
    }
  }
  function limb(a,b,r0,r1) {
    const start=p.length/3;
    for(const [v,r] of [[a,r0],[b,r1]]) for(let i=0;i<5;i++) {
      const angle=i*tau/5;
      vertex(v[0]+Math.cos(angle)*r,v[1],v[2]+Math.sin(angle)*r,.50+.17*Math.cos(angle),1.30,1.04);
    }
    for(let i=0;i<5;i++) {
      const j=(i+1)%5;
      index.push(start+i,start+i+5,start+j,start+j,start+i+5,start+j+5);
    }
  }
  // Each leaf-bearing shoot has a fixed attachment to a fork and a folded
  // midrib. The open volume between neighbouring sprays shows sky or branch.
  function shoot(x,y,z,a,length,width,rise,light,tile,twist) {
    const dx=Math.cos(a),dz=Math.sin(a);
    const start=p.length/3;
    const stations=far?[[0,.43],[1,.72]]:[[0,.41],[.52,1],[1,.73]];
    for(const [t,span] of stations) for(const sign of [-1,1]) {
      const edge=width*span*sign;
      vertex(x+dx*length*t-dz*edge,y+t*rise+.16*rise*Math.sin(t*Math.PI)+edge*twist,
        z+dz*length*t+dx*edge,light*(.66+.46*t),1,.91,1,
        (tile%4+.018+.964*(sign+1)/2)/4,.755-.25*Math.floor(tile/4)+t*.239);
    }
    for(let i=2;i<stations.length*2;i+=2) {
      const k=start+i;index.push(k-2,k-1,k,k,k-1,k+1);
    }
  }
  if(kind==='bough') {
    // A cluster of rooted forks runs out over water. The longest bends down
    // to the surface, leaving air underneath and between the leafy ends.
    for(let j=0;j<7;j++) {
      const z=(j-3)/3,reach=.65+.32*Math.cos(z*1.55)+.04*rand();
      const root=[.015,-.12,z*.64], crotch=[.29,.49+.15*rand(),z*.79];
      const elbow=[reach*.70,.54+.35*rand(),z*.90];
      const nose=[reach,.14+.14*rand(),z*.94];
      limb(root,crotch,.035,.022);limb(crotch,elbow,.023,.012);
      if(!far) limb(elbow,nose,.013,.003);
      if(j%2===1) {
        // Sheltered leafy knots at the forks break the reflection into broad
        // lobes. They hang well above the open gaps between the stems.
        lobe(reach*.74,.65,z*.82,.15,.21,.18,.68,.63*j);
        shoot(reach*.70,.59,z*.83,.66*z,.27,.17,.33,1.01,7,.34);
        shoot(reach*.72,.72,z*.81,-.71*z,.24,.14,.18,.87,7,-.51);
      }
      const sprays=far?5:10;
      for(let k=0;k<sprays;k++) {
        const t=k/(sprays-1),a=(k%2?1:-1)*(.53+rand()*.78)+z*.39;
        const start=.30+t*.61;
        const y=(1-t)*.54+t*.19+.44*Math.sin(Math.PI*t)+.10*rand();
        const dz=z*(.67+.23*t)+(rand()-.5)*.11;
        shoot(reach*start,y,dz,a,.19+.14*rand(),.10+.075*rand(),
          (k%3===0?.17:-.19)-.10*t,.68+.39*rand()+.08*y,(k+j)%3,(rand()-.5)*1.2);
      }
      // Fine, trailing tips are part of the leafy branch; water shows
      // through the spaces and picks up its shaded underside in the mirror.
      for(const turn of [-.78,.16,.94]) {
        shoot(reach*.66,.40+.12*Math.cos(z*2),z*.76,turn+z*.4,
          .40,.16,-.55,.71+.10*Math.cos(turn),7,turn*.46);
      }
      shoot(nose[0]-.15,nose[1],nose[2],.47*z,.19,.10,-.24,.65,j%3,.71*z);
    }
  } else if(kind==='rush') {
    // Individual culms root in four uneven stools. A dry, folded sheath
    // arches between some stems. Both levels retain the tall outer stalks.
    for(let j=0;j<4;j++) {
      const cz=[-.73,-.26,.18,.66][j],cx=[.14,-.48,.34,-.04][j];
      // Short blades fill just the middle of each stool behind its individual
      // stems. The borders remain porous, particularly below the seed heads.
      for(let k=0;k<(far?2:3);k++) {
        const a=k*2.28+j,w=.29+.04*k,dx=Math.cos(a),dz=Math.sin(a);
        const start=p.length/3, tile=k===1?8:9;
        for(const [y,lean,light] of [[0,0,.59],[.58,.12,.94],[.88,.27,1.10]]) for(const side of [-1,1]) {
          vertex(cx+dx*lean-dz*w*side,y,cz+dz*lean+dx*w*side,light,.96,.79,1,
            (tile%4+.025+.95*(side+1)/2)/4,.255+.238*y/.88);
        }
        index.push(start,start+1,start+2,start+2,start+1,start+3,
          start+2,start+3,start+4,start+4,start+3,start+5);
      }
      const stems=far?11:26;
      for(let k=0;k<stems;k++) {
        const a=k*2.39996+j,depth=.13+.55*Math.sqrt(rand());
        const x=cx+Math.cos(a)*depth,z=cz+.36*Math.sin(a)*depth;
        const h=(1-.38*depth)*(.53+.53*rand()),w=.010+.013*rand();
        const bend=.13+.27*rand(), dry=k%4===1,light=.69+.54*rand(),
          dx=Math.cos(a),dz=Math.sin(a);
        const blade=(t,y,side,width,shade)=>vertex(x+dx*bend*t-dz*side*width,y*h,
          z+dz*bend*t+dx*side*width,light*shade,dry?1.34:.83,dry?1.18:.68);
        const a0=blade(0,0,-1,w,.44),b0=blade(0,0,1,w,.57);
        const a1=blade(.26,.67,-1,w*.79,.77),b1=blade(.26,.67,1,w*.79,1.07);
        const tip=blade(1,1,0,0,1.29);
        index.push(a0,b0,a1,a1,b0,b1,a1,b1,tip);
        if(!far && k%3===0) {
          const neck=blade(.33,.49,0,0,.60), fold=blade(.77,.77,0,0,1.24);
          const edge=blade(.77,.74,1,w*1.86,.84),end=blade(1.67,.64,0,0,.99);
          index.push(neck,fold,edge,fold,end,edge);
        }
      }
    }
  } else if(kind==='reeds') {
    // Solid bent blades and tawny culm sheaths, bright down one fold. Clumps
    // remain legible against darker brush from both sides of the racing line.
    const n=far?44:120;
    for(let j=0;j<n;j++) {
      const a=rand()*tau, radius=Math.sqrt(rand()),x=radius*Math.cos(a),z=radius*Math.sin(a);
      const turn=rand()*tau, dx=Math.cos(turn),dz=Math.sin(turn), h=.39+.63*rand();
      const w=.0022+.0038*rand(),lean=.13+.46*rand(),dry=rand()<.43;
      const light=(dry?1.23:.79)*(.70+.53*rand());
      const blade=(u,v,side,l)=>vertex(x+dx*lean*u-dz*side*w,v*h,
        z+dz*lean*u+dx*side*w,light*l,dry?1.42:.85,dry?1.20:.72);
      const l=blade(0,0,-1,.35),r=blade(0,0,1,.48),k=blade(.35,.72,-1,.68),
        m=blade(.37,.71,0,1.55),q=blade(.35,.72,1,1.13),t=blade(1,1,0,1.44);
      index.push(l,k,m,l,m,r,r,m,q,k,t,m,m,t,q);
    }
  } else {
    const tree=kind==='crown',low=tree?.21:.055;
    const trunk=[-.04,low+.14,.01];
    limb([.06,-.05,.02],trunk,tree?.066:.038,tree?.045:.022);
    // Unequal leaders rise and lean to one side; their opaque interiors
    // stop below the leafy extremities. Twigs break out above and to the sides.
    // Seed all leaders first so full and distant geometry agree on the spread.
    const leaders=[];
    for(let i=0;i<9;i++) {
      const a=i*2.39996+.47*rand(), outer=i<6;
      const reach=outer?.51+.25*rand():.16+.33*rand(), y=low+(1-low)*(outer?.19+.27*rand():.50+.23*rand());
      leaders.push({a,x:Math.cos(a)*reach+.13*y,z:Math.sin(a)*reach-.09*y,y,
        width:.24+.21*rand(),height:(outer?.15:.18)+.12*rand(),light:.68+.55*rand()});
    }
    lobe(.06,low+.29,-.04,.76,.27,.70,.65,.3);
    for(const [i,b] of leaders.entries()) {
      const {x,y,z,width,height,light,a}=b;
      const elbow=[x*.66,y*.68,z*.63];
      if(!far && i<4) {limb(trunk,elbow,.038,.022);limb(elbow,[x,y,z],.024,.009);}
      if(i%2===0) lobe(x,y,z,width,height,width*(.72+.35*rand()),light,a);
      // Length and incline are independent of the camera. A mix of hanging,
      // level and upturned shoots keeps daylight visible between the tips.
      const count=far?4:10;
      for(let j=0;j<count;j++) {
        const dir=a+j*2.39996+.34*rand();
        const lift=(j%3===0?.58:j%3===1?.25:-.13)+rand()*.22;
        const start=.14+.39*rand(),length=width*(.90+.55*rand());
        const yy=y+height*(.17+.63*rand());
        shoot(x+Math.cos(dir)*width*start,yy,z+Math.sin(dir)*width*start,
          dir,length,width*(.31+.25*rand()),height*lift,light*(.85+.58*rand()),
          (i+j)%3,(rand()-.5)*1.9);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('leafSurface',new T.Float32BufferAttribute(surface,1));
  geo.setIndex(index);geo.computeBoundingBox();
  const bounds=geo.boundingBox;
  // Unit lateral radii and unit height make the offline constraints actual
  // metres at either LOD. Boughs keep the buried wood and trailing leaf tips
  // below the local water datum.
  geo.translate(-(bounds.min.x+bounds.max.x)/2,kind==='bough'?0:-bounds.min.y,-(bounds.min.z+bounds.max.z)/2);
  const size=geo.boundingBox.getSize(new T.Vector3());
  geo.scale(2/size.x,1/(kind==='bough'?bounds.max.y:size.y),2/size.z);
  // Waterward reach is measured from the first woody root; the other
  // prototypes use a centred lateral radius.
  if(kind==='bough') {geo.scale(.5,1,1);geo.translate(.5,0,0);}
  geo.computeVertexNormals();geo.computeBoundingSphere();
  return geo;
}

export function crossingCanopy(course,atlas) {
  if(course.source?.geometrySha256!==observations.geometrySha256) return null;
  const models={},reduced={},bySide=new Map([[-1,[]],[1,[]]]),coverage=[];
  const fringe=[...observations.views.E1.fringe,...observations.views.E2.fringe];
  const berths=eurekaLandings(course)?.parts.filter(p=>p.kind==='dock'||p.kind==='housing')??[];
  const ramp=course.raceDressing?.objects.find(o=>o.required && o.guide);
  for(const [index,kind] of ['crown','skirt','reeds','bough','rush'].entries()) {
    const key='crossing-'+kind;
    models[key]=model(9331+index*531,kind,false);
    reduced[key]=model(9331+index*531,kind,true);
  }
  for(const [shot,view] of Object.entries(observations.views)) {
    for(const side of [-1,1]) {
      const rows=view.plants.filter(p=>p[1]===side);
      bySide.get(side).push(...rows);
      coverage.push({side,shot,start:rows[0][0]-6,end:rows.at(-1)[0]+5,rows});
    }
  }
  function retain(kind,s,side,depth) {
    // Preserve the sampled upper bank. At the photographed emergent stands,
    // show the actual stems against open water instead of filling the toe
    // with the generic scrub and dry cattails also emitted by aerial cover.
    if(depth<2.65 && (kind.startsWith('shrub') || kind.startsWith('reed') || kind==='banana') &&
      fringe.some(f=>f.kind==='rush' && f.side===side && Math.abs(f.s-s)<f.halfLength+1)) return false;
    const zone=coverage.find(z=>z.side===side && z.start<=s && s<=z.end);
    if(!zone) return true;
    if(kind==='oak' || kind==='palm0') return false;
    if(kind==='palm1') {
      // The southern west bank has photographed grouped fan palms. In the
      // north a few small fans peek out of the broadleaf cover in two sectors.
      const at=zone.rows.reduce((a,b)=>Math.abs(a[0]-s)<Math.abs(b[0]-s)?a:b);
      const u=at[8];
      return zone.shot==='E2'?side<0 && u>885 && u<1250:
        ((u>155 && u<242)||(u>955 && u<1054)) && Math.sin(s*.83)>.05;
    }
    return true;
  }
  function plant(put,rows,side,s0,s1,bank,height,clear,mouths) {
    for(const f of fringe) {
      if(side!==f.side || f.s<s0 || f.s>=s1) continue;
      const s=f.s, rs=f.halfLength;
      if(s-rs<rows[0].s || s+rs>rows.at(-1).s ||
        mouths.some(m=>m.side===side && s+rs>m.start && s-rs<m.end)) continue;
      // Evaluate the protected lane at every bank or guide breakpoint inside
      // the actual clump, including the full-width north landing.
      const stations=[s-rs,s,s+rs,...rows.filter(v=>s-rs<v.s && v.s<s+rs).map(v=>v.s)];
      if(ramp) for(const limit of [ramp.guide.startS,ramp.s,ramp.s+ramp.length,ramp.landingStart,ramp.landingEnd])
        if(s-rs<=limit && limit<=s+rs) stations.push(limit);
      let clearance=Infinity;
      for(const t of stations) {
        const mid=(bank(t,-1)+bank(t,1))*.5;
        let wetLimit=side*mid+10;
        if(ramp) {
          const guide=approachHalfWidth(ramp,t);
          if(guide!=null) wetLimit=Math.max(wetLimit,side*ramp.x+guide+1);
          if(t>=ramp.s && t<=ramp.s+ramp.length) wetLimit=Math.max(wetLimit,side*ramp.x+ramp.width/2+1);
          if(t>=ramp.landingStart && t<=ramp.landingEnd) wetLimit=Math.max(wetLimit,side*ramp.x+ramp.landingWidth/2+.5);
        }
        clearance=Math.min(clearance,side*bank(s)-wetLimit);
      }
      const edge=bank(s), bough=f.kind==='bough';
      const radius=Math.min(1.31,.77+.22*f.inset);
      const inset=Math.min(f.inset+(bough?0:radius),clearance);
      if(inset<.20) continue;
      const width=bough?inset+.68:radius;
      const x=bough?edge+side*.68:edge-side*(inset-width);
      if(!clear(x,-s,.55) || !clear(edge-side*inset,-s,.55)) continue;
      // Emergent roots disappear beneath the local water plane. The bough
      // starts in the bank and points outwards; only foliage occupies water.
      const floor=bough?Math.min(.025,height(s,x)-.09):-.25;
      put('crossing-'+f.kind,x,floor,-s,width,Math.max(.55,f.height-floor),rs,side===-1?0:Math.PI,parseInt(f.srgb,16));
    }
    for(const [s,,d,rx,rs,top,swatch,kind] of bySide.get(side)) {
      if(kind==='reeds' && fringe.some(f=>f.kind==='rush' && f.side===side && Math.abs(f.s-s)<f.halfLength+rs)) continue;
      if(s<s0 || s>=s1 || s-rs<rows[0].s || s+rs>rows.at(-1).s) continue;
      if(mouths.some(m=>m.side===side && s+rs>m.start && s-rs<m.end)) continue;
      let x=bank(s)+side*d;
      const a=.19*Math.sin(s*.73+side)+(Math.sin(s*2.19)>0?Math.PI:0), co=Math.abs(Math.cos(a)),si=Math.abs(Math.sin(a));
      // Check the rotated envelope at both ends and at the root. No branch
      // enters the central twenty metres even when the bank is oblique.
      const extent=rs*co+rx*si;
      // The photo sees these fitted crowns from 185 m away. At the pier
      // their actual outer lobes must clear the workers' planks and lights.
      const halfX=rx*co+rs*si,edge=bank(s);
      for(const berth of berths){
        if(Math.sign(berth.x-(bank(s,-1)+bank(s,1))*.5)!==side ||
           Math.abs(s-berth.s)>extent+berth.length*.5+.20)continue;
        const landward=side*berth.x+berth.width*.5+.30;
        if(side*x-halfX<landward && side*edge-landward<halfX)
          x=side*Math.max(side*x,landward+halfX);
      }
      if(!clear(x,-s,.45)) continue;
      const allowance=Math.min(...[s-extent,s,s+extent].map(t=>side*(x-(bank(t,1)+bank(t,-1))*.5)-10));
      const width=Math.min(rx,(allowance-rs*si)/co);
      if(width<=0) continue;
      const floor=height(s,x)-.13;
      if(top<=floor+.28) continue;
      put('crossing-'+kind,x,floor,-s,width,top-floor,rs,a,parseInt(swatch,16));
    }
  }
  // The closed interiors are textured in world metres. Each folded outer
  // shoot samples only its assigned spray tile, including actual gaps.
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  material.onBeforeCompile=shader=>{
    shader.uniforms.canopyAtlas={value:atlas};
    shader.vertexShader='attribute float leafSurface; varying float vLeafSurface; varying vec2 vSpray; varying vec3 vBranch;\n'+
      shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
      vLeafSurface=leafSurface; vSpray=uv; vBranch=(instanceMatrix*vec4(position,1.)).xyz;`);
    shader.fragmentShader='uniform sampler2D canopyAtlas; varying float vLeafSurface; varying vec2 vSpray; varying vec3 vBranch;\n'+
      shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      if(vLeafSurface>.5){
        vec4 leaf=texture2D(canopyAtlas,vSpray); if(leaf.a<.27) discard;
        diffuseColor.rgb*=vec3(.57,.72,.54)+leaf.rgb*vec3(5.,4.5,4.);
      }else if(vLeafSurface>-.5){
        vec2 face=vec2(vBranch.x+.57*vBranch.z,vBranch.y+.31*vBranch.z-.25*vBranch.x);
        vec4 leaf=texture2D(canopyAtlas,(vec2(.02,3.02)+fract(face*.90)*.96)*.25);
        vec4 shade=texture2D(canopyAtlas,(vec2(1.02,3.02)+fract(face.yx*.37+vBranch.z*.29)*.96)*.25);
        diffuseColor.rgb*=vec3(.26,.33,.28)+leaf.a*(.24+leaf.rgb*4.)+shade.a*.34;
      }`);
  };
  return {models,reduced,retain,plant,material};
}
