import {wakeSurfaceGLSL} from './wake-surface.js';
import * as T from '../vendor/three.module.js';
import {swellGLSL} from './waves.js';

const tau = Math.PI * 2;
const bark = 11;
const v = (x, y, z) => new T.Vector3(x, y, z);
const offset = (p, a, radius, rise) => v(p.x + Math.cos(a)*radius, p.y + rise, p.z + Math.sin(a)*radius);

// A model is shared by every instance of its species. Bark, petioles and cutout
// sprays share an atlas so a tree's wood and leaves take one draw per chunk.
class Plant {
  constructor() {
    this.pos = []; this.uv = []; this.color = []; this.indices = []; this.tips = [];
  }
  strip(left, right, tile, rootLight, tipLight, tint) {
    const base = this.pos.length / 3;
    const leaf = tile<3 || tile===4 || tile===6 || (tile>=8 && tile<=10);
    for (let j=0; j<left.length; j++) {
      const t = j / (left.length-1), light = T.MathUtils.lerp(rootLight, tipLight, t);
      for (const [i,p] of [left[j],right[j]].entries()) {
        this.pos.push(p.x,p.y,p.z);
        this.color.push(light*(tint?.[0]??1),light*(tint?.[1]??(leaf?.84:1)),light*(tint?.[2]??(leaf?.71:1)));
        this.tips.push(leaf?t*t:0);
        // Five-texel gutters keep the first mip levels independent.
        this.uv.push((tile%4 + .0195 + i*.961)/4, 1-(Math.floor(tile/4) + .9805-t*.961)/4);
      }
      if (j) {
        const k=base+j*2;
        this.indices.push(k-2,k-1,k, k,k-1,k+1);
      }
    }
  }
  // Atlas coordinates are local to the painted tile, with y down. Keep the
  // folded surface, its light gradient and the alpha silhouette registered.
  leafVertex(p,tile,x,y,light,tip) {
    this.pos.push(p.x,p.y,p.z);
    this.uv.push((tile%4+T.MathUtils.clamp(x,4.5,251.5)/256)/4,
      1-(Math.floor(tile/4)+T.MathUtils.clamp(y,4.5,251.5)/256)/4);
    this.color.push(light*(.88+.27*tip),light*(.93+.16*tip),light*(.99-.21*tip));
    this.tips.push(tip);
    return this.tips.length-1;
  }
  // Two flanks share a raised midrib. At distance a shoot needs just its
  // oblique plane, but its attachment, reach and texture still agree.
  foldedRow(mid,angle,width,roll,camber,tile,y,light,tip,far,previous) {
    const row=[];
    for(const k of (far?[-1,1]:[-1,0,1])) {
      const p=offset(mid,angle+Math.PI/2,k*width,k*roll-(far?0:Math.abs(k)*camber));
      row.push(this.leafVertex(p,tile,128+k*124,y,light*(1+.09*k),tip));
    }
    if(previous) for(let j=1;j<row.length;j++)
      this.indices.push(previous[j-1],previous[j],row[j-1],row[j-1],previous[j],row[j]);
    return row;
  }
  // The leafy end rolls over a raised shoulder. Cutout side faces turn
  // down into shelter even at grazing angles along the waterline.
  bough(start,dir,length,rise,width,roll,light,far) {
    const foot=this.leafVertex(start,7,128,251,light*.38,.01);
    const shoulder=offset(start,dir,length*.47,rise*.69+width*.52);
    const row=this.foldedRow(shoulder,dir,width,roll*.50,width*.69,7,162,light*.92,.36,far);
    for(let n=1;n<row.length;n++) this.indices.push(foot,row[n],row[n-1]);
    const end=offset(start,dir,length,rise-width*.14);
    this.foldedRow(end,dir,width*.89,roll,width*.45,7,5,light*1.21,.72,far,row);
  }
  stalk(p,hub,a,w,tint) {
    this.strip([offset(p,a-1.57,w,0),offset(hub,a-1.57,w*.52,0)],
      [offset(p,a+1.57,w,0),offset(hub,a+1.57,w*.52,0)],bark,.57,1,tint);
  }
  limb(from, to, lower, upper, sides=5, tint) {
    const along = to.clone().sub(from).normalize();
    const x = v(0,0,1).cross(along).normalize(), z = along.clone().cross(x);
    const rim = (p, k, radius) => p.clone()
      .addScaledVector(x,radius*Math.cos(k*tau/sides)).addScaledVector(z,radius*Math.sin(k*tau/sides));
    for (let k=0;k<sides;k++)
      this.strip([rim(from,k,lower),rim(to,k,upper)], [rim(from,k+1,lower),rim(to,k+1,upper)], bark,.56,.98,tint);
  }
  // Solid blades use a small patch of the opaque litter tile for fine grain.
  // Each pleat keeps its own normal and light-catching ridge at grazing angles.
  blade(points,tint,tip) {
    const base=this.pos.length/3;
    for(const [i,p] of points.entries()) {
      this.pos.push(p.x,p.y,p.z);
      this.uv.push(.121+(i===1?.016:0),.115+i*.008);
      this.tips.push(tip);
      this.color.push(...tint);
    }
    this.indices.push(base,base+1,base+2);
    if(points.length===4) this.indices.push(base,base+2,base+3);
  }
  // Map the fan tile around its painted hub (128,172), following the same
  // radiating fingers as the solid pleats used near the boat.
  fan(hub,rim,dead) {
    const base=this.pos.length/3, tile=dead?5:4;
    const add=(p,u,v,light)=>{
      this.pos.push(p.x,p.y,p.z);
      this.uv.push((tile%4+u/256)/4,1-(1+v/256)/4);
      this.color.push(light,light*(dead?.93:1),light*(dead?.88:.80));
      this.tips.push(dead?0:light*.55);
    };
    add(hub,128,172,.64);
    for(const [i,[p,angle]] of rim.entries()) {
      const a=angle*1.4/1.23, reach=104+58*Math.cos(a);
      add(p,128+Math.sin(a)*reach,184-Math.cos(a)*reach,dead?1:1.24);
      if(i) this.indices.push(base,base+i,base+i+1);
    }
  }
  upright(p, angle, width, height, lean, tile, shade) {
    const mid=offset(p,angle,lean,height);
    const foot=height<0?mid:p, head=height<0?p:mid;
    this.strip([offset(foot,angle-Math.PI/2,width,0),offset(head,angle-Math.PI/2,width,0)],
      [offset(foot,angle+Math.PI/2,width,0),offset(head,angle+Math.PI/2,width,0)],tile,shade*.45,shade);
  }
  geometry() {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.color,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
    g.setAttribute('leafTip',new T.Float32BufferAttribute(this.tips,1));
    g.setIndex(this.indices); g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
}

function uprightScrub(far) {
  const m=new Plant(), fork=v(.09,.19,.04);
  // Local metre coordinates of the six terminal shoots in the existing
  // upright shrub. The upper boughs screen the north right-bank roofline.
  const leaders=[[1.34,1.43,.18,.40,.87],[-.30,1.80,.16,-3.08,1.01],
    [.41,1.05,-1.00,-1.11,.99],[.78,1.35,.88,1.25,.99],
    [-.22,1.76,-.27,-2.26,.88],[1.32,1.50,-.23,.04,.82]];
  for(const [i,[x,y,z,a,size]] of leaders.entries()) {
    const tip=v(x,y,z), elbow=fork.clone().lerp(tip,.55);
    elbow.y-=.20;
    m.stalk(fork,tip,a,.057,[.55,.57,.46]);
    const light=.80+.24*(y-1);
    m.bough(tip,a,size*.59,size*1.24,size*.92,.12*size,light,far);
    m.upright(tip,a+1.41,.80*size,.85*size,-size*.56,7,light);
    if(!far || i%2===0) m.bough(elbow,a+.51,size*.63,size*1.10,size*.71,-.17*size,light*.79,true);
  }
  return m.geometry();
}

function hardwood(r, far, oak) {
  const m=new Plant(), spreading=!oak;
  const fork=oak?v(.25,1.80,.12):v(.06,.16,.04);
  const rx=oak?3.84:2.25, rz=oak?3.12:1.33;
  const h=oak?5.10:.88;
  const wood=[.57,.61,.52];
  if(oak) m.limb(v(0,-.12,0),fork,.38,.23,far?4:6,wood);
  const leaders=oak?8:7;
  for(let i=0;i<leaders;i++) {
    const a=i*2.39996+r()*.4, upper=i%3===1, reach=upper?.39+.15*r():.74+.19*r();
    const direction=v(Math.cos(a)*rx,0,Math.sin(a)*rz);
    const elbow=fork.clone().addScaledVector(direction,reach*.44);
    elbow.y+=h*(upper?.38:.14);
    const tip=fork.clone().addScaledVector(direction,reach);
    tip.y+=h*((upper?.80:.36)+.15*Math.cos(a)+.16*r());
    const girth=oak?.18:.061;
    // The sheltered fork tapers to a single point. At 68 m a single wood
    // triangle reaches the same terminal shoot as the near bent branch.
    if(oak && !far) m.limb(fork,elbow,girth,girth*.57,3,wood);
    const from=oak && !far?elbow:fork;
    const woodEdge=(p,w,side,y)=>m.leafVertex(
      offset(p,a+side*Math.PI/2,w,side*w*.27),bark,128+side*90,y,.40+.10*side,0);
    let l=woodEdge(from,girth,-1,250),rr=woodEdge(from,girth,1,250);
    if(!oak && !far) {
      const left=woodEdge(elbow,girth*.57,-1,132),right=woodEdge(elbow,girth*.57,1,132);
      m.indices.push(l,rr,left,left,rr,right);
      l=left; rr=right;
    }
    m.indices.push(l,rr,m.leafVertex(tip,bark,128,6,.58,0));
    const size=(oak?1.84:1.12)*(.85+.31*r());
    for(let j=0;j<3;j++) {
      const dir=a+[.10,1.19,-1.31][j]+.28*(r()-.5);
      const start=elbow.clone().lerp(tip,[.08,.85,.38][j]);
      const len=size*([1.38,1.02,.91][j]+.24*r());
      const rise=size*([upper?.85:.47,upper?.62:.16,.56][j]+.17*r())*(spreading?.72:1);
      const width=size*([.99,.54,.66][j]+.18*r()),roll=width*(r()-.46)*1.38;
      const light=(upper?1.09:.88)*(j===2?.77:1)*(.91+.19*r());
      if(j===2 && (far || i%2===1)) continue;
      const tile=(i+j+Number(spreading))%3;
      if(j===0) {
        m.bough(start,dir,len,rise,width,roll,light,far);
      } else {
        const end=offset(start,dir,len,rise);
        const row=m.foldedRow(start,dir,width,roll*.48,0,tile,251,light*.42,.03,true);
        m.foldedRow(end,dir,width,roll,0,tile,5,light*1.16,.66,true,row);
      }
    }
    if(oak && !upper && !far) m.upright(tip,a+.63,.32,-1.46-.42*Math.cos(a),.12,3,.69);
  }
  return m.geometry();
}

function cabbageFan(m,top,a,pitch,span,stalk,shade,far) {
  const hub=offset(top,a,stalk*Math.cos(pitch),stalk*Math.sin(pitch)+.11);
  m.stalk(top,hub,a,far?.061:.066,[.85,1.18,.57]);
  const base=m.leafVertex(hub,4,128,172,shade*.54,.03);
  // The costa bends forward. The outer fan hangs to each side; seven folded
  // groups have physical clefts, and the cutout subdivides each group again.
  const groups=far?3:7;
  function finger(theta,t,lift) {
    const along=Math.cos(theta)*t, side=Math.sin(theta)*t;
    const point=offset(hub,a,span*(along*Math.cos(pitch)+.17*t*t),
      span*(along*Math.sin(pitch)-.24*t*t-.19*Math.abs(side)+lift));
    const reach=(104+58*Math.cos(theta))*t;
    return m.leafVertex(offset(point,a+Math.PI/2,span*.84*side,0),4,
      128+Math.sin(theta)*reach,172-Math.cos(theta)*reach+12*t*t,
      shade*(.70+.37*t+1.2*lift),.33+.43*t);
  }
  let edge=finger(-1.40,.78,0);
  for(let k=0;k<groups;k++) {
    const theta=-1.40+2.80*(k+.5)/groups;
    const point=finger(theta,1,.095),next=finger(theta+1.40/groups,.68+.07*Math.cos(k),0);
    m.indices.push(base,edge,point,base,point,next);
    edge=next;
  }
}

function featherLeaf(m,top,a,pitch,span,shade,far) {
  // A narrow solid rachis connects every leaflet group, including in the
  // grazing-angle mips where the painted spine alone becomes subpixel.
  const axis=t=>offset(top,a,span*(.94*Math.cos(pitch)*t+.11*t*t),
    span*(Math.sin(pitch)*t-.60*t*t));
  const stops=far?[0,.45,1]:[0,.32,.65,1];
  const edge=side=>stops.map(t=>offset(axis(t),a+side*Math.PI/2,span*(.014-.011*t),0));
  m.strip(edge(-1),edge(1),bark,.66,1.13,[.82,1.05,.54]);
  if(far) {
    // Each side keeps three parted packets. A packet spans several painted
    // pinnae, giving distant mips enough coverage to hold onto the rachis.
    for(let k=0;k<3;k++) for(const side of [-1,1]) {
      const t=.33*k, y=237-214*t, spanY=65;
      const start=.10+.84*t, width=span*(.21+.04*Math.sin(t*Math.PI))*(1-.50*t);
      const root=m.leafVertex(axis(start),6,128,y,shade*.75,.12);
      const end=m.leafVertex(axis(start+.25),6,128,y-spanY,shade*.90,.32);
      const outer=offset(axis(start+.26),a+side*Math.PI/2,width,-width*.46);
      const edge=m.leafVertex(outer,6,128+side*74,y-58,shade*1.08,.73);
      const back=offset(axis(start+.12),a+side*Math.PI/2,width*.67,-width*.21);
      const rib=m.leafVertex(back,6,128+side*50,y-14,shade*1.17,.53);
      m.indices.push(root,rib,edge,root,edge,end);
    }
    return;
  }
  // Each alpha-cut group has free space to the next. Mapping only its own
  // band of pinnae keeps all ten groups from averaging into one paddle.
  for(let band=0;band<10;band++) {
    const t=band/10,y=237-214*t;
    const reach=(38+76*Math.sin(Math.PI*(.12+.88*t)))*(1-.40*t);
    const sweep=16+16*t+5*Math.sin(band*.9);
    for(const side of [-1,1]) {
      const start=.11+.77*(t+(side===1?-.012:.012));
      const tip=axis(start+.12+.04*t);
      const w=span*reach/256*.67*(1+.09*Math.sin(band*2.3+side));
      const p=offset(tip,a+side*Math.PI/2,w,-w*(.46+.34*t));

      const x=128+side*reach, yy=y+(side===1?3:-2);
      const light=shade*(.87+.20*t)*(1+.09*side);
      const v0=m.leafVertex(axis(start),6,128,yy+1,light*.74,.12);
      const v1=m.leafVertex(axis(start+.075),6,128,yy-7,light*.81,.19);
      const outer=m.leafVertex(p,6,x,yy-sweep-5,light*1.09,.83);
      if(band%3!==0) m.indices.push(v0,outer,v1);
      else {
        const shoulder=offset(axis(start+.066),a+side*Math.PI/2,w*.55,-w*.12);
        const fold=m.leafVertex(shoulder,6,128+side*reach*.55,yy-sweep*.58-6,light*1.20,.57);
        m.indices.push(v0,outer,fold,v0,fold,v1);
      }
    }
  }
}

function palm(r, far, sabal) {
  const m=new Plant(), height=sabal?5.6:8.4, bend=sabal?.43:1.03;
  const base=v(0,-.10,0), knee=v(.16*bend,height*.51,.10), top=v(bend,height,.22);
  const radius=sabal?.31:.23, trunk=[.92,.91,.82];
  m.limb(base,knee,radius*1.43,radius,far?4:6,trunk);
  m.limb(knee,top,radius,radius*.85,far?4:6,trunk);
  m.limb(top,offset(top,0,.04,.38),radius*.88,radius*.37,far?3:5,[.63,.76,.48]);
  if(sabal) {
    // Old fans hang in a loose skirt below the live whorls. Each panel maps
    // tip-down; the outer edge is irregular and opens onto the trunk.
    const panels=far?5:8;
    for(let i=0;i<panels;i++) {
      const a=tau*i/panels,b=a+tau/panels,fall=1.89+.54*Math.cos(a*3+.72);
      const side=angle=>[offset(top,angle,.83,-fall+.07*Math.sin(angle)),
        offset(top,angle,1.01,-.56),offset(top,angle,.23,.13)];
      const l=side(a),rr=side(b);
      m.strip(far?[l[0],l[2]]:l,far?[rr[0],rr[2]]:rr,13,.56,.87,[.94,.83,.68]);
    }
  }
  // Independently rotated lower, middle and upright whorls avoid stacking
  // several similarly pitched leaves directly behind one another in profile.
  const tiers=sabal?[7,7,5]:[6,6,4];
  for(let tier=0;tier<3;tier++) {
    const phase=r()*tau;
    for(let i=0;i<tiers[tier];i++) {
      const a=phase+tau*(i+.20*(r()-.5))/tiers[tier];
      const pitch=(sabal?[-.33,.36,1.04]:[.04,.58,1.04])[tier]+.48*(r()-.5)+.13*Math.sin(2*a+tier);
      const span=(sabal?1.62:3.80)*(.86+.21*r())*(tier===2?.85:1);
      const shade=[.86,1.12,1.29][tier]*(.86+.28*r());
      const stalk=.55+.32*r()+(tier===0?.19:0);
      if(far && i%2===1) continue;
      const bud=offset(top,a,.12,.16*tier);
      if(sabal) cabbageFan(m,bud,a,pitch,span,stalk,shade,far);
      else featherLeaf(m,bud,a,pitch,span,shade,far);
    }
  }
  return m.geometry();
}

function sawPalmetto(r,far) {
  const m=new Plant(), crown=v(.17,.35,.06);
  m.limb(v(-.42,-.10,-.12),crown,.18,.12,5);
  for(let j=0;j<9;j++) {
    const a=j*2.39996+r()*.24, dead=j===2 || j===7;
    const reach=.63+r()*.27, rise=dead?.11:.21+.52*r();
    const hub=offset(crown,a,reach,rise);
    const stalk=dead?[1.1,.84,.48]:[.99,1.34,.54];
    if(far) m.strip([offset(crown,a-1.57,.035,0),offset(hub,a-1.57,.022,0)],
      [offset(crown,a+1.57,.035,0),offset(hub,a+1.57,.022,0)],bark,.56,.98,stalk);
    else m.limb(crown,hub,.035,.022,3,stalk);
    const n=far?5:9, width=.69+.24*r(), length=.57+.27*r();
    const point=(angle,d,lift=0)=>{
      const direction=Math.cos(angle)*d;
      const mid=offset(hub,a,length*direction,
        (dead?-.47:rise*.95)*direction+lift-.09*d*d);
      return offset(mid,a+Math.PI/2,width*Math.sin(angle)*d,0);
    };
    // The contiguous basal fan splits only near the tips, with alternating
    // folds, notches and a few folded-back dead fingers below the green crowns.
    const pale=j%3===0;
    const lit=dead?[.80,.59,.26]:pale?[.58,.85,.30]:[.38,.71,.15];
    const shade=dead?[.44,.29,.15]:pale?[.31,.54,.17]:[.19,.41,.10];
    const rim=[];
    for(let k=0;k<n;k++) {
      const edge=-1.23+2.46*k/n,mid=edge+1.23/n;
      const l=point(edge,.71),h=point(mid,.63,.09),end=point(mid,.94+.12*r());
      const right=point(edge+2.46/n,.71);
      if(far) {
        if(!k) rim.push([l,edge]);
        rim.push([end,mid]);
        if(k===n-1) rim.push([right,edge+2.46/n]);
      } else {
        m.blade([hub,l,end,h],lit,dead?.05:.72);
        m.blade([hub,h,end,right],shade,dead?.03:.48);
      }
    }
    if(far) m.fan(hub,rim,dead);
  }
  return m.geometry();
}

function grasses(r, tile, far) {
  const m=new Plant(), root=v(0,0,0);
  for (let j=0;j<4;j++) {
    const a=j*2.4, toe=offset(root,a,r()*.53,0);
    m.upright(toe,a,.78+r()*.44,(tile===10?1.91:1.39)*(.80+r()*.63),
      .11+r()*.56,tile,.80+r()*.43);
  }
  if(tile===10) {
    // The alpha-cut blades fill the stand. Solid stems and chestnut spikes
    // remain distinct above it as the narrow blades approach a mip texel.
    for(let j=0;j<(far?2:6);j++) {
      const a=r()*tau,toe=offset(root,a,.25+.55*r(),-.09);
      const spike=offset(toe,a,.10+r()*.42,1.57+r()*.86);
      const head=offset(spike,a,.021,.21+r()*.15);
      m.limb(toe,spike,.022,.015,3,[.79,1.26,.46]);
      m.limb(spike,head,.042,.038,far?3:5,[.79,.45,.27]);
      if(!far) m.limb(head,offset(head,a,.017,.11),.026,.007,3,[1.23,.84,.43]);
    }
  }
  // Arched straps bring the toe forward over the water. Dry straps lodge
  // between taller green leaves instead of ending on the same horizontal line.
  for(let j=0;j<(far?1:tile===10?9:5);j++) {
    const a=j*2.4+r()*.4,toe=offset(root,a,.13+.48*r(),-.04);
    const reach=.42+.56*r(), h=(tile===8?.65:1.16)*(.61+.6*r()),w=.025+.028*r();
    const knee=offset(toe,a,reach*.41,h*.87), tip=offset(toe,a,reach,h*(.26+.61*r()));
    const l=offset(knee,a-1.57,w,0),rt=offset(knee,a+1.57,w,0);
    const mid=offset(knee,a,.012,.022),dry=j%4===1 || tile===9;
    m.blade([toe,l,tip,mid],dry?[.95,.69,.33]:[.41,.65,.19],.62);
    m.blade([toe,mid,tip,rt],dry?[.51,.38,.16]:[.17,.38,.09],.36);
  }
  return m.geometry();
}

function roots(r) {
  const m=new Plant();
  // Local +X is upslope. Arching primaries enter the undercut and fork into wet mud.
  const collar=v(.47,.67,.08);
  const bleached=[1.65,1.40,.99], wet=[.65,.49,.39];
  m.limb(v(1.07,-.23,-.47),collar,.31,.23,6,bleached);
  for(let j=0;j<7;j++) {
    const endZ=(j/6-.5)*3+(r()-.5)*.50;
    const knee=v(-.16+r()*.26,.40+.28*r(),endZ*.47);
    const toe=v(-.72-r()*.41,.01+r()*.08,endZ);
    m.limb(collar,knee,.12+r()*.10,.084,5,bleached);
    m.limb(knee,toe,.093,.047,4,[1.17,.90,.60]);
    m.limb(toe,v(toe.x-.23,-.27,toe.z+.16),.048,.010,4,wet);
    const fork=v(-.42-.20*r(),.12,toe.z+.33);
    m.limb(knee,fork,.055,.027,4);
    m.limb(fork,v(fork.x-.25,-.20,fork.z+.26),.029,.009,3,wet);
    m.limb(knee,v(knee.x-.07,-.22,knee.z-.16),.021,.006,3,wet);
  }
  return m.geometry();
}

export function createShorePlants(random) {
  const make = far => ({
    oak:hardwood(random(7149),far,true),
    shrub0:hardwood(random(961),far,false), shrub1:uprightScrub(far),
    palm0:palm(random(710),far,false), palm1:palm(random(483),far,true),
    banana:sawPalmetto(random(839),far),reed0:grasses(random(841),8,far),
    reed1:grasses(random(663),9,far),reed2:grasses(random(810),10,far)
  });
  const models=make(false), reduced=make(true);
  models.roots=roots(random(129));
  // The bank survey already uses these woody clearance radii in metres.
  // Pruning card corners must not add roots at mouths, roofs or dock slips.
  const woodyClearance={palm0:5.225491356852628,palm1:3.575625596524651,oak:5.954326985222726,
    shrub0:3.5589603890616384,shrub1:2.4634736007557203};
  const footprint={};
  for(const [kind,geo] of Object.entries(models)) {
    let radius=woodyClearance[kind]??0;
    for(const shape of [geo,reduced[kind]]) {
      if(!shape) continue;
      const p=shape.attributes.position;
      for(let i=0;i<p.count;i++) radius=Math.max(radius,Math.hypot(p.getX(i),p.getZ(i)));
    }
    footprint[kind]=radius;
  }
  return {models,reduced,footprint};
}

// Two crowns on the same runner, with the smallest leaves grouped at its tip.
// Keep the stem position and transverse fold of each blade in the shared mesh.
export function lilyRaft(r) {
  const positions=[], colors=[], folds=[], indices=[], distant=[];
  const mature=[0x465843,0x53634b,0x5d6849,0x526457,0x68704e];
  const young=[0x687752,0x77805e,0x606e4e,0x796e51];
  for(const [cx,cz,count,spreadX,spreadZ,juvenile] of [
    [-.27,-.73,7,.71,.78,false],[.49,.56,4,.53,.56,false],[-.35,1.07,9,.39,.48,true]
  ]) {
    const phase=r()*tau;
    for(let j=0;j<count;j++) {
      const spiral=phase+j*2.39996+(r()-.5)*.32, distance=Math.sqrt(j/(count-.4));
      const x=cx+Math.cos(spiral)*spreadX*distance,z=cz+Math.sin(spiral)*spreadZ*distance;
      const radius=juvenile?.056+.043*r():.147+.083*r();
      const yaw=tau*r(),dx=Math.cos(yaw),dz=Math.sin(yaw),oval=.74+.22*r();
      const level=.012+.005*r(),curl=.011+.017*r();
      const palette=juvenile?young:mature, body=new T.Color(palette[Math.floor(r()*palette.length)]);
      const edge=new T.Color(juvenile?0xa3a383:0x99a997),color=new T.Color();
      // u points into the cleft. v crosses the midrib and folds towards it in wash.
      const vertex=(u,v,y,light,wax=0)=>{
        positions.push(x+dx*u-dz*v,y,z+dz*u+dx*v);
        folds.push(-dz*v,dx*v,wax);
        color.copy(body).lerp(edge,wax*.58).multiplyScalar(light);
        colors.push(color.r,color.g,color.b);
        return positions.length/3-1;
      };
      const hub=vertex(radius*.20,0,level,.78), rim=[];
      const sectors=juvenile?7:11, slit=.12+.48*r(), torn=!juvenile && j%3===1;
      const tearAt=3+Math.floor(r()*5), curlSide=j%2?1:-1;
      for(let i=0;i<=sectors;i++) {
        const a=slit*.5+(tau-slit)*i/sectors;
        const scallop=.95+.07*r(),reach=radius*scallop*(torn && i===tearAt?.60:1);
        const u=reach*Math.cos(a),v=oval*reach*Math.sin(a);
        const lip=Math.max(0,curlSide*Math.sin(a))**2;
        rim.push(vertex(u,v,level+.003+curl*lip,.89+.13*r(),lip*(juvenile?.23:.53)));
        if(i) indices.push(hub,rim[i],rim[i-1]);
      }
      // Omit only the tiniest alternating daughter leaves from the distant mesh.
      if(!juvenile || j%2===0) {
        for(let i=0;i<sectors;i+=2) distant.push(hub,rim[Math.min(i+2,sectors)],rim[i]);
      }
      if(!juvenile && j%2===0) {
        // A short petiole is visible through the notch. Its blade end sits in the cup.
        const base=vertex(radius*1.14,.005,level-.004,.55);
        const left=vertex(radius*.64,.007,level+.002,.62),right=vertex(radius*.64,-.007,level+.002,.75);
        indices.push(hub,left,right,left,base,right);
      }
    }
  }
  const full=new T.BufferGeometry();
  full.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  full.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  full.setAttribute('padFold',new T.Float32BufferAttribute(folds,3));
  full.setIndex(indices);full.computeVertexNormals();full.computeBoundingSphere();full.computeBoundingBox();
  const reduced=new T.BufferGeometry();
  for(const key in full.attributes) reduced.setAttribute(key,full.attributes[key]);
  reduced.setIndex(distant);
  const bounds=full.boundingBox;
  return {full,reduced,halfX:Math.max(-bounds.min.x,bounds.max.x),halfZ:Math.max(-bounds.min.z,bounds.max.z)};
}

// The water mesh samples the wake at its GIS grid vertices. A crest can be
// narrower than a triangle. Index the mesh's actual rows once so a folded
// leaf can ride that triangle even after its tip has moved across an edge.
function lilyWaterGrid(geometry) {
  const points=geometry.attributes.position, rows=[];
  for(let start=0;start<points.count;) {
    const z=points.getZ(start),left=points.getX(start);
    let end=start+1;
    while(end<points.count && points.getZ(end)===z) end++;
    const cells=end-start-1;
    if(!cells) return null;
    rows.push([-z,left,(points.getX(end-1)-left)/cells,cells]);
    start=end;
  }
  rows.sort((a,b)=>a[0]-b[0]);
  const origin=Math.floor(rows[0][0]), bins=Math.ceil(rows.at(-1)[0]-origin)+1;
  const width=Math.max(rows.length,bins), data=new Float32Array(width*8);
  rows.forEach((row,i)=>data.set(row,4*i));
  // One metre usually touches one or two rows. The oblique survey lips have
  // closer rows, so store the inclusive search interval for each metre.
  let lo=0,hi=0;
  for(let i=0;i<bins;i++) {
    while(lo+1<rows.length-1 && rows[lo+1][0]<=origin+i) lo++;
    hi=Math.max(lo,hi);
    while(hi+1<rows.length-1 && rows[hi+1][0]<origin+i+1) hi++;
    data.set([lo,hi],4*(width+i));
  }
  const texture=new T.DataTexture(data,width,2,T.RGBAFormat,T.FloatType);
  texture.needsUpdate=true;
  return {texture,origin,width};
}

const lilyContactGLSL=`
uniform sampler2D lilyGrid;
uniform vec2 lilyGridScale;
vec4 lilyRow(float i) {
  return texture2D(lilyGrid,vec2((i+.5)*lilyGridScale.x,.25));
}
bool nearLilyWake(vec2 p,vec4 domain,vec2 across) {
  vec2 uv=wakeUV(p,domain,across);
  return domain.z>0. && all(greaterThan(uv,-2.*domain.zw)) && all(lessThan(uv,1.+2.*domain.zw));
}
float lilyWakeHeight(vec2 p,float fallback) {
  bool pulseNearby=royalPulse.w>0. && abs(length(p-royalPulse.xy)-royalPulse.z)<7.;
  if(lilyGridScale.x==0. || !(pulseNearby || nearLilyWake(p,wakeDomain[0],wakeAcross[0]) || nearLilyWake(p,wakeDomain[1],wakeAcross[1]))) return fallback;
  float station=-p.y;
  float bin=floor(station-lilyGridScale.y);
  vec2 range=texture2D(lilyGrid,vec2((bin+.5)*lilyGridScale.x,.75)).rg;
  for(int i=0;i<12;i++) {
    if(range.x>=range.y) break;
    float mid=floor((range.x+range.y+1.)*.5);
    if(lilyRow(mid).x<=station) range.x=mid;
    else range.y=mid-1.;
  }
  vec4 a=lilyRow(range.x), b=lilyRow(range.x+1.);
  float t=clamp((station-a.x)/max(.00001,b.x-a.x),0.,1.);
  vec4 row=mix(a,b,t);
  float col=clamp(floor((p.x-row.y)/max(.00001,row.z)),0.,a.w-1.);
  float ax=a.y+col*a.z,bx=b.y+col*b.z;
  float diagonal=mix(ax+a.z,bx,t);
  float ha=raceDisturbance(vec2(ax+a.z,-a.x)).x;
  float hb=raceDisturbance(vec2(bx,-b.x)).x;
  if(p.x<=diagonal) {
    float w=clamp((diagonal-p.x)/max(.00001,a.z),0.,1.-t);
    return ha*(1.-t-w)+hb*t+w*raceDisturbance(vec2(ax,-a.x)).x;
  }
  float w=clamp((p.x-diagonal)/max(.00001,b.z),0.,t);
  return ha*(1.-t)+hb*(t-w)+w*raceDisturbance(vec2(bx+b.z,-b.x)).x;
}`;

export function lilyMaterial(swellTime,wakeUniforms) {
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const grid={value:null},gridScale={value:new T.Vector2()};
  if(swellTime && wakeUniforms) {
    material.onBeforeRender=(_renderer,scene)=>{
      const geometry=scene.getObjectByName('GIS water surface')?.geometry;
      if(!geometry) return;
      const rows=lilyWaterGrid(geometry);
      if(rows) {
        grid.value=rows.texture;
        gridScale.value.set(1/rows.width,rows.origin);
      }
      material.onBeforeRender=T.Material.prototype.onBeforeRender;
    };
    material.addEventListener('dispose',()=>grid.value?.dispose());
  }
  if(swellTime) material.onBeforeCompile=shader=>{
    shader.uniforms.swellTime=swellTime;
    Object.assign(shader.uniforms,wakeUniforms,{lilyGrid:grid,lilyGridScale:gridScale});
    shader.vertexShader='uniform float swellTime;\nattribute vec3 padFold;\n'+swellGLSL+'\n'+
      (wakeUniforms?wakeSurfaceGLSL+lilyContactGLSL:'')+'\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      mat4 raftFrame = modelMatrix * instanceMatrix;
      vec2 waterPoint = (raftFrame * vec4(transformed,1.)).xz;
      ${wakeUniforms?`// Height and both slopes arrive in the same texture lookup as the water.
      vec3 wash = raceDisturbance(waterPoint).xyz;
      float bend = smoothstep(.009,.092,max(-wash.x,.55*length(wash.yz)));
      vec2 across = raftFrame[0].xz, along = raftFrame[2].xz;
      vec2 drift = clamp(.65*wash.yz,vec2(-.055),vec2(.055));
      vec2 fold = -.39*bend*padFold.xy;
      vec2 offset = drift + across*fold.x + along*fold.y;
      transformed.xz += fold + vec2(dot(drift,across)/dot(across,across),dot(drift,along)/dot(along,along));
      waterPoint += offset;
      transformed.y += lilyWakeHeight(waterPoint,wash.x) + .15*bend*length(across*padFold.x+along*padFold.y);
      vColor.rgb *= 1.-.52*bend;`:''}
      transformed.y += sampleSwell(waterPoint,swellTime).x;`)
      .replace('#include <project_vertex>',`#include <project_vertex>
      float grazing = 1.-abs(dot(normalize(mvPosition.xyz),normalize(transformedNormal)));
      vColor.rgb *= 1.+.38*padFold.z*grazing*grazing;`);
  };
  return material;
}

export function shoreMaterials(sunDir,night) {
  const tile=document.createElement('canvas');
  tile.width=tile.height=256;
  const ctx=tile.getContext('2d');
  ctx.fillStyle='#b4ac96'; ctx.fillRect(0,0,256,256);
  const mud=new T.CanvasTexture(tile);
  mud.colorSpace=T.SRGBColorSpace; mud.wrapS=mud.wrapT=T.RepeatWrapping;
  const atlas=new T.TextureLoader().load(new URL('../data/procedural-leaves.png',import.meta.url).href, t=>{
    ctx.drawImage(t.image,0,768,256,256,0,0,256,256); mud.needsUpdate=true;
  });
  atlas.colorSpace=T.SRGBColorSpace; atlas.minFilter=T.LinearMipmapLinearFilter;
  const foliage=new T.MeshLambertMaterial({map:atlas,alphaTest:.29,vertexColors:true,side:T.DoubleSide});
  if(!night) foliage.onBeforeCompile=shader=>{
    shader.uniforms.shoreSun={value:sunDir};
    shader.vertexShader='uniform vec3 shoreSun;\nattribute float leafTip;\n'+shader.vertexShader.replace(
      '#include <project_vertex>',`#include <project_vertex>
      vec3 sunInView = mat3(viewMatrix)*shoreSun;
      float throughLeaf = smoothstep(-.08,.68,dot(normalize(mvPosition.xyz),sunInView));
      float sunlit = smoothstep(.28,.90,abs(dot(normalize(transformedNormal),sunInView)));
      vColor.rgb *= vec3(1.) + leafTip * (1.22*throughLeaf+.52*sunlit)*vec3(1.23,.94,.37);`);
  };
  const bank=new T.MeshLambertMaterial({map:mud,vertexColors:true,side:T.DoubleSide});
  return {foliage,bank};
}
