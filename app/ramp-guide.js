import * as T from '../vendor/three.module.js';
import {approachHalfWidth} from './crossing-collision.js';
import {guideFloatRadius} from './ramp-guide-contact.js';

// Short anchored float lines taper to the outer corners of the deck. The
// collision guide and the rendered ropes use the same station/width function.
export function buildRampGuide(course) {
  const ramp=course.raceDressing?.objects.find(o=>o.required && o.guide);
  if(!ramp) return null;
  const entry=ramp.guide.startS, segments=Math.ceil((ramp.s-entry)/3.6);
  const cylinders=[], object=new T.Object3D(), up=new T.Vector3(0,1,0);
  function tube(from,to,radius,color) {
    const direction=to.clone().sub(from);
    object.position.copy(from).lerp(to,.5);
    object.quaternion.setFromUnitVectors(up,direction.clone().normalize());
    object.scale.set(radius,direction.length(),radius);
    object.updateMatrix();
    cylinders.push([object.matrix.clone(),new T.Color(color)]);
  }
  for(const side of [-1,1]) {
    const point=(s,y)=>new T.Vector3(ramp.x+side*approachHalfWidth(ramp,s),y,-s);
    for(let i=0;i<segments;i++) {
      const a=T.MathUtils.lerp(entry,ramp.s,i/segments),b=T.MathUtils.lerp(entry,ramp.s,(i+1)/segments);
      const from=point(a,.11),to=point(b,.11);
      tube(from,to,.042,0x473e30);
      for(const [lo,hi,c] of [[.12,.39,0xd75a1b],[.39,.52,0xffeed0],[.52,.82,0xd75a1b]]) {
        tube(from.clone().lerp(to,lo),from.clone().lerp(to,hi),guideFloatRadius,c);
      }
      if(i%4===0) {
        tube(point(a,.18),point(a,1.12),.055,0x2c504f);
        tube(point(a,.88),point(a,1.17),.125,0xffd44c);
      }
    }
  }
  const mesh=new T.InstancedMesh(new T.CylinderGeometry(1,1,1,8),new T.MeshLambertMaterial(),cylinders.length);
  for(const [i,[matrix,color]] of cylinders.entries()){mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color);}
  mesh.name='Floating guides to the crossing ramp';
  const receivingBuoy=course.raceDressing.objects.find(o=>o.kind==='buoy' && o.s>ramp.glideS);
  if(course.mode==='drag' && Number.isFinite(ramp.glideS) && receivingBuoy?.side==='left') {
    mesh.add(portGlideSleeves(ramp,4*(ramp.s-entry)/segments));
  }
  mesh.computeBoundingSphere();
  return mesh;
}

// Three soft race-buoy sleeves share the first port floats. Their printed
// faces rake back along the guide and remain entirely outside its racing side.
function portGlideSleeves(ramp,spacing) {
  const positions=[],colors=[];
  const foam=new T.Color(0xfffbe8),face=new T.Color(0x116760);
  const rim=new T.Color(0x356765),seam=new T.Color(0xd57732);
  for(let i=0;i<3;i++){
    const station=ramp.guide.startS+i*spacing;
    const width=[.10,1.68,3.04][i],run=[4.75,5.8,5.8][i];
    function point(u,v,back=false){
      // Camber and the rolled hem give the skin volume. The short first
      // sleeve follows the shoreline where the float line meets the bank.
      const across=.5+(u-.5)*(1-.16*v);
      const s=station+(i===0?1.65:.45)+(1-across)*run+.50*v+(back?.82:0);
      const round=1-.14*Math.abs(2*u-1)**4;
      return [ramp.x-approachHalfWidth(ramp,s)-.04-width*across,
        .16+v*2.22*round,-s];
    }
    function quad(a,b,c,d,color){
      for(const v of [a,b,c,a,c,d]){positions.push(...v);colors.push(color.r,color.g,color.b);}
    }
    function band(u,v,lo,hi,top,end,color){
      quad(point(u,lo),point(v,hi),point(v,end),point(u,top),color);
    }
    for(const [u,v] of [[0,.07],[.07,.50],[.50,.93],[.93,1]]){
      const ink=u>=.07&&v<=.93?foam:face;
      const chevron=t=>.09+.24*(1-Math.min(1,Math.abs(t-.50)/.43));
      const a=chevron(u),b=chevron(v);
      band(u,v,0,0,.05,.05,seam);
      band(u,v,.05,.05,a,b,face);
      band(u,v,a,b,a+.16,b+.16,ink);
      band(u,v,a+.16,b+.16,a+.39,b+.39,face);
      band(u,v,a+.39,b+.39,a+.57,b+.57,ink);
      band(u,v,a+.57,b+.57,1,1,face);
      quad(point(u,0,true),point(v,0,true),point(v,1,true),point(u,1,true),rim);
      quad(point(u,1),point(v,1),point(v,1,true),point(u,1,true),rim);
    }
    for(const u of [0,1])quad(point(u,0),point(u,1),point(u,1,true),point(u,0,true),rim);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
  mesh.name='Port glide chevrons on the first float line';
  return mesh;
}
