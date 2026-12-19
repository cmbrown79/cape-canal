import {boardingDeckY,seawallCapY} from './canal-levels.js';
import {sweepHull} from './solid-contact.js';

// Static fixtures in metres. Frames use draw-space X/Z and Three's Y rotation.
// Race station is -Z, and race yaw is measured from increasing station.
export const commercialGrade = 1.38;

function footprint(frame,id,kind,x,z,width,length,topY) {
  const cos=Math.cos(frame.yaw),sin=Math.sin(frame.yaw);
  return {id,kind,x:frame.x+x*cos+z*sin,s:-frame.z+x*sin-z*cos,
    width,length,yaw:-frame.yaw,topY};
}

// Both consumers use the display shoreline, including the adjoining Highlander
// water. The racing channel's left/right sample can be a different bank here.
export function commercialBerths(course) {
  const berths=[];
  for(const [side,z,len,depth,style] of course.commercial?.layout?.docks??[]) {
    const ring=course.polygons[0],hits=[];
    for(let j=1;j<ring.length;j++) {
      const a=ring[j-1],b=ring[j];
      if((a[1]>z)!==(b[1]>z)) hits.push(a[0]+(b[0]-a[0])*(z-a[1])/(b[1]-a[1]));
    }
    if(hits.length<2) continue;
    const x=side>0?Math.max(...hits):Math.min(...hits),yaw=side>0?-Math.PI/2:Math.PI/2;
    const id=course.id+'-berth-'+(side>0?'east':'west')+'-'+(-z);
    berths.push({id,frame:{x,z,yaw},len,depth,style});
  }
  return berths;
}

// A box or vertical pile bearing a contact label contributes its physical
// outline. Individual planks share the continuous top of their supporting bed.
export function commercialBerthParts({frame:f,len,depth,style},draw,rect) {
  const deck=style==='lift'?1.12:depth;
  const deckTop=boardingDeckY-commercialGrade;
  const boardHeight=.115,boardY=deckTop-boardHeight/2;
  const box=(label,kind,x,y,z,w,h,d,color,top=y+h/2)=>{
    draw?.box(f,x,y,z,w,h,d,color);
    if(label) rect?.(label,kind,x,z,w,d,commercialGrade+top);
  };
  const pile=(label,kind,x,z,bottom,top,r,color,outlineRadius=r)=>{
    draw?.pipe(f,[x,bottom,z],[x,top,z],r,color);
    if(label) rect?.(label,kind,x,z,2*outlineRadius,2*outlineRadius,commercialGrade+top);
  };
  box('deck','dock',0,deckTop-boardHeight-.13,deck*.46,len,.26,deck+.32,0x7b7664,deckTop);
  if(draw) {
    const boards=Math.ceil(len/.34);
    for(let i=0;i<boards;i++) draw.box(f,(i+.5)*len/boards-len/2,boardY,deck*.46,
      len/boards-.019,boardHeight,deck+.31,[0xb4a68a,0xa79c84,0xb9ad90,0xafa38b][i%4]);
  }
  box('fascia','dock',0,deckTop-.15,deck+.03,len+.13,.21,.14,0x918774);
  for(const a of [-1,1]) {
    const x=a*(len/2-.24),collarRadius=.151;
    for(const [i,z] of [deck-.11,style==='lift'?depth-.18:.04].entries()) {
      pile(null,null,x,z,-2.1,.29,.14,0x736d57);
      pile(null,null,x,z,-1.42,-1.14,collarRadius,0x464f3f);
      pile('pile-'+a+'-'+i,'piling',x,z,.28,.363,.15,0xb0a68e,collarRadius);
    }
  }
  if(style!=='lift') {
    box('cleat','dock',len*.29,deckTop+.055,deck*.62,.35,.11,.09,0x676f6c);
    return;
  }
  const mid=(deck+depth)*.5,w=Math.max(.95,Math.min(1.92,depth-deck-.26)),l=Math.min(6.1,len-.85);
  box('cradle','lift',0,-.80,mid,l*.88,.34,w*.72,0x818c86);
  box('hull','lifted-boat',0,-.55,mid,l,.29,w,0xdbded0);
  box('rubrail','lifted-boat',0,-.505,mid+w*.50,l*.84,.104,.05,0x436d80);
  box('gunwale','lifted-boat',0,-.36,mid,l*.84,.14,w*.9,0xe6e3d2);
  box('windscreen','lifted-boat',-l*.15,-.20,mid,l*.40,.26,w*.70,0x53747b);
  box('motor','lifted-boat',-l*.42,-.42,mid,.40,.51,.54,0x485655);
  for(const a of [-1,1]) {
    const x=a*len*.34;
    pile('guide-'+a,'lift',x,depth-.19,-.69,1.30,.089,0x9ba79f);
    // The lift arm is overhead. A ski can travel beneath its open span.
    draw?.pipe(f,[x,1.30,depth-.19],[x,1.30,deck-.17],.086,0xb8c1b3);
    box('winch-'+a,'lift',x,1.18,deck-.11,.30,.28,.34,0x777e75);
  }
}

