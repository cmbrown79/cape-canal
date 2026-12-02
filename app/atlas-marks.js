// Municipal timing floats and the two amber marks at each shortcut mouth.
// Coordinates use world X and positive station. The dry flag has no water float.
import {sweepHull} from './solid-contact.js';

export function isWeirNineTimingGate(course,gate) {
  return (course.id==='gator-endurance'||course.id==='gator-gulf') &&
    gate.routeM===7124.4 && gate.name==='Weir 9 reach';
}

export function* municipalGates(course) {
  const gates=course.circuit.gates;
  for(const [index,g] of gates.entries())
    yield {...g,id:'timing-'+index,branch:g.branch==='shortcut',finish:index===gates.length-1};
  const line=course.atlas.shortcut?.line;
  if(!line)return;
  const width=course.atlas.connectors.find(c=>c.branch==='shortcut')?.width??12;
  for(const i of [0,line.length-1]){
    const a=line[Math.max(0,i-1)],b=line[Math.min(i+1,line.length-1)];
    const heading=Math.atan2(b[0]-a[0],b[1]-a[1]);
    const nx=Math.sin(heading),ns=Math.cos(heading);
    // At Bimini the branch starts and ends across the ordinary racing line.
    // Both amber pairs fit in surveyed water 9 m inside the side canal.
    const inset=course.id==='bimini-block'?(i===0?9:-9):0;
    yield {x:line[i][0]+inset*nx,s:line[i][1]+inset*ns,nx,ns,width,
      id:i===0?'shortcut-entry':'shortcut-exit',branch:true,finish:false};
  }
}

// Three in-water moorings clear the signed Gator Circle and Yucca Pens
// lines. Both charts use the same sites in their respective survey frames.
const gatorMoorings=new Map([[3288.6,.75],[5755.2,-.50],[5965.2,-1.25]]);

export function* gatePins(course,g) {
  const gator=course.id==='gator-endurance'||course.id==='gator-gulf';
  const moved=gator?(gatorMoorings.get(g.routeM)??0):0;
  for(const side of [-1,1]){
    const offset=side*g.width/2+(side===Math.sign(moved)?moved:0);
    yield {id:g.id+'/'+side,side,x:g.x+g.ns*offset,s:g.s-g.nx*offset,yaw:Math.atan2(g.nx,g.ns),
      dry:side===1 && isWeirNineTimingGate(course,g)};
  }
}

// Rigid pieces in order from the float to the lamp and sign. Loose cloth and
// the overhead finish pennants are decoration. The finish board sits 8 cm forward in the model.
export function markBoxes(finish) {
  const h=finish?3.8:3.95;
  const boxes=[
    [.28,1.04,.64,1.04], [.74,.78,.38,.78], [1.34,.66,.90,.66],
    [2.04,.28,.68,.28], [h*.5+.55,.13,h-.7,.13], [h-.56,.23,.19,.23]
  ];
  // The four-by-two finish checks form a single solid rectangular board.
  boxes.push(finish?[h+.38,1.44,.72,.12,.08]:[h-.24,1.65,.94,.14]);
  return boxes;
}

const cell=16;
export function indexGatePins(course) {
  const rows=new Map();
  for(const gate of municipalGates(course))for(const pin of gatePins(course,gate)){
    if(pin.dry)continue;
    const row=Math.floor(pin.s/cell),col=Math.floor(pin.x/cell);
    if(!rows.has(row))rows.set(row,new Map());
    const cols=rows.get(row);
    if(!cols.has(col))cols.set(col,[]);
    const parts=markBoxes(gate.finish).map(([y,width,height,length,z=0])=>({
      x:pin.x-z*Math.sin(pin.yaw),s:pin.s-z*Math.cos(pin.yaw),yaw:pin.yaw,
      width,length,bottom:y-height/2,top:y+height/2
    }));
    cols.get(col).push({...pin,parts});
  }
  // 3 m covers the rotating hull's half-diagonal plus the widest sign.
  // A row/column range over the swept endpoints also handles fast reverse.
  return function firstContact(from,to) {
    const reach=3, minX=Math.min(from.x,to.x)-reach,maxX=Math.max(from.x,to.x)+reach;
    const minS=Math.min(from.s,to.s)-reach,maxS=Math.max(from.s,to.s)+reach;
    let first=null;
    for(let row=Math.floor(minS/cell);row<=Math.floor(maxS/cell);row++){
      const cols=rows.get(row);
      if(!cols)continue;
      for(let col=Math.floor(minX/cell);col<=Math.floor(maxX/cell);col++){
        const pins=cols.get(col);
        if(!pins)continue;
        for(const pin of pins){
          if(pin.x<minX || pin.x>maxX || pin.s<minS || pin.s>maxS)continue;
          for(const part of pin.parts){
            if(to.y-.25>part.top || Math.max(0,to.y)+.25<part.bottom)continue;
            const hit=sweepHull(part,from,to);
            if(hit && (!first || hit.fraction<first.fraction ||
              (hit.fraction===first.fraction && hit.separation>first.separation)))
              first={...hit,pin};
          }
        }
      }
    }
    return first;
  };
}
