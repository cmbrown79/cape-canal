import * as T from '../vendor/three.module.js';
import {oldWaterRules,oldWaterGreenSeconds} from './old-water-race.js';
import {morettiJobs} from './moretti-wardrobe.js';
import {makeRider} from './cast.js';
import {Batch} from './cast-mesh.js';
import {raceChannelAt} from './race.js';
import {frontRival} from './race-instruments.js';
import {crossingStructure} from './crossing-collision.js';
import {wedgeHeight} from './ramp-ride.js';
import {roster,festivalGuest} from './roster.js';
import book from '../data/book.json' with {type:'json'};

const itemNames={cafecito:'Cafecito',doble:'Cafecito doble',citrus:'Citrus Cell',stink:'Stink Bomb'};
const price='Tow · Held item + '+Math.round(book.courtesy.superFractionOfFullBar*100)+'% SUPER';
const smooth=T.MathUtils.smoothstep;

function entrant(rider,festival) {
  const id=rider.id;
  const guest=festival && id==='euro' && festivalGuest(rider.variant);
  if(guest)return {id:guest.modelId,name:guest.name,odds:book.unlistedOdds};
  return book.board.find(row=>row.id===id) ??
    {id,name:roster.find(row=>row.id===id)?.name??id,odds:book.unlistedOdds};
}
export function oddsSlip(state) {
  const field=state.rivals??[state.rival];
  const festival=field[0].id==='euro';
  const entries=[state,...field].map(r=>entrant(r,festival));
  if(festival && entries[0].id===entries[1].id)entries[0].name+=' (you)';
  const pick=entries.reduce((best,row)=>row.odds<best.odds?row:best);
  const lines=field.length>1?entries:book.board.concat(entries.filter(e=>!book.board.some(row=>row.id===e.id)));
  return {entries,pick,board:lines.map(row=>row.name.toUpperCase()+' '+row.odds+'-1').join(' · ')};
}
function receipt(e) {
  if(e.exempt)return 'Courtesy tow · No fee';
  return [e.item?(itemNames[e.item]??e.item)+' taken':'',e.superTaken?'−'+Math.round(100*e.superTaken)+'% SUPER':'',
    e.tab?'On your tab at the Moretti Motel':''].filter(Boolean).join(' · ');
}
export function classifiedBook(state) {
  const {entries,pick}=oddsSlip(state);
  const winner=state.place===1?entries[0]:entries[1+(state.rivals?.indexOf(frontRival(state))??0)];
  return {pick,winner,quote:winner===pick?'“As posted.”':'“That was the morning line.”'};
}
export function motelReceipts(state) {
  if(state.cleanDuel)return [];
  return state.events.filter(e=>e.kind==='official-citation' && e.actor==='player').map(e=>({
    number:e.incident, site:e.site, time:e.time, charge:receipt(e), tab:e.tab
  }));
}
export function bookResults(state) {
  if(state.cleanDuel)return [['Old water',state.place===1?'You won the final':classifiedBook(state).winner.name+' wins']];
  const {pick,winner,quote}=classifiedBook(state);
  const rows=[["Moretti’s pick",pick.name+' · '+pick.odds+'-1'],
    ['Official result',winner.name+' wins. '+quote]];
  const citations=motelReceipts(state);
  for(const e of citations) rows.push(['Motel receipt #'+e.number,e.charge+' · Signed S. Moretti']);
  const tab=citations.reduce((total,e)=>total+e.tab,0);
  if(tab) rows.push(['Motel tab',tab+' courtesy '+(tab===1?'call':'calls')]);
  return rows;
}

// The patrol craft has a flat standing well, with the winch and fairlead aft.
// Its positive local Z is the bow, the same frame as the existing cast.
function patrolSki() {
  const b=new Batch();
  b.loft([[-16,26,79,1],[-5,46,112,4],[14,51,126,7],[24,48,121,8]],'#243748',.35);
  b.loft([[17,51,126,7],[23,51,125,7]],'#daa958',.35);
  b.loft([[23,48,121,8],[32,43,105,6]],'#f1e8ca',.36);
  b.loft([[32,32,44,61],[51,28,35,57],[58,21,25,54]],'#f4eedc');
  b.box(0,33,-10,66,4,89,'#33494a');
  for(const side of [-1,1]){
    b.box(side*35,37,-26,4,9,68,'#d8c29c');
    b.rod([side*13,49,49],[side*24,73,34],4,4,'#3e4448');
    b.box(side*25,72,34,11,4,5,'#313c3d');
    b.box(side*13,49,-72,5,29,8,'#777c71');
    b.box(side*12,57,68,20,8,9,side<0?'#529cc0':'#ce5d54');
  }
  for(let i=0;i<8;i++) b.box(0,35,-48+i*8,56,2,2,'#68756b');
  b.rod([-16,50,-72],[16,50,-72],14,15,'#eab654');
  return b.mesh('Sheriff patrol ski and tow winch');
}

