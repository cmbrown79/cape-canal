// South bank, Lee County 2025 plate km03. Each row is a crown or a reed
// clump, picked in source-image columns. Heights follow the Eureka canal
// photos; the plate resolves patches and open lawn, not individual stems.
const clumps = [
  // column, inland offset (m), crown radius (m), height (m), woody
  [697.5,1.8,.85,1.05,1], [699.1,1.05,.58,.79,0], [701.4,1.5,.76,1.03,0],
  [705.8,1.2,.67,.85,0], [708.2,2.15,1.35,1.65,1], [709.3,1.1,.73,1.04,0],
  [713.2,1.65,.67,.77,0],
  // The rear elevation and its light waterfront opening occupy 715–729.
  [730.8,1.18,.65,.92,0], [732.0,2.0,1.19,1.28,1], [733.1,1.25,.83,1.13,0],
  [735.4,1.48,.74,1.28,0], [736.2,2.3,1.38,1.40,1], [737.4,1.2,.76,.98,0],
  [741.8,1.62,.86,.99,0],
  [752.8,1.4,.78,.9,0], [754.4,2.5,1.5,1.93,1], [756.0,2.0,1.07,1.41,1],
  [757.2,1.18,.61,1.01,0],
];

export function gatorLawnPlate(course) {
  if(!['gator-endurance','gator-gulf'].includes(course.id) || !course.atlas.originWGS84)return null;
  const [lon,lat]=course.atlas.originWGS84;
  return {west:(-81.961959957-lon)*99577.668394,north:(26.729092803-lat)*110797.727083};
}

export function surveyGatorLawn(course,shore,add) {
  const plate=gatorLawnPlate(course);
  if(!plate)return;
  const {west,north}=plate;
  const nx=.454,ns=-Math.sqrt(1-nx*nx);
  for(const [i,[u,setback,radius,height,woody]] of clumps.entries()){
    const v=347.8-.515*(u-500);
    const x=west+u*1.118152,s=north-v*1.111228;
    const wx=x-nx*6,ws=s-ns*6;
    if(!shore.wetAt(wx,ws))continue;
    const bank=shore.bankRay(wx,ws,nx,ns,13);
    if(!bank)continue;
    const px=bank.x+nx*setback,ps=bank.s+ns*setback;
    if(shore.wetAt(px,ps) || shore.nearestWetBank(px,ps,radius+.09))continue;
    add(px,ps,{kind:'gatorLawn',radius,height,woody,seed:i+1,base:shore.dryHeight(px,ps)});
  }
}

// Across this sloping lawn two terrain strips can use different knots on
// their common row. Share the existing knots so both strips meet at the
// same height. Keep the water polygons, toe, and vertex colours intact.
export function stitchGatorLawn(dry,plate,x0,s0,size) {
  const {west,north}=plate,dx=1.118152,dy=1.111228;
  if(x0>west+761*dx || x0+size<west+694*dx || s0>north-210*dy || s0+size<north-263*dy)return;
  const {pos,idx}=dry,rows=new Map();
  for(let i=0;i<pos.length;i+=3){
    const x=pos[i],z=pos[i+2],u=(x-west)/dx,v=(north+z)/dy;
    const shoreV=347.8-.515*(u-500);
    if(u<694 || u>761 || v<shoreV-2 || v>shoreV+14)continue;
    if(!rows.has(z))rows.set(z,new Map());
    rows.get(z).set(x,i/3);
  }
  const joined=[];
  for(let i=0;i<idx.length;i+=3){
    const tri=idx.slice(i,i+3);
    let split=false;
    for(let k=0;k<3;k++){
      const a=tri[k],b=tri[(k+1)%3],c=tri[(k+2)%3],z=pos[a*3+2];
      if(z!==pos[b*3+2] || !rows.has(z))continue;
      const x=pos[a*3],end=pos[b*3],lo=Math.min(x,end),hi=Math.max(x,end);
      const mid=[...rows.get(z)].filter(([xx])=>xx>lo+.0001 && xx<hi-.0001)
        .sort((p,q)=>Math.sign(end-x)*(p[0]-q[0]));
      if(!mid.length)break;
      let prev=a;
      for(const [,v] of mid){joined.push(prev,v,c);prev=v;}
      joined.push(prev,b,c);split=true;break;
    }
    if(!split)joined.push(...tri);
  }
  dry.idx=joined;
}

// Opaque blades and small interlocking willow-like crowns. All plants in a
// tile share an indexed mesh and the existing vertex-colour foliage material.
export function drawGatorLawn(m,{x,s,base,radius,height,woody,seed}) {
  const seedPhase=seed*1.37;
  const p=(a,b,y)=>[x+a*radius,base+y*height,-s+b*radius];
  const greens=[0x667742,0x7b8145,0x4c693c,0x979650];
  const shootCount=woody?12:20;
  for(let i=0;i<shootCount;i++){
    const a=seed*2.17+i*2.4,b=i*1.68+seed,dx=Math.cos(a),dz=Math.sin(a);
    const cluster=.24+.14*Math.sin(b),bx=dx*cluster,bz=dz*cluster;
    const bend=.28+.25*Math.cos(i*5.25+seed),w=.028+.026*(1+Math.sin(b));
    const h=(woody?.73:1)*(.72+.24*Math.sin(i*4.1+seed));
    const leaf=(out,side,y)=>p(bx+dx*out-dz*side,bz+dz*out+dx*side,y);
    const left=leaf(bend*.38,-w*.78,h*.63),right=leaf(bend*.38,w*.78,h*.63);
    const tint=greens[(i+seed)%greens.length];
    m.face([leaf(0,-w,-.50),leaf(0,w,-.50),right,left],0x495137,tint);
    const tip=leaf(bend+.13*Math.sin(b),.083*Math.sin(a+b),h);
    m.face([left,right,tip],tint,i%6===0?0xae9b68:0x929956);
    if(!woody && (i+seed)%9===0){
      const head=leaf(bend-.02,.052,h+.12);
      m.face([tip,leaf(bend,.006,h-.025),head],0x887545,0xac9557);
    }
  }
  if(!woody)return;
  // A low fan of twig sprays with paired, pointed leaves. Stems lean away
  // from different basal shoots; a few narrow leaders rise above the fan.
  for(let j=0;j<13;j++){
    const a=j*2.4+seedPhase,dx=Math.cos(a),dz=Math.sin(a);
    const h=.43+.48*(.5+.5*Math.cos(a-seedPhase*.61))+.08*Math.sin(j*3.9);
    const reach=.42+.27*(.5+.5*Math.sin(j*5.1+seed));
    const point=(out,side,y)=>p(dx*out-dz*side,dz*out+dx*side,y);
    m.face([point(.09,-.034,-.43),point(.09,.034,-.43),point(reach,0,h)],0x605a3a,0x888558);
    for(let k=0;k<4;k++){
      const t=(k+1)/5,stem=reach*(.15+.85*t),y=h*(.12+.85*t);
      const leafWidth=.19-.073*t,tint=[0x70814b,0x7f8d4f,0x637946][(j+k+seed)%3];
      for(const side of [-1,1]){
        const basePoint=point(stem,0,y),tip=point(stem+.22,side*leafWidth*1.43,y+h*.19);
        const near=point(stem+.046,side*leafWidth,y+h*.065);
        const far=point(stem+.20,side*leafWidth*.47,y+h*.14);
        m.face([basePoint,near,tip],0x526640,tint);
        m.face([basePoint,tip,far],0x526640,tint);
      }
    }
  }
}
