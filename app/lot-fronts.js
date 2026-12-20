// Slender crowns and their asymmetric groupings from the 2025 plate,
// in local metres. Height and spread are inferred for the voxel trees.
const stands=[
  [-173,1495,1.3],[-160,1499,1.8],[-152,1494,1.45],[-120,1493,1.5],
  [-94,1496,1.85],[-88,1494,2],[-83,1496,1.55],[-78,1493,1.74],
  [-101,1452,1.4],[-93,1454,1.75],[-86,1451,1.58],
  [-25,874,1.4],[-28,879,1.5],[20.8,858,1.44],[21.5,850,1.36],
  [-116,214,1.45],[-123,215,1.34],[-46,211,1.7],[-38,211,1.51]
];

// Use the same crowns to shade dry and wet vertices once at build time.
// A short station index keeps almost all of the main reach out of this work.
export function bankShelter(sun,landmarks){
  // Both surveyed branches join the west side. The line that two
  // reaches share is open water. Measure to the nearest dry corner.
  const mouths=landmarks.filter(m=>m.mouth?.length).map(m=>{
    const s=m.mouth.map(p=>-p[1]);
    return [Math.min(...s),Math.max(...s)];
  });
  function opening(s){
    for(const [a,b] of mouths)if(s>a && s<b)return Math.min(s-a,b-s);
    return 0;
  }
  const bands=new Map(),slope=1/Math.max(.42,sun.y);
  for(const [x,s,size] of stands){
    const h=4*size+2,dx=-sun.x*slope*h,dz=-sun.z*slope*h;
    const radius=1.95+.42*size;
    for(const t of [.51,.76,1]){
      const cx=x+dx*t,cz=-s+dz*t,r=radius*(t===1?.84:1);
      const shadow=[cx,cz,1/(r*r)];
      for(let i=Math.floor((cz-r)/12);i<=Math.floor((cz+r)/12);i++){
        if(!bands.has(i))bands.set(i,[]);
        bands.get(i).push(shadow);
      }
    }
  }
  function shade(x,z){
    const band=bands.get(Math.floor(z/12));
    if(!band)return 1;
    let value=1;
    for(const [u,v,scale] of band){
      if(Math.abs(u-x)>3)continue;
      const d=((u-x)**2+(v-z)**2)*scale;
      if(d<1)value=Math.min(value,.24+.76*d*d);
    }
    return value;
  }
  return {opening,shade};
}

// County parcel centres and toes use x,s. The renderer uses x,-s.
// A side arm can deliver all its vegetation in one stream cell. Always
// query by plant position, even if the lot belongs to a different cell.
export function frontageIndex(lots){
  const first=lots.filter(l=>l.front), cells=new Map();
  const key=(x,z)=>Math.floor(x/32)+1024*Math.floor(z/32);
  for(const lot of first){
    const [w,n,e,b]=lot.bounds;
    for(let x=Math.floor((w-4)/32);x<=Math.floor((e+4)/32);x++)
      for(let z=Math.floor((n-4)/32);z<=Math.floor((b+4)/32);z++){
        const id=x+1024*z;
        if(!cells.has(id))cells.set(id,[]);
        cells.get(id).push(lot);
      }
  }
  function at(x,z){
    const entries=cells.get(key(x,z));
    let nearest,margin=4;
    if(entries)for(const lot of entries){
      const a=lot.bounds;
      const distance=Math.max(a[0]-x,a[1]-z,x-a[2],z-a[3]);
      if(distance<margin){nearest=lot;margin=distance;}
    }
    return nearest;
  }
  return {first,at,byParcel:new Map(first.map(l=>[l.id,l]))};
}

export function patchAt(lot,x,z){
  const [w,n,e,b]=lot.bounds;
  const col=Math.min(5,Math.max(0,Math.floor((x-w)*6/(e-w))));
  const row=Math.min(5,Math.max(0,Math.floor((z-n)*6/(b-n))));
  return lot.surface?.[row*6+col];
}

export function keepPlant(lot,key,x,z){
  const [px,ps,nx,ns]=lot.toe;
  const inland=(x-px)*nx-(z+ps)*ns-lot.edge;
  if(lot.wall && inland<4)return false;
  if(key.startsWith('reed') || key==='roots')return !lot.wall;
  // The measured fringe owns this band. Don't fill its openings again
  // with the procedural forests from both adjoining reaches.
  if(inland<5.5 && lot.fringe)return false;
  if(lot.state==='built')return patchAt(lot,x,z)==='b' && inland<8 && key.startsWith('shrub');
  if(lot.state!=='vacant')return false;
  return lot.cover==='brush' || patchAt(lot,x,z)==='b';
}

// Approximate centre lines read from the 2025 county aerial behind the
// waterfront. Stop short of the crossing, both mouths and the dead ends.
const streets=[
  [66,136,66,1540],[-66,224,-66,626],[-66,643,-66,1442],
  [-226,132,-66,132],[-226,259,-66,259],
  [-219,1408,-66,1408],[-219,1535,66,1535]
];
function streetEdges(put,contains){
  for(const [x,s,u,v] of streets){
    const pieces=Math.max(1,Math.ceil((v-s)/48)),step=(v-s)/pieces;
    for(let j=0;j<pieces;j++){
      const mid=s+step*(j+.5);
      if(contains(mid))put('block',(x+u)/2,2.31,-mid,u-x||6.2,.46,step||6.2,0,0xa9a391);
    }
  }
}

