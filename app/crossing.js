import * as T from '../vendor/three.module.js';
import {stripHeight} from './shore-grade.js';

const TAU = 2 * Math.PI;
const clamp = T.MathUtils.clamp;
const lerp = T.MathUtils.lerp;

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Indexed batches use metres for surface UVs. Keep the little welds, chips and
// individual stems out of the scene graph.
class Batch {
  constructor() {
    this.positions = [];
    this.colors = [];
    this.uv = [];
    this.indices = [];
  }

  vertex(x, y, z, color, u = x, v = z) {
    const i = this.positions.length / 3;
    this.positions.push(x, y, z);
    this.colors.push(color.r, color.g, color.b);
    this.uv.push(u, v);
    return i;
  }

  quad(a, b, c, d) {
    this.indices.push(a, b, c, a, c, d);
  }

  geometry() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

function tint(hex, gain = 1) {
  return new T.Color(hex).multiplyScalar(gain);
}

// Fine sand, larger pieces of exposed aggregate, and a faint broom drag. The
// larger repair islands and joints are placed on the deck separately.
function grain(kind) {
  const n = 256, rand = random(6901);
  const pixels = new Uint8Array(n * n * 4);
  const fine = Float32Array.from({length: n*n}, rand);
  const grit = Float32Array.from({length: 64*64}, rand);
  const drag = Float32Array.from({length: n}, rand);
  const coarse = (x,z,mask) => grit[(Math.floor(z)&mask)*64+(Math.floor(x)&mask)];
  const grainAt = (x,z,mask=63) => {
    const u=x-Math.floor(x), v=z-Math.floor(z);
    return lerp(lerp(coarse(x,z,mask),coarse(x+1,z,mask),u),
      lerp(coarse(x,z+1,mask),coarse(x+1,z+1,mask),u),v);
  };
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const p = z*n+x, noise = fine[p];
      const chip = grit[(z >> 2)*64 + (x >> 2)];
      let value;
      if (kind === 'concrete') {
        // Drag grooves run along the pedestrian edge. Their shallow meander and
        // worn interruptions avoid a grid even where the footway fills a frame.
        const drift=Math.sin(z*TAU/n)*1.7+.8*Math.sin(z*TAU*3/n+x*.019);
        const groove=drag[(Math.round(x+drift)+n)&255];
        const wear=grainAt(x*.0625,z*.03125);
        value=219+49*(noise-.5)+48*(wear-.5)+40*(groove-.5)*(.34+wear);
        if(noise>.958)value+=26;
        if(noise<.036)value-=43;
      } else if (kind === 'asphalt') {
        const wear = grainAt(x/32,z/32,7);
        value = 204 + 35*(wear-.5) + 25*(chip-.5) + 38*(noise-.5);
      } else if (kind === 'verge') {
        // Dry grass over darker soil, with short, oblique straw fibres.
        const clump = .65*grainAt(x/32,z/32,7)+.35*grainAt(x/8,z/8,31);
        const fibre = grainAt((x+z)/4,(z-x)/16,15);
        const straw = T.MathUtils.smoothstep(clump+.32*(fibre-.5),.28,.72);
        const speckle = 22*(noise-.5);
        pixels[p*4] = 99+42*straw+speckle;
        pixels[p*4+1] = 110+35*straw+speckle;
        pixels[p*4+2] = 81+33*straw+speckle;
        pixels[p*4+3] = 255;
        continue;
      } else {
        // Galvanizing has a broken crystalline sheen even in open shade.
        const facet = grit[((z+(x & 3)) >> 2 & 63)*64 + (x >> 2)];
        value = 230 + 50*(facet-.5) + 18*(noise-.5) + 23*(grainAt(x*.1875,z*.1875)-.5);
      }
      const warm = kind === 'concrete' ? 3*(chip-.4) : 0;
      pixels[p*4] = clamp(value+warm, 0, 255);
      pixels[p*4+1] = clamp(value, 0, 255);
      pixels[p*4+2] = clamp(value-warm, 0, 255);
      pixels[p*4+3] = 255;
    }
  }
  if (kind === 'verge') {
    for (let i=0;i<2300;i++) {
      const x=n*rand(), z=n*rand(), length=3+6*rand();
      const lean=2.4*grainAt(x/32,z/32,7)+1.2*(rand()-.5);
      const straw=14+22*rand(), dx=Math.cos(lean), dz=Math.sin(lean);
      for (let j=0;j<length;j++) {
        const p=4*((Math.floor(z+j*dz)&255)*n+(Math.floor(x+j*dx)&255));
        pixels[p]=Math.min(209,pixels[p]+straw);
        pixels[p+1]=Math.min(199,pixels[p+1]+straw*.85);
        pixels[p+2]=Math.min(158,pixels[p+2]+straw*.63);
      }
    }
  }
  const tex = new T.DataTexture(pixels, n, n);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function tube(batch, start, end, radius, topRadius, color, sides = 12) {
  const axis = end.clone().sub(start);
  const length = axis.length();
  const rotation = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), axis.normalize());
  const ring = new T.Vector3(), shade = color.clone();
  const base = batch.positions.length / 3;
  for (let i = 0; i <= sides; i++) {
    const angle = TAU*i/sides, dx = Math.cos(angle), dz = Math.sin(angle);
    for (const [height, r] of [[0, radius], [length, topRadius]]) {
      ring.set(dx,0,dz).applyQuaternion(rotation);
      // The north terminal faces away from the sun while the south crossbar
      // catches it. Oxidized zinc loses the bright sky near the underside.
      const patina=radius<.06 ? 1-.48*Math.max(0,ring.z)-.23*Math.max(0,-ring.y) : 1;
      shade.copy(color).multiplyScalar(patina);
      ring.set(dx*r, height, dz*r).applyQuaternion(rotation).add(start);
      batch.vertex(ring.x, ring.y, ring.z, shade, radius*angle*4, height*4);
    }
    if (i) {
      const k = base+i*2;
      batch.quad(k-2, k-1, k+1, k);
    }
  }
  const cap = batch.vertex(end.x, end.y, end.z, color);
  const heel = batch.vertex(start.x, start.y, start.z, color);
  const capRing = batch.positions.length/3;
  for (let k=0;k<=sides;k++) {
    for (const i of [base+2*k,base+2*k+1]) {
      batch.vertex(...batch.positions.slice(i*3,i*3+3),color,batch.uv[i*2],batch.uv[i*2+1]);
    }
  }
  for (let k=0;k<sides;k++) {
    const edge=capRing+2*k;
    batch.indices.push(cap,edge+3,edge+1,heel,edge,edge+2);
  }
}

