import { Batch, motif, v } from './cast-mesh.js';
import {iconSkis} from './icon-riders.js';

const charcoal='#2e3239', rubber='#434950', silver='#bdc6c1', ivory='#fff0cd';
// Stem profile, transom length, maximum beam, and chine colour change with the layup.
// Contact points on the driver's saddle, tread and throttle stay standardized.
export const craft={
  ...iconSkis,
  cafecito:{bow:129,stern:-108,beam:52,deck:'#5baba2',keel:'#356e69',lip:'#f2d397',hood:'#f3deac',seat:'#704839',trim:'#ba7746'},
  couple:{bow:145,stern:-170,beam:57,deck:'#e98172',keel:'#286968',lip:'#ffd49f',hood:'#ffc195',seat:'#276b68',trim:'#f7a482'},
  influencer:{bow:147,stern:-112,beam:49,deck:'#85afce',keel:'#465878',lip:'#a8e4ec',hood:'#d0c9e2',seat:'#514765',trim:'#ea91aa'},
  ipadkid:{bow:116,stern:-103,beam:54,deck:'#9cbf56',keel:'#6b628d',lip:'#dad3eb',hood:'#cddd86',seat:'#625986',trim:'#e7b55b'},
  pickleball:{bow:149,stern:-117,beam:49,deck:'#287c77',keel:'#245b63',lip:'#eadd85',hood:'#7cc5a8',seat:'#e1dbc2',trim:'#f9eccd'},
  realtor:{bow:140,stern:-113,beam:51,deck:'#e8c4a1',keel:'#833f39',lip:'#fff2d2',hood:'#e5967e',seat:'#906b52',trim:'#bd7d5e'},
  charter:{bow:133,stern:-121,beam:56,deck:'#9eaf98',keel:'#4c6962',lip:'#cfb87a',hood:'#ddd4ad',seat:'#5e6555',trim:'#929774'},
  euro:{bow:146,stern:-119,beam:51,deck:'#c6d3ce',keel:'#526878',lip:'#ee8f44',hood:'#dce5e1',seat:'#4b5862',trim:'#95afb5'},
  springbreaker:{bow:122,stern:-111,beam:54,deck:'#d790b1',keel:'#875979',lip:'#ead885',hood:'#f1c972',seat:'#61506b',trim:'#f2ace0'},
};
const bean=['..xxx.','.xx.xx','xx.xxx','xx.xxx','.x.xx.','..xx..'];
const heart=['.xx.xx.','xxxxxxx','xxxxxxx','.xxxxx.','..xxx..','...x...'];
const live=['x.x','x.x','x.x','x.x','xxx'];
const eight=['.xxx.','x...x','x...x','.xxx.','x...x','x...x','.xxx.'];

