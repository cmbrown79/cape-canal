import {folkGarment,dirndlSkirt} from './euro-riders.js';
import { motif, v } from './cast-mesh.js';
import {icons,iconGarment,iconPoses} from './icon-riders.js';

const bone='#f7ebcd', dark='#293b41', brass='#d5a753';
const bean=['..ddd.','.ddgdd','ddgddd','ddgddd','.gddd.','..dd..'];
const pair=['.xx..xx.','xxxxxx.x','xxxxxxxx','.xxxxxx.','..xxxx..','...xx...'];
const wave=['.....xx.','....xx.x','..xxx...','xxxx...x','..xxxxxx'];
const house=['...x...','..xxx..','.xx.xx.','xx...xx','.x.x.x.','.xxxxx.'];
const cam=['..xxx...','.xxxxxx.','xx...x.x','xx.x.x.x','xx...x.x','.xxxxxx.'];
const fin=['....x...','...xx..x','.xx..xxx','x.xx.xxx','.xxxx..x','...x....'];
const eight=['.xxx.','xx.xx','xx.xx','.xxx.','xx.xx','xx.xx','.xxx.'];

function panel(b,coords,color) {
  // All fabric panels have a visible front even when the pattern is mirrored.
  const verts=coords.map(p=>v(...p));
  if(verts[1].clone().sub(verts[0]).cross(verts[2].clone().sub(verts[0])).z<0) verts.reverse();
  b.face(verts,color);
}
function pocket(b,x,y,z,cloth,flap,button) {
  b.loft([[y-5,3.5,1,z,x],[y-3.7,5,1.1,z,x],[y+4,5,1.2,z,x]],cloth);
  b.box(x,y+3.3,z+1.15,10.5,2.6,1.4,flap);
  if(button) b.box(x,y+2.65,z+2,1.4,1.3,1,button);
}
function collar(b,color) {
  for(const s of [-1,1]) panel(b,[[s*4,41.3,12.9],[s*8.4,44.8,9.5],[s*13,40.6,12.7],[s*10.2,34,14.8]],color);
}
function strap(b,s,back,color) {
  const f=back?-1:1;
  b.line([[s*12,42,f*8.7],[s*15,35,f*14.1],[s*12.2,28,f*15.1],[s*6.8,22,f*15]],3.4,1.55,color);
}
function vestBelt(b,y,w,d,color,clasp) {
  b.loft([[y-1.4,w,d],[y+1.4,w,d]],color,.23);
  b.box(1,y,d+.35,6.5,4,1.5,clasp);
  b.box(1,y,d+1.2,3.6,1.7,.8,dark);
}