// Low crowned, irregular broadleaf clusters. Several overlapping lobes share a
// crooked fork; the undersides stay dark under the world's hemisphere light.
function crown(batch, x, y, z, radius, height, rand, leafColor) {
  const sides = 6, base = batch.positions.length/3, phase = rand()*TAU;
  const radii = Array.from({length: sides}, () => .80+.34*rand());
  for (const [r, h, light] of [[.45,-.68,.55],[1,-.09,.84],[.78,.53,1.04],[.23,.86,1.13]]) {
    for (let k = 0; k < sides; k++) {
      const a = phase+TAU*k/sides + .14*h;
      batch.vertex(x+r*radius*radii[k]*Math.cos(a), y+height*(h+(rand()-.5)*.21),
        z+r*radius*radii[k]*Math.sin(a), tint(leafColor, light*(.83+.32*rand())));
    }
  }
  for (let j = 0; j < 3; j++) for (let i = 0; i < sides; i++) {
    const a = base+j*sides+i, b = base+j*sides+(i+1)%sides;
    batch.quad(a, a+sides, b+sides, b);
  }
  for (let i = 1; i < sides-1; i++) {
    batch.indices.push(base,base+i,base+i+1, base+3*sides,base+3*sides+i+1,base+3*sides+i);
  }
}

function treeModel(shrub) {
  const b = new Batch(), r = random(shrub ? 354 : 805), v = (x,y,z) => new T.Vector3(x,y,z);
  const bark = tint(0x5d5547), fork = v(.26,2.05,.09);
  if (!shrub) tube(b,v(0,-.35,0),fork,.32,.22,bark,7);
  const foliage = shrub ? [0x485630,0x616e3c,0x727847,0x495e38] : [0x42563a,0x50653e,0x617547,0x546940];
  for (let j = 0; j < (shrub ? 3 : 5); j++) {
    const angle = j*2.4, reach = (j===0 ? .20 : .75+.7*r())*(shrub ? .94 : 2);
    const x = Math.cos(angle)*reach, z = Math.sin(angle)*reach;
    const top = shrub ? .90+.46*r() : 4.4+r()*1.8+(j===0 ? 1.1 : 0);
    if (!shrub) tube(b,fork,v(x,top-.1,z),.12,.05,bark,6);
    crown(b,x,top,z,(shrub ? .90 : 1.65)*(.83+.45*r()),shrub ? .88 : 1.68,r,foliage[j%4]);
  }
  return b.geometry();
}

