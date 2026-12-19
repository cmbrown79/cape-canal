import {neckShell} from './king-neck-shell.js';
import {folkLeg} from './euro-riders.js';
import {fitMoretti,morettiTorso} from './moretti-wardrobe.js';
import * as THREE from '../vendor/three.module.js';
import { Batch, joint, motif, point, v } from './cast-mesh.js';

import {fitGoldReflection,royalPortrait,royalLeg,royalArm,royalMantle,royalAudienceSeat,royalSkiFurniture} from './king-regalia.js';
import {icons,iconEmote} from './icon-riders.js';
import { buildCustomSki, craft } from './cast-skis.js';
import { newCast, portrait } from './cast-portraits.js';
import { armPose, garment, hipDetails, sleeves } from './cast-apparel.js';

// Authored in centimetres, baked into metre-space geometry per moving part.
// An orthographic camera can use height as its vertical span and target for lookAt.
export const sheetPresets = {
  front: { position: [0, .92, 4], target: [0, .92, 0], height: 2.12 },
  side:  { position: [4, .92, 0], target: [0, .92, 0], height: 2.12 },
  face:  { position: [0, 1.49, 3], target: [0, 1.49, 0], height: .92 },
};

const cast = {
  ...newCast,
  mick: { skin: ['#dd955f','#f4b780','#b67751'], hair: ['#44281f','#623622','#805033'], cloth: '#396789', pants: '#424a50', shoulder: 22, phase: .2 },
  chains: { skin: ['#cd8555','#edaa70','#a05e3f'], hair: ['#251e20','#392929','#54372c'], cloth: '#d94b31', pants: '#168d99', shoulder: 27, phase: 2.1 },
  snowbird: { skin: ['#e8ab8b','#f5c6a1','#be8b78'], hair: ['#9ba3b0','#c5c9ce','#f2e8da'], cloth: '#b38acb', pants: '#967fae', shoulder: 20, phase: .9 },
  gasparilla: { skin: ['#be815d','#e3a57b','#935f49'], hair: ['#342423','#51342a','#6f4736'], cloth: '#23364e', pants: '#363449', shoulder: 23, phase: 3.2 },
  moretti: { skin: ['#c99376','#e1b396','#9e7568'], hair: ['#505054','#727377','#a3a2a0'], cloth: '#f0eee2', pants: '#3b5039', shoulder: 23, phase: 4.7 },
};
const gold = '#e9ad38', lightGold = '#ffe18c', ink = '#25262c', cream = '#fff1d7';
const skull=['..wwww..','.wwwwww.','wwwwwwww','w..ww..w','.ww..ww.','..wwww..','..w..w..'];
const star=['...g...','...l...','gglllgg','.lgvgl.','..ggg..','.gl.lg.','.g...g.'];
const petals=['...pp..ggg','..qpp.gGG.','pp.qp.Gg..','pqqppp.pp.','.ppoypqqp.','.pqppppp..','ppqpp.pp..','pqp..pqp..','..g..pp...','ggGg......'];
const flowerInk={p:'#ed6d94',q:'#ffd1cc',o:'#ffd760',y:'#a43c2b',g:'#247257',G:'#71b45c'};

function face(b,id,c) {
  const [skin,lit,shadow]=c.skin, [dark,hair,glint]=c.hair;
  const broad=id==='chains'?1.07:id==='snowbird'?.95:1;
  const cheek=20*broad;
  b.loft([[1,12,12,2],[4,17,15.5,2],[12,cheek,18,1],[21,23*broad,19,0],
    [35,23*broad,18.8,-.2],[45,22*broad,18,-1],[51,19,16,-2],[54,14,13,-2]],skin,.29,
    (j,i)=>i===4&&j<2?shadow:undefined);
  for(const s of [-1,1]) {
    b.loft([[19,2.7,3,-.5,s*(cheek+2)],[21,4.2,5,0,s*(cheek+2)],[31,4.3,4.5,0,s*(cheek+2)],[33,2.6,3,0,s*(cheek+2)]],skin);
    b.box(s*(cheek+5.8),26,.5,1,5.6,4,shadow);
    b.box(s*(cheek+6.1),28,1.2,.8,2.4,4,lit);
    // Warm faceted cheek pad: rounder on the Snowbird; a high plane on Sal.
    const cheekTone=id==='snowbird'?'#e3a484':id==='moretti'?'#ca9275':skin;
    b.loft([[17.3,2,1,18.9,s*14],[20,4.2,1.65,18.7,s*13.7],
      [23.3,4.6,1.5,18.5,s*14],[25.2,2.6,.9,18.1,s*14.8]],cheekTone);
  }
  // Recessed eye sockets, off-centre irises, lids and angled brows.
  for(const s of [-1,1]) {
    const x=s*9.8;
    b.box(x,30.5,18.9,11.1,7.7,1.9,shadow);
    b.box(x,31,20,9.1,5.6,1.2,cream);
    b.box(x-.7,30.8,20.8,4.6,5.7,.9,id==='snowbird'?'#53516b':'#493731');
    b.box(x-.8,31,21.4,2.6,4.9,.5,'#24222b');
    b.box(x-.1,32.4,21.8,1.45,1.5,.4,'#fff4df');
    b.box(x,34,20.4,9.8,1.55,1.4,dark,0,0,-s*.09);
    b.box(x,37.5,19,11.3,3.1,3.8,hair,0,0,s*(id==='gasparilla'?.24:.10));
  }
  b.loft([[18.7,3.7,2.3,22],[20.4,5.4,3.3,23],[24,4.1,3.7,22.8],[33.7,2.6,1.8,19.7]],skin,.24);
  b.box(0,23,26,4.8,2,.8,lit);
  for (const s of [-1,1]) b.box(s*3.9,20,24.6,2,1.15,1.5,shadow);

  const sad=id==='snowbird', stern=id==='moretti';
  b.box(0,stern?12.9:12,19.6,stern?10.6:16,sad?6.6:stern?1.45:5.6,2.1,'#582e30');
  if(!stern) {
    b.box(0,sad?13.6:12.95,21,sad?12.6:14.1,sad?2.1:2.65,1,cream);
    b.box(0,10.3,20.8,9.8,1.6,.8,'#c57969');
  }
  for (const s of [-1,1]) {
    if(!stern) b.box(s*7.8,sad?11:13.6,20.2,3.2,2.0,1.6,shadow,0,0,s*(sad?-.52:.38));
  }
  if(sad) {
    for(const s of [-1,1]) {
      b.line([[s*10,22,20],[s*14,19,19.7],[s*15,14,19.5]],1.35,1.0,shadow);
      b.box(s*15.9,24,19.2,4,1.35,1.1,'#d58f80',0,0,s*.17);
    }
    b.box(0,6,18.8,10,2.5,1,lit);
    return;
  }
  // Every Moretti uniform uses the same clean jaw and two mustache wings.
  if(stern) {
    for(const s of [-1,1]) b.rod([s*.35,17.1,21.8],[s*9.6,15.9,20.9],4,3.2,'#4c4847');
    return;
  }
  // Beard wraps the jaw; the mouth stays open between the lip and moustache.
  b.loft([[.1,10,10,2],[2.4,15.4,14.4,2],[6,18.6,16.4,2],[9,19.4,16.7,1.8]],hair,.29);
  for (const s of [-1,1]) {
    b.line([[s*21,26,8],[s*21,18,12],[s*17.6,10,16],[s*10,6,18]],5.2,4,hair);
    b.rod([s*.35,17.1,21.8],[s*9.6,15.9,20.9],3.85,3.2,dark);
    b.line([[s*18,16,17],[s*13.2,12,19],[s*10.2,8.5,19.6],[s*5,7,20.1]],4.1,2.7,hair);
    b.box(s*7.3,7.5,20.15,3.2,2,.9,glint,0,0,s*.17);
    b.box(s*10.6,15,20,2.9,3.8,1.8,hair,0,0,-s*.4);
  }
  if(id==='chains') {
    // A broad tapered beard fills the cheeks and grows below the jawline.
    for(const s of [-1,1]){
      b.line([[s*22.4,30,8],[s*21.3,21.6,13.2],[s*17.8,15,17.8],[s*11.3,8.5,20]],
        5.8,4.6,hair);
      b.line([[s*18.9,18.5,17.2],[s*15,12.2,19.6],[s*8.8,7,20.8]],3.1,3.0,dark);
    }
    b.box(.8,12.6,21.6,12.9,3.0,1.1,cream,0,0,.06);
  }
  const beardLength=id==='gasparilla'?11:id==='chains'?6:0;
  for(let i=-4;i<=4;i++) {
    const f=1-Math.abs(i)/5;
    b.box(i*3.45,4-beardLength*f*.48,17.1+f*1.7,3.65,5+beardLength*f,2.9,
      i%3===0?glint:hair,-.10,0,i*.025);
  }
}

function sweptLock(b,x,width,profile,color) {
  // A lock carved in side profile, then extruded across the crown.
  const a=profile.map(([z,y])=>v(x-width/2,y,z)), d=a.map(p=>v(x+width/2,p.y,p.z));
  b.solid([a,d],color);
}
function hairVolume(b,id,c) {
  const [dark,mid,light]=c.hair;
  b.loft([[33,19.5,15,-3],[43,23.2,19.4,-2],[50,22.6,18.8,-2],[54.6,18,15,-3]],mid,.30);
  // Lower back and temple hair sit behind and beside the ears.
  const long=id==='mick'||id==='gasparilla';
  b.loft([[long?8:26,15,5,-16],[33,22.8,8.1,-13],[44,22.7,10.4,-10]],dark,.25);
  for(const s of [-1,1]) {
    b.box(s*21.7,35,4.9,4.4,18,9.2,mid,-.13,0,s*.06);
    b.box(s*21,27.5,9.3,3.8,10.5,4.8,dark,-.13);
  }
  if (id==='snowbird') {
    // Silver pin-curls form a halo under the open visor, with a low knot.
    b.loft([[14,9,5,-17],[19,14,8,-20],[27,14,9,-20],[33,10,6,-18]],mid);
    // The temples and knot break the outside contour in larger swept clumps.
    for(const side of [-1,1]){
      b.loft([[23,2,3,-5,side*21],[26,4.8,5.2,-6,side*23.5],[32,5.3,5.8,-8,side*24],
        [37,4.8,5.8,-9,side*20.5]],side<0?mid:light,.42);
      sweptLock(b,side*9.8,10,[[-34,21],[-27,17],[-19,19],[-16,29],[-21,33],[-29,31],[-34,25]],side<0?dark:mid);
    }
    for(let row=0;row<3;row++) for(let i=0;i<12;i++) {
      const ang=(i+(row%2)*.46)*Math.PI/6, co=Math.cos(ang), si=Math.sin(ang);
      const x=si*(21-row*2.6), z=co*(17-row*1.8)-3;
      const y=39+row*6+(1-co)*(-5+row*2.2)+Math.cos(i*4)*1.4;
      b.loft([[y-3,3.6,3.5,z,x],[y,5.4,5,z,x],[y+5,4.9,5,z+.4,x-.5],[y+7,3,3,z+.4,x-.5]],
        [mid,light,'#d8dad9'][Math.abs(i-row)%3],.33);
    }
    b.loft([[49,11,10,-2],[56,11,9,-2],[59,6,6,-3]],light);
    return;
  }
  if(long) for(let i=-3;i<=3;i++) {
    const dx=i*5.3, y=(id==='mick'?1:4)+Math.abs(i)*1.8;
    b.line([[dx,38,-18],[dx+i*.7,21,-21],[dx+i*1.1,y+6,-24],[dx+i*1.35,y,-28+(i%2)*2]],6.4,6.4,i%3?mid:light);
  }
  if(id==='gasparilla'||id==='moretti') return;
  if(id==='chains') {
    // Slicked back from a widow's peak into a ducktail at the nape.
    for(let i=-4;i<=4;i++) {
      const e=Math.abs(i), top=61.5-e*.82, x=i*4.6;
      sweptLock(b,x,5.75,[[-23,29+e],[-24,37+e],[-21,47],[-13,top-4],[-4,top],
        [5,top+1],[13,top-1.6],[17.5,top-5],[16.5,48-e*.8],[12.5,44+e*.83],
        [6,48],[-1,48],[-9,43],[-15,34]],i%3===0?mid:dark);
      b.line([[x,top-4.2,-13],[x,top+.8,-3],[x+.2,top+1.4,4.6],[x+.6,top-.9,11.6]],
        1.55,1.6,i%3===0?light:mid);
    }
    for(const side of [-1,1]){
      b.line([[side*20.2,46,13],[side*22.8,43,9],[side*23.6,35,5],[side*23.3,31,3.7]],3.6,4.2,mid);
      b.line([[side*17,37,-17],[side*17,27,-18],[side*14.5,20,-18.8]],5.1,4.6,mid);
    }
    return;
  }
  // Mick's pompadour is high over one temple and breaks into a forelock.
  for(let i=-3;i<=3;i++) {
    const edge=Math.abs(i), x=i*5.9, drop=edge*1.4;
    const wave=3.7+i*.48;
    sweptLock(b,x,6.9,[[-18,44-drop],[-20,51-drop],[-11,57-drop],[1,59+wave-drop],
      [9,62+wave-drop],[17,61+wave-drop],[20,55+wave-drop],[17,49-drop],[9,47-drop],[1,48-drop]],
      [dark,mid,light,mid,mid,light,dark][i+3]);
  }
  // One wave falls forward. Long split feathered ends kick clear of the
  // vest on both sides, so the mullet reads from the front and in chase.
  b.line([[-18,51,12],[-10,52.1,17],[-1,50.8,19],[8,48,20.4],[16,46.1,21],[23.5,48.5,20.3]],
    5.4,6.5,mid);
  b.line([[9,49.4,22],[16,48,23],[22.3,50.6,21.5]],2.5,2.7,light);
  for(const side of [-1,1]) {
    b.line([[side*19.2,46,12],[side*22,40,8],[side*22.5,32,6.5],[side*20.9,26,10]],
      3.8,4.6,mid);
    for(let i=0;i<3;i++){
      const x=side*(17+2.1*i), end=side*(25+i*2.2);
      const lock=[[x,35,-11-i*2.2],[x+side*2.7,23,-14-i*2],[end-side*3,11,-18.2-i*2.2],
        [end,7-i*2.1,-21-i*2.6],[end+side*(2+i*.4),5-i*3.1,-25-i*3]];
      b.line(lock,5.1,5.7,[mid,dark,light][i]);
    }
  }
}