function signTexture(words) {
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=224;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#172e32';ctx.fillRect(0,0,512,224);
  ctx.strokeStyle='#f5c660';ctx.lineWidth=11;ctx.strokeRect(8,8,496,208);
  ctx.textAlign='center';ctx.fillStyle='#f6d572';ctx.font='bold 32px sans-serif';
  ctx.fillText('SHERIFF  ★  MORETTI',256,62);
  ctx.fillStyle='#fff5db';ctx.font='900 67px sans-serif';ctx.fillText(words,256,159,475);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  return map;
}

function officialRig(boundary=false) {
  const craft=new T.Group();craft.name='Sheriff Moretti on duty';craft.scale.setScalar(1.48);
  const sal=makeRider('moretti',{wardrobe:morettiJobs[boundary?'boundary-start':'grid']});sal.position.set(0,.35,-.10);
  craft.add(patrolSki(),sal);
  const hand=sal.getObjectByName('Hand 1'), signal=new T.Group();hand.add(signal);
  const flag=new Batch();
  flag.rod([0,-24,0],[0,95,0],3,3,'#d1c19c');
  for(let row=0;row<4;row++) for(let col=0;col<6;col++)
    flag.box(5+col*10,91-row*10,2*Math.sin(col*.8),10.1,10.1,2.5,(row+col)%2?'#253039':'#f4eace');
  const cloth=flag.mesh('Circuit start flag');
  const shoulder=sal.getObjectByName('Shoulder 1');
  if(boundary){signal.add(cloth);return {craft,sal,signal,cloth,shoulder};}
  const pole=new Batch();
  // Open, twin-column tree on a dogleg mast. Daylight shows through between
  // the lamps and the stem rises clear of the uniform and citation board.
  pole.line([[0,-18,0],[0,40,0],[24,65,0],[24,204,0]],5,6,'#cbb57e');
  const tree=pole.mesh('Handheld drag light tree'), bulbs=[];
  const lens=new T.CylinderGeometry(.123,.123,.052,16);
  lens.rotateX(Math.PI/2);
  const sockets=new Batch();
  for(let row=0;row<4;row++){
    const y=185-row*32;
    sockets.box(24,y,-3,68,7,8,'#6a6c5d');
    const mat=new T.MeshBasicMaterial();bulbs.push(mat);
    for(const side of [-1,1]){
      const x=24+side*23;
      sockets.rod([x,y,-9],[x,y,5],30,30,'#26302c');
      sockets.box(x,y+14,7,33,4,19,'#38423b');
      const bulb=new T.Mesh(lens,mat);
      bulb.name='Grid lens '+row+' '+side;
      bulb.position.set(x*.01,y*.01,.078);tree.add(bulb);
    }
  }
  for(const x of [1,47])sockets.box(x,204,0,27,6,9,'#f8e8b8');
  tree.add(sockets.mesh('Lamp hoods and stage bars'));
  const placard=new T.Group(),spar=new Batch();
  spar.rod([0,-18,0],[0,80,0],3.6,3.6,'#cdbb8a');
  const board=new T.Mesh(new T.PlaneGeometry(1.65,.72),new T.MeshBasicMaterial({side:T.DoubleSide,map:signTexture('FINAL STRETCH')}));
  board.position.set(.15,.98,0);
  placard.add(spar.mesh('Signal staff'),board);
  signal.add(tree,cloth,placard);
  return {craft,sal,signal,tree,cloth,placard,bulbs,shoulder};
}