export function garment(b,id,c,hardware=b) {
  const w=c.shoulder, wide=id==='couple'||id==='cafecito', fit=id==='passenger'||id==='pickleball'||id==='euro-greta';
  const waist=w*(wide?.88:fit?.70:.78);
  b.loft([[-3,waist+1,11.2],[4,waist+.8,12],[15,waist,13],[29,w-.7,14],[38,w+1,13.3,-.4],
    [43,w*.79,10.9,-.3],[46,9.1,8.6]],c.cloth,.24);
  b.loft([[42,8.3,7.8],[49,8.4,7.6],[54.5,9,8.4,1]],c.skin[0]);
  if(icons[id])return iconGarment(b,id,c,hardware);
  if(id==='cafecito') {
    collar(b,bone);
    for(const s of [-1,1]) {
      for(let i=0;i<3;i++) b.line([[s*(10+i*1.5),8,12.7],[s*(10.5+i*1.5),25,14.4],[s*(11+i*1.5),38,13]],.75,.9,'#c5b38d');
      pocket(b,s*11.4,26,14.5,c.cloth,'#fbefd1','#9e855c');
    }
    for(let y=13;y<=36;y+=6) b.box(0,y,14.3,1.5,1.5,1.3,'#8f7859');
    b.loft([[-6,waist+.7,12.6],[-1,waist+1.8,13.2],[9,waist+1.4,13.5]],'#32746b');
    panel(b,[[-16,-11,13.3],[16,-11,13.3],[18,7,14],[-18,7,14]],'#337a72');
    b.box(11,-3,15,7.8,19,2,'#f2deaf',0,0,-.15);
    for(const x of [9.5,12.2]) b.box(x,-5.5,16.3,.75,11,.7,'#bb624a',0,0,-.15);
    b.line([[-14,8,-11],[-3,5,-13],[7,7,-13],[15,8,-11]],3,2,'#215954');
    for(const s of [-1,1]) b.rod([2,7,-14],[s*7,0,-14.4],2.8,2,'#215954');
    motif(b,bean,{d:'#7a4d39',g:'#d5ac70'},0,29,-14.4,1.85,true);
  } else if(id==='couple'||id==='passenger') {
    const driver=id==='couple', edge=driver?'#ffa87c':'#fee4af', inset=driver?'#245258':'#af504e';
    b.loft([[2,waist+1.2,12.7],[6,waist+1.1,12.9]],inset);
    for(const f of [-1,1]){
      b.line([[-w*.75,34,13*f],[0,27,14.6*f],[w*.75,35,13*f]],4.8,1.7,edge);
      b.line([[-w*.75,29,14*f],[0,22.5,14.6*f],[w*.75,30,14*f]],1.6,1.6,driver?'#6cb7a8':'#f8b698');
    }
    b.loft([[43,10.2,9],[47,9.8,8.5]],inset);
    motif(b,pair,{x:edge},0,15,-13.6,1.25,true);
    if(driver){
      // The driver keeps the kill-switch lanyard on a clipped shoulder loop.
      b.line([[11,43,8],[16,38,13],[13,30,16],[11,25,16]],2.5,2.7,'#ffab6e');
      hardware.box(11,24.7,16.8,4.3,5.1,1.8,'#bccac4',0,0,-.24);
      b.line([[11,22,17],[9,16,16],[6.8,19,16],[7.5,23,16.4]],1.65,1.65,'#f68548');
    } else {
      b.box(-6,6,13.7,9,5.1,4.2,'#ffab85',0,0,.4);
      b.rod([-6,7,14],[-10,-1,14],3.6,2.8,'#ffb792');
    }
  } else if(id==='influencer') {
    b.loft([[26,8,3,-14],[31,12,6.6,-15],[42,15,8.3,-11],[46,11.7,5.4,-10]],'#7f9db6');
    b.line([[-11,42,-15],[0,33,-22],[10.5,41,-17]],2.2,2,'#d9e9ed');
    for(const s of [-1,1]) for(const back of [false,true]) strap(b,s,back,'#333743');
    vestBelt(b,16,w*.93,14,'#3e404d','#909899');
    b.box(0,25.1,15.4,13.6,14.2,2.9,'#282d37');
    hardware.box(0,25.1,17.1,10.5,8,1.8,'#67777e');
    b.line([[-13,41,10],[-16,37,14],[-15,31,15]],4.8,2.6,'#333743');
    hardware.box(-15,35,16.4,5.8,5,2.3,'#444b50',0,0,.1);
    hardware.box(-15,35.2,18,3.6,2.5,1.4,'#272c30');
    hardware.box(-13.3,36.3,18.3,1.25,1.25,.7,'#ea5e59');
    for(const x of [-4.4,4.4]) b.box(x,25.5,18.3,1.35,9,1.6,'#353c43');
    motif(b,cam,{x:'#333743'},0,8,-13.5,1.3,true);
  } else if(id==='ipadkid') {
    // Oversized float jacket with a high flotation collar and broad buckle webbing.
    for(const s of [-1,1]){
      b.loft([[4,6.3,2.8,12,s*8.5],[11,7.2,3.6,13,s*8.2],[30,7.6,3.7,14,s*8.4],[37,6,2.5,12.8,s*9.2]],'#d0e574');
      b.box(s*10,33,15.9,6.5,3,1.3,'#f5f0c2',0,0,-s*.32);
    }
    b.loft([[28,12,5,-12],[35,17,7,-13],[43,16,8,-11],[46,11,6,-10]],'#7a8b4f');
    for(const y of [11,23]) vestBelt(b,y,w*.99,y===11?17:18,'#515277','#d2b8cc');
    motif(b,['x.x..x.x','.xxxxxx.','xx.xx.xx','xxxxxxxx','.x....x.'],{x:dark},0,17,-14.1,1.65,true);
  } else if(id==='pickleball') {
    collar(b,bone);
    b.box(.7,37.6,13.8,3.1,11.8,1.6,'#d1d7b4',-.21);
    for(let i=0;i<2;i++) b.box(.65,37+i*3,14.9,1.1,1.1,.9,dark);
    for(const s of [-1,1]){
      b.line([[s*16,38,-12],[s*10,34,-14],[s*3,33,-14.6]],2,1.4,bone);
      b.line([[s*18,3,9],[s*19,15,10],[s*20,30,10.6]],2.6,1.6,'#66ba9f');
    }
    motif(b,['.xxx.','x.x.x','xxxxx','x.x.x','.xxx.'],{x:'#f4db5b'},-10,30,14.7,1.1);
  } else if(id==='realtor') {
    const shirt='#fff1dc', lapel='#ed9a7e';
    panel(b,[[-7,43,12.3],[7,43,12.3],[9,36,14.7],[1,9,14.1],[-8,35,14.6]],shirt);
    for(const s of [-1,1]){
      panel(b,[[s*7,43,11.8],[s*15,42,11],[s*13.5,36,14.2],[s*15,34,14.2],[s*2,12,14.1]],lapel);
      b.line([[s*15,34,14.6],[s*2,12,14.6],[s*1.4,4,13.4]],1.2,1,'#bd6959');
      b.box(s*13,11.5,13.7,9.7,2.4,1.3,lapel,0,0,s*.04);
      b.line([[s*14,40,-11],[s*9,35,-14],[s*8,6,-12.8]],.95,1,'#b87766');
    }
    panel(b,[[6.6,30.6,14.7],[9,35,14.7],[11,32,14.7],[14,33.6,14.7],[15.7,30.6,14.7]],bone);
    b.box(11,30.2,15.1,10.5,1.7,1.6,lapel);
    motif(b,house,{x:'#f9db87'},-11,37.3,14.6,.76);
    for(const y of [7,13]) b.box(-1,y,14.2,2.3,2.3,1.4,'#775544');
    b.line([[-3,40,14.1],[-1,38,15.5],[1.2,40,14.1]],1.6,1.4,'#597d77');
  } else if(id==='charter') {
    b.loft([[40,10.4,9],[44,11.8,10.4],[49.4,10.3,9.2]],'#75918a');
    for(const s of [-1,1]){
      b.line([[s*8,46,9.3],[s*4,42.5,10.8],[s*1,43.5,10.9]],1.3,1.4,bone);
      pocket(b,s*12,25.6,14.4,'#8ba79b','#bac6ad','#726e57');
      b.box(s*12,18.8,14.4,9.1,1.1,1.2,'#798d7c');
    }
    b.line([[-14,42,9],[-8,33,15],[2,22,15],[15,7,12.5]],3.7,2.5,'#54695d');
    b.box(4.5,19,15.4,5.5,4.6,2.4,'#cab789',0,0,-.6);
    b.loft([[28,16,2.6,-12.8],[35,18.5,2.3,-12.5],[37,17.1,2.1,-12.8]],'#bdcdbd');
    motif(b,fin,{x:'#375955'},0,19,-13.7,1.65,true);
  } else if(id.startsWith('euro-')) {
    folkGarment(b,id,hardware);
  } else {
    // Oversize kapok-style lobes, thick nape pad, two mismatched buckles
    // and a stitched hire number project well beyond the faded tee.
    const safety='#fb783e', faded='#ff9e52', edge='#cd552f', web='#3e454b';
    b.loft([[25,16,5.1,-13],[32,21,7.5,-14],[42,21,8.1,-11],[48,16,6.9,-9]],faded);
    for(const side of [-1,1]){
      const y=side>0?3:-1;
      b.loft([[-3+y,7.7,3.3,13,side*11],[4+y,9.3,5.5,14,side*11],[23+y,9.8,6.3,14.6,side*11],
        [36+y,8.2,5.6,13.1,side*13],[43+y,6.7,3.8,8.8,side*13.5]],side>0?safety:faded,.37);
      b.line([[side*17,40+y,11],[side*21,35+y,13.5],[side*20.6,23,15],[side*19,4+y,15]],2.2,2.4,edge);
      hardware.box(side*13.5,35+y,18.8,9,4,1.4,'#f4e8a8',0,0,-side*.19);
      b.loft([[2,3.7,7,0,side*20],[6,4.4,7.8,0,side*20],[32,4.5,7.8,-1,side*20.9],[37,3.3,6.1,-1,side*20.8]],edge);
    }
    for(const y of [8.5,20.5]){
      b.loft([[y-1.6,24.8,16.7,.5],[y+1.6,25,16.9,.5]],web);
      b.line([[-19,y+1,16],[-12,y+.4,20.5],[-3.5,y-.5,21.7],[8,y+.2,21.7],[16,y+1,19.9],[21,y+1.4,16]],3.8,1.8,web);
      hardware.box(1.5,y,22.4,7.4,5.1,2.6,y>15?'#a7aa9b':'#61686a',0,0,.06);
      hardware.box(1.5,y,24,3.8,1.9,.9,web,0,0,.06);
    }
    b.line([[1.8,8,22],[4,3.5,22],[7,0,20],[5,-5,19.9]],3,1.5,web);
    b.box(-11.5,28.2,21,13.5,8.1,1.5,'#ffedbb',0,0,-.08);
    motif(b,['ww..www.w.w.www','w.w.w...www..w.','ww..ww..www..w.','w.w.w...w.w..w.','w.w.www.w.w..w.'],{w:'#584d51'},-11.5,28.3,22,.81);
    b.box(11.5,14.3,21,8.8,7.7,1.6,'#f3e1af',0,0,-.16);
    b.line([[8,15.5,22],[10,13.5,22],[12.5,16,22],[14,14.5,22]],.9,.8,'#659b91');
    b.box(0,32.7,-21.6,16.5,17.5,1.8,'#fff0cc');
    motif(b,eight,{x:'#5b4d54'},0,32.8,-22.8,1.8,true);
    b.rod([-6,27.8,-23.3],[3,30,-23.3],.85,.8,'#c8b39b');
  }
}
export function hipDetails(b,id,c,hipY,z,riding) {
  if(id==='euro-greta')return dirndlSkirt(b,hipY,z,riding);
  if(id==='pickleball') {
    const bottom=hipY-(riding?6:12);
    b.loft([[bottom,21.3,14,z],[hipY-3,19.5,13.2,z],[hipY+5,16,11.7,z]],c.pants,.29);
    for(const f of [-1,1]) for(let i=-2;i<=2;i++){
      b.rod([i*5.8,bottom+.6,z+f*14.2],[i*4.8,hipY+2,z+f*12.2],1.25,1,'#c2c2a8');
    }
  } else if(id==='charter'||id==='realtor'){
    b.loft([[hipY+2,18.4,12.4,z],[hipY+5,17.8,12.2,z]],id==='charter'?'#554d3d':'#876a50');
    b.box(0,hipY+3.5,z+12.7,5.4,3.8,1.8,brass);
  }
}