function spectacles(b,id) {
  const granny=id==='snowbird', mirrored=id==='mick';
  const rim=granny?'#87e0df':mirrored?'#d4d7d1':id==='chains'?gold:'#494449';
  const aviator=id==='chains', lens=mirrored?'#36829e':aviator?'#211d25':'#34333b';
  const radius=granny?8.1:mirrored?8.6:aviator?8.55:7.4;
  const top=mirrored?34:aviator?36.1:35.6, bottom=granny?25:mirrored?26.7:aviator?23.5:24.4;
  for (const s of [-1,1]) {
    const x=s*10.7, z=22.5;
    // Mick wears squat mirror blades. Chains's lens sweeps down from the
    // outer brow to the low teardrop beside the nose.
    const shape=aviator ? [[-7.6,top],[6.5,top+.65],[8.7,top-1.3],[8.1,30.8],
      [5,27.6],[1.3,24.2],[-3.8,bottom],[-6.2,25.0],[-7.9,31.6]] :
      [[-radius+1.2,top],[radius-1,top],[radius,top-1.4],[radius-.9,bottom+2],
       [radius-3,bottom],[-radius+2.5,bottom],[-radius+.5,bottom+2.5],[-radius,top-1.4]];
    const ring=shape.map(([u,y])=>[x+(aviator?s:1)*u,y,z+(top-y)*.045]);
    if(!granny) {
      const face=ring.map(([px,py,pz])=>v(px,py,pz-.45));
      b.face(aviator&&s===-1?face:face.reverse(),lens);
      if(mirrored){
        b.box(x-2,32.1,z+.10,9.8,1.15,.6,'#b8edee',0,0,.05);
        b.box(x-4.6,29.6,z+.2,3.7,1.9,.6,'#68b6cf');
      } else {
        b.box(x-2.4,33.7,z+.05,aviator?4.5:2,.85,.5,aviator?'#797476':'#817e71',0,0,.12);
      }
    } else b.box(x,25.8,22.2,10,2.6,1,'#a28cb5');
    b.line([...ring,ring[0]],granny?2.55:mirrored?1.9:aviator?1.75:1.45,2.15,rim);
    b.line([[x+s*radius,34,22],[s*22.8,33,14],[s*24.3,30.8,1]],granny?2.5:1.55,2,rim);
  }
  b.line([[-3.3,32.2,22.5],[0,33.5,23.5],[3.3,32.2,22.5]],granny?2.15:1.6,1.8,rim);
  if(aviator) b.rod([-5.8,35.7,22.7],[5.8,35.7,22.7],1.0,1.15,lightGold);
}

function headwear(b,id) {
  if(id==='snowbird') {
    b.loft([[39,23.2,19,-1],[44.7,23.6,19.6,-1]],'#58a9c7',.27);
    b.loft([[38.6,21.6,10.7,16.1],[40.2,24.5,13.2,15.6],[43,23.5,12.6,14.4],[44.7,21,8.7,12.6]],'#9ce3ee',.38);
    b.line([[-18,39.4,25],[-12,38.7,28.1],[12,38.7,28.1],[18,39.4,25]],1.3,1.6,'#c7f3f1');
    for(const s of [-1,1]) b.box(s*23,19.3,.4,3.1,3.2,3,'#ebe4dc');
  } else if(id==='gasparilla') {
    // A hollow folded brim around the crown, with raised horns either side
    // of the central notch and a narrow gold welt on the upper edge.
    b.loft([[43,23,19,-2],[47,24,20,-2],[58,20,15,-2],[63,14,11,-2]],'#312c34');
    b.loft([[43,23.7,19.6,-1],[46.3,24.4,19.8,-1]],'#a23b39');
    const hem=[[-35,44,3],[-29,49,11],[-16,61,19],[-8,65,22],[0,60.4,23],
      [8,65,22],[16,61,19],[29,49,11],[35,44,3],[30,44,-11],[14,48,-21],
      [0,59,-27],[-14,48,-21],[-30,44,-11]];
    for(let i=0;i<hem.length;i++){
      const a=point(hem[i]), d=point(hem[(i+1)%hem.length]);
      const lower=p=>v(p.x*.82,42,p.z*.82);
      const inside=p=>v(p.x*.93,p.y-.35,p.z*.93);
      const outer=[lower(a),lower(d),d,a];
      b.face(outer,'#242531'); b.face(outer.map(inside).reverse(),'#392f38');
      b.rod(a.toArray(),d.toArray(),1.7,1.9,gold);
    }
    motif(b,skull,{w:cream},0,53.7,22.9,1.0);
    b.line([[-5,47.2,23],[5,50.8,23]],1.4,1.2,cream);
    b.line([[-5,50.8,23],[5,47.2,23]],1.4,1.2,cream);
    b.line([[-22,41,8],[-17,40,17],[-9,38.7,20],[-1,36,21],[10,31.8,22],[21.5,28,11]],
      1.6,1.7,'#312522');
    b.loft([[24,3.8,1.2,21.6,10],[27,6.2,1.4,21.5,10],[34.8,6.8,1.1,20.8,10]],'#23242a');
    b.line([[23.7,20,2],[26.1,19.2,3.5],[26.6,15,3.6],[24.1,13.5,3.6],[22.1,15,3.6],[22.2,19.5,3]],
      2.2,2,gold);
  } else if(id==='moretti') {
    b.loft([[41,22.5,18.4,-1],[46,23.6,19,-1],[50,25.8,20,-2],[55.5,25,19,-2],[59.3,17,13,-2]],'#40533c',.27);
    b.loft([[41,23,18.8,-.5],[45.5,23.8,19.2,-.7]],'#252e24');
    b.loft([[39.8,17.6,8,15.2],[40.9,21.9,10.7,14.7],[43.1,21,10,14]],'#252a34',.46);
    b.box(0,44.8,18.5,32,1,1.6,'#8f794c');
    motif(b,star,{g:gold,l:lightGold,v:'#b38342'},0,51,18.8,1.3);
    for(const s of [-1,1]) b.box(s*21.5,44,12,2.7,2.6,2.1,gold);
  }
}

