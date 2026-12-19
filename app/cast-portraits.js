import {alpineHat,silverHair} from './euro-riders.js';
// Widths and profiles in centimetres. Colour order is skin/light/shadow and hair/shade/highlight.
import {icons,iconFaces,iconHead} from './icon-riders.js';
import {v} from './cast-mesh.js';
export const newCast = {
  ...icons,
  cafecito:     {skin:['#bb7750','#db9666','#925333'],hair:['#52423c','#342d2a','#b0a297'],cloth:'#eee2bd',pants:'#435e59',shoulder:24,phase:.4},
  couple:       {skin:['#89563e','#ad7652','#64402f'],hair:['#31282a','#201e21','#6b6058'],cloth:'#166565',pants:'#e88a55',shoulder:28,phase:1.6},
  passenger:    {skin:['#a56a46','#ca8a62','#754632'],hair:['#493027','#302522','#765043'],cloth:'#ee7c70',pants:'#106369',shoulder:20,phase:2.4},
  influencer:   {skin:['#ad7356','#d29472','#84503f'],hair:['#44302b','#2c2427','#dfab72'],cloth:'#b7d8f0',pants:'#413653',shoulder:22,phase:.8},
  ipadkid:      {skin:['#da9b74','#f4ba92','#ae755b'],hair:['#473530','#31272a','#715046'],cloth:'#acd255',pants:'#565689',shoulder:19,phase:3},
  pickleball:   {skin:['#975e40','#bc8056','#754b39'],hair:['#372a28','#231f22','#6a5044'],cloth:'#117772',pants:'#faf0d7',shoulder:21,phase:1.1},
  realtor:      {skin:['#d19a78','#edb99a','#ad745a'],hair:['#81503a','#543a30','#b58158'],cloth:'#d88168',pants:'#e5d2aa',shoulder:23,phase:3.7},
  charter:      {skin:['#ae7854','#d4966b','#895c46'],hair:['#4b3c31','#342e2b','#8a806b'],cloth:'#9dbcb2',pants:'#62756c',shoulder:23,phase:5},
  'euro-hans':  {skin:['#d3a68d','#edc1a4','#aa806f'],hair:['#a69c8f','#6e6b66','#d3cab9'],cloth:'#f3ebd6',pants:'#64402e',shoulder:28,phase:4},
  'euro-greta': {skin:['#cea084','#eebba0','#ac7969'],hair:['#c9c8bc','#777c7a','#f3f1de'],cloth:'#fff1d7',pants:'#a12e40',shoulder:23,phase:2.6},
  springbreaker:{skin:['#edac95','#f9c9b2','#cb7e74'],hair:['#c79758','#a47545','#efd299'],cloth:'#e1d6d0',pants:'#b7679c',shoulder:22,phase:4.2},
};

