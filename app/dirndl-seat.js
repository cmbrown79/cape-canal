// Pattern coordinates are rider centimetres in the Hips mesh.
import {Color} from '../vendor/three.module.js';
import {v} from './cast-mesh.js';

const clamp=x=>Math.max(0,Math.min(1,x));
const crossSections=[-23,-19.5,-17,-12,0,12,17,19.5,23];
function divide(poly,x){
  const low=[],high=[];
  if(poly.every(p=>p.x<=x)||poly.every(p=>p.x>=x))return [poly];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length];
    if(a.x<=x)low.push(a);
    if(a.x>=x)high.push(a);
    if((a.x<x&&b.x>x)||(a.x>x&&b.x<x)){
      const seam=a.clone().lerp(b,(x-a.x)/(b.x-a.x));
      low.push(seam);high.push(seam);
    }
  }
  return [low,high].filter(p=>p.length>=3);
}
function seat(p){
  const x=Math.abs(p.x), fullness=clamp((54-p.y)/22);
  const overSaddle=clamp((23-x)/6);
  const rear=clamp((-p.z-11)/18);
  const fold=clamp(1-Math.abs(x-12)/5);
  return v(p.x,p.y+10.3*fullness*overSaddle,p.z-(4.1+1.1*fold)*rear*fullness);
}
export function drapeTo(out,pattern){
  const P=pattern.positions,C=pattern.colors,I=pattern.indices,ink=new Color();
  for(let i=0;i<I.length;i+=3){
    const poly=I.slice(i,i+3).map(k=>v(P[k*3]*100,P[k*3+1]*100,P[k*3+2]*100));
    const shade='#'+ink.fromArray(C,I[i]*3).getHexString();
    let pieces=[poly];
    for(const x of crossSections)pieces=pieces.flatMap(p=>divide(p,x));
    for(const face of pieces)out.face(face.map(seat),shade);
  }
}