function necklace(b,width,low,edgeY,frontZ) {
  const count=4;
  for(let i=-count;i<=count;i++) {
    const t=i/count, x=t*width, y=low+(edgeY-low)*t*t, z=frontZ-3*t*t;
    const ang=Math.atan2(2*t*(edgeY-low),width), ca=Math.cos(ang), sa=Math.sin(ang);
    const loop=(u,h,d)=>[x+u*ca-h*sa,y+u*sa+h*ca,z+d];
    const w=width/7.1*Math.sqrt(1+(2*t*(edgeY-low)/width)**2), h=i%2?1.25:2.25;
    const p=[loop(-w,0,0),loop(-.73*w,h,.4),loop(.64*w,h,.8),loop(w,0,.8),
      loop(.70*w,-h,.45),loop(-.64*w,-h,.1),loop(-w,0,0)];
    for(let k=1;k<p.length;k++) b.rod(p[k-1],p[k],2.05,2.25,k<4?lightGold:'#df981c');
  }
}
function torso(b,id,c,hardware,riding) {
  if(id==='moretti')return morettiTorso(b,'ceremonial',c.skin[0]);
  const w=c.shoulder, snow=id==='snowbird', open=id==='chains'||id==='mick'||id==='gasparilla';
  const sections=[[-2,w*.72,10.4,0],[4,w*.83,12.1],[15,w*.85,13.4],
    [30,w,14.4],[38,w*1.02,13.5,-.4],[43,w*.81,11.3,-.5],[46,10.1,8.8,0]];
  // The existing fish embroidery sits on the back panel between the side seams.
  // Worn indigo here, a darker gusset and the pocket-flap cloth at the shoulder.
  const backDenim=(band,side)=>{
    if(band>=4) return '#66849b';
    if(band>=1 && side===4) return '#6997b4';
    if(band>=1 && (side===3 || side===5)) return '#537d9a';
    return c.cloth;
  };
  b.loft(sections,c.cloth,.21,riding && id==='mick'?backDenim:undefined);
  b.loft([[41,8.7,8.2,0],[48,8.2,7.6,0],[55,9.2,8,1]],c.skin[0]);
  // Place marks at the actual depth of each garment section.
  const depth=y=>{
    let i=1;
    while(i<sections.length-1 && sections[i][0]<y)i++;
    const a=sections[i-1], d=sections[i], t=THREE.MathUtils.clamp((y-a[0])/(d[0]-a[0]),0,1);
    return (a[2]+(a[3]||0))*(1-t)+(d[2]+(d[3]||0))*t;
  };
  if(open) {
    const inset=id==='mick'?'#292c34':id==='gasparilla'?'#eee1c9':c.skin[0];
    const widths=id==='chains'?[.8,6.8,10,10,8]:id==='mick'?[6,6.8,8.5,9.2,8.2]:[8.6,9.3,9.8,10.2,8.5];
    const ys=[2,14,30,38,43.5];
    for(let i=1;i<ys.length;i++){
      const lo=ys[i-1], hi=ys[i], edge=(j,s)=>v(s*widths[j],ys[j],depth(ys[j])+.8);
      b.face([edge(i-1,-1),edge(i-1,1),edge(i,1),edge(i,-1)],inset);
      for(const s of [-1,1]) b.rod(edge(i-1,s).toArray(),edge(i,s).toArray(),1.8,1.7,
        id==='mick'?'#233e56':id==='chains'?'#be442b':'#141f32');
      if(id==='gasparilla') {
        for(let y=lo+1.3;y<hi-1;y+=6) b.box(0,y,depth(y)+1.1,widths[i-1]*1.98,2.9,.75,'#b64040');
      }
    }
  }
  if(id==='mick') {
    for(const s of [-1,1]) {
      b.line([[s*9,41,11],[s*11,32,14.5],[s*14,37,13]],2.8,2.4,'#7491a5');
      b.box(s*14.4,24.2,14.1,8,7.8,1.65,'#2c516a',0,s*.09);
      b.box(s*14.4,27.8,15,8.5,2.2,1.6,'#66849b');
      hardware.box(s*14.4,26.9,16,1.45,1.5,1.1,'#d8af73');
      for(let y=4;y<23;y+=6) hardware.box(s*9.5,y,depth(y)+.8,1.2,1.4,1,'#c6a56f');
    }
    b.box(-14,33,13.7,8.6,4.7,1.7,'#203544');
    motif(b,['..www..w','wwwww.ww','.www.www','..w.....'],{w:'#e4e8d7'},-14,33,14.8,.88);
    b.box(14,33.2,13.7,8.1,3.5,1.6,'#242e38');
    motif(b,['y.y.yy','yy..yy'],{y:'#f9cd73'},14,33.1,14.9,.93);
    for(const s of [-1,1]){
      b.line([[s*17.8,39.7,10.2],[s*20.5,35.3,10.2],[s*20.2,30,11.1]],
        1.45,1.25,'#b0bebd');
      b.line([[s*10,3.3,12.5],[s*12.2,12.2,13.7],[s*12,18,14.2]],.95,1.3,'#7493a5');
    }
    b.line([[-17,36,-13],[-8,32,-15],[0,30,-15.2],[8,32,-15],[17,36,-13]],1.3,1.3,'#83a0ae');
    motif(b,['...dd.......','..ddggg...g.','.ggggcgg.gg.','dgggggggggg.','.ggccggg.gg.','..gggg....g.','....d.......'],
      {d:'#283f53',g:riding?'#c3d8da':'#97b6bc',c:riding?'#efe4bf':'#d3d2a7'},0,23,-14.6,1.4,true);
    for(const s of [-1,1]) b.line([[s*12,5,-12],[s*13,18,-14],[s*15,29,-14]],.9,1,'#718a99');
  } else if(id==='chains') {
    for(const side of [-1,1]) {
      const placements=side===1 ? [[-14,12,1.35],[16,27,1.39],[-16,34,1.16],[11,7,1.17],[-12,24,.62],[18,16,.68]] :
        [[-11,32,1.3],[9,38,.95],[13,21,1.15],[-12,13,.93],[3,8,.83],[0,24,.75]];
      for(const [x,y,p] of placements) motif(b,petals,flowerInk,x,y,side*(depth(y)+.6+(side<0?1:0)),p,side<0,.9);
    }
    b.loft([[-4,22.1,12.9,.5],[-1,22.9,13.45],[5.5,22.4,12.8]],c.cloth,.24);
    for(const s of [-1,1]) {
      b.line([[s*1.9,12,14.9],[s*2.6,6,14.4],[s*4.0,-2,14.2]],1.25,1.55,'#ed8651');
      b.box(s*10.5,0,14.1,3.6,1.7,1.2,'#fccf7f',0,0,s*.34);
      const sidePrint=new Batch();
      motif(sidePrint,petals,flowerInk,0,0,0,1.02);
      addDetail(b,sidePrint,[s*22.6,21,1],0,s*Math.PI/2,0);
      const collar=[[s*7,44,10.1],[s*13.9,42,12.5],[s*16,36.3,15.1],[s*11.3,31.6,15.8],[s*8.7,37.3,15.7]].map(point);
      b.face(s>0?collar.reverse():collar,'#ff964f');
      b.line([[s*14,41,13.1],[s*16,36.3,15.7],[s*11.3,31.6,16.4]],1.15,1.2,'#ffd28b');
      b.box(s*15,9,13,2.5,3.1,1,'#ffcd60',0,0,s*.47);
    }
    necklace(hardware,14.4,26,43,17.6); necklace(hardware,17,17.0,42,19.1);
    hardware.loft([[7.8,2.1,1.3,20.9],[9,4.2,1.8,21],[13.5,5.0,1.8,21],[16.1,2.5,1.5,21]],gold,.42);
    hardware.box(0,11.8,23,4,3.9,1.4,'#2b9a9f',0,0,.77);
  } else if(snow) {
    for(const base of [12,29]) {
      const i=base===12?1:2, stripe=i===1?'#eac1de':'#f6d5de';
      b.loft([[base,w*(base===12?.87:1.005),depth(base)+.55],[base+4.2,w*(base===12?.89:1.02),depth(base+4.2)+.55]],stripe,.22);
    }
    for(const s of [-1,1]) {
      b.line([[s*5,43,10],[s*10.5,39,14],[s*7,35,15],[s*2,40,14]],3.6,2.6,'#dbc0df');
      b.line([[s*10,9,13.5],[s*15,15,14]],1.4,1.6,'#807294');
    }
    b.line([[0,0,12.2],[0,15,14.7],[0,30,15.5],[0,40,13.4]],2.1,1.3,'#68c4cf');
    hardware.box(.7,34,15.7,1.7,4,1.3,'#e6eddf');
    b.loft([[27,7,3.4,-13],[32,11,5.5,-14],[39,14,7,-12],[44,11,5.5,-10]],'#a57fbd');
    b.line([[-10,40,-15],[0,34,-20],[10,40,-15]],1.7,1.7,'#dfb6da');
  } else if(id==='gasparilla') {
    for(const s of [-1,1]) {
      for(const y of [11,20,29,38]) {
        b.box(s*14,y,depth(y)+.7,6.4,1.9,1.4,gold);
        hardware.box(s*16.8,y,depth(y)+1.4,1.4,2.2,1.2,lightGold);
      }
      b.box(s*11,40,12.8,5,11,2.3,'#394658',-.33,0,-s*.33);
    }
    b.loft([[-1,19.7,12.2],[5.2,20,13.2]],'#a43639');
    hardware.box(1,2.8,13.6,7.6,5.3,1.7,gold); b.box(1,2.8,14.8,4.5,2.6,1,'#604537');
    for(const s of [-1,1]) b.box(s*11,-5,-9.5,14,17,5.6,c.cloth,-.16,0,-s*.12);
    b.line([[-17,38,-13],[0,34,-15.2],[17,38,-13]],1.4,1.5,'#a98754');
  }
}

function addDetail(batch,detail,origin,rx=0,ry=0,rz=0) {
  const start=batch.positions.length/3, r=new THREE.Euler(rx,ry,rz);
  const offset=point(origin).multiplyScalar(.01);
  for(let i=0;i<detail.positions.length;i+=3) {
    const p=new THREE.Vector3().fromArray(detail.positions,i).applyEuler(r).add(offset);
    batch.positions.push(p.x,p.y,p.z);
  }
  for(const n of detail.colors) batch.colors.push(n);
  for(const n of detail.indices) batch.indices.push(start+n);
}

function hand(batch,c,s,wrist,gripping,raised,hook=false) {
  const b=new Batch(), [skin,lit,shadow]=c.skin;
  b.loft([[-7.4,4.55,2.35,0],[-4,5.25,3.3,0],[-.5,4.2,3.15,0],[2.2,3.6,2.8,-.2]],skin,.32);
  for(let i=0;i<4;i++) {
    const x=s*(i-1.5)*2.36, len=[5.2,6.2,5.55,4.35][i];
    const start=[x,-6.2,.55], bend=[x+s*(i-1.5)*.23,-6.2-len*.55,gripping?1.5:.2];
    const tip=[bend[0]+(raised?s*(i-1.5)*.33:0),bend[1]-len*(gripping?.18:.45),gripping?-1.8:-.85];
    b.limb(start,bend,[[0,1.1,1.45],[.82,1.03,1.31],[1,.91,1.13]],skin);
    b.limb(bend,tip,[[0,1.01,1.25],[.75,.99,1.18],[1,.78,.88]],skin);
    b.box(x,-6.8,1.9,1.35,1.4,.7,lit);
  }
  b.line([[-s*3.7,-1.5,.2],[-s*6.15,-3.7,1.2],[-s*6.3,-6.6,2.3],[-s*5.4,-8,2.6]],2.7,2.85,skin);
  b.box(-s*3,-4.6,3.1,1.3,2.4,.55,shadow,0,0,-s*.48);
  addDetail(batch,b,wrist,gripping?-1.0:raised?2.7:-.24,s*(raised?.18:.11),raised?-s*.18:hook?-1.0:s*.08);
}

// Broad knuckle and thumb planes, with daylight between the free fingertips.
function openHand(batch,c,s,raised,lapel) {
  const hand=new Batch(), [skin,lit]=c.skin;
  hand.loft([[-7.3,4.75,2.6,.4],[-5.4,5.7,3.35,.25,-s*.3],
    [-2,5.1,3.45,0,-s*.45],[1.75,3.3,2.65,-.3]],skin,.39);
  for(const [i,length] of [5.5,7.3,6.3,4.8].entries()){
    const x=s*(i-1.5)*2.61, fan=s*(i-1.5);
    const root=[x,-5.8,.55],knuckle=[x+.42*fan,-7.4-length*.36,1.35-i*.25];
    const end=[x+.81*fan,knuckle[1]-length*.61,knuckle[2]-1.45+i*.25];
    hand.limb(root,knuckle,[[0,1.46,1.8],[.7,1.35,1.6],[1,1.17,1.4]],skin);
    hand.limb(knuckle,end,[[0,1.23,1.4],[.75,1.18,1.28],[1,.94,1.0]],skin);
  }
  hand.limb([-s*3,-1,0],[-s*6.7,-3.5,1.8],[[0,2.1,2.3],[.68,2.4,2.45],[1,1.7,1.9]],skin);
  hand.limb([-s*6.7,-3.5,1.8],[-s*7.25,-7.2,3.4],[[0,1.78,1.93],[.71,1.63,1.85],[1,1.2,1.32]],skin);
  hand.rod([-s*3.9,-3.6,2.8],[-s*5.6,-4.4,2.9],1.55,1.05,lit);
  addDetail(batch,hand,[0,0,0],raised?2.7:-.24,s*(raised?.18:.11),raised?-s*.18:lapel?-1:s*.08);
}

function chronograph(fore,metal,elbow,wrist,riding) {
  const start=point(elbow), end=point(wrist), along=end.clone().sub(start).normalize();
  const normal=riding?v(0,.56,1):v(-.69,.78,.87);
  normal.addScaledVector(along,-normal.dot(along)).normalize();
  const across=along.clone().cross(normal);
  const orientation=new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across,along,normal));
  fore.limb(elbow,wrist,[[.67,5.5,5.7],[.90,5.15,5.45]],'#253b45');
  const detail=new Batch();
  const ring=(radius,z)=>Array.from({length:12},(_,i)=>{
    const a=Math.PI*i/6;return v(radius*Math.cos(a),radius*Math.sin(a),z);
  });
  detail.solid([ring(4.5,-1.5),ring(5.35,-.45),ring(5.35,1.0),ring(4.75,1.65)],'#c2cdc7');
  detail.solid([ring(4.4,1.65),ring(4.4,1.84)],'#193640');
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2;
    detail.rod([3.0*Math.cos(a),3.0*Math.sin(a),2],[3.95*Math.cos(a),3.95*Math.sin(a),2],.78,.68,'#efd79c');
  }
  detail.line([[-2.3,1.05,2.37],[0,0,2.37],[1.3,2.7,2.37]],.9,.78,'#fff3ce');
  detail.box(5.3,0,.15,1.6,2.3,1.9,'#ec9752');
  const center=start.lerp(end,.79).addScaledVector(normal,5.2);
  addDetail(metal,detail,center.toArray(),orientation.x,orientation.y,orientation.z);
}

