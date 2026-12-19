import {ShapeUtils,Vector2} from '../vendor/three.module.js';
import {seawallCapY, boardingDeckY} from './canal-levels.js';
import {Model} from './world.js';
import {liftMembers} from './atlas-docks.js';

// Plan endpoints use the same absolute [x,s] metres as the deck outline.
// Heights and sections are model dimensions; the aerial only resolves the plan.
function addLiftRail(model,dock,{outline,bottom,top,tint}) {
  const corners=outline.map(([x,s])=>[x-dock.x,dock.s-s]);
  const rim=y=>corners.map(([x,z])=>[x,y,z]);
  const low=rim(bottom),high=rim(top);
  model.face(high,tint);
  model.face([...low].reverse(),tint);
  for(let i=0;i<4;i++){
    const j=(i+1)%4;
    model.face([low[i],low[j],high[j],high[i]],tint);
  }
}

// The exterior ring follows the landward edge, then returns along the seawall.
// One pavement boundary per column separates the photographed lawn and hardstand.
function quayGeometry(dock) {
  const edge=dock.quayPavingEdge,ring=dock.outline,model=new Model();
  const at=(p,y)=>[p[0]-dock.x,y,dock.s-p[1]];
  const top=seawallCapY;
  function triangle(a,b,c,tint) {
    const cross=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    if(Math.abs(cross)>1e-7)model.face((cross>0?[a,b,c]:[a,c,b]).map(p=>at(p,top)),tint);
  }
  function band(a,b,c,d,tint) {
    triangle(a,b,c,tint);
    triangle(a,c,d,tint);
  }
  for(let i=1;i<edge.length;i++) {
    const last=i-1,waterA=ring[ring.length-1-last],waterB=ring[ring.length-1-i];
    band(ring[last],edge[last],edge[i],ring[i],0x88905d);
    band(edge[last],waterA,waterB,edge[i],0xc6beaa);
  }
  for(let i=0;i<ring.length;i++) {
    const a=ring[i],b=ring[(i+1)%ring.length];
    const side=(lo,hi,tint)=>model.face([at(b,lo),at(a,lo),at(a,hi),at(b,hi)],tint);
    side(-.16,.22,0x637367);
    side(.22,top-.12,0xa39e8e);
    side(top-.12,top,0xd3c9b4);
  }
  return model.geometry();
}

// Split each triangle at board seams. Concave fingers, inside corners and the
// open water between slips retain the outline traced in the orthophoto.
export function surveyedDockGeometry(dock) {
  if(dock.quayPavingEdge)return quayGeometry(dock);
  const ring=dock.outline.map(([x,s])=>new Vector2(x-dock.x,s-dock.s));
  if(ShapeUtils.isClockWise(ring))ring.reverse();
  const model=new Model(),top=boardingDeckY,under=top-.25;
  const xyz=(p,y)=>[p.x,y,-p.y];
  let longest=0,along;
  for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length];
    const edge=b.clone().sub(a);
    if(edge.length()>longest){longest=edge.length();along=edge.normalize();}
    model.face([xyz(a,under),xyz(b,under),xyz(b,top),xyz(a,top)],0x766b60,0xb7a58c);
  }
  const boardWidth=.23,tones=[0xaf9d83,0xb5a58c,0xb9a990,0xa99a83,0xb2a38a];
  const distance=p=>p.dot(along);
  function clip(points,limit,sense){
    const out=[];
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length];
      const da=distance(a)-limit,db=distance(b)-limit;
      if(sense*da>=0)out.push(a);
      if((da<0 && db>0)||(da>0 && db<0))out.push(a.clone().lerp(b,da/(da-db)));
    }
    return out;
  }
  for(const tri of ShapeUtils.triangulateShape(ring,[])){
    const points=tri.map(i=>ring[i]),ds=points.map(distance);
    model.face(points.map(p=>xyz(p,top-.008)),0x6e655a);
    for(let i=Math.floor(Math.min(...ds)/boardWidth);i*boardWidth<Math.max(...ds);i++){
      const strip=clip(clip(points,i*boardWidth+.005,1),(i+1)*boardWidth-.005,-1);
      for(let j=1;j+1<strip.length;j++){
        model.face([strip[0],strip[j],strip[j+1]].map(p=>xyz(p,top)),tones[Math.abs(i)%tones.length]);
      }
    }
  }
  for(const member of liftMembers(dock))addLiftRail(model,dock,member);
  return model.geometry();
}