function grassModel() {
  const b = new Batch(), rand = random(82);
  const distant = [];
  const roots = [0x382d1d,0x4b421e,0x394420];
  const tips = [0xe5c58b,0xbbb369,0x959846,0xe4c7a2,0x8da347,0xd8b56a];
  for(let i=0;i<34;i++) {
    const spread=.09+.28*rand(), height=.13+.24*rand(), width=.0014+.0038*rand();
    const a=(rand()-.5)*3.3+(i%5===0?2.4:0), dx=Math.cos(a), dz=Math.sin(a);
    const rootX=(rand()-.5)*.12, rootZ=(rand()-.5)*.13;
    const droop=.15+.81*rand(), twist=(rand()-.5)*.22, warm=.82+.26*rand();
    const root=tint(roots[i%3]), tip=tint(tips[i%6],warm);
    const start=b.positions.length/3;
    let old;
    for(let j=0;j<=4;j++){
      const t=j*.25,w=width*(1-.97*t), bend=spread*t*t;
      const x=rootX+dx*bend-dz*twist*t*t,z=rootZ+dz*bend+dx*twist*t*t;
      const y=height*(t*(1.87-droop*t))+.018*Math.sin(2.8*t);
      const c=root.clone().lerp(tip,t*.91), edge=c.clone().multiplyScalar(1.29);
      const k=b.vertex(x-dz*w,y-w*.4,z+dx*w,c);
      b.vertex(x,y+w*.54,z,edge);b.vertex(x+dz*w,y-w*.4,z-dx*w,c);
      if(old!==undefined){b.quad(old,k,k+1,old+1);b.quad(old+1,k+1,k+2,old+2);}
      old=k;
    }
    // At a distance the two folds project onto the same pixel. Keep the
    // original heel, bent outer edges and lit tip of every blade.
    distant.push(start,start+6,start+2,start+2,start+6,start+8,start+6,start+13,start+8);
  }
  const near=b.geometry(), far=new T.BufferGeometry();
  for(const [name,attr] of Object.entries(near.attributes)) far.setAttribute(name,attr);
  far.setIndex(distant);
  return {near,far};
}