// Elbow and wrist positions are relative to the shoulder in the dock pose.
const poses = {
  ...iconPoses,
  cafecito: [[[-19,-4,7],[-31,16,32]],[[17,-21,7],[-11,-16,35]]],
  couple: [[[-15,-17,2],[-23,-25,16]],[[19,-11,-6],[26,-8,-29]]],
  passenger: [[[-12,-21,2],[-15,-8,24]],[[19,-5,2],[24,12,10]]],
  influencer: [[[-18,3,15],[-11,22,38]],[[17,-9,6],[10,11,19]]],
  ipadkid: [[[-7,-19,1],[-3,-26,14]],[[10,-10,5],[-8,9,28]]],
  pickleball: [[[-16,-13,4],[-16,-2,26]],[[10,-19,2],[3,-17,23]]],
  realtor: [[[-9,-18,4],[-18,-8,20]],[[13,-15,0],[1,-1,14]]],
  charter: [[[-12,-19,3],[-8,-24,21]],[[14,-14,1],[15,1,18]]],
  'euro-hans': [[[-14,-18,1],[-16,-23,18]],[[12,-19,-2],[9,-32,12]]],
  'euro-greta': [[[-12,-13,6],[-12,4,23]],[[22,-12,-4],[3,-29,9]]],
  springbreaker: [[[-15,-18,1],[-24,-23,20]],[[20,9,-3],[7,34,6]]],
};
export function armPose(id,s,riding,w) {
  if(id==='ipadkid'&&s===1&&riding) return [[12,-12,4],[-6,13,32]];
  if(!riding) return poses[id][s<0?0:1];
  return [[s*(43-w),-18,4.5],[s*(32-w),-4,35]];
}
export function sleeves(upper,fore,id,c,s,elbow,wrist) {
  const start=[0,0,0], bare=c.skin[0];
  const long=id==='influencer'||id==='realtor'||id==='charter';
  const cut=long?1.03:id==='passenger'?.26:id==='pickleball'?.36:.58;
  const shirt=id==='ipadkid'?'#656398':id==='springbreaker'?'#e6cfd2':c.cloth;
  upper.limb(start,elbow,[[0,6.55,7.2],[.17,8.15,8.45],[.53,7.8,8.0],[1.03,5.8,5.9]],bare);
  upper.limb(start,elbow,[[-.07,6.9,7.9],[.15,8.8,8.85],[cut,cut>.9?6.5:8.2,cut>.9?6.6:8.35]],shirt);
  if(!long) upper.limb(start,elbow,[[cut-.07,8.35,8.55],[cut,8.45,8.6]],id==='cafecito'?bone:id==='pickleball'?'#d5e9ad':shirt);
  fore.limb(elbow,wrist,[[-.09,4.85,5.1],[.04,6.3,6.9],[.28,7.25,7.0],
    [.48,6.65,6.1],[.72,4.55,4.95],[1,3.8,4.15]],long?shirt:bare);
  if(id==='mr-o')fore.limb(elbow,wrist,[[.77,5.3,5.4],[.95,5.1,5.2]],'#b47152');
  if(id==='haji'){
    // Place the ink around the octagonal forearm cross section, between the elbow and cuff.
    const a=v(...elbow),axis=v(...wrist).sub(a),unit=axis.clone().normalize();
    const outward=v(s,0,0);outward.addScaledVector(unit,-outward.dot(unit)).normalize();
    const flank=outward.clone().cross(unit).normalize();
    function ink(t,angle){
      const r=t<.34?7.35:7.35-(t-.34)*6.8;
      return a.clone().addScaledVector(axis,t).addScaledVector(outward,Math.cos(angle)*r)
        .addScaledVector(flank,Math.sin(angle)*r).toArray();
    }
    for(const twist of [-.8,.6,1.9]){
      fore.line([[.18,0],[.3,.48],[.44,.31],[.52,-.10],[.44,-.43],[.32,-.26],[.37,.06]].map(([t,f])=>ink(t,twist+s*f)),1.65,1.65,'#284340');
    }
    fore.line([[.45,.2],[.57,-.27],[.68,-.18],[.78,.12]].map(([t,f])=>ink(t,f)),1.8,1.8,'#284340');
  }
  if(id.startsWith('euro-')){
    const puff=id==='euro-greta'?11.5:9.25;
    upper.limb(start,elbow,[[.02,7.7,8.5],[.21,puff,puff+.4],[.44,puff-.1,puff],[.57,8,8.2]],c.cloth);
    upper.limb(start,elbow,[[.54,8.6,8.65],[.61,8.15,8.4]],'#e3d6b8');
  }
  if(id==='springbreaker'){
    fore.limb(elbow,wrist,[[.08,6.45,6.6],[.28,6.65,6.65],[.59,5.9,5.9],[.85,4.9,4.95]],'#df8779');
    if(s>0) for(const [t,color] of [[.68,'#bb70ac'],[.79,'#f3ce65']]) fore.limb(elbow,wrist,[[t,5.75,5.9],[t+.07,5.6,5.85]],color);
  }
  if(long||id==='pickleball'||id==='springbreaker'||id==='passenger') {
    const color=id==='pickleball'?bone:id==='springbreaker'?'#86d3ad':id==='passenger'?brass:id==='realtor'?'#f6ecdc':'#465b60';
    const width=id==='springbreaker'?.08:id==='pickleball'?.28:.15;
    fore.limb(elbow,wrist,[[.96-width,5.15+width,5.3+width],[.96,4.7,4.9]],color);

  }
}