const faces = {
  ...iconFaces,
  // temple radius, jaw radius, chin radius, eye height, nose width, brow tilt, smile
  cafecito:      [22,20,14,29,5.5,.11,1.7],
  couple:        [24,22,17,30,6,.05,1.1],
  passenger:     [22,17,10,29,4.6,.17,2.9],
  influencer:    [21,17,10,32,4.4,.18,1.6],
  ipadkid:       [25,20,12,27,3.5,.27,.3],
  pickleball:    [20,17,11,31,3.9,-.14,-.8],
  realtor:       [22,20,13,31,4,.14,3],
  charter:       [22,17,12,30,4.8,-.06,1],
  'euro-hans':   [23,20,16,31,5.4,-.07,-.6],
  'euro-greta':  [21,16,9,31,3.7,.11,-1.6],
  springbreaker: [22,18,12,30,4.3,.2,-1.1],
};
const ivory='#fff1d8';
function lock(b,x,y,z,w,d,h,color,dx=0,dz=0) {
  b.loft([[y,w*.48,d*.52,z,x],[y+h*.26,w,d,z+dz*.25,x+dx*.25],
    [y+h*.74,w*.9,d*.92,z+dz*.75,x+dx*.75],[y+h,w*.45,d*.55,z+dz,x+dx]],color,.43);
}
function braid(b,x,y,z,length,c,side) {
  for(let i=0;i<6;i++) {
    const k=i/6, cx=x+side*k*3;
    lock(b,cx+(i%2?1.4:-1.4),y-length*k-6,z-k*4,5.3-k*2,4.2-k,9,c.hair[i%2]);
    b.box(cx+side*1.6,y-length*k-1,z-k*4+3,2.2,3.2,1.3,c.hair[2],0,0,side*.34);
  }
  b.box(x+side*2.6,y-length+3,z-3.7,5.4,2.7,5,'#d5aa50');
}
function glasses(b,w,color,tint,angular=false) {
  for(const s of [-1,1]) {
    const rim=[[3,34],[w-3,35.6],[w,33.3],[w-1,27],[w-4,25],[5.8,25.4],[3,28],[3,34]];
    b.line(rim.map(([x,y])=>[s*x,y,22.7]),angular?2.65:1.45,1.6,color);
    b.line([[s*w,33.4,22.7],[s*(w+2.8),32,13],[s*(w+3.1),30,0]],1.6,1.9,color);
    if(tint) b.box(s*(w+3)/2,30.6,22,(w-5),6.8,1,tint,0,0,s*.05);
  }
  b.rod([-3.3,32.5,22.8],[3.3,32.5,22.8],1.65,1.7,color);
}
function sidePart(b,c,w,high) {
  for(let i=-3;i<=3;i++){
    const crest=high-Math.abs(i+1)*1.5;
    const x=i*w*.23;
    b.line([[x+3,44,-18],[x+5,crest-5,-14],[x+1,crest,-3],[x-5,crest-1,9],[x-7,crest-8,15]],
      7.7,7.4,c.hair[i%3===0?2:0]);
  }
}
function visor(b,w,band,brim) {
  b.loft([[39,w+1,19.6,-1],[44,w+1.4,20,-1]],band);
  b.loft([[38.3,w-2,10.4,16],[39.2,w+1.6,13.3,15.6],[41.8,w+.4,13,15.2]],brim,.4);
  b.line([[-w+4,39.5,25],[-w*.5,39,29],[w*.5,39,29],[w-4,39.5,25]],1,1.3,ivory);
}
function hoop(b,s,w,r,color) {
  const points=[];
  for(let i=0;i<=8;i++){const a=i*Math.PI/4;points.push([s*(w+2.2+r*.68*Math.sin(a)),18+r*Math.cos(a),4+1.1*Math.sin(a)]);}
  b.line(points,1.7,1.6,color);
}
function features(b,id,c,w,hardware) {
  if(icons[id])return iconHead(b,id,c,w,hardware);
  const [hair,dark,shine]=c.hair;
  // Hairline follows the rear of the skull; exposed skin forms the actual forehead.
  b.loft([[id==='euro-hans'?29:30,w*.86,7,-12],[38,w+.4,9.5,-10],[46,w,13,-6]],hair);
  for(const s of [-1,1]) b.box(s*(w-.7),36,1.7,3.7,12,9.5,hair,0,0,s*.05);
  if(id==='cafecito') {
    for(const s of [-1,1]){
      b.line([[s*.7,17.8,21.5],[s*5,17.8,22.3],[s*10.7,15.3,21.4],[s*12.4,16.6,20.4]],3.5,3.3,hair);
      b.rod([s*4,17.5,23.4],[s*9,16.6,22.9],1.15,1.1,shine);
      b.line([[s*11,23.7,19.8],[s*15,20.7,19.8],[s*16,18.8,19.4]],1,1,c.skin[2]);
    }
    // Woven pork pie, turned-up brim, grosgrain band, and recessed crown.
    b.loft([[42,25,20.5,-1],[44,30.6,24,-.2],[47.4,31.1,24.5,-1]],'#d3ad73',.36);
    b.loft([[45,22,18,-2],[52,22.2,17.8,-2],[60,20.4,15.7,-3],[61.3,17.3,13.5,-2]],'#f0d4a0',.33);
    b.loft([[46,22.8,18.5,-2],[51.8,22.8,18.4,-2]],'#533b30');
    b.loft([[61.1,12,8.5,-2],[61.6,12,8.5,-2]],'#c5a16f',.48);
    b.box(-21,50,6,4.8,4.7,6.6,'#795c45',0,0,.12);
  } else if(id==='couple') {
    // Low, precisely edged pepper-grey fade and a squared chin beard.
    b.loft([[39,w+.3,18,-1],[48,w,18.4,-1],[53,w-2,16,-2],[55,w-6,13,-2]],dark,.31);
    for(let i=-3;i<=3;i++) b.box(i*5.15,53.5,1.1+(i%2)*4,3.2,2.6,8,i%2?hair:shine,0,.2);
    b.loft([[0,13.4,12.7,2],[3,18,15.8,2],[8,21.7,16.2,1.4]],hair);
    for(const s of [-1,1]){
      b.line([[s*22.8,29,7],[s*22.4,19,12],[s*17.5,9,17],[s*9,5,18.2]],5,4.3,hair);
      b.rod([s*19.4,13,16.7],[s*16,8.7,19.4],1.3,1.1,shine);
      b.rod([s*2,17.6,21.9],[s*8.3,16.9,21.6],2.2,2.8,dark);
    }
  } else if(id==='passenger') {
    b.loft([[37,w+.4,17,-3],[45,w+1,20,-2],[52,19,16,-2],[56,13,10,-3]],dark);
    // Pineapple updo gathered through the knot of her head scarf.
    for(let i=0;i<9;i++){
      const a=i*2.399;
      lock(b,Math.cos(a)*10,50+i%3*2,-7+Math.sin(a)*8,8,7,14+i%4*2,c.hair[i%3]);
    }
    b.loft([[39,w+1.4,18.8,0],[44,w+2,19.4,-1],[48,w+1,18.4,-1]],'#f18b77');
    for(const s of [-1,1]){
      hoop(b,s,w,5.1,'#f4bc56');
      b.box(s*10,44.7,18.7,10,2.2,1.9,'#ffe4b3',0,0,-s*.35);
    }
    lock(b,12,45,15,6,3,9,'#ffad8c',5,1);
    b.box(14,46,17.5,6,5.7,4,'#d66559',0,0,.45);
  } else if(id==='influencer') {
    b.loft([[36,w+.1,17.5,-2],[44,w+.4,19,-2],[53,w-2,17,-2],[56,w-5,14,-1]],dark);
    // Twisted, bleached tips project past the brow and temples.
    for(let i=-3;i<=3;i++) {
      const x=i*5.6,y=46+Math.cos(i*1.7)*2.5;
      b.line([[x+1,53,-8],[x+3,58,0],[x+1.5,56,12],[x-2,y,18.6]],6.6,6.8,hair);
      b.rod([x-1.5,y+1,18.3],[x-3.5,y-3.6,19.2],5.9,5.7,shine);
    }
    // A lav feed loops over the ear, the shaved side faces his camera.
    hardware.box(-w-2.8,25,1.8,4,6.1,6,'#293542',.16);
    hardware.box(-w-5,25.4,2,1.3,3,3.4,'#b4c9cf');
    hardware.line([[-w-2,25,-1],[-w-3,30,-4],[-w,31,-7],[-w,20,-8],[-w+3,9,-12]],1.25,1.3,'#353841');
    hardware.box(w+2.4,20.8,3.7,3.6,3.6,3.2,ivory,0,0,.6);
    b.rod([-10,37,19.9],[-8.8,40,20],1.25,1.7,c.skin[1]);
    b.line([[-10,15,20],[-13,16.6,19.4],[-14.6,16.3,18.7]],1.2,1.2,c.skin[2]);
    for(const y of [36,39]) b.rod([w+1.1,y,-5],[w+.9,y-2,4],1.2,1.1,c.skin[1]);
  } else if(id==='ipadkid') {
    sidePart(b,c,w,54);
    for(let i=-2;i<=2;i++) lock(b,i*7.6,35+(i%2)*2.5,16,5.8,3.9,15,hair,3,-1);
    const arch=[];
    for(let i=0;i<=12;i++){const a=Math.PI*i/12;arch.push([Math.cos(a)*(w+1.8),30+Math.sin(a)*29,-1.3]);}
    b.line(arch,4.7,6.6,'#56508b');
    for(const s of [-1,1]){
      b.box(s*(w+1.2),28,0,5.8,15.2,12.9,'#343643',0,0,s*.08);
      b.box(s*(w+4.1),28,0,3.7,13.6,11.3,'#a5c35e',0,0,s*.08);
      b.box(s*(w+6),28,0,1.4,8.5,6.5,'#d5e9a2');
    }
  } else if(id==='pickleball') {
    b.loft([[41,w,18,-2],[48,w,18.9,-2],[54,18,17,-3],[57,14,13,-4]],hair);
    for(let i=-2;i<=2;i++) b.line([[i*7,49,10],[i*5,55,1],[i*4,51,-11],[0,44,-20]],2.2,2.1,i===0?dark:shine);
    braid(b,-7,44,-22,34,c,-1);
    visor(b,w,'#edf1d6','#13847a');
    b.box(0,42,19,8.4,2,2.2,'#f3bf48',0,0,.24);
  } else if(id==='realtor') {
    sidePart(b,c,w,62);
    b.line([[8,47,18],[11,54,12],[12,56,4],[10,53,-7]],1.7,1.9,c.skin[2]);
    b.box(-13.7,13.5,19.6,1.6,1.65,1.1,'#925b46');
  } else if(id==='charter') {
    braid(b,12,29,-14,30,c,1);
    b.loft([[40,w+1,18.8,-1],[48,w+1.8,20,-1],[56,18,16,-3],[58,11,12,-3]],'#c1b996');
    visor(b,w,'#79958b','#677965');
    b.box(0,49,18.4,11,7,1.6,'#314e4d');
    b.line([[-4,47.7,19.4],[0,50.4,19.4],[4,47.7,19.4]],1.35,1.3,ivory);
    glasses(b,w-2,'#4c5147','#547979',true);
    // Weathered cheeks; the sunglasses leave the bridge and jaw visible.
    for(const s of [-1,1]) b.rod([s*13,21.8,20.6],[s*17,22.8,19.4],1.3,1.1,c.skin[2]);
  } else if(id==='euro-hans') {
    // Low wire spectacles leave the heavy eyebrows and the bald dome visible.
    for(const side of [-1,1]){
      b.line([[side*19,36,11],[side*23,39,4],[side*24,45,-6],[side*19,48,-15],[side*9,45,-21]],6.8,7.3,hair);
      for(let i=0;i<3;i++) b.line([[side*(19+i),40+i,9-i*2],[side*(23+i*.5),42+i,-1],
        [side*(23-i),43+i,-10],[side*(15-i),44+i,-16]],2.1,2.2,i===1?shine:dark);
      b.line([[side*.9,18.2,22],[side*4.7,18.5,23.5],[side*10.6,16.2,22.3],[side*12,14.5,21]],4.1,3.8,dark);
      b.rod([side*4,18.7,25],[side*9,17,24.3],1.35,1.4,shine);
      lock(b,side*16.8,10.3,15.9,4.7,3.2,12,c.skin[0],side*1.4,1.4);
      b.line([[side*10.7,22,20.1],[side*13,20,20.6],[side*15,15,19.4]],1,1.2,c.skin[2]);
      const y=side<0?-.8:0;
      const rim=[[3,31],[14,32],[18.5,30],[18,26],[14,23.7],[5.7,24.3],[3.3,26.4],[3,31]];
      hardware.line(rim.map(([x,h])=>[side*x,h+y,24]),1.3,1.45,'#aaa7a0');
      hardware.line([[side*18.4,30+y,24],[side*23.7,31,13],[side*25,28,2.5]],1.3,1.4,'#687374');
    }
    hardware.rod([-3,29.3,24],[3,30,24],1.35,1.6,'#a3aaa4');
    b.line([[-17,46,-7],[-13,50,1],[-6,53.4,2],[1,53.4,3]],1.6,2.1,shine);
    for(const y of [39.8,42.5]) b.rod([-8,y,18.8],[6,y+.7,18.8],.85,.9,c.skin[2]);
    alpineHat(b);
  } else if(id==='euro-greta') {
    silverHair(b,c,w);
  } else {
    // An inside-out rental cap worn backwards over windblown curls.
    for(let i=-2;i<=2;i++) lock(b,i*8,35+(i%2)*2,15.7,5.7,4.1,15,c.hair[(i+3)%3],2,0);
    b.loft([[42,w+1.5,19.6,-1],[51,w+1,19.4,-2],[57,18,15,-3],[60,11,9,-3]],'#e5add1');
    b.loft([[42,w+2,18.8,-1],[45,w+1.9,19.8,-1]],'#b578a0');
    b.loft([[41.5,17,10,-20],[44.4,20,12,-20]],'#c38aad',.4);
    b.box(0,44,18.6,13,3.1,2,'#744e71');
    for(let i=-1;i<=1;i++) b.box(i*3,44.3,19.7,1.1,1.1,1,'#e3b7d1');
    for(const side of [-1,1]){
      // Burn across both cheekbones under the pale mark left by sunglasses.
      lock(b,side*13.8,17.4,18.15,7.8,2.8,7.7,side<0?'#db786b':'#e08072',side*1.4,.25);
      b.rod([side*6,25.8,19.8],[side*16.7,26.6,19.8],2.1,1.3,'#f5c0a7');
      b.box(side*(w+3.3),26,1.1,1.5,6,4.6,'#d7786b');
    }
    b.rod([-3.6,23.9,26],[3.3,23,26.8],2.7,1.5,'#f7ead3');
    b.rod([9,23.1,21.1],[15.6,22.5,21.2],1.6,1.15,'#f6dfca');
  }
}