function carryGrip(b,c,side,radius) {
  // Place the handle beyond the wrist. Finger spacing opens around the foam
  // noodle, while the thumb and first finger meet around a narrow steel shaft.
  const z=7.2+radius, y=-2.5, back=z-radius*.68;
  b.limb([0,0,0],[side*(radius+1.2),y,back],[[0,3.7,3.1],[.55,4.8,3.3],[1,4.65,2.6]],c.skin[0]);
  for(let i=0;i<4;i++){
    const h=y-3.7+i*2.45;
    b.line([[side*(radius+.65),h,back-.7],[side*(radius+1.05),h,z+.8],
      [side*radius*.64,h-.25,z+radius*.84],[side*radius*.1,h-.6,z+radius+.75]],2.35,2.7,c.skin[0]);
  }
  b.line([[0,y+2.3,back-1],[-side*(radius*.8),y+3.1,z-radius*.60],
    [-side*(radius+.7),y+2,z+radius*.24],[-side*radius*.60,y+.7,z+radius*.82]],3.1,3.1,c.skin[0]);
  return [0,y,z];
}

function supportingHand(b,c) {
  // Palm up, with the thumb apart from the fingers under her forearm.
  b.limb([0,0,0],[4.3,.2,-4],[[0,3.3,2.75],[.3,4,3.15],[.8,4.8,3.1],[1,4.6,2.65]],c.skin[0]);
  for(let i=0;i<4;i++){
    const x=1.7+i*1.8,z=-6+i*.8;
    b.line([[x,1,z],[x+3.7,2.2,z-2.4],[x+4.6,4.2,z-2.9]],2.2,2.4,c.skin[0]);
  }
  b.line([[2.5,.7,0],[5.6,1.5,1.9],[7.8,4.5,2.3]],3.1,3,c.skin[0]);
}

function streamGesture(b,c) {
  // Palm faces the camera. Index and middle spread, the two curled fingers
  // tuck under the thumb. The complete hand still rotates on its wrist.
  b.loft([[-1,3.5,2.5],[2,4.6,3.1],[6.5,5.2,2.8],[8.2,4.9,2.45]],c.skin[0],.34);
  b.line([[-2.6,7,.3],[-4.1,13,1.1],[-6,17.5,2]],2.55,2.65,c.skin[0]);
  b.line([[.15,7,.2],[1.1,14,.8],[2.6,19.2,1.8]],2.7,2.7,c.skin[0]);
  for(const [x,y] of [[2.7,9.1],[4.7,8.6]]) {
    b.line([[x,7,0],[x+.5,y,1.8],[x,y-.7,3.7],[x-.25,y-3.4,4.3]],2.5,2.55,c.skin[0]);
  }
  b.line([[-4.2,2,1.4],[-5.9,4.6,3],[-2.7,6.2,4.5],[1,6,4.7]],3.1,3,c.skin[0]);
  for(const [x,y] of [[-6,17],[2.5,18.7]]) b.box(x,y,2.9,1.6,1.6,.8,c.skin[1],0,0,.17);
}

function citation(b,wrist) {
  const board=new Batch();
  board.box(0,0,0,16,22.5,1.55,'#583f32');
  board.box(0,-.3,1,14.6,20.7,.65,'#f7ead3');
  board.box(0,9.6,1.65,6.9,2.6,.95,'#62676a'); board.box(0,10.6,2.1,3.8,1.7,.75,'#c3c4ba');
  motif(board,['.cc..t..ttt....a..ttt..t...o..n.n','c....t...t....a.a..t...t..o.o.nnn','c....t...t....aaa..t...t..o.o.nnn','.cc..t...t....a.a..t...t...o..n.n'],
    {c:ink,t:ink,a:ink,o:ink,n:ink},0,5.7,1.6,.34);
  motif(board,['ddd.ddd.ddd','d.d.d.d...d','d.d.d.d..d.','d.d.d.d.d..','ddd.ddd.d..'],{d:'#99473a'},0,.9,1.64,.81);
  for(let i=0;i<3;i++) board.box(-.7,-3.7-i*1.7,1.6,10.5-(i%2)*2,.43,.5,'#9c9988');
  board.box(3,-8,1.7,4.4,.8,.6,'#41577b',0,0,.16);
  addDetail(b,board,[wrist[0]-6,wrist[1]+.3,wrist[2]-1.0],-.17,-.16,.10);
}

function arm(id,c,s,riding) {
  const b=new Batch(), snow=id==='snowbird', cop=id==='moretti', pirate=id==='gasparilla';
  const waving=pirate&&s===1&&!riding, writing=cop&&s===-1;
  const preening=id==='chains'&&s===1&&!riding, lapel=id==='mick'&&s===1&&!riding;
  let elbow=[s*10,-18,2], wrist=[s*11,-33,12];
  if(newCast[id]) {
    [elbow,wrist]=id==='king-carlos' && riding
      ? [[s*14,-26,8.5],[s*(32-c.shoulder),-5,35]] : armPose(id,s,riding,c.shoulder);
  } else if(riding) {
    elbow=[s*(43-c.shoulder),-18,4.5]; wrist=[s*(32-c.shoulder),-4,35];
  } else if(preening) {
    elbow=[s*15,10,6]; wrist=[s*3.4,29.7,20.8];
  } else if(lapel) {
    elbow=[s*15,-16,3]; wrist=[-s*1.4,-5,15.8];
  } else if(waving) {
    elbow=[s*17,-9,4]; wrist=[s*26,8,11];
  } else if(writing) {
    elbow=[s*8,-18,3]; wrist=[s*10,-14,24];
  } else if(snow) {
    elbow=[s*8,-18,3]; wrist=[s*9,-27,s<0?18:14];
  } else if(id==='chains') {
    elbow=[s*16,-16,2]; wrist=[s*2,-27,13.5];
  } else if(cop) {
    elbow=[s*7,-20,1]; wrist=[s*6,-35,6];
  }
  const upper=[0,0,0], bare=id==='mick'||id==='chains';
  const skinProfile=riding && id==='mick'?limbBevels:undefined;
  const fore=new Batch(),metal=new Batch();
  if(newCast[id]) {
    if(id==='king-carlos')royalArm(b,fore,elbow,wrist,c);
    else sleeves(b,fore,id,c,s,elbow,wrist);
    if(id==='euro-hans'&&s===1) chronograph(fore,metal,elbow,wrist,riding);
  } else {
    b.limb(upper,elbow,[[0,6.3,7.2],[.18,8.6,8.4],[.55,8.2,8.6],[.83,6.6,7.0],[1.04,5.9,6.1]],bare?c.skin[0]:c.cloth,undefined,skinProfile);
    fore.limb(elbow,wrist,[[-.09,5.65,5.8],[.1,6.45,6.1],[.34,6.35,6.25],[.75,4.6,4.8],[1.05,4,4.15]],bare?c.skin[0]:c.cloth,undefined,skinProfile);
    if(id==='mick') {
      const cap=[[-.05,6.9,7.5],[.06,7.7,8.2]];
      if(riding) cap.push([.15,8.9,8.9]);
      cap.push([.19,8.9,8.8]);
      b.limb(upper,elbow,cap,c.cloth,riding?band=>band===2?'#7491a5':'#66849b':undefined);
      fore.limb(elbow,wrist,[[.70,5.1,5.5],[.91,4.85,4.85]],ink);
      b.box(elbow[0],elbow[1]+1,elbow[2]+4.9,3.6,2.1,1.5,c.skin[2],0,0,s*.23);
    } else if(id==='chains') {
      b.limb(upper,elbow,[[-.06,6.5,7.5],[.16,9.45,9.4],[.58,8.7,9.0],[.66,8.9,9.25]],c.cloth);
      const axis=point(elbow).normalize(), front=v(1,0,0).cross(axis).normalize();
      if(front.z<0) front.negate();
      const up=axis.negate(), right=up.clone().cross(front);
      const pose=new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right,up,front));
      const sleevePrint=new Batch();
      motif(sleevePrint,petals,flowerInk,0,0,0,.95);
      const at=point(elbow).multiplyScalar(.34).addScaledVector(front,9.38);
      addDetail(b,sleevePrint,at.toArray(),pose.x,pose.y,pose.z);
      for(const t of [.61,.85]) metal.limb(elbow,wrist,[[t,5.55,5.6],[t+.10,5.4,5.6]],gold,
        (_,i)=>i%3===0?lightGold:gold);
    } else {
      fore.limb(elbow,wrist,[[.77,5.7,5.8],[.97,5.05,5.25]],snow?'#9d79b1':pirate?'#131e30':cop?'#344334':'#203451');
      if(pirate) for(const t of [.59,.9]) fore.limb(elbow,wrist,[[t,5.85,5.9],[t+.085,5.65,5.7]],gold);
      if(snow) {
        b.line([[s*3,1.3,5.3],[s*8,-9,7.5],[elbow[0]+s*4,elbow[1],elbow[2]+4.8]],2.9,2.15,'#f5d5e0');
        fore.line([[elbow[0]+s*4,elbow[1],elbow[2]+4.8],
          [wrist[0]+s*2,wrist[1]+1,wrist[2]+3.2]],2.9,2.15,'#f5d5e0');
      }
      if(cop) {
        b.box(s*7.7,-5,2.6,2.4,6.1,5.2,'#bb9955',0,0,s*.25);
        b.box(s*8.95,-5,2.7,1.15,4.4,3.9,ink,0,0,s*.25);
      }
    }
  }
  const palm=new Batch();
  const onBar=riding && !(id==='ipadkid' && s===1);
  let palmCenter;
  if(onBar && !(s<0 && id.startsWith('euro-'))) {
    // The grip runs across X, 5 cm below and 4 cm ahead of the wrist.
    palmCenter=[0,-5,4];
    palm.limb([0,0,0],[0,-2.2,5.7],[[0,3.65,2.9],[.45,5.15,3.25],[.86,5.35,2.85],[1,4.95,2.1]],c.skin[0]);
    for(let i=0;i<4;i++) {
      const x=s*(i-1.5)*2.32;
      const knuckle=[x,-2.2,5.7], bend=[x,-4.9,7], tip=[x,-7.4,4.9];
      palm.rod(knuckle,bend,2.2,2.5,c.skin[1]);
      palm.rod(bend,tip,2.1,2.2,c.skin[0]);
    }
    palm.line([[-s*3.3,-1.8,.6],[-s*5.7,-4.6,1],[-s*5.2,-7.0,3.3]],3,2.8,c.skin[0]);
  } else if(id==='king-carlos'&&s>0){
    // Relaxed fingers rest on the broad carved support of the audience seat.
    palm.loft([[-3.55,3.8,4.7,3.0],[-2.25,4.5,5.2,3.15],[.4,3.65,4.7,2.6]],c.skin[0]);
    for(let i=0;i<4;i++){
      const x=(i-1.5)*2.03;
      palm.rod([x,-2.2,6.2],[x+.12,-2.8,11.25-Math.abs(i-1.15)*1.25],1.85,1.85,c.skin[0]);
    }
    palm.rod([-3,-1.6,3],[-5.35,-2.55,6],2.25,2.15,c.skin[0]);
    palmCenter=[0,-2.4,3.25];
  } else if(icons[id]&&id!=='king-carlos'&&(s<0||id==='mr-o')){
    palmCenter=carryGrip(palm,c,s,id==='mr-o'?1.55:2.6);
  } else if(id==='cafecito'||(s<0&&(id.startsWith('euro-')||id==='springbreaker'))||(id==='passenger'&&s>0)){
    const radius=id==='passenger'?5.65:id==='cafecito'?(s<0?3.1:4.7):2.35;
    palmCenter=carryGrip(palm,c,s,radius);
  } else if(id==='couple'&&s===1){
    supportingHand(palm,c);palmCenter=[5,2,-4];
  } else if(id==='influencer' && s===-1) {
    // Curl the fingers around the vertical boom with the thumb on its shutter.
    palm.loft([[-6,3.9,2.8],[0,4.7,3.2],[4,3.9,2.8]],c.skin[0]);
    for(let i=0;i<4;i++) {
      const y=-4.4+i*2.1;
      palm.line([[-3.6,y,1.6],[-3.4,y,4.7],[-1.3,y,6.3],[1.1,y+.1,5.5]],2.05,2.1,c.skin[0]);
    }
    palm.line([[3.2,0,1.3],[4.2,2.5,3.5],[2.6,5,5]],2.8,2.7,c.skin[0]);
    palmCenter=[0,0,4.1];
  } else if(id==='influencer' && s===1) {
    streamGesture(palm,c);
    palmCenter=[0,4.8,0];
  } else {
    const raised=(id==='king-carlos'&&s<0)||waving||preening||id==='ipadkid'&&s===1||id==='passenger'&&s===1||id==='springbreaker'&&s===1;
    if(cop) hand(palm,c,s,[0,0,0],false,raised,lapel);
    else openHand(palm,c,s,raised,lapel);
    const wristAngle=new THREE.Euler(raised?2.7:-.24,s*(raised?.18:.11),raised?-s*.18:lapel?-1:s*.08);
    palmCenter=v(0,-5,0).applyEuler(wristAngle).toArray();
    if(writing) citation(palm,[0,0,0]);
    if(preening) palm.box(1.5,7,-2.6,3.6,2.45,3.6,gold);
  }
  const skinFinish=riding && id==='mick'?bareSkinFinish:undefined;
  const side=s<0?'Right':'Left', upperMesh=b.mesh(side+' arm',skinFinish);
  const forearmMetal=metal.indices.length?metal.mesh(id==='euro-hans'?'Chronograph':'Bracelets',fittingsFinish):null;
  const longSleeve=['influencer','realtor','charter','euro-hans','euro-greta','gasparilla','snowbird'].includes(id);
  const lowerMesh=fore.mesh(side+' forearm',longSleeve?bodyFinishes[id]:skinFinish), palmMesh=palm.mesh(side+' palm and fingers',skinFinish);
  lowerMesh.geometry.translate(-elbow[0]*.01,-elbow[1]*.01,-elbow[2]*.01);
  if(forearmMetal) forearmMetal.geometry.translate(...elbow.map(n=>-n*.01));
  palmMesh.geometry.translate(...palmCenter.map(n=>-n*.01));
  return { upperMesh,lowerMesh,forearmMetal,elbow,wrist,palmCenter,palmMesh,onBar };
}

