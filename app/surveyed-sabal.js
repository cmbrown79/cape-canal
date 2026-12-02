// A cabbage-palm study for the surveyed Bikini planting. Heights and blades are in metres.
export function surveyedSabal(Model) {
  const mesh=new Model(), turn=Math.PI*2, golden=Math.PI*(3-Math.sqrt(5));
  const height=5.33;
  function trunk(y,r,a) {
    const t=y/height;
    return [.27*t*t+r*Math.cos(a),y,.14*t+r*Math.sin(a)];
  }
  const sections=[[0,.32],[.35,.245],[1.65,.211],[3.27,.198],[4.56,.193],[height,.207]];
  const bark=[0x958a74,0x918775,0x98907d,0x928a78,0x9a917d,0x8c816d,0x9a8e77];
  for(let j=1;j<sections.length;j++){
    const [y0,r0]=sections[j-1],[y1,r1]=sections[j];
    for(let s=0;s<7;s++){
      const a=s*turn/7,b=(s+1)*turn/7;
      mesh.face([trunk(y0,r0,b),trunk(y0,r0,a),trunk(y1,r1,a),trunk(y1,r1,b)],bark[s],bark[(s+1)%7]);
    }
  }
  // A few oblique, forked old leaf bases cling more closely to the lower stem.
  for(let i=0;i<12;i++){
    const a=i*golden,y=3.77+i*.119,w=.46+.14*Math.sin(i*2.1);
    const foot=trunk(y,.205,a),cleft=trunk(y+.16,.227,a);
    for(const side of [-1,1]){
      const shoulder=trunk(y+.24,.242,a+side*w*.76);
      const end=trunk(y+.39,.268,a+side*w);
      mesh.face([foot,shoulder,cleft],0x796f56,0x9c9071);
      mesh.face([shoulder,end,cleft],0x8c8066,0xa49b7e);
    }
  }
  // Smooth petioles carry the blade away from the growing point. Leaf age sets
  // inclination; irregular azimuth and roll leave windows through the crown.
  const bladeStart=mesh.p.length/3;
  const colors=[0x577744,0x4d704a,0x627c41,0x6b844c,0x587a54];
  const tips=[0x799457,0x69865d,0x84975b,0x748e61,0x70894c];
  for(let j=0;j<19;j++){
    const a=j*golden+.16*Math.sin(j*1.83),ca=Math.cos(a),sa=Math.sin(a);
    const age=j/18,angle=1.25-1.70*age+.16*Math.sin(j*2.85);
    const roll=.32*Math.sin(j*2.12+.2),length=.83+.64*Math.sin(age*Math.PI*.87)+.10*Math.cos(j);
    const blade=1.13+.23*Math.cos(j*1.6),spread=1.04+.16*Math.sin(j*1.37);
    const reach=Math.cos(angle),rise=Math.sin(angle),start=height+.36*(.45-age);
    const at=(forward,side,y)=>[.27+ca*forward-sa*side,y,.14+sa*forward+ca*side];
    const stem=(t,w)=>at(.05+length*t*reach,w,start+length*t*rise+.08*Math.sin(t*Math.PI));
    const hinge=stem(1,0),stalk=age>.90?0x968859:0x83945f;
    mesh.face([stem(0,-.052),stem(0,.052),stem(.60,.044),stem(.60,-.044)],0x686f43,stalk);
    mesh.face([stem(.60,-.044),stem(.60,.044),stem(1,.031),stem(1,-.031)],stalk);
    // A folded sector, joined at the base. Each radial fold ends in a loose,
    // drooping tongue. The folds originate along a costa bowed into the blade.
    const bladeAngle=angle+.36-.17*age,forward=Math.cos(bladeAngle),up=Math.sin(bladeAngle);
    function fan(theta,r,pleat=0){
      const side=Math.sin(theta)*r*blade;
      const axial=Math.cos(theta)*r*blade;
      const curl=(.25+.40*age)*r*r;
      return at(length*reach+.05+axial*forward+(.11+pleat)*r,
        side*Math.cos(roll)+.12*r*r*Math.sin(j),
        hinge[1]+axial*up+side*Math.sin(roll)-curl-.16*Math.abs(side)+pleat);
    }
    const n=8+(j%2),dry=j===17;
    const faceColor=dry?0x868151:colors[j%colors.length],tipColor=dry?0x9c9567:tips[j%tips.length];
    for(let k=0;k<n;k++){
      const theta=i=>(2*i/n-1)*spread;
      const notch=i=>.62+.055*Math.sin(i*2.3+j);
      const left=fan(theta(k),notch(k)),right=fan(theta(k+1),notch(k+1));
      const middle=theta(k+.5),edge=Math.abs(Math.sin(middle));
      const ridge=fan(middle,.64,.065);
      const tip=fan(middle,1.04-.17*edge+.06*Math.sin(k*2.12+j*.8),.012);
      mesh.face([hinge,left,ridge],faceColor,tipColor);
      mesh.face([hinge,ridge,right],faceColor);
      mesh.face([left,tip,ridge],faceColor,tipColor);
      mesh.face([ridge,tip,right],tipColor,faceColor);
    }
    // Narrow petiole extension, carried across the underside of the folded fan.
    const rib=(r,w)=>{const v=fan(0,r,.055*r);return [v[0]-sa*w,v[1]-.045,v[2]+ca*w];};
    mesh.face([stem(1,-.031),stem(1,.031),rib(.36,.026),rib(.36,-.026)],stalk);
    mesh.face([rib(.36,-.026),rib(.36,.026),rib(.81,0)],stalk,tipColor);
  }
  const geometry=mesh.geometry();
  geometry.userData.bladeStart=bladeStart;
  return geometry;
}