export function portrait(b,id,c,hardware=b) {
  const [w,jaw,chin,eye,nose,brow,smile]=faces[id], [skin,lit,shadow]=c.skin;
  const child=id==='ipadkid',burn=id==='springbreaker';
  const cheek=burn?'#e88c80':skin;
  // Use the scalp as the top of the skull instead of nesting two solids.
  const fitted=id==='mr-o'||id==='haji';
  const top=id==='mr-o'
    ? [[43,w-.35,18.4,-.5],[50,w-2,17,-1],[54,w-6,13,-1],[56,w-13,7,-1.5]]
    : id==='haji' ? [[42,w-.6,18,-1]] : [[44,w-.6,18.3,-.5],[50,w-3,16.4,-1],[53,w-7,12.3,-1.5]];
  b.loft([[0,chin*.78,9.7,2.3],[3,chin,14.7,2],[10,jaw,16.8,1.3],[20,w-.8,18.4,.5],
    [33,w,19,0],...top],skin,.33);
  for(const s of [-1,1]){
    lock(b,s*(w+.5),19,-.6,3.6,5.3,14,skin);
    b.box(s*(w+3.3),26,.4,1.5,5.4,3.6,shadow);
    const x=s*w*.63;
    lock(b,x,16.5,17.6,child?6.4:4.6,2.5,8.2,cheek,-s,0);
    const lift=s<0?({influencer:1.5,'euro-hans':1.2,'euro-greta':1.75}[id]??0):burn?2:0;
    const ex=s*w*.435, ey=eye+lift, ew=child?10.3:8.7,eh=child?6.7:burn&&s<0?3.2:5.2;
    b.box(ex,ey,19.1,ew+1.9,eh+1.4,1.5,shadow,0,0,s*brow*.3);
    b.box(ex,ey,20,ew,eh,1.3,ivory);
    const pupil=ex+(child?-.5:({'realtor':-1.1,influencer:-1.45,springbreaker:1.45,'euro-hans':1.05,'euro-greta':-1.05}[id]??.2));
    if(id==='haji'){
      // Two pigmented planes on the eye block replace nested closed boxes.
      const iris=(y,z,halfWidth,h,color)=>b.face(
        [[-halfWidth,-h],[halfWidth,-h],[halfWidth,h],[-halfWidth,h]].map(([x,dy])=>v(pupil+x,y+dy,z)),color);
      iris(ey-.1,21.35,2.3,eh/2,c.hair[1]);
      iris(ey-.3,21.775,1.3,(eh-.75)/2,'#29282b');
    }else{
      b.box(pupil,ey-.1,20.9,4.6,eh,.9,id.startsWith('euro')?'#566b68':c.hair[1]);
      b.box(pupil,ey-.3,21.45,2.6,eh-.75,.65,'#29282b');
    }
    if(fitted){
      b.face([[-1.425,.35],[.025,.35],[.025,1.85],[-1.425,1.85]].map(([x,y])=>v(pupil+x,ey+y,22.15)),'#fff9e8');
    }else b.box(pupil-.7,ey+1.1,21.9,1.45,1.5,.5,'#fff9e8');
    b.box(ex,ey+eh*.52,20.85,ew+.9,1.15,1.2,c.hair[1],0,0,s*.045);
    if(fitted)b.box(ex,ey+(id==='haji'?5.95:6.7),19.5,ew*1.04,2.7,2.9,c.hair[0],0,s*.066,s*brow);
    else b.rod([ex-s*ew*.53,ey+5.65,19.8],[ex+s*ew*.51,ey+5.65+brow*ew,19.2],child?2.1:2.7,2.9,c.hair[0]);
    if(child||burn||id==='charter') for(let i=0;i<3;i++) b.box(x+s*(i-1)*2,21.1+(i%2)*.9,20,1.25,1.1,1.1,shadow);
  }
  b.loft([[18.8,nose*.8,2.2,22],[20.4,nose,3.2,23.3],[23.7,nose*.8,3.5,22.8],
    [eye+1.7,nose*.49,2,19.6]],burn?'#e39180':skin,.35);
  for(const s of [-1,1]) b.box(s*nose*.73,20,25,.95,1,1.65,shadow);
  const smirk=id==='influencer'?2.4:id==='euro-greta'?.2:burn?-2.35:0;
  b.line([[-8,12+smile+smirk,19.7],[-4,12.2+smirk*.3,20.4],[3.3,12,20.4],[8.2,12+smile,19.8]],
    child?2.4:2.8,2.3,'#703e39');
  if(smile>1||child) {
    b.box(0,12.5,21.1,child?6:12,child?2.2:2.4,1,ivory,0,0,.02);
    if(child) b.box(1,12.6,21.7,1.15,2,.45,'#703e39');
  }
  b.box(0,10.1,19.9,7.8,1.5,1.5,smile>2?'#bd7366':lit);
  features(b,id,c,w,hardware);
}