// A recognisable confiscated item travels from the ski to the clipboard.
// Empty-handed riders get a paper receipt, including a tab if the gauge is dry.
function feeToken(item) {
  const b=new Batch();
  if(item==='cafecito'||item==='doble'){
    b.loft([[0,11,10],[6,14,12],[24,15,13],[28,13,12]],'#f4eee0');
    b.loft([[26,12,11],[28,12,11]],'#673d2b');
    b.line([[12,21,0],[21,22,0],[22,10,0],[13,8,0]],4,4,'#fff1ce');
    if(item==='doble') b.box(0,8,13,17,3,2,'#ba6942');
  } else if(item==='citrus'){
    b.loft([[0,10,9],[3,12,10],[29,12,10],[32,10,9]],'#ff9629');
    b.box(0,15,11,13,5,2,'#fff3a8',0,0,.55);b.box(0,32,0,14,3,12,'#b7beb9');
  } else if(item==='stink'){
    b.loft([[0,7,7],[6,15,13],[20,17,15],[29,10,9],[32,5,5]],'#637939');
    b.line([[0,31,0],[3,40,0],[10,42,0]],4,4,'#e4b15b');
  } else {
    b.box(0,15,0,23,31,2,'#fff1c5');
    for(let i=0;i<3;i++)b.box(0,22-i*6,1.3,15-i*2,2,1,'#405866');
  }
  return b.mesh('Courtesy contribution');
}

// Truck right on narrow grids so the nearer pirate clears the patrol ski's
// sight line. The chase resumes its ordinary position smoothly after green.
export function frameOfficialGrid(camera,state,phase) {
  if(camera.aspect>=1 || !['idle','countdown','racing'].includes(phase)) return;
  const weight=phase==='racing'?1-smooth(state.time,0,1.1):1;
  if(weight<=0)return;
  camera.translateX((state.cleanDuel?1.35:1.65)*weight);
  camera.translateZ((state.cleanDuel?2.30:1.70)*weight);
}

// Shared cast geometries and vertex-painted materials live in the cast cache.
// Only the craft, flags, line, tokens and their private materials belong here.
function retireOfficial(root,rig,dom=[]) {
  const geometries=new Set(), materials=new Set();
  rig.signal.removeFromParent();rig.sal.removeFromParent();root.add(rig.signal);
  root.traverse(node=>{
    if(node.geometry)geometries.add(node.geometry);
    if(node.material?.isMeshBasicMaterial)materials.add(node.material);
    if(node.isInstancedMesh)node.dispose();
  });
  root.removeFromParent();
  for(const geo of geometries)geo.dispose();
  for(const material of materials){material.map?.dispose();material.dispose();}
  for(const el of dom)el.remove();
}

function retireOnExit(dispose){
  const onHide=e=>{if(!e.persisted)close();};
  let retired=false;
  function close(){
    if(retired)return;
    retired=true;globalThis.removeEventListener?.('pagehide',onHide);dispose();
  }
  globalThis.addEventListener?.('pagehide',onHide);
  return close;
}

function boundaryStarter(scene,course){
  const rig=officialRig(true),{craft,sal,cloth,shoulder}=rig;
  const root=new T.Group();root.name='Old-water boundary starter';root.add(craft);scene.add(root);
  const {x,s,heading}=course.circuit.start,sn=Math.sin(heading),cs=Math.cos(heading);
  // Both dimensions are signed in the actual starting-gate frame. The
  // whole patrol craft lies behind the plane, outside both starting boxes.
  const along=-2.65,across=2.50;
  craft.position.set(x+along*sn+across*cs,0,-s-along*cs+across*sn);
  craft.rotation.y=-heading+.30;
  let status={job:'old-water',visible:false};
  root.visible=false;
  const dispose=retireOnExit(()=>retireOfficial(root,rig));
  return {dispose,frameTow(){},snapshot:()=>({...status}),update(st,phase,remaining,preview){
    const countdown=phase==='countdown', green=phase==='racing' && st.time<oldWaterGreenSeconds;
    root.visible=!preview && (phase==='idle'||countdown||green);
    if(root.visible){
      sal.userData.animate(st.waveTime);
      shoulder.rotation.z+=.36;
      cloth.rotation.z=green?-.92:.12*Math.sin(3*st.waveTime);
    }
    status={job:root.visible?'boundary-start':'old-water',visible:root.visible,
      wardrobe:root.visible?sal.userData.wardrobe:null,boundary:true,along,across,
      x:craft.position.x,s:-craft.position.z,line:false,feeIcon:false,citation:null,
      beat:root.visible?(green?'GO':countdown?String(Math.max(1,Math.ceil(remaining))):'stage'):null};
  }};
}

