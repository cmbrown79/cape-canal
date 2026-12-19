import survey from '../data/authoring/eureka-residential-docks.json' with {type:'json'};

import {boardingDeckY, seawallCapY, drawSeawall} from './canal-levels.js';

export const residentialDockFixtures=survey.fixtures;
export const residentialDockSolids=residentialDockFixtures.flatMap(fixture=>
  fixture.solids.map(solid=>({...solid,fixtureId:fixture.id})));

const byHouse=new Map(residentialDockFixtures.map(fixture=>[fixture.house.s,fixture]));
export function residentialDockForHouse(house) {
  const fixture=byHouse.get(house.s);
  return fixture?.house.x===house.x?fixture:null;
}

// One frame for the occupied rectangles, planting exclusions and visible parts.
// Local u is across the hull, v is forward from stern to bow.
function frame(rect) {
  const cs=Math.cos(rect.yaw),sn=Math.sin(rect.yaw);
  return (u,y,v)=>[rect.x+cs*u+sn*v,y,-rect.s+sn*u-cs*v];
}

const accessRun=2.65,accessWidth=1.18;
export function residentialDockBounds(fixture) {
  const corners=[];
  for(const part of fixture.solids) {
    const point=frame(part),w=part.width/2,l=part.length/2;
    for(const u of [-w,w]) for(const v of [-l,l]) corners.push(point(u,0,v));
    if(part.kind==='dock') {
      for(const v of [-accessWidth/2,accessWidth/2])
        corners.push(point(fixture.bankSide*(w+accessRun),0,v));
    }
  }
  const xs=corners.map(p=>p[0]),zs=corners.map(p=>p[2]);
  return {west:Math.min(...xs),east:Math.max(...xs),north:Math.min(...zs),south:Math.max(...zs)};
}

function joinery(model,rect) {
  const point=frame(rect);
  function face(vertices,tint,tip=tint) {
    model.face(vertices.map(p=>point(...p)),tint,tip);
  }
  function box(u,y,v,w,h,l,tint) {
    const left=u-w/2,right=u+w/2,bottom=y-h/2,top=y+h/2,a=v-l/2,b=v+l/2;
    face([[left,bottom,a],[right,bottom,a],[right,top,a],[left,top,a]],tint);
    face([[right,bottom,b],[left,bottom,b],[left,top,b],[right,top,b]],tint);
    face([[right,bottom,a],[right,bottom,b],[right,top,b],[right,top,a]],tint);
    face([[left,bottom,b],[left,bottom,a],[left,top,a],[left,top,b]],tint);
    face([[left,top,a],[right,top,a],[right,top,b],[left,top,b]],tint);
    face([[left,bottom,b],[right,bottom,b],[right,bottom,a],[left,bottom,a]],tint);
  }
  function post(u,v,r,lo,hi,tint,tip=tint) {
    for(let i=0;i<8;i++) {
      const p=(k,y)=>[u+r*Math.cos(k*Math.PI/4),y,v+r*Math.sin(k*Math.PI/4)];
      face([p(i,lo),p(i+1,lo),p(i+1,hi),p(i,hi)],tint,tip);
      face([[u,hi,v],p(i,hi),p(i+1,hi)],tip);
    }
  }
  function pile(u,v,top,r) {
    post(u,v,r,-1.3,.15,0x3a4835,0x536049);
    post(u,v,r,.15,.44,0x68715b,0x877959);
    post(u,v,r,.44,top,0x807252,0xa3906c);
    post(u,v,r+.015,top,top+.075,0xc4bfa1);
  }
  return {point,face,box,post,pile};
}