// Convert the original royal sculpture to the common adult bind frame. The ski
// and the public rider root stay at unit scale for hull fitting and effects.
const royalSculptScale=.82, royalChestWidth=.8125;

function leg(id,c,s,riding,hipY) {
  const b=new Batch(), shin=new Batch(), foot=new Batch();
  const shorts=['coach-beard','mick','chains','couple','passenger','influencer','ipadkid','pickleball','charter','springbreaker'];
  const bare=shorts.includes(id)||id==='king-carlos'||id.startsWith('euro-'), snow=id==='snowbird', boot=id==='gasparilla';
  const mountUnit=riding && id==='king-carlos'?1/royalSculptScale:1;
  const hx=riding?s*13*mountUnit:s*11, hz=riding?-9*mountUnit:0;
  const striding=!riding&&id==='mick', wide=!riding&&(id==='chains'||id==='couple');
  const stances={'king-carlos':[16,2,-1],'mr-o':[24,4,-6],lokolou:[20,10,-6],haji:[16,-2,7],'coach-beard':[22,12,-11],cafecito:[18,3,8],couple:[22,16,-12],passenger:[18,-14,17],influencer:[23,19,-11],ipadkid:[13,6,3],
    pickleball:[23,13,0],realtor:[17,2,9],charter:[20,8,-4],'euro-hans':[26,10,-7],
    'euro-greta':[17,6,-11],springbreaker:[19,-18,18]};
  const knee=riding?[s*34,38,21]:[s*(wide?19:15),s>0&&striding?29:33,striding?(s>0?15:-1):s<0?5:8];
  const ankle=riding?[s*32,8,-6]:[s*(wide?23:striding&&s>0?21:16),8,striding?(s>0?13:-8):s<0?-3:1];
  if(!riding && stances[id]) {
    const [width,left,right]=stances[id];
    ankle[0]=s*width; ankle[2]=s>0?left:right;
    knee[0]=s*(width-1); knee[2]=ankle[2]+(id==='passenger'||id==='pickleball'?12:6);
    if(id==='couple'){
      ankle[0]=s>0?29:-18; ankle[2]=s>0?-14:13;
      knee[0]=s>0?19:-21; knee[2]=ankle[2]+(s>0?9:3);
    }
    if(id==='euro-greta'&&s<0){ankle[0]=-12;knee[0]=-9;}
    if(id==='springbreaker'){ankle[0]=s>0?12:-25;knee[0]=s>0?7:-21;knee[2]+=s>0?9:-3;}

  }
  const atCourt=id==='king-carlos'&&!riding;
  if(atCourt){
    knee.splice(0,3,s*23,82,s>0?36:38);
    ankle.splice(0,3,s*23,50,s>0?33:36);
  }else if(id==='king-carlos'){
    knee.splice(0,3,s*34*mountUnit,38*mountUnit,21*mountUnit);
    ankle.splice(0,3,s*32*mountUnit,8*mountUnit,-6*mountUnit);
  }
  const local=([x,y,z])=>[x-hx,y-hipY,z-hz];
  const top=[0,0,0], k=local(knee), a=local(ankle);
  const skinProfile=riding && id==='mick'?limbBevels:undefined;
  if(id==='king-carlos'){
    b.limb(top,k,[[-.11,9,9.4],[.17,11.65,11.4],[.53,10.4,10.7],[.83,8.5,8.6],[1,7.2,7.4]],c.skin[0]);
    shin.limb(k,a,[[-.09,6.55,6.8],[.08,7.65,7.8],[.29,8.5,8.75],[.48,7.95,8.0],
      [.72,6.15,6.25],[.91,4.65,5.05],[1,5.0,5.35]],c.skin[0]);
  }else{
    b.limb(top,k,[[-.13,8.4,9],[.11,10.6,10.7],[.43,10,10.4],[.80,8.1,8.1],[1,6.8,7.2]],bare?c.skin[0]:c.pants,undefined,skinProfile);
    shin.limb(k,a,[[-.12,5.9,5.9],[.06,7.2,7.5],[.39,7.15,7.6],[.78,5,5.1],[1,4.9,5.2]],bare?c.skin[0]:c.pants,undefined,skinProfile);
  }
  if(riding && id==='mick') {
    b.limb(top,k,[[-.1,8.8,9.2],[.2,11.2,11.3],[.61,9.7,10.2],[.65,10.1,10.6],[.72,9.5,10.0]],
      c.pants,(band,side)=>band>=2?'#788795':side===6?'#57636b':c.pants);
  } else if(bare) {
    b.limb(top,k,[[-.1,8.8,9.2],[.2,11.2,11.3],[.62,9.7,10.2],[.72,9.3,9.8]],c.pants,
      (j,i)=>j===2&&id==='chains'?'#72c8be':i===6&&id==='mick'?'#57636b':undefined);
  } else if(snow) {
    b.rod([s*8,0,1],[k[0]+s*5.9,k[1],k[2]+1],2.2,2,'#e2c6e2');
    shin.rod([k[0]+s*5.9,k[1],k[2]+1],[a[0]+s*3.9,a[1],a[2]+1],2.1,1.8,'#e2c6e2');
  }
  if(id.startsWith('euro-'))folkLeg(b,shin,k,a,id==='euro-hans');
  if(id==='king-carlos')royalLeg(shin,k,a);
  if(boot) {
    shin.limb(k,a,[[.32,7.8,8.3],[.47,7.6,7.9],[.82,5.5,6],[1.15,5.3,5.6]],'#493830');
    shin.limb(k,a,[[.29,8.4,8.5],[.42,8.15,8.4]],'#67503c');
  }
  const [x,,z]=a, ground=(atCourt?42:0)-hipY;
  const shoeColors={cafecito:'#a1724f',couple:'#285e60',passenger:'#bc7157',influencer:'#e2e4d4',
    ipadkid:'#7171a0',pickleball:'#f8f0d6',realtor:'#935d48',charter:'#53665e',
    'euro-hans':'#563a2e','euro-greta':'#352e2e',springbreaker:'#5b6a76'};
  const sole=id==='king-carlos'?'#554835':snow?'#cbbece':'#2b2a2b', shoe=id==='king-carlos'?'#765b40':snow?'#e5d9de':boot?'#534033':id==='mick'?'#695444':id==='chains'?'#385a5c':shoeColors[id]||'#34353c';
  foot.loft([[ground,6.3,10.8,z+3.8,x],[ground+2.6,6.75,11.3,z+3.8,x]],sole,.29);
  const sandal=id==='king-carlos'||id==='cafecito'||id==='passenger'||id==='springbreaker';
  if(!sandal) foot.loft([[ground+2.55,6.7,11.15,z+3.8,x],[ground+5.2,6.6,10.8,z+4,x],[ground+8,5.8,8.3,z+2,x],[ground+10.3,5.1,5.9,z+.2,x]],shoe);
  if(snow||id==='mick'||id==='chains') {
    for(let i=0;i<2;i++) foot.box(x,ground+7.6+i*1.1,z+9.1-i*2.4,6,.9,1.2,snow?cream:'#c0ae92',.28,0,s*.12);
  }
  if(newCast[id]) {
    if(sandal) {
      foot.loft([[ground+3,5.8,9,z+5,x],[ground+6.9,5.2,8,z+4.8,x]],c.skin[0]);
      for(const side of [-1,1]) foot.line([[x+side*5.5,ground+4.8,z+2.3],
        [x+side*3.4,ground+7.4,z+7.5],[x,ground+7.25,z+10.2]],2.3,2.4,shoe);
      for(let n=0;n<4;n++) foot.box(x+s*(n-1.5)*2,ground+5.2,z+13.2-n*.35,1.85,2.45,2.8,c.skin[1]);
    } else {
      for(let j=0;j<3;j++) foot.box(x,ground+7+j*.7,z+10-j*2.1,6.8,.9,1.3,cream,.26,0,s*.12);
      if(id==='pickleball'||id==='ipadkid') shin.limb(k,a,[[.68,5.9,6],[.96,5.1,5.5]],cream);
    }
  }
  const lowerMesh=shin.mesh(s<0?'Right shin':'Left shin',riding && id==='mick'?bareSkinFinish:undefined);
  lowerMesh.geometry.translate(...k.map(n=>-.01*n));
  // The removable chancleta clips over the instep. Give its thicker sole
  // clearance to the same tread plane as the other riders' footwear.
  const instep=id==='cafecito'?5.525:4;
  const footCenter=[a[0],ground+instep,z+4], footMesh=foot.mesh(s<0?'Right shoe':'Left shoe');
  footMesh.geometry.translate(...footCenter.map(n=>-.01*n));
  return { mesh:b.mesh(s<0?'Right thigh':'Left thigh'), lowerMesh,footMesh,k,a,footCenter,x:hx,z:hz };
}