export function createRaceOfficial(scene,course) {
  if(oldWaterRules(course))return boundaryStarter(scene,course);
  const root=new T.Group();root.name='Race official';scene.add(root);
  const rig=officialRig(),{craft,sal,tree,cloth,placard,bulbs,shoulder}=rig;root.add(craft);
  const ramp=course.raceDressing?.objects?.find(o=>o.kind==='ramp' && o.required);
  const crossing=crossingStructure(course);
  const links=40;
  const rope=new T.InstancedMesh(new T.CylinderGeometry(.068,.068,1,8),new T.MeshBasicMaterial(),links);
  rope.name='Moretti tow line';root.add(rope);
  rope.frustumCulled=false;
  for(let i=0;i<links;i++)rope.setColorAt(i,new T.Color(i%5===0?0x72472a:0xffc85b));
  const strand=Array.from({length:links+1},()=>new T.Vector3());
  const contacts=[],link=new T.Object3D(),probe={heading:0,pitch:0};
  const tokens=new Map(), start=new T.Vector3(), end=new T.Vector3(), delta=new T.Vector3(), up=new T.Vector3(0,1,0);
  const aim=new T.Vector3(),eye=new T.Vector3(),rescueMatrix=new T.Matrix4(),rescueRotation=new T.Quaternion();
  const parentRotation=new T.Quaternion(),faceGrid=new T.Quaternion();
  const clip=sal.getObjectByName('Hand -1');
  const ticker=document.createElement('div'), odds=document.createElement('strong'), pickLine=document.createElement('span');
  const till=document.createElement('small');till.textContent='Moretti Motel · '+book.register;
  ticker.className='official-book';ticker.append(till,odds,pickLine);
  document.getElementById('guide').append(ticker);
  const call=document.createElement('div');call.className='official-call';call.setAttribute('role','status');
  document.querySelector('.race-messages').append(call);
  const style=document.createElement('link');style.rel='stylesheet';style.href=new URL('./race-official.css',import.meta.url).href;
  document.head.append(style);
  let history,gridX,gridHeading,seenLap,finalUntil,wrongSince,slip,token,activeFee;
  let status={job:'clear'};
  function drawTowLine(target,site){
    start.set(0,.56,-.74);craft.localToWorld(start);
    end.set(target.x-Math.sin(target.heading)*1.25,target.y+.54-1.25*Math.sin(target.pitch),-target.s+Math.cos(target.heading)*1.25);
    contacts.length=0;
    for(let i=0;i<=links;i++){
      const p=strand[i].lerpVectors(start,end,i/links);
      if(site==='road' && i>0 && i<links){
        probe.x=p.x;probe.s=-p.z;
        let floor=crossing.hullTop(probe);
        if(ramp && probe.s>=ramp.s && probe.s<=ramp.s+ramp.length && Math.abs(p.x-ramp.x)<=ramp.width/2+.1)
          floor=Math.max(floor,wedgeHeight(ramp,probe.s,p.x));
        p.y=Math.max(p.y,floor+.19);
      }
      // A taut line bends only where a high point of the deck supports it.
      while(contacts.length>=2){
        const a=contacts.at(-2),b=contacts.at(-1);
        if((strand[b].y-strand[a].y)*(i-b)>(p.y-strand[b].y)*(b-a))break;
        contacts.pop();
      }
      contacts.push(i);
    }
    for(let k=1;k<contacts.length;k++){
      const a=contacts[k-1],b=contacts[k];
      for(let j=a+1;j<b;j++)strand[j].y=T.MathUtils.lerp(strand[a].y,strand[b].y,(j-a)/(b-a));
    }
    for(let i=0;i<links;i++){
      const a=strand[i],b=strand[i+1];
      delta.subVectors(b,a);
      link.position.lerpVectors(a,b,.5);link.scale.y=delta.length()+.012;
      link.quaternion.setFromUnitVectors(up,delta.normalize());link.updateMatrix();
      rope.setMatrixAt(i,link.matrix);
    }
    rope.instanceMatrix.needsUpdate=true;rope.visible=true;
  }

  function frameTow(camera,st){
    if(!st.extraction || !root.visible)return;
    const age=st.time-st.extraction.started;
    const weight=smooth(age,0,.28)*(1-smooth(age,1.94,2.2));
    if(weight===0)return;
    const dx=craft.position.x-st.x,dz=craft.position.z+st.s,span=Math.hypot(dx,dz)||1;
    aim.set(st.x+dx*.5,(st.y+craft.position.y)*.5+1.1,-st.s+dz*.5);
    // Look across both skis from the wet flank, keeping the wedge behind
    // the patrol ski. Fit their separation at the actual camera aspect.
    const distance=Math.max(9,(span*.59+2.7)/(Math.tan(camera.fov*Math.PI/360)*camera.aspect));
    const side=Math.sign(dx)||1;
    let sideOffset=side*Math.max(.4,Math.abs(dz)/span)*distance;
    const bank=raceChannelAt(course,-aim.z);
    if(bank)sideOffset=T.MathUtils.clamp(aim.x+sideOffset,bank.left+.55,bank.right-.55)-aim.x;
    eye.set(aim.x+sideOffset,aim.y+4.8+span*.10,aim.z-Math.sqrt(Math.max(4,distance**2-sideOffset**2)));
    rescueRotation.setFromRotationMatrix(rescueMatrix.lookAt(eye,aim,up));
    camera.position.lerp(eye,weight);camera.quaternion.slerp(rescueRotation,weight);
  }
  function update(st,phase,remaining,preview,aspect=1.6) {
    if(history!==st.events){
      history=st.events;gridX=st.loop?course.circuit.start.x:raceChannelAt(course,st.startS)?.center??st.x;
      gridHeading=course.circuit?.start.heading??st.heading;
      seenLap=1;finalUntil=-1;wrongSince=null;slip=oddsSlip(st);
      odds.textContent=slip.board;
      pickLine.textContent='Moretti picks '+slip.pick.name+' '+slip.pick.odds+'-1 · '+(st.id==='king-carlos'?'Courtesy tow':price);
    }
    const pre=phase==='idle'||phase==='countdown', live=phase==='racing';
    ticker.hidden=!pre||preview;
    root.visible=!preview && (live || pre);
    const lap=st.loop;
    if(lap && lap.lap!==seenLap) {
      seenLap=lap.lap;
      if(lap.lap===lap.laps) finalUntil=st.time+3.2;
    }
    let wrong=false;
    if(live && lap) {
      const dx=lap.next.x-lap.lastGate.x,ds=lap.next.s-lap.lastGate.s;
      const backwards=Math.hypot(dx,ds)>24 && lap.distance>14 && st.speed>9 &&
        (dx*Math.sin(st.heading)+ds*Math.cos(st.heading))<-.62*Math.hypot(dx,ds);
      if(!backwards)wrongSince=null;
      else wrongSince??=st.time;
      wrong=lap.returning || (wrongSince!==null && st.time-wrongSince>.85);
    }
    const target=st.extraction?st:st.rival.extraction?st.rival:st.rivals?.find(r=>r.extraction);
    const fee=target?.extraction, release=live && !target && st.time<1.45;
    const fromGrid=st.atlasCursor?.routeM??Math.abs(st.s-st.startS);
    const moored=live && st.time>=1.45 && seenLap===1 && fromGrid<25;
    const final=live && lap && st.time<=finalUntil;
    let job='clear';
    if(root.visible) {
      if(fee) job='tow';
      else if(wrong) job='wrong-way';
      else if(final) job='final-stretch';
      else if(pre || release) job='grid';
      else if(moored) job='moored';
    }
    const beat=pre?(phase==='countdown'?String(Math.max(1,Math.ceil(remaining))):'stage'):'GO';
    craft.visible=job!=='clear';rope.visible=false;
    if(token)token.visible=false;
    let notice='';
    if(job==='grid'||job==='moored') {
      const leave=live?smooth(st.time,0,1.45):0;
      const portrait=aspect<1, bob=.045*Math.sin(st.waveTime*3.2);
      if(st.atlasCursor){
        // Atlas starts can point in any direction. Use the surveyed grid
        // frame for the flag and the nearby waiting post.
        const ahead=portrait?10+2*leave:5.2+2.3*leave;
        const across=portrait?4.7+1.4*leave:5.8+1.5*leave;
        const sn=Math.sin(gridHeading), cs=Math.cos(gridHeading);
        craft.position.set(gridX+ahead*sn+across*cs,bob,-st.startS-ahead*cs+across*sn);
        craft.rotation.y=-gridHeading-.33+.25*leave;
      }else{
        const ahead=portrait?13.5:8, station=st.startS+ahead+3.8*leave;
        const bank=raceChannelAt(course,station);
        const base=gridX+ahead*Math.sin(gridHeading)+(portrait?5.8:7.3);
        const x=bank?T.MathUtils.lerp(Math.min(bank.right-1.3,base),bank.right-1.3,leave):base+7.5*leave;
        craft.position.set(x,bob,-station);
        craft.rotation.y=.25+leave*1.30;
      }
    } else if(job==='tow'){
      const age=st.time-fee.started, approach=1-smooth(age,0,.46);
      let station=target.s+1.8;
      if(fee.site==='road') {
        const [south,north]=course.crossing.gapS;
        station=fee.safeS>north?Math.max(target.s+4,north+4):Math.min(target.s-4,south-4);
      }
      const bank=raceChannelAt(course,station);
      const side=fee.site==='pool'?Math.sign(fee.safeX-target.x)||1:Math.sign(fee.safeX-(ramp?.x??bank?.center??0))||1;
      let x=target.x+side*(5.2+2.5*approach);
      if(fee.site==='road' && ramp && fee.safeS<course.crossing.gapS[0]){
        const flank=ramp.x+side*(ramp.width/2+2.6);
        x+=side*Math.max(0,(flank-x)*side)*smooth(station,ramp.s-9,ramp.s-2);
      }
      if(bank)x=T.MathUtils.clamp(x,bank.left+2.2,bank.right-2.2);
      craft.position.set(x,.03*Math.sin(st.waveTime*4),-station);
      craft.rotation.y=Math.atan2(x-target.x,craft.position.z+target.s);
      if(age>.21)drawTowLine(target,fee.site);
      if(activeFee!==fee) {
        const kind=fee.item??'receipt';
        if(!tokens.has(kind)){
          const mesh=feeToken(kind);
          mesh.visible=false;mesh.scale.setScalar(2.65);
          root.add(mesh);tokens.set(kind,mesh);
        }
        token=tokens.get(kind);activeFee=fee;
      }
      if(age>.32 && !fee.exempt){
        const t=smooth(age,.32,1.42);
        token.visible=true;
        start.set(target.x,target.y+1.15,-target.s);clip.getWorldPosition(end);
        token.position.lerpVectors(start,end,t);token.position.y+=Math.sin(t*Math.PI)*2;
        token.rotation.y=st.time*3;
      }
      if(target===st) notice=age<.48?(fee.site==='road'?'Canal traffic. Public road.':'Private pool. Public record.') :
        'Citation #'+fee.incident+' · '+receipt(fee);
    } else if(job==='final-stretch'||job==='wrong-way') {
      const across=3.4, ahead=12;
      const station=st.s+Math.cos(st.heading)*ahead-Math.sin(st.heading)*across;
      const bank=raceChannelAt(course,station);
      const x=st.x+Math.sin(st.heading)*ahead+Math.cos(st.heading)*across;
      craft.position.set(bank?T.MathUtils.clamp(x,bank.left+1.3,bank.right-1.3):x,.05*Math.sin(st.waveTime*3),-station);
      craft.rotation.y=Math.atan2(st.x-craft.position.x,-st.s-craft.position.z);
      notice=wrong?'Wrong way. Back to the flags.':'Final stretch!';
    }
    if(craft.visible){
      sal.userData.setWardrobe(morettiJobs[job]);
      sal.userData.animate(st.waveTime);
      shoulder.rotation.z+=job==='grid'?.36+.18*Math.sin(st.waveTime*4):job==='final-stretch'?.58:0;
      tree.visible=job==='grid'&&!lap;cloth.visible=job==='grid'&&!!lap;
      if(tree.visible){
        // Counter the animated wrist so the lenses stay upright and face
        // the two starting boxes even as the marshal raises his arm.
        tree.parent.getWorldQuaternion(parentRotation);
        const bearing=Math.atan2(gridX+1.1-craft.position.x,-st.startS-craft.position.z);
        faceGrid.setFromAxisAngle(up,bearing);
        tree.quaternion.copy(parentRotation.invert()).multiply(faceGrid);
      }
      cloth.rotation.z=live?-.92:Math.sin(st.waveTime*4)*.15;
      placard.visible=job==='final-stretch';
      bulbs.forEach((m,i)=>m.color.setHex((i===3?beat==='GO':beat===String(3-i))?(i===3?0x85ff8b:0xffbf3d):0x514940));
    }
    const signed=job==='tow' && target===st && st.time-fee.started>=.48;
    const message=signed?notice+' · Signed S. Moretti':notice?'Moretti · '+notice:'';
    call.hidden=!message;
    if(call.textContent!==message)call.textContent=message;
    status={job,beat:job==='grid'?beat:null,visible:root.visible&&craft.visible,wardrobe:craft.visible?sal.userData.wardrobe:null,boundary:false,line:rope.visible,
      feeIcon:!!token?.visible,x:craft.position.x,s:-craft.position.z,pick:slip.pick.id,
      citation:fee?{...fee}:null};
  }
  const dispose=retireOnExit(()=>retireOfficial(root,rig,[ticker,call,style]));
  return {update,frameTow,dispose,snapshot:()=>({...status})};
}