function bankX(rows,s,key) {
  const i=rows.findIndex(row=>row.s>=s);
  if(i<=0) return (i===0?rows[0]:rows.at(-1))[key];
  const a=rows[i-1],b=rows[i];
  return a[key]+(b[key]-a[key])*(s-a.s)/(b.s-a.s);
}

export function eurekaLandings(course) {
  if(course.commercial || !Number.isFinite(course.crossingS) ||
      !/fresh|eureka|^fw/i.test(course.waterType||course.basin||course.name||'')) return null;
  const rows=course.sections.filter(r=>Number.isFinite(r.left)&&Number.isFinite(r.right)&&r.right-r.left>1);
  if(!rows.length) return null;
  const eastS=Math.min(rows.at(-1).s,Math.max(rows[0].s,course.crossingS+185)),westS=eastS-39;
  const eastX=bankX(rows,eastS,'right')+.35,westX=bankX(rows,westS,'left')+.35;
  const beaconX=bankX(rows,eastS+7,'left')+.55,parts=[];
  function add(id,kind,x,s,y,width,height,length,color) {
    parts.push({id:'eureka-'+id,fixtureId:'eureka-'+id.split('-')[0],kind,x,s,width,length,topY:y+height/2,y,height,color});
  }
  add('east-deck','dock',eastX+.63,eastS,seawallCapY-.12,4.4,.24,4.72,0x907754);
  for(const dx of [-1.32,2.42]) for(const dz of [-2.12,2.12]) {
    add('east-pile-'+dx+'-'+dz,'piling',eastX+dx,eastS-dz,1.29,.135,3.95,.135,0x8b7a62);
    add('east-cap-'+dx+'-'+dz,'piling',eastX+dx,eastS-dz,3.06,.18,.10,.18,0xc5b79d);
  }
  add('west-deck','dock',westX,westS,boardingDeckY-.10,1.7,.2,4.4,0x79634c);
  for(const dz of [-1.8,1.8]) {
    add('west-pile-'+dz,'piling',westX+.6,westS-dz,1.34,.19,3.2,.19,0x655b4d);
    add('west-lamp-'+dz,'housing',westX+.6,westS-dz,3.02,.28,.36,.28,0xffc07f);
  }
  for(const dz of [-2,2]) {
    add('beacon-pile-'+dz,'piling',beaconX,eastS+7-dz,1.12,.21,3.04,.21,0x827450);
    add('beacon-lamp-'+dz,'housing',beaconX,eastS+7-dz,2.82,.23,.36,.23,0x61ddd3);
  }
  return {eastX,eastS,westX,westS,beaconX,parts};
}

export function finishSpan(course,o) {
  if(o.width>3) return o.width;
  const rows=course?.sections;
  if(!rows?.length) return 16;
  const row=rows.find(r=>r.s>=o.s)??rows.at(-1);
  return Math.max(4,row.right-row.left-1.8);
}

// diameter, centre height, height, paint
export const finishProfile=[
  [1.1,.14,.39,0x283239],[.83,.44,.35,0xe7b24f],
  [.17,2.25,4.15,0x728487],[.22,4.38,.14,0xffeed0]
];

export function permanentWaterSolids(course) {
  const solids=eurekaLandings(course)?.parts??[];
  for(const berth of commercialBerths(course)) {
    commercialBerthParts(berth,null,(label,kind,...dims)=>{
      solids.push({...footprint(berth.frame,berth.id+'-'+label,kind,...dims),fixtureId:berth.id});
    });
  }
  for(const o of course.raceDressing?.objects??[]) if(o.kind==='finish') {
    const half=finishSpan(course,o)/2;
    for(const side of [-1,1]) for(const [i,[diameter,y,h]] of finishProfile.entries()) {
      solids.push({id:o.id+'-base-'+side+'-'+i,fixtureId:o.id,kind:i<2?'finish-float':'finish-pylon',
        x:o.x+side*half,s:o.s,width:diameter,length:diameter,topY:y+h/2});
    }
  }
  return solids;
}

// At very low speed a rival can rotate across two separate surfaces in one
// tick. Resolving the second sweep can re-enter the first. Recheck the final
// pose with the same OBB separation, without generating more impulses/damage.
export function settleWaterStructureContact(solids,rider,bankLimit) {
  for(let pass=0;pass<12;pass++) {
    let moved=false;
    for(const o of solids) {
      if(!o.fixtureId) continue;
      const top=o.topY??(o.kind==='lift'?3.45:1.23);
      if(rider.airborne && rider.y-.25>top) continue;
      const hit=sweepHull(o,rider,rider);
      if(!hit) continue;
      rider.x=hit.x;
      rider.s=hit.s;
      rider.x=bankLimit(rider);
      // The bank can absorb part of the separating impulse from an angled
      // chine. Recover its missing normal distance by sliding along station.
      const missing=(hit.x-rider.x)*hit.nx;
      if(missing>0 && Math.abs(hit.ns)>.001) {
        rider.s+=Math.max(-.20,Math.min(.20,missing/hit.ns));
        rider.x=bankLimit(rider);
      }
      moved=true;
    }
    if(!moved) return;
  }
}
