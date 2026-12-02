import * as T from '../vendor/three.module.js';
import {makeRider, makeSki} from './cast.js';
import {Batch} from './cast-mesh.js';
import {channelAt} from './common.js';

// [station, metres off the surveyed port bank]. The last few metres of each
// approach run parallel to the piling so the rider can ease alongside.
const near=[42.65,8.42], far=[66.6,10.44];
const outward=[near,[44.05,7.58],[45.55,7.99],[46.20,10.4],[46.6,13.0],[48.2,15.8],
  [51.4,17.9],[55.5,18.15],[60.6,16.9],[62.8,13.5],[64.4,11.0],[65.5,10.44],far];
const homeward=[far,[68.6,10.44],[70.2,15.6],[69.9,22.5],[66.5,31.8],
  [59.8,37.8],[54,38.6],[48.6,34.8],[43.1,26.8],[40.1,16.5],[39.4,11.9],[41.25,9.26],near];
const passageScale=1.18;

function makeRoute(course) {
  function leg(points) {
    const curve=new T.CatmullRomCurve3(points.map(([s,inset])=>
      new T.Vector3(channelAt(course,s).left+inset,0,-s)));
    const length=curve.getLength();
    const samples=curve.getSpacedPoints(Math.ceil(length/.12));
    const tangents=samples.map((_,i)=>new T.Vector3().subVectors(
      samples[Math.min(i+1,samples.length-1)],samples[Math.max(i-1,0)]).normalize());
    return {length,samples,tangents};
  }
  const out=leg(outward), home=leg(homeward);
  const outTime=14, homeTime=20, farRest=3, nearRest=3;
  const cycle=outTime+farRest+homeTime+nearRest;
  return (t,point,heading)=>{
    const phase=T.MathUtils.euclideanModulo(t+4.95,cycle);
    const returning=phase>=outTime+farRest;
    const route=returning ? home : out;
    const duration=returning ? homeTime : outTime;
    const elapsed=Math.min(duration,returning ? phase-outTime-farRest : phase);
    // Integrate a linear throttle ramp at each end. The hull actually stops
    // at its berth while the last crests fan away from it.
    const ramp=2.5, left=duration-elapsed;
    let travel=elapsed-ramp/2;
    if(elapsed<ramp) travel=elapsed*elapsed/(2*ramp);
    else if(left<ramp) travel=duration-ramp-left*left/(2*ramp);
    const last=route.samples.length-1;
    const f=T.MathUtils.clamp(travel/(duration-ramp),0,1)*last;
    const i=Math.min(last-1,Math.floor(f));
    const a=route.samples[i], b=route.samples[i+1];
    point.lerpVectors(a,b,f-i);
    heading.lerpVectors(route.tangents[i],route.tangents[i+1],f-i).normalize();
    return route.length/(duration-ramp)*Math.min(1,elapsed/ramp,left/ramp);
  };
}

function makeLocal() {
  const rider=makeRider('charter',{riding:true}), ski=makeSki('mick');
  const neck=rider.getObjectByName('Neck'), waist=rider.getObjectByName('Waist');
  // The local uses the mounted steering rig with a different face and clothes.
  const face=new Batch(), vest=new Batch(), load=new Batch();
  face.loft([[0,10,10],[6,15,14],[17,20,17],[38,21,18],[46,16,15]],'#ad7853',.28);
  face.box(0,22,18,7,10,6,'#c28e66');
  for(const side of [-1,1]) {
    face.box(side*10,29,17,16,7,3,'#293e42',0,side*.09);
    face.box(side*20,29,2,3,3,25,'#31464a');
  }
  face.box(0,30,19,6,2,2,'#405556');
  face.loft([[37,26,23,1],[40,29,25,2],[43,22,19],[54,19,17],[56,16,14]],'#efe3b7',.32);
  face.loft([[42,22.4,19.4],[46,21.8,18.7]],'#44746f',.32);
  neck.clear(); neck.add(face.mesh('Local in a canvas sun hat'));
  vest.loft([[6,20,15.5],[13,23,18],[34,24,17],[41,21,15]],'#f1843f',.23);
  for(const h of [12,23]) vest.loft([[h,23.8,18.3],[h+3.5,23.8,18.3]],'#414f4b',.24);
  for(const s of [-1,1]) {
    vest.box(s*12,35,16,6,8,2.5,'#ffdb90');
    vest.box(s*11,33,-16,6,11,3,'#ffdb90');
  }
  waist.add(vest.mesh('Orange flotation vest'));
  load.loft([[31,25,13,-89],[36,27,15,-89],[59,27,15,-89]],'#73a5a2',.19);
  load.loft([[58,28,16,-89],[63,28,16,-89]],'#fff0d1',.16);
  for(const s of [-1,1]) {
    load.box(s*17,64,-89,3,2,32,'#695843');
    load.box(s*17,48,-105,3,28,2,'#695843');
  }
  ski.add(load.mesh('Lashed bait cooler'));
  rider.position.y=ski.userData.riderFeetY;
  const craft=new T.Group(); craft.name='Local on the pier run'; craft.rotation.order='YXZ';
  craft.scale.setScalar(passageScale); craft.add(ski,rider);
  craft.traverse(o=>{if(o.isMesh)o.castShadow=false;});
  return {craft,rider,neck};
}