function boardingDeck(model,rect,fixture,groundAt,bankAt) {
  const {box,pile,point,face}=joinery(model,rect),w=rect.width,l=rect.length,side=fixture.bankSide;
  const composite=fixture.finish==='composite',level=boardingDeckY;
  const boards=composite?[0xa59d90,0xb6ac98,0xb0a797,0xbcb1a1]:[0xa28b68,0x988361,0xb09a75,0xa89472];
  const fascia=composite?0x8a8273:0x816c51;
  // Planks span the longitudinal stringers. Behind the fascia the actual
  // bearing beams sit on the piles and are visible from the waterline.
  for(const u of [-1,1]) {
    box(u*(w/2-.20),level-.32,0,.16,.33,l-.07,0x6b6050);
    box(u*(w/2-.057),level-.145,0,.114,.28,l,fascia);
  }
  for(const v of [-1,1]) box(0,level-.144,v*(l/2-.053),w-.20,.27,.106,fascia);
  const n=Math.ceil(l/.18),step=l/n;
  for(let i=0;i<n;i++) {
    const v=(i+.5)*step-l/2;
    box(0,level-.038,v,w-.025,.076,step-.010,boards[(i*7+Math.floor(i/5))%4]);
  }
  const count=l>6.5?3:2;
  for(let j=0;j<count;j++) {
    const v=(j/(count-1)-.5)*(l-.48);
    box(0,level-.34,v,w-.17,.25,.20,0x78674c);
    for(const k of [-1,1]) pile(k*(w/2-.18),v,k===side?level+.17:level+.44,.132);
  }
  // A replaceable fender and galvanized horn cleats serve the boarding edge.
  box(-side*(w/2-.04),level-.12,0,.074,.092,l-.23,0xc4bcab);
  for(const v of [-l*.36,l*.36]) {
    const u=-side*(w/2-.28);
    box(u,level+.025,v,.13,.05,.32,0x646f6a);
    for(const dz of [-.10,.10]) box(u,level+.073,v+dz,.09,.09,.072,0x646f6a);
    box(u,level+.133,v,.09,.065,.44,0xb8bfb5);
  }
  const length=l+9.6;
  const stations=[];
  for(let j=0;j<=6;j++){
    const s=rect.s+length*(j/6-.5),x=bankAt(s,side);
    stations.push({x,z:-s,nx:side,nz:0,grade:groundAt(x+side*2.1,-s)??seawallCapY});
  }
  drawSeawall(model,stations);
  // The dock boards end just behind the GIS toe. Three treads bring the
  // boarding deck up to the cap, then the walkway follows the dry apron.
  const edge=(bankAt(rect.s,side)-rect.x)*side;
  const run=.78,steps=3;
  for(let j=0;j<steps;j++){
    const y=level+(seawallCapY-level)*(j+1)/steps;
    box(side*(edge-run+run*(j+.5)/steps),y-.085,0,run/steps,.17,accessWidth,boards[j%4]);
  }
  const end=w/2+accessRun, span=end-edge;
  const land=point(side*end,0,0);
  const top=groundAt(land[0],land[2])??seawallCapY,boardsCount=Math.ceil(span/.24);
  const apronGrade=stations[3].grade;
  for(let j=0;j<boardsCount;j++){
    const d=span*(j+.5)/boardsCount;
    const y=d<=.52?seawallCapY:d<=2.1?seawallCapY+(apronGrade-seawallCapY)*(d-.52)/1.58:
      apronGrade+(top-apronGrade)*(d-2.1)/Math.max(.01,span-2.1);
    box(side*(edge+d),y+.025,0,span/boardsCount-.006,.05,accessWidth,boards[j%4]);
  }
}