// Geometry is immutable across instances of a pose. Each rider still owns its
// pivots so the sheets, dock actors and race actors can animate independently.
const riderParts=new Map();
// Two cuts turn each corner of an exposed limb. Broad flats and the original
// width/depth extrema survive, with intermediate planes for the low sun.
const limbBevels=[[-.48,1],[.48,1],[.83,.83],[1,.48],[1,-.48],[.83,-.83],
  [.48,-1],[-.48,-1],[-.83,-.83],[-1,-.48],[-1,.48],[-.83,.83]];
const bareSkinFinish=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.5});
const canvasFinish=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.94});
const sprayJacketFinish=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.5,metalness:.025});
const webbingFinish=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.86});
const chagualaFinish=fitGoldReflection(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.36,metalness:.46}));
const fittingsFinish=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.24,metalness:.61});
const shieldFinish=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.21,metalness:.26});
const bodyFinishes={mick:canvasFinish,chains:canvasFinish,snowbird:sprayJacketFinish,gasparilla:canvasFinish,
  cafecito:canvasFinish,couple:webbingFinish,passenger:webbingFinish,charter:canvasFinish,realtor:canvasFinish,'euro-hans':canvasFinish,'euro-greta':canvasFinish,influencer:sprayJacketFinish,springbreaker:webbingFinish};
function partsFor(id,riding) {
  const key=id+(riding?'/mounted':'/standing');
  if(riderParts.has(key)) return riderParts.get(key);
  const c=cast[id], hipY=riding?(id==='passenger'?54:id==='king-carlos'?48/royalSculptScale:48):({'king-carlos':96,ipadkid:55,passenger:61,pickleball:62,'euro-hans':58,'euro-greta':69,springbreaker:61}[id]??64);
  const body=new Batch(), head=new Batch(), pelvis=new Batch(), hardware=new Batch(), frame=new Batch();
  let mantleForms;
  if(newCast[id]) {
    garment(body,id,c,hardware);
    if(id==='king-carlos'){
      royalPortrait(head,c,frame);
      if(riding) {
        mantleForms=[true,'sleeve'].map(fold=>{
          const bent=new Batch();royalMantle(bent,true,fold);
          return body.positions.concat(bent.positions);
        });
      }
      royalMantle(body,riding);
    }else portrait(head,id,c,frame);
    hipDetails(pelvis,id,c,hipY,riding?-9:0,riding);
  } else {
    torso(body,id,c,hardware,riding); face(head,id,c); hairVolume(head,id,c);
    if(id!=='gasparilla') spectacles(id==='moretti'?head:frame,id);
    headwear(head,id);
  }
  pelvis.loft([[hipY-8,13.8,10.2,riding?-12:0],[hipY-4,18,12,riding?-10:0],
    [hipY+3,18.2,12,riding?-9:0],[hipY+7,16,10.7,riding?-8:0]],c.pants);
  const legs=[-1,1].map(s=>leg(id,c,s,riding,hipY));
  const parts={hipY,body:body.mesh('Jacket and insignia',bodyFinishes[id]),head:head.mesh('Face, hair and headwear'),
    hardware:hardware.indices.length?hardware.mesh('Harness and garment fittings',fittingsFinish):null,
    frame:frame.indices.length?frame.mesh(id==='king-carlos'?'Forehead chaguala':'Eyewear and earpieces',id==='king-carlos'?chagualaFinish:id==='euro-greta'?shieldFinish:fittingsFinish):null,
    pelvis:pelvis.mesh('Hips'),arms:[-1,1].map(s=>arm(id,c,s,riding)),legs};
  if(mantleForms){
    const g=parts.body.geometry;
    const forms=mantleForms.map(positions=>{
      const folded=new THREE.BufferGeometry();
      folded.setIndex(g.index);
      folded.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
      folded.computeVertexNormals();
      return folded.attributes;
    });
    g.morphAttributes.position=forms.map(a=>a.position);
    g.morphAttributes.normal=forms.map(a=>a.normal);
    parts.body.updateMorphTargets();
    g.computeBoundingBox();g.computeBoundingSphere();
  }
  riderParts.set(key,parts); return parts;
}

// Shared by handlebar wrists and the planted ankles of the dancing passenger.
function reachSolver(proximal,middle,end,target,base=null) {
  // Target and pole are measured in model space, so an enclosing ski, camera,
  // or dock transform never enters the solve. Preserve a level wrist or sole.
  const upper=middle.position.clone(), lower=end.position.clone();
  const a=upper.length(), b=lower.length();
  upper.normalize(); lower.normalize();
  const reach=v(), direction=v(), bend=v(), rotation=new THREE.Quaternion();
  return (swivel=0)=>{
    reach.copy(target);
    if(base) reach.sub(base.position).applyQuaternion(rotation.copy(base.quaternion).invert());
    reach.sub(proximal.position);
    const d=Math.max(1e-6,reach.length());
    const along=THREE.MathUtils.clamp((a*a-b*b+d*d)/(2*d),-a,a);
    direction.copy(reach).multiplyScalar(1/d);
    bend.copy(upper).addScaledVector(direction,-upper.dot(direction)).normalize();
    if(swivel)bend.applyAxisAngle(direction,swivel);
    bend.multiplyScalar(Math.sqrt(Math.max(0,a*a-along*along))).addScaledVector(direction,along);
    proximal.quaternion.setFromUnitVectors(upper,direction.copy(bend).normalize());
    reach.sub(bend).applyQuaternion(rotation.copy(proximal.quaternion).invert()).normalize();
    middle.quaternion.setFromUnitVectors(lower,reach);
    if(base) end.quaternion.copy(base.quaternion); else end.quaternion.identity();
    end.quaternion.multiply(proximal.quaternion).multiply(middle.quaternion).invert();
  };
}