// Narrow driveway locations observed at the back of the first-row lots.
// Approximate runs from a measured roof edge to the street.
const approaches=[
  [-47,851,-65,851],[-48,699,-65,699],[-48,576,-65,576],[-49,406,-65,406],
  [-48,274,-65,274],[-48,247,-65,247],[41,644,41,635],[45,701,65,701],
  [44,415,65,415],[45,503,65,503],[44,1095,65,1095],[44,1123,65,1123],
  [45,1249,65,1249],[45,1400,65,1400],[-108,1429,-108,1409],
  [-140,1515,-140,1534],[-143,240,-143,258],[-171,239,-171,258],[-212,152,-212,133]
];

// Keep the deck collision box and the visible planking in the same frame.
export function drawLots(put,lots,contains,groundAt,home=true){
  if(home){
  streetEdges(put,contains);
  for(const [x,s,h] of stands)if(contains(s)){
    const y=x<-60?1.85:groundAt(x,-s)??1.4;
    put('oak',x,y-.22,-s,.72,h*.8,.71,s*.74);
    put('shrub1',x+.75,y-.25,-s+.66,1.14,.81,1.18,s);
  }
  for(const [a,s,b,t] of approaches){
    if(contains((s+t)/2))put('block',(a+b)/2,2.32,-(s+t)/2,Math.abs(b-a)||4.3,.46,Math.abs(t-s)||4.3,0,0xd7ccaf);
  }
  }
  for(const lot of lots){
    if(!lot.front)continue;
    const {x,s,deck,bounds:[w,n,e,b],toe:[px,ps,nx,ns]}=lot;
    if(deck)for(const segment of lot.head?[deck,lot.head]:[deck]){
      const {x,s,width,length,topY}=segment;
      if(!contains(s))continue;
      put('block',x,topY-.19,-s,width,.38,length,0,0x846552);
      for(let z=.14;z<length;z+=.29)
        put('block',x,topY,-s-length/2+z,width,.05,.27,0,0xb29771);
      for(const side of [-1,1])for(const end of [-1,1])
        put('block',x+side*(width/2-.13),.23,-s+end*(length/2-.13),.2,1.18,.2,0,0x665043);
    }
    const along=Math.abs(nx)>.7,ts=ps+ns*lot.edge;
    if(lot.wallEdges && contains(ts)){
      for(const [a,b,c,d] of lot.wallEdges){
        const yaw=Math.atan2(d-b,c-a),span=Math.hypot(c-a,d-b);
        put('block',(a+c)/2,.35,-(b+d)/2,span,1.6,.53,yaw,0x726e60);
        put('block',(a+c)/2,1.18,-(b+d)/2,span,.17,.81,yaw,0xb6b39b);
      }
    }else if(lot.wall && contains(ts)){
      const span=(along?b-n:e-w)-.65;
      const wall=(y,h,d,color)=>put('block',px+nx*lot.edge,y,-ts,along?d:span,h,along?span:d,0,color);
      wall(.35,1.6,.53,0x726e60);
      wall(1.18,.17,.81,0xb6b39b);
    }
    if(!contains(s))continue;
    const y=Math.max(along?1.55:2.45,groundAt(x,-s)??0);
    if(lot.state==='construction'){
      // Unfinished shells. The return site shows dark roof work, but
      // there is no matched footprint for a finished residence here.
      const cx=(w+e)/2,cz=(n+b)/2;
      put('block',cx,y-.05,cz,18,.38,20,0,0xb4a786);
      for(const dx of [-7,7]){
        put('block',cx+dx,y+1.2,cz,.4,2.4,16,0,0xe1d7bc);
        put('block',cx+dx-1,y+.16,cz-.8,1.6,.035,16,0,0x766959);
        // The open shell presents a long side to the course. Pick up
        // the horizontal masonry joints and the dark toe on the slab.
        put('block',cx+dx,y+.26,cz,.43,.25,16.02,0,0xa29177);
        for(let k=1;k<6;k++)put('block',cx+dx,y+.4*k,cz,.425,.035,16,0,0xb4a387);
      }
      for(const dz of [-8,8]){
        put('block',cx-2,y+1.2,cz+dz,10,2.4,.4,0,0xd7c9ac);
        put('block',cx+6,y+1.2,cz+dz,2,2.4,.4,0,0xc5b595);
        put('block',cx-2,y+.26,cz+dz,10,.25,.43,0,0x96846d);
        for(let k=1;k<6;k++)put('block',cx-2,y+.4*k,cz+dz,10,.035,.425,0,0xa99881);
      }
      put('block',cx-1,y+1,cz-2,.38,2,12,0,0xc4b9a2);
      put('block',cx-3,y+.84,cz+1,7,1.67,.37,0,0xe1d6c1);
      put('block',cx,y+.16,cz-7,13,.035,1.8,0,0x796b5b);
      if(lot.id===549382)for(let i=0;i<7;i++)
        put('block',cx,y+2.57,cz-7+i*2.3,14.5,.32,2.15,0,i%3===1?0x797068:0x625e59);
      if(lot.id===549066){
        put('block',-71,2.29,-143,4,.52,21,0,0xb8a180);
        for(let i=0;i<3;i++)put('block',cx-4+i*3,y+.51,cz-4,2,.8,3,0,0xdccfb2);
      }
      continue;
    }
    if(!lot.wall){
      for(let i=0;i<12;i++){
        // Narrow trees opposite the pier fall partly over the water
        // and the land-only swatch misses much of their crown.
        const oppositePier=lot.id===176808 || lot.id===176738;
        const weight=Math.min(3,Number(lot.fringe[i])+(oppositePier?1:0));
        if(!weight)continue;
        const phase=lot.id*.49+i*2.4,t=(i+.5+.38*Math.cos(phase))/12;
        const patch=Math.sin(i*.86+lot.id*.51)+.48*Math.cos(i*.41-lot.id*.37);
        if(patch<-.66 && weight<3)continue;
        const junctionEast=along && nx>0 && s>180 && s<275;
        const low=patch<(junctionEast?.7:oppositePier?-.95:-.25) || (weight===1 && patch<.5);
        const d=low?.68+.25*Math.sin(phase):1.35+.55*weight+1.43*Math.sin(phase);
        const cx=along?px+nx*(lot.edge+d):w+(e-w)*t;
        const cz=along?n+(b-n)*t:-ps-ns*(lot.edge+d);
        const scale=.37+weight*.24+.30*Math.cos(phase)+.14*patch;
        const h=along?groundAt(cx,cz)??.9:Math.min(1.52,d*.37);
        if(low){
          put('reed1',cx,h-.06,cz,1.56,.76+scale*.45,1.46,phase);
          if(weight>1 && i%2)put('shrub0',cx+nx*.64,h,cz-ns*.64,1.32,.47,1.2,phase);
          continue;
        }
        put(i%3?'shrub0':'shrub1',cx,h-.23,cz,scale*1.48,scale*.73,scale*1.33,phase);
        if(weight===3 && i%4===1 && lot.state==='vacant')
          put('oak',cx+nx*1.45,h,cz-ns*1.45,.78,.93,.82,phase);
      }
    }
    if(lot.state==='built'){
      if(lot.id===548693){
        for(const [tx,ts] of [[-49,863],[-32,868],[-24,849]]){
          put('palm0',tx,2.2,-ts,.88,1.12,.88,ts);
          put('shrub1',tx-.85,2.1,-ts,1.15,1.3,1.15,tx);
        }
      }
      // Flank the rear screens where crowns are visible at the two arms.
      if(lot.id===176799 || lot.id===548617 || lot.id===549575){
        for(const side of [-1,1]){
          const cx=side<0?w+1:e-1,cz=-s+ns*(7+2*side);
          put('palm0',cx,2.1,cz,.96,1.14,.96,side*1.6);
          put('shrub1',cx,2.1,cz-ns*2,1.5,1.5,1.5,side);
          if(lot.id===176799)put('oak',cx,2.18,cz-ns*6,1.04,1.1,1.04,side);
        }
      }
      continue;
    }
    // Low bunched grasses on photographed grass patches, with gaps in
    // the lighter sand. Leave the open parcels clear of tree canopies.
    if(!home && lot.cover==='open')for(let i=0;i<36;i++){
      if(lot.surface[i]!=='g' || (lot.id+i)%4)continue;
      const angle=lot.id*.67+i*2.23;
      const x=w+(i%6+.5+.32*Math.sin(angle))*(e-w)/6;
      const z=n+(Math.floor(i/6)+.5+.32*Math.cos(angle))*(b-n)/6;
      const depth=(x-px)*nx-(z+ps)*ns-lot.edge;
      if(depth<5 || depth>32)continue;
      const scale=.46+.19*Math.cos(angle*5);
      put('reed1',x,Math.min(2.32,1.44+depth*.052),z,scale*2.2,scale*.62,scale*1.8,angle);
    }
    // Sample clusters, avoiding evenly spaced shrubs in cleared yards.
    for(let i=0;i<36;i++){
      if(lot.surface?.[i]!=='b' || (lot.id+i)%3===0 || (lot.id===548524 && i%6<4))continue;
      const cx=w+(i%6+.5+.28*Math.sin(lot.id+i))*(e-w)/6;
      const cz=n+(Math.floor(i/6)+.5+.28*Math.cos(lot.id+i))*(b-n)/6;
      if((cx-px)*nx-(cz+ps)*ns-lot.edge<5)continue;
      const scale=.65+.12*((lot.id+i)%5);
      const tree=lot.cover==='brush' && (lot.id+i)%2===0;
      put(tree?(i%3?'oak':'palm0'):'shrub'+(i%2),cx,groundAt(cx,cz)??y,cz,scale,scale,scale,i);
    }
  }
}