function liftedBoat(fit,rect,skiff) {
  const {face,box}=fit,w=rect.width*(skiff?.36:.38),l=rect.length*.78;
  const deck=skiff?1.53:1.72,stripe=skiff?0x428c8b:0x345f82;
  // Each station has a chine, sheer and narrowing bow. The stern leaves
  // clearance for its outboard inside the cradle's collision rectangle.
  const sections=[[-.44,.83],[-.27,1],[.15,.98],[.35,.79],[.47,.43],[.50,.045]];
  function ring([v,k]) {
    const sheer=deck+(v>.3?(v-.3)*.90:0);
    return [[-w*k,sheer,v*l],[w*k,sheer,v*l],[w*k*.87,sheer-.29,v*l],
      [w*k*.63,1.02,v*l],[0,.84+Math.max(0,v-.15),v*l],[-w*k*.63,1.02,v*l],[-w*k*.87,sheer-.29,v*l]];
  }
  const hull=sections.map(ring);
  for(let j=1;j<hull.length;j++) {
    const a=hull[j-1],b=hull[j];
    for(let i=0;i<7;i++) {
      const k=(i+1)%7,tint=i===0?0xd6d3bb:i===1||i===6?stripe:0xdedfd2;
      face([a[i],b[i],b[k],a[k]],tint);
    }
  }
  for(const r of [hull[0],hull.at(-1)]) for(let i=1;i<r.length-1;i++) face([r[0],r[i],r[i+1]],0xd9dacc);
  box(0,deck+.035,-l*.10,w*1.62,.07,l*.48,0x817c6a);
  box(0,deck+.18,-l*.27,w*1.52,.28,.33,0xc1b9a0);
  box(0,deck+.33,-l*.30,w*1.52,.23,.10,0xe2dcc7);
  if(skiff) {
    box(0,deck+.29,.04,.57,.56,.59,0xd0cbb9);
    box(0,deck+.70,.26,.59,.31,.08,0x758f91);
    box(.20,deck+.57,-.18,.22,.08,.15,0x343f41);
  } else {
    box(0,deck+.17,l*.10,w*1.62,.34,.39,0xf0e7d2);
    box(0,deck+.45,l*.13,w*1.51,.32,.082,0x68858e);
    box(0,deck+.63,l*.13,w*1.54,.045,.098,0xc8cfc9);
    for(const u of [-w*.73,0,w*.73]) box(u,deck+.45,l*.13,.045,.35,.10,0xcdd1c8);
    for(const u of [-w*.44,w*.44]) box(u,deck+.18,-l*.03,.46,.34,.4,0xe1d6ba);
  }
  box(0,1.18,-l*.49,.28,.85,.28,0x4d5555);
  box(0,1.60,-l*.51,.50,.50,.49,0x35474d);
  box(0,1.70,-l*.51,.51,.062,.50,stripe);
}

function cableLift(model,rect,fixture) {
  const fit=joinery(model,rect),{box,pile,post}=fit;
  const w=rect.width,l=rect.length,x=w/2-.18,z=l/2-.28,beam=2.74;
  // Four-pile lift with cable winders on the longitudinal top rails,
  // transverse galvanized cradle beams and a pair of carpeted hull bunks.
  for(const u of [-x,x]) {
    for(const v of [-z,z]) pile(u,v,beam+.09,.145);
    box(u,beam,0,.19,.21,l-.15,0x83958f);
    for(const y of [beam-.119,beam+.119]) box(u,y,0,.30,.054,l-.15,0xc1c8bd);
    const inside=u-Math.sign(u)*.18;
    box(inside,beam+.13,-l*.25,.34,.33,.54,0xb7c3c0);
    box(inside,beam-.15,0,.10,.10,l*.66,0x8e9b95);
    for(const v of [-l*.28,l*.28]) {
      post(inside,v,.026,.68,beam-.14,0xadb6ae);
      box(inside,beam-.13,v,.18,.17,.28,0x61716e);
    }
  }
  for(const v of [-l*.28,l*.28]) box(0,.67,v,w-.38,.125,.19,0xa9b4a9);
  for(const u of [-.47,.47]) box(u,.83,0,.18,.22,l*.72,0x566467);
  liftedBoat(fit,rect,fixture.boat==='skiff');
}

export function drawResidentialDock(model,fixture,groundAt,bankAt) {
  for(const part of fixture.solids) {
    if(part.kind==='dock') boardingDeck(model,part,fixture,groundAt,bankAt);
    else if(part.kind==='lift') cableLift(model,part,fixture);
  }
}