const ringLightMaterial=new THREE.MeshBasicMaterial({color:0xffe9cc});
const ringGeometry=new THREE.TorusGeometry(.073,.008,6,24);
function soloRider(id,mounted) {
  const c=cast[id], p=partsFor(id,mounted);
  const root=new THREE.Group(); root.name=id; root.userData.sheetPresets=sheetPresets;
  root.userData.paint={jersey:c.cloth,skin:[...c.skin],jerseyMesh:'Jacket and insignia',forearms:['Right forearm','Left forearm']};
  const royal=id==='king-carlos';
  const unit=royal?royalSculptScale:1;
  const bindJoint=(parent,name,x,y,z)=>joint(parent,name,x*unit,y*unit,z*unit);
  const pelvis=p.pelvis.clone();root.add(pelvis);
  if(id==='king-carlos'&&!mounted)root.add(royalAudienceSeat());
  const spine=bindJoint(root,'Waist',0,p.hipY,mounted?-9/unit:0);
  spine.add(p.body.clone());
  if(p.hardware) spine.add(p.hardware.clone());
  const kingSeated=id==='king-carlos'&&mounted;
  if(kingSeated)for(const part of spine.children)part.scale.y*=1.065;
  if(id==='king-carlos')spine.add(neckShell(mounted));
  if(royal){
    // Keep the chest, collar and shoulder joints registered at adult breadth.
    for(const part of spine.children)part.scale.x*=royalChestWidth;
  }
  const head=bindJoint(spine,'Neck',0,id==='king-carlos'?(kingSeated?62.5:58):(mounted?53:51)-(newCast[id]?2.5:0),0);
  head.add(p.head.clone());
  if(p.frame) head.add(p.frame.clone());
  if(newCast[id]){
    // Keep bald heads and short cuts at sheet scale alongside hats and updos.
    const stretch={cafecito:1.10,couple:1.23,passenger:1.01,influencer:1.14,ipadkid:1.10,
      pickleball:1.16,realtor:1.08,charter:1.16,'euro-hans':1.27,'euro-greta':1.22,springbreaker:1.13,'mr-o':1.15}[id]??1.07;
    head.scale.set(1+(stretch-1)*.52,stretch,1+(stretch-1)*.45);
  }
  if(id==='king-carlos')head.scale.set(.92,.96,.94);
  if(id==='influencer') {
    const mount=joint(spine,'Chest Mount',0,25.1,19.5);
    const halo=new THREE.Mesh(ringGeometry,ringLightMaterial);halo.name='Wearable ring light';
    halo.position.z=.012; mount.add(halo);
  }
  if(id==='ipadkid') root.scale.setScalar(.78);
  const arms=[], elbows=[], wrists=[], legs=[], grips=[], soles=[];
  let restLeft;
  [-1,1].forEach((s,i)=>{
    const shoulder=bindJoint(spine,'Shoulder '+s,s*c.shoulder*(royal?royalChestWidth:1),kingSeated?42:39.9,0);
    const arm=p.arms[i];
    shoulder.add(arm.upperMesh.clone()); arms.push(shoulder);
    const elbow=bindJoint(shoulder,'Elbow '+s,...arm.elbow);
    elbow.add(arm.lowerMesh.clone()); elbows.push(elbow);
    if(arm.forearmMetal) elbow.add(arm.forearmMetal.clone());
    const wrist=bindJoint(elbow,'Wrist '+s,...arm.wrist.map((n,k)=>n-arm.elbow[k]));
    wrists.push(wrist);
    const palm=bindJoint(wrist,'Hand '+s,...arm.palmCenter);
    palm.add(arm.palmMesh.clone());
    if(id==='king-carlos'&&mounted&&s<0){
      const hand=new Batch();openHand(hand,c,s,true,false);
      const open=hand.mesh('Open pulse hand');open.visible=false;wrist.add(open);
    }
    if(id==='king-carlos'&&!mounted&&s>0){
      grips[i]=reachSolver(shoulder,elbow,wrist,v(.475,1.15,.115).multiplyScalar(unit),spine);
    }
    if(arm.onBar) {
      const target=id==='passenger'?v(s*.30,.60,.16):v(s*.32,.72,.35);
      grips[i]=reachSolver(shoulder,elbow,wrist,target,spine);
    }
    if(kingSeated && s===1) {
      // Reuse the relaxed audience hand, with its own wrist-relative origin.
      const hand=partsFor(id,false).arms[i];
      const resting=bindJoint(wrist,'Thigh-supported palm',...hand.palmCenter);
      resting.add(hand.palmMesh.clone());resting.visible=false;
      const bar=v(.32,.72,.35),thigh=v(.336,.48383,.204),target=bar.clone();
      const solve=reachSolver(shoulder,elbow,wrist,target,spine);
      const slope=new THREE.Quaternion().setFromEuler(new THREE.Euler(.42,0,-.05));
      const angle=new THREE.Quaternion();
      restLeft=amount=>{
        palm.visible=amount<.50;resting.visible=!palm.visible;
        if(amount<=0)return;
        target.lerpVectors(bar,thigh,amount);solve(amount*62*Math.PI/180);
        wrist.quaternion.multiply(angle.identity().slerp(slope,amount));
      };
    }
    const l=p.legs[i], hip=bindJoint(root,'Hip '+s,l.x,p.hipY,l.z);
    hip.add(l.mesh.clone()); legs.push(hip);
    const knee=bindJoint(hip,'Knee '+s,...l.k); knee.add(l.lowerMesh.clone());
    const ankle=bindJoint(knee,'Ankle '+s,...l.a.map((n,k)=>n-l.k[k]));
    const foot=bindJoint(ankle,'Foot '+s,...l.footCenter.map((n,k)=>n-l.a[k]));
    foot.add(l.footMesh.clone());
    if(id==='passenger') soles[i]=reachSolver(hip,knee,ankle,hip.position.clone().add(point(l.a).multiplyScalar(.01)));
  });
  root.userData.animate=(t,lean=0,strike=0,tauntTime=0,bodyRecoil=0)=>{
    const phase=id==='king-carlos' ? .85+.035*Math.sin(t*.68) : t*(id==='moretti'?1.16:1.65)+c.phase;
    const breath=Math.sin(phase), drift=Math.sin(phase*.49);
    const accent=((1+Math.sin(phase*.84))*.5)**3;
    const bias=mounted?0:id==='snowbird'?.055:id==='mick'?.045:id==='chains'?-.065:0;
    const turn=THREE.MathUtils.clamp(lean,-1,1), bash=THREE.MathUtils.clamp(strike,-1,1);
    if(mounted) {
      spine.rotation.set(.29+breath*.009,drift*.017-turn*.07,turn*.15);
      head.rotation.set(-.19-breath*.012,.14+drift*.045-turn*.27,turn*.08);
    } else {
      spine.rotation.set(bias+breath*.017,drift*.026-turn*.08,-turn*.26+drift*.014);
      head.rotation.set(-bias-breath*.019,.085*Math.sin(phase*.65)-turn*.12,breath*.018+turn*.08);
    }
    if(id==='king-carlos'&&mounted){spine.rotation.x-=.15;head.rotation.x+=.12;}
    if(!mounted){
      if(id==='mick'){
        spine.rotation.z-=.077; spine.rotation.y-=.12;
        head.rotation.y+=.13+drift*.09; head.rotation.z+=.055;
      } else if(id==='chains'){
        spine.rotation.z+=.055; spine.rotation.y+=.09;
        head.rotation.y-=.13+accent*.12; head.rotation.x-=.045+accent*.055;
      }
    }
    if(newCast[id]) {
      if(id==='ipadkid') {head.rotation.x+=.19;head.rotation.y+=.12;spine.rotation.x+=.05;}
      if(id==='influencer') {head.rotation.y+=.13+accent*.11;head.rotation.z-=.07;}
      if(mounted){
        if(id==='cafecito') {spine.rotation.x-=.065;head.rotation.y-=.10*accent;}
        if(id==='couple') {spine.rotation.x-=.10;head.rotation.x+=.07;}
        if(id==='pickleball') {spine.rotation.x+=.095;head.rotation.y-=.12+turn*.08;}
        if(id==='realtor') {head.rotation.y+=.19*drift;head.rotation.z-=.055;}
        if(id==='charter') {head.rotation.y+=.22*drift;spine.rotation.x-=.035;}
        if(id==='euro-hans') head.rotation.y-=.12;
        if(id==='euro-greta') {head.rotation.z-=turn*.10;spine.rotation.x+=.04;}
        if(id==='springbreaker') {head.rotation.z+=.12;head.rotation.y+=drift*.23;}
      } else {
        if(id==='pickleball') {spine.rotation.x+=.1;spine.rotation.y+=.13;head.rotation.y-=.18;}
        if(id==='cafecito') {
          spine.rotation.y-=.24+.07*accent;spine.rotation.z+=.065;
          head.rotation.x+=.23;head.rotation.y-=.15;
        }
        if(id==='couple'){
          spine.rotation.y+=.34+.04*drift;spine.rotation.z-=.075;
          head.rotation.y+=.48+.09*accent;head.rotation.x+=.06;
        }
        if(id==='charter') head.rotation.y+=.18*drift;
        if(id==='realtor') {spine.rotation.y-=.12;head.rotation.y+=.15;head.rotation.z+=.04;}
        if(id==='euro-hans'){
          spine.rotation.x+=.065;spine.rotation.y+=.015;
          head.rotation.x+=.04+.025*accent;head.rotation.y+=.12+.06*drift;head.rotation.z-=.03;
        }
        if(id==='euro-greta'){
          spine.rotation.y+=.10;spine.rotation.z-=.035;
          head.rotation.y-=.12;head.rotation.z+=.035;head.rotation.x-=.04;
        }
        if(id==='springbreaker'){
          spine.rotation.x+=.14;spine.rotation.z+=.14;spine.rotation.y-=.10;
          head.rotation.x-=.09;head.rotation.z+=.11;head.rotation.y+=.36+.11*drift;
        }
        if(id==='influencer'){
          spine.rotation.y-=.18;spine.rotation.z+=.085;
          head.rotation.y-=.57;head.rotation.x-=.15+.035*accent;head.rotation.z-=.09;
        }
      }
    }
    if(id==='passenger') {
      // The weight shift starts at the hips. Knees absorb the dip, feet plant,
      // and the chest counters the pelvis. Short two-beat accents recur on the ski.
      const remaining=THREE.MathUtils.clamp(tauntTime,0,1.4), dancing=remaining>0;
      const beat=dancing?(1.4-remaining)*8.8+.7:t*6.2+.7;
      const envelope=mounted?(dancing?Math.min(1,remaining*8,(1.4-remaining)*10):
        .32*Math.max(0,Math.cos(t*.92))**2):1;
      const bend=(1-Math.cos(beat*2))*.5*envelope, sway=Math.sin(beat)*envelope;
      pelvis.position.set(.052*sway,(mounted?.085:-.088)*bend,-.045*bend);
      pelvis.rotation.y=sway*.12;
      spine.position.set(pelvis.position.x,p.hipY*.01+pelvis.position.y,(mounted?-.09:0)+pelvis.position.z);
      spine.rotation.x+=mounted?.025+.12*bend:.12+.21*bend;
      spine.rotation.y-=sway*.17;spine.rotation.z-=sway*.10;
      head.rotation.x-=.12+bend*.11;head.rotation.y+=sway*.21;
    }
    if(mounted&&bodyRecoil){
      // Turn the struck shoulder away. Both bar grips are solved below.
      // Carlos braces against the bar as the right shoulder closes over the shell.
      // The head and released arm still take the full hit.
      const trunkRecoil=kingSeated && bodyRecoil>0 ? bodyRecoil/(1+.8*bodyRecoil) : bodyRecoil;
      spine.rotation.z+=.33*trunkRecoil;
      spine.rotation.y-=.39*trunkRecoil;
      head.rotation.z+=.16*bodyRecoil;
      head.rotation.y+=.25*bodyRecoil;
    }
    for(let i=0;i<2;i++){
      const s=i*2-1, kick=Math.max(0,s*bash);
      if(grips[i]) grips[i]();
      else {
        arms[i].rotation.set(s*.036*Math.sin(phase*.9),0,-s*.035*breath+s*kick*.20);
        wrists[i].quaternion.identity();
        if(!mounted&&id==='cafecito'&&s<0) wrists[i].rotation.set(.08,-.13,-.30-.12*accent);
        if(!mounted&&id==='influencer'&&s<0) wrists[i].rotation.set(.49,-.06,-.14);
        const elbow=elbows[i];
        elbow.rotation.set(-breath*.045,0,s*.035*drift);
        if(i===1&&id==='chains'){
          arms[i].rotation.z-=.26*(1-accent);
          elbow.rotation.z+=.15*accent; elbow.rotation.x+=accent*.10;
        } else if(i===1&&id==='mick'){
          const tug=(1-Math.cos(t*1.63))*.5;
          arms[i].rotation.y-=.16*tug;
          elbow.rotation.z+=.45*tug; elbow.rotation.x-=.19*tug;
        } else if(i===1&&id==='gasparilla'){
          elbow.rotation.z+=.31*Math.sin(phase*1.8); elbow.rotation.x+=.14*drift;
        } else if(i===0&&id==='snowbird'){
          elbow.rotation.x-=.35*accent; elbow.rotation.z-=.13*accent;
        } else if(i===0&&id==='moretti'){
          elbow.rotation.x-=.18*accent; head.rotation.x+=.07*accent;
        }
      }
      if(id==='passenger') {
        const l=p.legs[i];
        legs[i].position.set(l.x*.01+pelvis.position.x,p.hipY*.01+pelvis.position.y,l.z*.01+pelvis.position.z);
        soles[i]();
        if(!mounted) {arms[i].rotation.z+=s*(.10+.12*breath);elbows[i].rotation.x-=.13*accent;}
      } else {
        legs[i].rotation.z=s*kick*.95;
        legs[i].rotation.x=-kick*.37;
      }
    }
    if(icons[id]&&(mounted||id!=='king-carlos'))iconEmote(id,t,mounted?Math.min(1,tauntTime*4):1,arms,elbows,wrists,head,spine);
  };
  if(restLeft)root.userData.restLeft=restLeft;
  if(royal)root.traverse(node=>{
    if(node.isMesh)node.scale.multiplyScalar(unit);
  });
  root.userData.animate(0);
  return root;
}

export function makeRider(id,{riding=false,wardrobe='ceremonial'}={}) {
  if(!Object.hasOwn(cast,id)||id==='passenger') throw new RangeError('Unknown cast ID '+id);
  if(id==='moretti')return fitMoretti(soloRider(id,false),wardrobe);
  if(id!=='couple') return soloRider(id,riding);
  const pair=new THREE.Group();pair.name=id;pair.userData.sheetPresets=sheetPresets;
  const driver=soloRider(id,riding), passenger=soloRider('passenger',riding);
  driver.name='Driver';passenger.name='Passenger';
  if(riding) passenger.position.z=-.74;
  else {
    driver.position.set(-.37,0,.28);driver.rotation.y=.26;
    passenger.position.set(.37,0,-.33);passenger.rotation.y=-.31;
  }
  pair.add(driver,passenger);
  const target=v(), otherWrist=v();
  const driverHand=driver.getObjectByName('Hand 1');
  const brace=riding?null:reachSolver(driver.getObjectByName('Shoulder 1'),driver.getObjectByName('Elbow 1'),
    driverHand.parent,target,driver.getObjectByName('Waist'));
  const insideElbow=passenger.getObjectByName('Elbow -1'),insideWrist=passenger.getObjectByName('Wrist -1');
  pair.userData.animate=(t,lean=0,strike=0,tauntTime=0,bodyRecoil=0)=>{
    driver.userData.animate(t,lean,strike,0,bodyRecoil);
    passenger.userData.animate(t,lean,0,tauntTime);
    if(brace){
      insideElbow.getWorldPosition(target).lerp(insideWrist.getWorldPosition(otherWrist),.81);
      driver.worldToLocal(target).sub(driverHand.position);
      target.y-=.062;
      brace();
    }
  };
  pair.userData.animate(0);
  return pair;
}