function makeWake(route) {
  // A cross section of each feathered crest and of the broken aerated centre.
  // Sample the stern at emission time so a turn leaves its arc on the water.
  const rows=33, strips=3, columns=3, vertices=rows*strips*columns;
  const xyz=new T.BufferAttribute(new Float32Array(vertices*3),3).setUsage(T.DynamicDrawUsage);
  const uv=new T.BufferAttribute(new Float32Array(vertices*2),2).setUsage(T.DynamicDrawUsage);
  const geometry=new T.BufferGeometry(), colors=[],indices=[];
  const sage=new T.Color(0x57999a), froth=new T.Color(0xe8f3df), air=new T.Color(0xe0ebd9);
  for(let row=0;row<rows;row++) for(let strip=0;strip<strips;strip++) for(let col=0;col<columns;col++) {
    const i=(row*strips+strip)*columns+col;
    const color=strip===1 ? air : col===1 ? froth : sage;
    colors.push(color.r,color.g,color.b);
    if(row && col) {
      const prev=i-strips*columns;
      indices.push(prev-1,prev,i,i, i-1,prev-1);
    }
  }
  geometry.setAttribute('position',xyz); geometry.setAttribute('uv',uv);
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3)); geometry.setIndex(indices);
  // U feathers the cross section, V is the remaining entrained air. The same
  // RGBA map works in both the dock's first-frame shader and its full pass.
  const n=32, pixels=new Uint8Array(n*n*4).fill(255);
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const cross=1-Math.abs(2*x/(n-1)-1);
    pixels[(y*n+x)*4+3]=Math.round(255*y/(n-1)*Math.sin(cross*Math.PI/2));
  }
  const map=new T.DataTexture(pixels,n,n);map.magFilter=map.minFilter=T.LinearFilter;map.needsUpdate=true;
  const material=new T.MeshBasicMaterial({map,vertexColors:true,side:T.DoubleSide,transparent:true,depthWrite:false});
  const mesh=new T.Mesh(geometry,material);mesh.name='Curving ski wash';mesh.frustumCulled=false;
  const pos=new T.Vector3(), direction=new T.Vector3();
  function update(t) {
    for(let row=0;row<rows;row++) {
      const age=row/(rows-1), born=t-3.45*age;
      const speed=route(born,pos,direction);
      const thrust=Math.min(1,speed/2.6);
      pos.addScaledVector(direction,-1.18*passageScale);
      const ripple=Math.sin(pos.x*2.1+pos.z*1.3);
      const breakup=.72+.28*Math.sin(born*9.4+.85*ripple);
      for(let strip=0;strip<strips;strip++) {
        const side=strip-1, rim=side!==0;
        const offset=side*(.30+age*(1.82+.10*ripple));
        const width=rim ? .15+age*.23 : .27+age*.43;
        const strength=thrust*(1-age)*(rim ? .89 : Math.max(0,1-age*1.7))*breakup;
        for(let col=0;col<columns;col++) {
          const lateral=offset+(col-1)*width, i=(row*strips+strip)*columns+col;
          const lift=(col===1 ? (rim ? .091 : .045) : .008)*thrust*(1-age);
          xyz.setXYZ(i,pos.x+direction.z*lateral,.014+lift,pos.z-direction.x*lateral);
          uv.setXY(i,col*.5,strength);
        }
      }
    }
    xyz.needsUpdate=uv.needsUpdate=true;
  }
  return {mesh,update};
}

export function makeDockPassage(scene,course) {
  const route=makeRoute(course), {craft,rider,neck}=makeLocal(), wake=makeWake(route);
  const forward=new T.Vector3(), ahead=new T.Vector3(), point=new T.Vector3();
  scene.add(craft,wake.mesh);
  return (t,state)=>{
    const speed=route(t,craft.position,forward);
    route(t+.35,point,ahead);
    const turn=Math.atan2(forward.z*ahead.x-forward.x*ahead.z,forward.dot(ahead));
    const bank=T.MathUtils.clamp(-turn*speed*.16,-.23,.23);
    const throttle=Math.min(1,speed/3);
    craft.position.y=.026+.030*Math.sin(t*1.76+craft.position.z*.22);
    craft.rotation.set(-.036*throttle+.012*Math.sin(t*2.15),Math.atan2(forward.x,forward.z),bank,'YXZ');
    rider.userData.animate(t,bank*2.1);
    neck.rotation.y+=turn*.74+.60*(1-throttle);
    wake.mesh.material.color.setHex(state==='night' ? 0x789faa : state==='dawn' ? 0xc9dae4 : state==='day' ? 0xffffff : 0xe7c6a4);
    wake.update(t);
    return craft.position;
  };
}