function outlineHull(b,l,id) {
  const {bow,stern,beam}=l, broad=id==='couple'||id==='charter', sport=id==='influencer'||id==='pickleball';
  const stations=[
    [stern,beam*.68,3,28],[stern+8,beam*.82,-1,29],[stern*.65,beam*.95,-5,29],[-25,beam,-8,29],
    [24,beam,-8,29],[bow*.48,beam*(broad?.98:.91),-4,32],[bow*.72,beam*(sport?.73:.81),3,37],
    [bow*.89,beam*(broad?.65:sport?.42:.53),12,sport?45:41],[bow,beam*(broad?.32:sport?.11:.24),29,sport?45:41]
  ];
  const colors=[l.lip,charcoal,rubber,l.keel,l.keel,'#454c50','#353c40','#454c50',l.keel,l.keel,rubber,charcoal,l.lip,l.deck];
  const profile=b.hull(stations.map(([z,w,k,d])=>[
    [-w*.87,d],[-w,d-3],[-w,d-7],[-w*.94,d-9],[-w*.84,k+9],[-w*.49,k+3],[-w*.17,k],
    [w*.17,k],[w*.49,k+3],[w*.84,k+9],[w*.94,d-9],[w,d-7],[w,d-3],[w*.87,d]
  ].map(([x,y])=>v(x,y,z))),l.deck,(_,i)=>colors[i]);
  // Lay the accent stripe on the actual chine at each station, including the turn of the stem.
  for(const s of [-1,1]) for(let i=1;i<stations.length;i++){
    const band=([z,w,k,d],t)=>v(s*(w*(.84+.10*t)+.12),k+9+(d-9-k-9)*t,z);
    const a=stations[i-1],n=stations[i], vertices=[band(a,.64),band(n,.64),band(n,.43),band(a,.43)];
    b.face(s>0?vertices:vertices.reverse(),i===3?l.trim:l.lip);
  }
  const z=stern-.6;
  b.box(0,12,z,23,14,3.1,rubber);
  b.loft([[7.5,7.6,2.5,z-2.7],[10,10.2,2.5,z-2.7],[16.8,9.6,2.5,z-2.7],[18.5,6.7,2,z-2.7]],silver,.35);
  b.box(0,13,z-5.5,13.7,6.5,1.3,charcoal);
  b.line([[-3.5,36,bow],[-3.5,32,bow+2.5],[3.5,32,bow+2.5],[3.5,36,bow]],1.85,2.2,silver);
  return profile;
}
function runningBoards(b,l,tandem) {
  const aft=tandem?-125:-77,front=33, long=(front-aft)/2, center=(front+aft)/2;
  for(const s of [-1,1]) {
    b.loft([[28,9.8,long,center,s*32],[30.8,10.1,long-1,center,s*32]],charcoal,.10);
    for(let z=aft+7;z<=front-4;z+=7){
      b.box(s*32,31.4,z,16.4,1.2,2.8,rubber,0,s*.09);
    }
    for(const [z,len,h] of [[center-long*.54,long*.82,5],[center+long*.18,long*.56,7],[center+long*.67,long*.35,9]]) {
      const x=s*(l.beam-6);
      b.loft([[28,4.5,len*.5,z,x],[30+h,4.4,len*.48,z,x],[32+h,3.7,len*.45,z,x]],l.keel,.22);
      b.box(x,32+h,z,4.8,.9,len*.74,l.lip);
    }
  }
  const pad=l.stern+15;
  b.loft([[28,26,9.8,pad],[30.6,26,10,pad]],charcoal,.18);
  for(let n=-3;n<=3;n++) b.box(n*6.3,31.2,pad,2.2,1.2,13.1,rubber);
  for(const s of [-1,1]) b.box(s*22,23,l.stern-.7,6,2.3,2,l.lip);
}
function cushion(b,l,z,half,seatY,width,passenger=false) {
  b.loft([[29,19.6,half+5,z],[seatY-18,19,half+3,z],[seatY-8,17,half,z]],l.deck,.24);
  b.loft([[seatY-10,17.5,half,z],[seatY-7,18.1,half+1,z],[seatY-2.1,17.4,half+.1,z],[seatY,width,half-2,z]],l.seat,.26);
  for(const s of [-1,1]){
    b.line([[s*(width-2),seatY-1.5,z-half+3.1],[s*(width+1.6),seatY-1.4,z-half*.71],
      [s*(width+1.6),seatY-1.4,z+half*.70],[s*(width-2),seatY-1.5,z+half-2]],1.25,1.4,l.lip);
  }
  for(let i=0;i<3;i++) b.box(0,seatY+.32,z-half*.65+i*2.8,passenger?23:20,.65,1.1,l.trim);
}
function bars(b,l,id) {
  b.loft([[42,16,17,45],[61,16,14,44],[78.5,11,10,43],[88,10,9,43]],l.deck);
  b.loft([[81,13,8.7,43],[89,16,10.5,44],[93,14,9,45]],l.hood);
  b.box(0,89,34.5,22,7.2,2.7,charcoal,-.35);
  if(id==='euro'||id==='influencer'||id==='ipadkid'){
    b.box(0,89.7,32.6,16.5,4.4,1,'#a2cebd',-.35);
    for(let i=0;i<4;i++) b.box(-5+i*2.5,89.8,32.1,.9,2.2,.6,'#405357',-.35);
  } else for(const s of [-1,1]){
    b.box(s*5.5,89.8,32.9,6.8,3.6,.9,'#9bbcb0',-.35);
    b.box(s*5.1,89.8,32.2,1.1,2.7,.6,ivory,-.35,0,s*.34);
  }
  for(const s of [-1,1]) {
    b.line([[s*3.4,90,43],[s*9,97,42],[s*18,99,40],[s*36,99,39]],3.4,3.55,silver);
    b.rod([s*25,99,39.4],[s*39,99,39],4.6,4.9,charcoal);
    for(let n=0;n<4;n++) b.box(s*(27.4+n*2.7),99,39,1,4.85,5.05,rubber);
    b.box(s*20,98.7,39.3,4.4,4.5,4.8,rubber);
    b.box(s*20,101.3,39.3,1.9,.8,2.2,s>0?'#afe18b':'#ef7862');
  }
  b.line([[19,96.8,38.5],[22,94.1,36],[26,94.8,36.3]],1.5,1.5,rubber);
}
function recessed(b,x,y,z,w,d,ink,lip) {
  b.loft([[y,w,d,z,x],[y+1.4,w,d,z,x]],lip,.25);
  b.loft([[y+1.4,w-1.3,d-1.3,z,x],[y+1.85,w-1.3,d-1.3,z,x]],ink,.25);
}
function cleat(b,x,y,z) {
  b.box(x,y,z,4.7,1.4,11,silver);
  for(const d of [-2.3,2.3]) b.box(x,y+2,z+d,2.3,3.7,2.4,rubber);
  b.rod([x,y+4,z-7],[x,y+4,z+7],3.3,2.8,silver);
}
function hood(b,l,id) {
  const z=l.bow*.52, front=l.bow*.78;
  b.loft([[30,l.beam*.68,36,z+5],[38,l.beam*.67,36,z+5],[44,l.beam*.56,32,z+3],[49,l.beam*.51,28,z]],l.deck,.37);
  if(iconSkis[id]) {
    b.loft([[47,23,27,z],[56,21,26,z],[61,16,22,z]],l.hood,.35);
    for(const s of [-1,1]){
      b.line([[s*15,61,z-18],[s*10,61.5,z+5],[s*6,60,z+19]],2.6,1.1,l.trim);
      for(let i=0;i<3;i++)b.box(s*20,54,z-11+i*6,4,2.8,3.9,charcoal);
    }
  } else if(id==='cafecito') {
    // Cream appliance enamel, copper heat-exchanger ribs and café checker trim.
    b.loft([[47,23,27,z],[54,24,28,z],[61,20.4,24,z],[64,16,20,z]],l.hood,.37);
    for(let i=-2;i<=2;i++) b.box(i*5,64.8,z,2.3,1.6,28,l.trim);
    for(const s of [-1,1]){
      b.loft([[37,7.4,19,front,s*17],[45,7.8,17,front-2,s*17],[49,6,13,front-2,s*17]],l.hood);
      for(let n=0;n<5;n++) b.box(s*17+(n%2?2.2:-2.2),49.5,front-10+n*4,4.2,.9,4,l.keel);
    }
    b.box(0,53.5,z+27.6,15,10,1.2,l.keel);
    motif(b,bean,{x:l.lip},0,53.5,z+28.6,1.1);
  } else if(id==='couple') {
    b.loft([[46,25,31,z],[56,24.6,30,z],[60,21,27,z]],l.hood,.29);
    for(const s of [-1,1]){
      b.loft([[35,8.6,19,front,s*18],[45,8,18,front,s*18],[51,6,13,front-1,s*18]],l.lip);
      b.line([[s*18,60.8,z-16],[s*15,60.8,z+8],[s*7,60.8,z+24]],2.6,1.5,l.deck);
    }
    b.box(0,51,z+30.3,15,9.2,1.2,l.keel);motif(b,heart,{x:l.lip},0,51,z+31.3,1.25);
  } else if(id==='influencer') {
    // Split nacelles, graphite camera bay, and two flush diffuser blades.
    b.loft([[46,21,29,z],[51,20,28,z]],charcoal);
    for(const s of [-1,1]){
      b.loft([[48,7.8,27,z+2,s*14],[57,8.2,25,z,s*14],[64,5,19,z-3,s*14]],l.hood);
      b.box(s*14,64.8,z-3,3.9,1.5,27,l.lip);
      b.loft([[39,4.2,22,front,s*14],[45,4.6,19,front,s*14],[48,2.4,15,front,s*14]],l.trim);
    }
    b.box(0,54,z-1,12,6,17,rubber);b.box(0,57.5,z,8.3,1.2,12.5,'#84b1bf');
    b.box(0,53,z+8,4.7,2.7,1.5,'#ed685d');
    motif(b,live,{x:ivory},0,53,z+9.2,.55);
  } else if(id==='ipadkid') {
    // Moulded corner bumpers and an inset rubber four-way controller.
    b.loft([[46,23,23,z],[54,25,23,z],[61,22,20,z],[63,18,17,z]],l.hood,.38);
    b.box(-8,64.2,z-2,11.2,2.4,4.1,l.seat);b.box(-8,64.3,z-2,4.1,2.5,11.2,l.seat);
    for(const [x,d,k] of [[8,1,l.trim],[13,-5,l.deck]]) b.loft([[63,3.1,3.1,z+d,x],[65.5,2.9,2.9,z+d,x]],k,.46);
    for(const s of [-1,1]) b.loft([[35,7.8,13,front,s*19],[45,7.5,13,front-1,s*19],[48,5.4,10,front-3,s*19]],l.keel);
  } else if(id==='pickleball') {
    b.loft([[46,21,33,z],[53,21.5,33,z],[59,17.4,27,z],[61,14.5,24,z]],l.hood,.22);
    // Regulation court linework wraps the long shallow bonnet.
    b.line([[-11,61.7,z-17],[-11,61.7,z+17],[11,61.7,z+17],[11,61.7,z-17],[-11,61.7,z-17]],1.3,1.3,ivory);
    for(const d of [-6,6]) b.rod([-11,61.7,z+d],[11,61.7,z+d],1.3,1.35,ivory);
    b.rod([0,61.7,z-17],[0,61.7,z-6],1.2,1.35,ivory);
    b.rod([0,61.7,z+6],[0,61.7,z+17],1.2,1.35,ivory);
    b.loft([[38,8.5,15,front],[48,7,12,front],[52,4,8.2,front-1]],l.lip);
    for(const [x,d] of [[0,-4],[2,1],[-1.4,4]]) b.box(x,52.35,front-1+d,1.8,.7,1.8,l.keel);
  } else if(id==='realtor') {
    // Runabout wood inlays, brass strakes and a raked two-pane windscreen.
    b.loft([[46,24,31,z],[52,24,30,z],[56,21.5,27,z]],l.hood);
    for(let i=-3;i<=3;i++) b.box(i*4.8,56.7,z,4,1.2,41-Math.abs(i)*2,i%2?'#b17b56':'#ca9972');
    for(const s of [-1,1]){
      b.box(s*10.7,66,z-20,20.5,14.3,2.4,'#81aba7',.34,s*.10);
      b.box(s*10.7,73,z-17.6,21,1.8,2.6,silver,.34,s*.10);
      b.box(s*20.3,65.6,z-20,1.7,15.5,2.8,silver,.34,s*.10);
      b.rod([s*19,48,front-6],[s*11,41,front+11],2.4,2.2,l.lip);
    }
    b.loft([[40,8,12,front],[46,7,11,front],[48.5,5,8,front-1]],l.trim);
  } else if(id==='charter') {
    // Raised baitwell forward of the handlebars leaves the stern clear for boarding.
    b.loft([[47,21,24,z],[62,21.4,24,z]],l.keel,.23);
    b.loft([[62,22,25,z],[66,22,25,z],[67.4,20.4,23.3,z]],l.hood,.2);
    recessed(b,0,67.4,z,17,17,'#96a799','#bac4ac');
    for(const s of [-1,1]){
      b.box(s*9,62.5,z+24.1,4.2,5.8,2.4,charcoal);
      cleat(b,s*27,43,front-3);
    }
    b.line([[-12,69.7,z-12],[12,69.7,z+12]],1.3,1.4,l.keel);
    b.line([[12,69.7,z-12],[-12,69.7,z+12]],1.3,1.4,l.keel);
  } else if(id==='euro') {
    // Removable service bonnet with matched Torx bosses and parallel vent banks.
    b.loft([[46,22.4,34,z],[54,23,33,z],[62,18.3,28,z],[64,16,25,z]],l.hood,.19);
    recessed(b,0,64,z,13.5,21,l.keel,silver);
    for(const s of [-1,1]) {
      for(let i=-2;i<=2;i++) b.box(s*7.2,66.8,z+i*5,7.1,1.6,1.8,l.trim,0,s*.15);
      for(const d of [-21,21]){
        b.loft([[64,1.65,1.65,z+d,s*13],[65.3,1.6,1.6,z+d,s*13]],silver,.44);
        b.box(s*13,65.5,z+d,1.6,.5,.5,charcoal);
      }
      b.rod([s*22,45,front-7],[s*9,43,front+12],2.1,1.8,l.lip);
    }
    b.loft([[39,6.2,15,front],[48,6,13,front-3],[51,3.8,9,front-4]],l.trim);
  } else {
    // Scuffed rental bonnet, lashing points and a wired throttle governor.
    b.loft([[47,23.6,27,z],[54,24,26,z],[60,21,23,z]],l.hood);
    recessed(b,0,60,z,12,15,ivory,l.trim);
    // Top-facing rental number.
    for(const [j,row] of eight.entries()) for(const [i,k] of Array.from(row).entries())
      if(k==='x') b.box((i-2)*2.5,62,z+(j-3)*2.5,2.55,.7,2.55,l.keel);
    for(const s of [-1,1]) {
      b.loft([[35.5,8.7,14,front,s*19],[43.7,8.7,14,front,s*19],[46,6.4,11,front,s*19]],rubber);
      for(let i=0;i<3;i++) b.box(s*20,46.4,front+i*2,5.6,.7,1, i===1?l.lip:'#9e9a91',0,s*.37);
    }
    b.box(17,92,38.8,7.5,7,5.6,l.lip);
    b.box(17,92,35.6,4.8,3.6,1.2,charcoal);
    b.line([[20,94,38],[24,94,38],[25,97,38],[23,98,38]],1.1,1.1,'#b55e4b');
  }
}
export function buildCustomSki(modelId) {
  const id=modelId.startsWith('euro-')?'euro':modelId, l=craft[id], tandem=id==='couple', b=new Batch();
  const profile=outlineHull(b,l,id);
  runningBoards(b,l,tandem);
  cushion(b,l,-14,tandem?35:40,72,15);
  hood(b,l,id);bars(b,l,id);
  if(tandem) {
    // Rear saddle centres on the passenger's hips at z=-83, with elbow-height rails.
    cushion(b,l,-84,35,78,15.5,true);
    for(const s of [-1,1]){
      b.line([[s*23,51,-50],[s*30,79,-52],[s*30,87,-54],[s*30,87,-74],
        [s*28,80,-97],[s*23,53,-104]],4.2,4.4,silver);
      b.rod([s*30,87,-51.5],[s*30,87,-64],5,5.1,l.seat);
      b.line([[s*15,66,-113],[s*17,63,-130],[s*20,46,-134]],3.3,3.5,l.lip);
    }
  } else {
    for(const s of [-1,1]) b.line([[s*16,49,-49],[s*18,53,-59],[s*16,54,-69]],3.5,4,l.trim);
    b.rod([-16,54,-69],[16,54,-69],4,4.1,l.trim);
  }
  for(const s of [-1,1]){
    const x=s*(l.beam-7);
    if(id==='charter'){
      b.limb([x,30,-64],[x+s*1.5,52,-70],[[0,3.1,3.1],[1,3.8,3.8]],silver);
      b.loft([[51.8,2.2,2.3,-70,x+s*1.5],[52.6,2.2,2.3,-70,x+s*1.5]],charcoal);
    } else if(id==='springbreaker') {
      for(const z of [-55,-30]) b.box(x+s*.8,36.4,z,8,7.2,15.3,rubber,0,0,s*.03);
    } else if(id==='influencer'||id==='pickleball') {
      b.loft([[29,4.8,17,-65,x],[40,4.6,13,-65,x],[48,2.2,6,-69,x]],l.hood);
    } else if(id==='realtor'||id==='cafecito') cleat(b,x,37,-52);
  }
  // The race applies a transom flare to the legacy shell by name. These hulls
  // include their final stern shape, and carry rider contact surfaces aft.
  const mesh=b.mesh('Authored hull and fittings');
  mesh.geometry.userData.raceHull=profile;
  if(id==='ipadkid') mesh.geometry.scale(.78,.78,.78);
  return mesh;
}
