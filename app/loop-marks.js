import {gatePins} from './loop.js';
import * as T from '../vendor/three.module.js';

// Port spars carry a red can, starboard spars a green cone. Two yellow pennants
// always identify the active opening, including on a return through the crossing.
export function placeCircuitMarks(scene,circuit) {
  const root=new T.Group(); root.name='Eureka circuit gates';scene.add(root);
  const spans=circuit.gates.map(g=>gatePins(g).map(pin=>({
    x:pin.x, z:-pin.s,
    paint:g.turn==='port'?0xe9543e:g.turn==='starboard'?0x1b9775:0x253345,turn:g.turn
  })));
  const marks=spans.flat(), matrix=new T.Object3D(), tint=new T.Color();
  const jacket=new T.MeshStandardMaterial({roughness:.61});
  const tape=new T.MeshBasicMaterial();
  const can=new T.CylinderGeometry(.32,.40,1,10);
  function batch(shape,items,mat,arrange) {
    const mesh=new T.InstancedMesh(shape,mat,items.length);
    items.forEach((mark,i)=>{
      const [y,w,h,shade]=arrange(mark);
      matrix.position.set(mark.x,y,mark.z);matrix.scale.set(w,h,w);matrix.updateMatrix();
      mesh.setMatrixAt(i,matrix.matrix);mesh.setColorAt(i,tint.setHex(shade));
    });
    root.add(mesh);
  }
  batch(can,marks,jacket,m=>[.30,1.65,.81,m.paint]);
  batch(can,marks,tape,()=>[.68,1.38,.13,0xffe9c5]);
  batch(can,marks,jacket,m=>[1.03,.60,.71,m.paint]);
  batch(can,marks,tape,()=>[1.33,.65,.13,0xffeac4]);
  batch(new T.ConeGeometry(.31,.55,10),marks.filter(m=>m.turn==='starboard'),jacket,m=>[1.65,1,1,m.paint]);
  batch(can,marks.filter(m=>m.turn==='port'),jacket,m=>[1.57,.90,.37,m.paint]);
  const flagGeo=new T.BufferGeometry();
  flagGeo.setAttribute('position',new T.Float32BufferAttribute([0,0,0, 1.16,-.14,.18, 0,-.56,0],3));
  const flags=new T.Group(),flagPaint=new T.MeshBasicMaterial({color:0xffdb52,side:T.DoubleSide});
  const posts=spans[0].map(()=>{
    const post=new T.Group(),stem=new T.Mesh(new T.CylinderGeometry(.033,.040,1.65,6),jacket);
    const flag=new T.Mesh(flagGeo,flagPaint);
    stem.position.y=2;flag.position.y=2.81;post.add(stem,flag);flags.add(post);return post;
  });
  root.add(flags);
  let current=-1;
  return lap=>{
    if(lap.index===current)return;
    current=lap.index;
    spans[current].forEach((m,i)=>{posts[i].position.set(m.x,0,m.z);});
  };
}

// Opposing legs in the same canal share the static navigation colours. Fly a
// gold pennant on the two spars that bound the rider's next scored opening.
export function markActiveOpening(scene) {
  const shape=new T.BufferGeometry();
  shape.setAttribute('position',new T.Float32BufferAttribute([
    0,3.26,0, 0,2.24,0, 1.72,2.68,-.15
  ],3));
  const fabric=new T.MeshBasicMaterial({color:0xffcf3e,side:T.DoubleSide});
  const flags=[new T.Mesh(shape,fabric),new T.Mesh(shape,fabric)];
  flags[0].name='Active opening · port';flags[1].name='Active opening · starboard';
  flags[1].scale.x=-1;scene.add(...flags);
  let previous;
  return lap=>{
    const gate=lap.next;
    if(gate===previous)return;
    previous=gate;
    gatePins(gate).forEach((pin,i)=>{
      flags[i].position.set(pin.x,0,-pin.s);
      flags[i].rotation.y=-Math.atan2(gate.nx,gate.ns);
    });
  };
}