export function dressCrossing(scene, course, state = 'day', plants) {
  const crossing = course?.crossing, gap = crossing?.gapS;
  if (!gap || !Number.isFinite(gap[0]) || !Number.isFinite(gap[1]) || gap[1] <= gap[0]) {
    return {dispose() {}};
  }

  const root = new T.Group();
  root.name = 'Eureka crossing shoulders';
  const half = (gap[1]-gap[0])/2, mid = gap[0]+half, originX = crossing.x ?? 0;
  root.position.set(originX,0,-mid);
  const rand = random(2113);
  const concrete = new Batch(), asphalt = new Batch(), landscape = new Batch(), metal = new Batch();
  const stone = tint(0xc4bba7);
  // Match the original world's 142 m slab, its pavement top and its painted stripe.
  const lane = Math.min(7.3,half*1.3)/2, deckY = .637, asphaltY = .7095;
  const bend = x => Math.sign(x)*.0046*Math.max(0,Math.abs(x)-71)**2;
  const limits = course.approaches || [];
  const edges = [-1,1].map(d => limits.find(a => a.side === (d < 0 ? 'north' : 'south'))?.crossingEdge);
  function lip(x,d) {
    const edge = edges[(d+1)/2];
    if (!edge || edge.length !== 2) return half;
    const [a,b] = edge;
    const t = clamp((x+originX-a[0])/(b[0]-a[0] || 1),0,1);
    return Math.max(half, d*(lerp(a[1],b[1],t)+mid));
  }
  // The photographed footing meets the high banks. Grade the shoulder up
  // to a level footway on each wing and feather it down at the launch slot.
  const rise = x => 1.34*clamp((Math.abs(x)-4)/.19,0,1)*clamp((23-Math.abs(x))/6,0,1);
  const lipY = (x,t) => deckY+rise(x)*clamp(t/.72,0,1);
  // A wedge of eroded turf covers one corner of the northern headwall.
  // Its toe projects farthest at the left of the crossing photograph.
  const turfToe = x => 1.82*clamp((x-4.00)/.38,0,1)*clamp((8.42-x)/3.68,0,1);
  const rimAt = (x,d) => lip(x,d)+.12*clamp((23-Math.abs(x))/5,0,1)+(d<0 ? turfToe(x) : 0);
  const stations = [-177,-155,-135,-115,-95,-80,-71,-56,-43,-32,-23,-20,-17,
    -12,-8,-5,-4.65,-4.19,-4,0,4,4.08,4.19,4.26,4.65,5,5.95,6.8,7.68,8.42,12,17,20,23,32,43,56,71,80,95,115,135,155,177];


  // Ribbon profiles follow the slightly skew surveyed end caps. The final return
  // along the canal toe bridges the small wedge between the road box and GIS water.
  for (const d of [-1,1]) {
    let prev;
    for (const x of stations) {
      const center = bend(x), rim = rimAt(x,d);
      const row = [
        [lane,deckY,stone],[lane+.35,lipY(x,.35/(rim-lane)),tint(0xb6ad98)],
        [lerp(lane,rim,.72),lipY(x,.72),tint(0xc0b6a3)],
        [rim,lipY(x,1),tint(0xcfc6b1)],[rim+.16,lipY(x,1)-.115,tint(0xa69e87)],
        [rim+.30,-.18,tint(0x827c69)]
      ].map(([s,y,c]) => concrete.vertex(x,y,center+d*s,c));
      if (prev) for (let k=1;k<row.length;k++) {
        if (d>0) concrete.quad(prev[k-1],prev[k],row[k],row[k-1]);
        else concrete.quad(row[k-1],row[k],prev[k],prev[k-1]);
      }
      prev=row;
    }
  }

  let last;
  // The registered 2025 aerial has a lighter wearing course east of the
  // joint near x = -10 m. The sampled street is pale on both approaches.
  const westTar = tint(0xb7bbbd), eastTar = tint(0xd0d2d1);
  for (const x of stations) {
    const blacktop = westTar.clone().lerp(eastTar,T.MathUtils.smoothstep(x,-12,-8));
    const z = bend(x), row = [-lane,0,lane].map(t =>
      asphalt.vertex(x,asphaltY,z+t,blacktop,x*.25,t*.25));
    if (last) for (let i=1;i<3;i++) asphalt.quad(last[i-1],last[i],row[i],row[i-1]);
    last = row;
  }

  function shoulderY(x,z,d) {
    const t = clamp((d*(z-bend(x))-lane)/(rimAt(x,d)-lane),0,1);
    return lipY(x,t);
  }

  // Small repair pads with broken borders, fine expansion seams and dark bolt seats.
  function patch(x,z,rx,rz,d,color,roughness,lift) {
    const center = concrete.vertex(x,shoulderY(x,z,d)+lift,z,color), n = 20;
    for (let i=0;i<n;i++) {
      const a = TAU*i/n, r = 1-roughness*rand(), px = x+rx*Math.cos(a)*r, pz = z+rz*Math.sin(a)*r;
      concrete.vertex(px,shoulderY(px,pz,d)+lift,pz,color);
      concrete.indices.push(center,center+1+(i+1)%n,center+1+i);
    }
  }

  for (const d of [-1,1]) {
    for (let x=-68;x<71;x+=2.8+rand()*2.2) {
      const seam = tint(0x8d887a);
      let previous;
      for (let i=0;i<=8;i++) {
        const z = d*lerp(lane+.1,lip(x,d)+.11,i/8), px = x+.065*Math.sin(i*.56)+.04*rand();
        const h = shoulderY(px,z,d)+.007, w = .006+rand()*.011;
        const k = concrete.vertex(px-w,h,z,seam);
        concrete.vertex(px+w,h,z,seam);
        if (previous !== undefined) concrete.quad(previous,previous+1,k+1,k);
        previous=k;
      }
    }
    for (let j=0;j<115;j++) {
      const x = (rand()-.5)*137, z = d*lerp(lane+.66,lip(x,d)-.70,rand());
      patch(x,z,.16+1.04*rand(),.09+.44*rand(),d,
        tint([0xbab2a2,0xc9c2ad,0xb2ac9c][j%3]),.35,.005);
    }
  }

  // A running fracture crosses the worn north edge just inboard of the
  // terminal post. Two lips catch light above the darker fissure.
  const crack = [[7.473,-9.046],[7.478,-9.025],[7.474,-9.004],[7.483,-8.987],
    [7.481,-8.968],[7.488,-8.947],[7.481,-8.928],[7.494,-8.904],[7.486,-8.880],
    [7.490,-8.851],[7.498,-8.823],[7.503,-8.796],[7.497,-8.771],[7.503,-8.748],
    [7.493,-8.712],[7.487,-8.673],[7.478,-8.634]];
  const rock=tint(0x413e39), chalk=tint(0xc1bbaa);
  let prevCut;
  for(const [i,[x,z]] of crack.entries()) {
    const h=shoulderY(x,z,-1)+.019, width=.0013+.008*Math.sin(i*.57)**2;
    const k=concrete.vertex(x-width,h,z,rock);
    concrete.vertex(x+width,h,z,rock);
    concrete.vertex(x+width+.003+.004*(i%3),h,z,chalk);
    if(prevCut!==undefined) {
      concrete.quad(prevCut,k,k+1,prevCut+1);
      concrete.quad(prevCut+1,k+1,k+2,prevCut+2);
    }
    prevCut=k;
    if(i%2===0)patch(x+.017,z,.007+.003*(i%3),.005,-1,tint(0x807b70),.39,.021);
  }

  const vertical = (batch,x,y,z,height,radius,color,sides=12) =>
    tube(batch,new T.Vector3(x,y,z),new T.Vector3(x,y+height,z),radius,radius,color,sides);
  const zinc = tint(0xebeeee), sleeve = tint(0xd0d4d3), foot = tint(0xb9b9b1);
  const railZ = (x,d) => d*(lip(x,d)-.055);
  function railPoint(x,d,h) {
    const z = railZ(x,d);
    return new T.Vector3(x,deckY+rise(8)+h,z);
  }
  for (const d of [-1,1]) for (const side of [-1,1]) {
    // Seen from x=5.3 the north return enters at frame right. The south
    // photographer looks through the longer east panel from behind its post.
    const start = side > 0 ? (d < 0 ? 7.50 : 4.052) : 4.90;
    const length = 16.45-start, count = Math.ceil(length/1.92);
    const top = 1.14, knee = .58;
    for (const h of [knee,top]) {
      tube(metal,railPoint(side*start,d,h),railPoint(side*16.45,d,h),
        .036,.036,zinc,16);
    }
    const endX = start*side;
    tube(metal,railPoint(endX,d,knee),railPoint(endX,d,top),.037,.037,zinc,16);
    const firstPost = d>0 && side>0 ? 5.45 : start+.24;
    for (let i=0;i<=count;i++) {
      const x = side*lerp(firstPost,16.45,i/count), z = railZ(x,d);
      const h = shoulderY(x,z,d);
      patch(x,z-d*.09,.25,.20,d,tint(0xd4cfc0),.21,.013);
      vertical(metal,x,h+.014,z,.018,.065,foot,10);
      vertical(metal,x,h+.043,z,top-.041,.040,zinc,16);
      if (state==='day') {
        const shin=tint(0x83838a), rootZ=z-d*.018;
        const deltaX=.47/.75*top, deltaZ=.34/.75*top;
        if (d<0) {
          const k=concrete.vertex(x-.038,h+.022,rootZ,shin);
          concrete.vertex(x+.038,h+.022,rootZ,shin);
          const endZ=rootZ+deltaZ,endX=x+deltaX;
          concrete.vertex(endX+.032,shoulderY(endX,endZ,d)+.022,endZ,shin);
          concrete.vertex(endX-.032,shoulderY(endX,endZ,d)+.022,endZ,shin);
          concrete.quad(k,k+3,k+2,k+1);
        }
      }
      for (const y of [.08,knee,top-.033]) vertical(metal,x,h+y-.017,z,.033,.044,sleeve);
      for (const offset of [-.056,.056]) vertical(metal,x+offset,h+.031,z,.014,.009,foot,6);
    }
  }

  const grass = [], trees = [], shrubs = [];
  const pose = new T.Object3D();
  function plant(list,x,y,z,sx,sy,sz,yaw=TAU*rand()) {
    if(list!==grass && plants?.clearOfBuildings && !plants.clearOfBuildings(x+originX,z-mid,Math.max(sx,sz))) return;
    pose.position.set(x,y,z); pose.rotation.y=yaw; pose.scale.set(sx,sy,sz);
    pose.updateMatrix();
    list.push(pose.matrix.clone());
  }

  // North grass crosses the concrete on a diagonal and recedes around the
  // terminal post. South has a much cleaner broom-finished pedestrian edge.
  for (const d of [-1,1]) for (const side of [-1,1]) {
    const walk = (x,t) => {
      const edge = rimAt(x,d);
      return d*lerp(lane+.25,edge,t);
    };
    for (let i=0;i<555;i++) {
      const x = side*(4.29+rand()*39);
      const t = rand(), z = walk(x,t);
      const wave = .31*Math.sin(x*.88+d)+.15*Math.sin(x*2.43);
      const tongue = d===-1 && side===1 && x<8;
      const boundary = tongue ? clamp(.93-(x-4.20)*.48,.03,1) : .20+wave;
      const grows = tongue ? t > 1-boundary : t < boundary;
      if (!grows || (d===1 && Math.abs(x)<14 && t>.32)) continue;
      const size = .36+.58*rand();
      plant(grass,x,shoulderY(x,z,d)+.006,z,size,size*(.46+.44*rand()),size);
    }
  }
  // Closely cropped sod thins to broken soil beside the north post. Blades
  // share a lean within each tuft patch and lie flatter on the worn margin.
  const sodEdge=t=>7.16-t*.39+.085*Math.sin(t*12)+.040*Math.sin(t*37);
  let previousSod;
  for(let j=0;j<=30;j++) {
    const t=j/30, edge=sodEdge(t), row=[];
    for(const [u,color] of [[0,0x494328],[.47,0x55482b],[.84,0x635334],[1,0x8f7d5f]]) {
      const x=lerp(4.29,edge,u), z=-rimAt(x,-1)+t*3;
      row.push(landscape.vertex(x,shoulderY(x,z,-1)+.014,z,tint(color,.81+.27*rand())));
    }
    if(previousSod) for(let k=1;k<row.length;k++) landscape.quad(previousSod[k-1],row[k-1],row[k],previousSod[k]);
    previousSod=row;
  }
  for (let i=0;i<920;i++) {
    const t=rand(), u=rand(), x=lerp(4.32,sodEdge(t),u), z=-rimAt(x,-1)+t*3;
    const clump=.5+.28*Math.sin(x*15+z*4.7)+.22*Math.sin(z*9.1-x*6.3);
    if(rand()>.48+.55*clump-.38*u*u) continue;
    const width=.66+.43*rand(), height=(.35+.71*clump)*(1-.52*u*u)*(.79+.31*rand());
    plant(grass,x,shoulderY(x,z,-1)+.017,z,width,height,width,
      .63+.48*Math.sin(z*3)+(rand()-.5)*1.9);
  }

  // The flanking banks occupy the same ground as the broad roadside strip.
  // Seat the secondary mesh just below them. The lane, concrete and grass
  // growing on the headwall keep the crossing's authored vertical datum.
  const vergeSpan=x=>4+47*clamp((Math.abs(x)-19)/9,0,1);
  const bankY=(x,z)=>plants?.groundAt?.(x+originX,z-mid);
  function vergeProfile(x) {
    const span=vergeSpan(x);
    return [[-.02,.62,0x999064],[Math.min(2,.16*span),.78,0x858454],
      [.28*span,1.56,0x727a4b],[span,2.16,0x586a44]];
  }
  for (const side of [-1,1]) for (const d of [-1,1]) {
    const sections=[];
    function vergeBase(x,z) {
      const u=clamp((Math.abs(x)-19)/2,0,sections.length-1);
      const surface=stripHeight(sections[Math.floor(u)],sections[Math.ceil(u)],u%1,z*d);
      return Math.max(surface,bankY(x,z)??-Infinity);
    }
    let prev;
    for (let dist=19;dist<=199;dist+=2) {
      const x=side*dist, section=vergeProfile(x), row=[], heights=[];
      const colors=section.map(p=>tint(p[2],.92+.12*rand()));
      for(let k=0;k<section.length;k++) {
        const [w,y]=section[k], slices=k===3?12:k===2?4:1;
        const [w0,y0]=section[Math.max(0,k-1)];
        for(let j=1;j<=slices;j++) {
          const t=j/slices, z=bend(x)+d*(half+lerp(w0,w,t)), h=bankY(x,z);
          const color=colors[Math.max(0,k-1)].clone().lerp(colors[k],t);
          const yWorld=h==null?lerp(y0,y,t):h-.15;
          heights.push([z*d,yWorld]);
          row.push(landscape.vertex(x,yWorld,z,color));
        }
      }
      sections.push(heights);
      if (prev) for (let j=1;j<row.length;j++) landscape.quad(prev[j-1],prev[j],row[j],row[j-1]);
      prev=row;
    }
    for (let distance=21;distance<185;distance+=4.1+rand()*4.8) {
      const x = distance*side, roadZ = bend(x);
      const outside = 2+rand()*7.5;
      for (let j=0;j<2;j++) {
        const size = .85+rand()*1.45, px=x+(rand()-.5)*4;
        const z=roadZ+d*(half+outside+rand()*5);
        plant(shrubs,px,vergeBase(px,z)-.16*size,z,size,size*(.81+.46*rand()),size);
      }
      if (rand()<.69) {
        const size=.68+1.04*rand(), z=roadZ+d*(half+outside+4+rand()*8);
        plant(trees,x,vergeBase(x,z)-.06,z,size,size*(.90+.23*rand()),size);
      }
    }
  }

  const maps = ['concrete','asphalt','zinc','verge'].map(grain);
  const matte = map => new T.MeshLambertMaterial({map,vertexColors:true,side:T.DoubleSide});
  const pavementMat = matte(maps[0]), tarMat = matte(maps[1]), foliageMat = matte(null);
  // Project the flying hulls onto the actual asphalt and concrete triangles.
  // The submerged faces and the approach water never receive a road decal.
  const hulls=[new T.Vector4(0,0,0,-10),new T.Vector4(0,0,0,-10)];
  const key=scene.children.find(o=>o.isDirectionalLight)?.position;
  const slope=new T.Vector2(key?.x??0,key?.z??0).divideScalar(Math.max(1,key?.y??1));
  pavementMat.defines={EUREKA_VERGE:1};
  for(const floor of [pavementMat,tarMat])floor.onBeforeCompile=shader=>{
    shader.uniforms.crossingHulls={value:hulls};
    shader.uniforms.crossingSunSlope={value:slope};
    shader.vertexShader='varying vec3 pavementPosition;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\npavementPosition=(modelMatrix*vec4(transformed,1.)).xyz;');
    shader.fragmentShader=`
varying vec3 pavementPosition;
uniform vec4 crossingHulls[2];
uniform vec2 crossingSunSlope;
#ifdef EUREKA_VERGE
uniform sampler2D vergeMap;
#endif
float hullShade(vec4 hull){
  float height=hull.y-pavementPosition.y;
  if(hull.w < -8. || height<0.)return 0.;
  vec2 heading=vec2(sin(hull.w),-cos(hull.w));
  vec2 beam=vec2(-heading.y,heading.x);
  vec2 delta=pavementPosition.xz-hull.xz;
  vec2 projected=delta+height*crossingSunSlope;
  float along=dot(projected,heading)/2.05;
  float side=dot(projected,beam)/(.88-.18*clamp(along,-1.,1.));
  float blur=.10+.055*height;
  float sun=1.-smoothstep(1.-blur,1.+blur,length(vec2(side,along)));
  float ambient=1.-smoothstep(.18,1.5,length(vec2(dot(delta,beam)/1.30,dot(delta,heading)/2.4)));
  return .52*sun+.12*ambient;
}
`+shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
float crossingShade=max(hullShade(crossingHulls[0]),hullShade(crossingHulls[1]));
reflectedLight.directDiffuse*=1.-crossingShade;
reflectedLight.indirectDiffuse*=1.-.48*crossingShade;`);
    if (floor === pavementMat) {
      shader.uniforms.vergeMap={value:maps[3]};
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        vec2 p=vMapUv;
        float turn=max(abs(p.x)-71.,0.);
        float across=abs(p.y-sign(p.x)*.0046*turn*turn);
        vec3 sod=texture2D(vergeMap,p*.21).rgb;
        float breakup=texture2D(vergeMap,p*.087+vec2(.37,.54)).g-.23;
        // Grass thins onto the north footing. The south rail stands on a
        // clean concrete edge. Both exposed headwall faces stay mineral.
        float wing=smoothstep(14.,19.,abs(p.x));
        float concreteEdge=mix(p.y<0.?6.9:6.2,10.2,wing);
        float fray=clamp(6.*breakup,-.75,.75);
        float verge=smoothstep(4.5,9.7,abs(p.x)+3.*breakup)
          *(1.-smoothstep(concreteEdge-1.,concreteEdge+.8,across-fray));
        vec3 face=cross(dFdx(pavementPosition),dFdy(pavementPosition));
        verge*=smoothstep(.65,.90,abs(normalize(face).y));
        diffuseColor.rgb=mix(diffuseColor.rgb,sod*(.90+.52*breakup),verge);
      `);
    }
  };
  const railMat = new T.MeshPhongMaterial({map:maps[2],vertexColors:true,
    specular: /night/i.test(state) ? 0x585e62 : 0x899195, shininess:43,side:T.DoubleSide});
  function mesh(name,batch,material) {
    const m = new T.Mesh(batch.geometry(),material);
    m.name=name; root.add(m);
  }
  function roadsideBatches(name,near,far,matrices,material,isGrass) {
    const cells=new Map(), position=new T.Vector3();
    function instances(geometry,indices) {
      const mesh=new T.InstancedMesh(geometry,material,indices.length);
      mesh.name=geometry===near?name:name+' (distant)';
      indices.forEach((source,i)=>mesh.setMatrixAt(i,matrices[source]));
      mesh.computeBoundingSphere();
      return mesh;
    }
    let nearby=root;
    if(!isGrass && far) {
      // Beyond the whole road's approaches every crown uses its far model.
      // Keep this one draw per species on the long view from the starting grid.
      const road=new T.LOD();
      nearby=new T.Group();
      road.addLevel(nearby,0);
      const distant=instances(far,matrices.map((_,i)=>i));
      road.addLevel(distant,320);
      distant.visible=false;
      root.add(road);
    }
    matrices.forEach((matrix,i)=>{
      position.setFromMatrixPosition(matrix);
      // The cropped tongue around the northern post contains most of the grass.
      const onTongue=position.x>4 && position.x<8 && position.z<0;
      const size=isGrass?(onTongue?.65:7):42;
      const key=[size,Math.floor(position.x/size),Math.floor(position.z/size)].join('/');
      let cell=cells.get(key);
      if(!cell) cells.set(key,cell={indices:[],bounds:new T.Box3()});
      cell.indices.push(i);
      cell.bounds.expandByPoint(position);
    });
    for(const {indices,bounds} of cells.values()) {
      const lod=new T.LOD();
      bounds.getCenter(lod.position);
      function level(geometry,distance) {
        const mesh=instances(geometry,indices);
        mesh.position.copy(lod.position).negate();
        lod.addLevel(mesh,distance);
        return mesh;
      }
      const full=level(near,0);
      if(isGrass) full.userData.vergeIndices=indices;
      if(far) level(far,isGrass?8:78).visible=false;
      if(isGrass) lod.addLevel(new T.Object3D(),55);
      nearby.add(lod);
    }
  }
  mesh('Broomed concrete and aggregate repairs',concrete,pavementMat);
  mesh('Asphalt wearing course',asphalt,tarMat);
  mesh('Galvanized crossing pipework',metal,railMat);
  mesh('Roadside ground',landscape,foliageMat);
  const verge=grassModel();
  roadsideBatches('Dry verge tussocks',verge.near,verge.far,grass,foliageMat,true);
  roadsideBatches('Roadside broadleaf trees',plants?.oak || treeModel(false),plants?.farOak,trees,plants?.material??foliageMat,false);
  roadsideBatches('Roadside brush',plants?.brush || treeModel(true),plants?.farBrush,shrubs,plants?.material??foliageMat,false);
  // LOD nodes must see the mirror layer as well as their child meshes. Three
  // selects a level during each camera traversal, before testing mesh bounds.
  root.traverse(child=>{
    child.updateMatrix();
    child.matrixAutoUpdate=false;
    plants?.reflect(child);
  });
  scene.add(root);
  const shadowPose=(out,r)=>out.set(r.x,r.y,-r.s,r.airborne?r.heading:-10);
  return {updateShadows(st) {
    shadowPose(hulls[0],st);shadowPose(hulls[1],st.rival);
  },dispose() {
    root.removeFromParent();
    const owned=new Set(), shared=new Set([plants?.oak,plants?.brush,plants?.farOak,plants?.farBrush]);
    root.traverse(child=>{
      if (child.isInstancedMesh) child.dispose();
      if(child.geometry && !shared.has(child.geometry)) owned.add(child.geometry);
    });
    for(const geometry of owned) geometry.dispose();
    root.clear();
    for (const material of [pavementMat,tarMat,foliageMat,railMat]) material.dispose();
    for (const map of maps) map.dispose();
  }};
}