const liveries={
  mick:{hull:'#526273',deck:'#2f648c',rail:'#e88748',nose:'#497dab',trim:'#c2c8ca',saddle:'#33434f',type:'work'},
  chains:{hull:'#b83230',deck:'#efb824',rail:'#ffd850',nose:'#ec5a42',trim:'#e84335',saddle:'#423736',type:'sport'},
  snowbird:{hull:'#74a3c8',deck:'#aad7e9',rail:'#f1c8d8',nose:'#c9dfef',trim:'#fff0e9',saddle:'#86bbbb',type:'tour'},
  gasparilla:{hull:'#373544',deck:'#814cb1',rail:'#a16bd2',nose:'#22b6b8',trim:'#45d3c1',saddle:'#383543',type:'sport'},
};
function hull(b,l) {
  // Longitudinal stations: length, beam radius, keel and gunwale height.
  // The chine, rub rail and sheer follow all the way round the curling bow.
  const stations=[[-115,34,3,28],[-106,44,-1,29],[-76,49,-5,29],[-27,52,-8,29],
    [22,52,-8,29],[62,49,-5,32],[90,42,0,37],[112,36,9,41],[132,21,19,42],[139,12,29,41]];
  const ring=([z,w,k,d])=>[
    [-w*.87,d],[-w,d-3],[-w,d-7],[-w*.94,d-9],[-w*.84,k+9],[-w*.49,k+3],[-w*.17,k],
    [w*.17,k],[w*.49,k+3],[w*.84,k+9],[w*.94,d-9],[w,d-7],[w,d-3],[w*.87,d]
  ].map(([x,y])=>v(x,y,z));
  const colors=[l.rail,ink,'#393a40',l.hull,l.hull,'#40434a','#32373e','#40434a',l.hull,l.hull,'#393a40',ink,l.rail,l.deck];
  const profile=b.hull(stations.map(ring),l.deck,(_,i)=>colors[i]);
  // Two thin swept hull graphics below the broad rubbing strip.
  for(const s of [-1,1]) {
    for(let j=1;j<stations.length-1;j++) {
      const points=(a,taper)=>{
        const [z,w,k,d]=a, high=d-10-taper;
        const at=y=>v(s*(w*(.84+.10*(y-(k+9))/(d-9-(k+9)))+.22),y,z);
        return [at(high),at(high-2.1)];
      };
      const a=points(stations[j-1],(j-1)%4*.44), d=points(stations[j],j%4*.44);
      const quad=[a[0],d[0],d[1],a[1]];
      b.face(s>0?quad:quad.reverse(),j%5===0?l.trim:l.rail);
    }
  }
  profile.flareStern=true;
  return profile;
}
function skiEngine(id) {
  const b=new Batch(), l=liveries[id], tour=l.type==='tour', work=l.type==='work';
  const profile=hull(b,l);
  // Recessed footwells and raised coamings. The rider's soles meet the
  // antislip ribs at 32 cm; the seat cushion peaks at exactly 72 cm.
  for(const s of [-1,1]) {
    b.loft([[28.5,9.7,52,-19,s*31],[30.8,10.1,50,-19,s*31]],'#373d47',.12);
    for(let i=0;i<12;i++) b.box(s*31,31.38,-63+i*7.5,16,1.24,2.65,'#535863',0,s*.12);
    b.loft([[28,4.5,70,-21,s*44.5],[33.5,4.8,65,-21,s*44.5]],l.hull,.23);
    for(const [z,length,rise] of [[-74,22,3],[-40,41,5],[1,38,7],[28,13,8]]) {
      b.loft([[33,4.6,length*.5,z,s*44.5],[33+rise,4.55,length*.49,z,s*44.5],
        [34+rise,3.7,length*.45,z,s*44.5]],l.rail,.18);
      b.box(s*46.9,33.8+rise,z-1,1.12,.8,length*.64,l.trim);
    }
    b.loft([[31,3.9,27,59,s*42],[39,3.5,26,58,s*42],[41,2.2,19,55,s*42]],l.rail);
    // Bolt-on intake sponsons add a second profile under the gunwale.
    b.loft([[8,2.7,17,-53,s*44.7],[12,3.8,21,-53,s*46.2],[17,4.2,19,-51,s*46.5]],l.hull,.20);
    for(let i=0;i<4;i++) b.box(s*50.4,14,-62+i*5.3,1.6,3.3,2.35,ink,0,0,s*.15);
  }
  b.loft([[28,20.2,51,-17],[51,18.3,47,-16],[63,16.8,42,-15]],l.deck);
  b.loft([[58,18,42,-16],[64.5,18.2,44,-16],[69.4,17.3,43,-16],[72,15,39.5,-16]],l.saddle,.24);
  for(const s of [-1,1]) {
    b.line([[s*14,70.2,-53],[s*16.9,70.2,-40],[s*16.9,70.2,8],[s*14.2,70.2,22]],1.35,1.4,l.trim);
  }
  for(const z of [-53,-50,-47]) b.box(0,71.1,z,25,.65,1.25,'#747078');
  // Rear grab bar, jet outlet, boarding pad and latch. All survive a chase view.
  for(const s of [-1,1]) b.rod([s*17,49,-47],[s*18,52,-68],4.1,4,l.trim);
  b.rod([-18,52,-68],[18,52,-68],5,4.4,l.trim);
  b.loft([[28,28,14,-93],[30.5,28,13,-93]],'#3b4149');
  for(let i=-3;i<=3;i++) b.box(i*6.7,31,-94,2.25,1.3,18,'#596069');
  b.box(0,13,-115.3,25,15,4.7,ink);
  b.box(0,13,-118.2,19,10.5,1.8,'#636871'); b.box(0,13,-119.4,14,6.5,1.3,'#262b32');
  for(const s of [-1,1]) b.box(s*22,22,-115.8,6.1,2.3,1.6,l.trim);

  // The stepped engine bonnet changes outline with the livery. The narrow
  // prow exposes both coloured shoulders and the bow towing eye.
  const tip=tour?112:work?107:118;
  b.loft([[30.0,32,44,72],[39,34,43,73],[46,29,40,72],[50,25,35,70]],l.deck,.37);
  b.loft([[46,23.4,34,71],[52,23.5,34,70],[tour?58:62,18.3,26,65]],l.nose,.27);
  const hoodTop=tour?58:62;
  if(id==='mick') {
    for(const s of [-1,1]) {
      b.box(s*14.6,hoodTop+.6,65,3.6,1.7,37,l.trim);
      b.loft([[35.8,5.2,18,103,s*21.2],[43.2,4.8,16,102,s*21.2]],l.rail);
    }
    b.box(0,hoodTop+1.1,66,15.8,2.1,20,'#315575');
    for(let i=0;i<4;i++) b.box(0,hoodTop+2.4,60+i*3.2,10.5,.85,1.15,'#98a4ab');
  } else if(id==='chains') {
    for(const s of [-1,1]) {
      b.loft([[36,4.8,17,107,s*14],[45,4.8,15,105,s*14],[48,3.9,12,103,s*14]],l.trim);
      b.box(s*12,62.6,63,3.2,1.4,36,'#ffd652',0,-s*.1);
    }
    b.box(0,63.4,63,12,2.6,27,'#45799a');
  } else if(tour) {
    b.loft([[58,12,18,66],[62,12.6,15,65],[64,10.6,13,64]],l.rail);
    b.loft([[39,12,9,108],[44,11,7,107]],l.trim);
    b.loft([[30,16.5,12,-77],[47,16.5,12,-77]],'#67acae');
    b.loft([[47,17,12.6,-77],[52,16.5,12.2,-77]],l.rail);
    b.box(0,41,-89.5,5.1,5.1,1.4,l.trim);
  } else {
    b.loft([[62,13,18,62],[66,12,14,60]],'#323542');
    b.box(0,66.5,60,3.4,1.5,21,l.trim);
    for(const s of [-1,1]) b.box(s*24,49,76,3,3.5,27,l.trim,0,s*.22);
  }
  // Three descending hatch ribs carry the eye from the steering column to
  // the point of the bow. The bright lip and dark gasket break up each step.
  for(const [z,y,hw,hd] of [[83,59,16,8.0],[99,49.8,13.5,7.2],[115,42.8,9.4,6.2]]) {
    b.loft([[y,hw,hd,z],[y+2,hw,hd,z]],l.hull,.19);
    b.loft([[y+1.9,hw,hd,z],[y+6,hw*.95,hd*.92,z-1]],l.nose,.19);
    b.box(-hw*.22,y+6.1,z+.7,hw*.99,.6,1.25,l.trim);
    for(const s of [-1,1]) b.box(s*(hw-2),y+4.9,z,2.8,3.4,hd*1.78,l.rail);
  }
  for(const s of [-1,1]){
    b.loft([[44,4.3,13.5,83,s*24],[49,4,11.5,81,s*24],[52,3.2,10,80,s*24]],l.rail);
    b.box(s*24,52.4,80,1.5,.85,13,l.trim);
    b.loft([[37.4,4.4,8.9,105,s*26],[42.9,4.4,8.8,104.5,s*26]],ink);
    b.loft([[42.9,3.8,8,104.5,s*26],[46.7,3.6,6.7,104,s*26]],l.rail);
    b.box(s*26,43.4,112.7,6.3,2.2,1.7,'#d9ecdf');
    for(let i=0;i<3;i++) b.box(s*(12+i*2.7),55.5,88+i*2,1.7,3.2,5.3,l.hull,0,s*.25);
  }
  b.box(0,42.2,tip+6,11,2.4,9,l.nose);
  b.line([[-4,36.2,137],[-4,32,141],[4,32,141],[4,36.2,137]],2.1,2.3,'#bac1c0');

  // Instrument pedestal, twin gauges, clamp bolts, thumb throttle and
  // rubber grips. The grip centres correspond to the seated hand rig.
  b.loft([[42,16,17,45],[61,16,14,44],[78.5,11,10,43],[88,10,9,43]],l.deck);
  b.loft([[81,13,8.7,43],[89,16,10.5,44],[93,14,9,45]],l.nose);
  b.box(0,89,34.5,21,7,2.7,'#292d36',-.35);
  for(const s of [-1,1]) {
    b.box(s*5.5,89.8,32.9,6.8,3.6,.9,'#83bfbd',-.35);
    b.box(s*5,89.8,32.2,1.1,2.7,.6,'#f3e8c8',-.35,0,s*.34);
    b.line([[s*3.4,90,43],[s*9,97,42],[s*18,99,40],[s*36,99,39]],3.4,3.55,'#545967');
    b.rod([s*25,99,39.4],[s*39,99,39],4.6,4.9,'#262a32');
    for(let n=0;n<4;n++) b.box(s*(27.4+n*2.7),99,39,1,4.85,5.05,'#444953');
    b.box(s*20,98.3,39.2,4,4.7,4.8,ink); b.box(s*20,100.9,39.3,1.9,.8,2.2,s===1?'#a9c86c':'#ef624c');
  }
  b.line([[20,97,38],[23,94.3,36],[26,94.5,36]],1.6,1.7,'#606774');
  const mesh=b.mesh('Hull, saddle and controls');
  mesh.geometry.userData.raceHull=profile;
  mesh.material=skiFinish;
  return mesh;
}

const skiFinish=new THREE.MeshPhysicalMaterial({vertexColors:true,roughness:.33,metalness:.11,
  clearcoat:.63,clearcoatRoughness:.24});
const skiParts=new Map();
export function makeSki(id) {
  if(!Object.hasOwn(cast,id)||id==='passenger') throw new RangeError('Unknown cast ID '+id);
  const root=new THREE.Group(); root.name=id+' ski';
  if(id==='moretti') return root;
  const key=id==='euro-greta'?'euro-hans':id;
  if(!skiParts.has(key)) {
    const shell=newCast[id]?buildCustomSki(id):skiEngine(id);
    shell.material=skiFinish;
    skiParts.set(key,shell);
  }
  const shell=skiParts.get(key).clone();
  root.add(shell);
  if(id==='king-carlos')root.add(royalSkiFurniture());
  const paints=craft[id.startsWith('euro-')?'euro':id]??liveries[id];
  root.userData.paint={mesh:shell.name,hull:paints.keel??paints.hull,deck:paints.deck,hood:paints.hood??paints.nose,rail:paints.lip??paints.rail,trim:paints.trim,seat:paints.seat??paints.saddle};
  const scale=id==='ipadkid'?.78:1;
  root.userData.seatHeight=.72*scale; root.userData.riderFeetY=.32*scale;
  if(id==='couple') {
    root.userData.passengerSeatHeight=.78;
    root.userData.ringAnchor=[0,.39,-1.48];
  } else if(id==='ipadkid') root.userData.ringAnchor=[0,.32,-.65];
  return root;
}
