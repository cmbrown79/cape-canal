import * as T from '../vendor/three.module.js';
import {Batch, v} from './cast-mesh.js';

// The little waxed paper cup is in the free hand only while serving on the dock.
let paperCup, coffeeThread;
export function servingPour(rider,pot,freeHand) {
  if(!paperCup){
    const b=new Batch(), paper='#fff0cf';
    const ring=(radius,y)=>Array.from({length:10},(_,i)=>{
      const a=i*Math.PI/5;return v(radius*Math.cos(a),y,-radius*Math.sin(a));
    });
    const foot=ring(3.6,-4.6), lip=ring(5.4,3.8), rolled=ring(5.65,4.45);
    b.face([...foot].reverse(),paper);
    const inside=ring(4.95,4.5), coffee=ring(4.68,3.35);
    for(let i=0;i<10;i++){
      const j=(i+1)%10;
      b.face([foot[i],foot[j],lip[j],lip[i]],paper);
      b.face([lip[i],lip[j],rolled[j],rolled[i]],paper);
      b.face([rolled[i],rolled[j],inside[j],inside[i]],paper);
      b.face([inside[i],inside[j],coffee[j],coffee[i]],'#bf916b');
    }
    b.face(coffee,'#562d20');
    paperCup=b.mesh('Ventanita paper cup');
    const thread=new Batch();
    thread.loft([[0,.62,.62],[1,.87,.87]],'#683925',.47);
    coffeeThread=thread.mesh('Coffee pour');
  }
  const cup=paperCup.clone(), thread=coffeeThread.clone();
  freeHand.palm.add(cup);
  rider.add(thread);
  const lip=v(),target=v(),surface=v();
  const ready=v(-.17,.88,.38);
  return pour=>{
    // Resolve the scaled beak in rider space. The dock enlarges carried props.
    lip.set(.463,.248,0);
    rider.worldToLocal(pot.localToWorld(lip));
    const amount=T.MathUtils.smoothstep(pour,.26,.70);
    target.copy(lip);target.y-=.178;
    target.lerp(ready,1-amount);
    freeHand.reach(target);
    thread.visible=pour>.66;
    if(!thread.visible)return;
    thread.scale.x=thread.scale.z=T.MathUtils.smoothstep(pour,.66,.92);
    surface.set(0,.034,0);rider.worldToLocal(cup.localToWorld(surface));
    thread.position.set(lip.x,surface.y,lip.z);
    thread.scale.y=(lip.y-surface.y)*100;
  };
}

// Keep the moulded lid and its grip. In the dock carry, show the thicker
// foam plug in profile and the pale plastic inside the two drink wells.
let dockLidGeometry;
export function showInsulatedEdge(lid) {
  if(!dockLidGeometry){
    dockLidGeometry=lid.geometry.clone();
    const pos=dockLidGeometry.attributes.position, colors=dockLidGeometry.attributes.color;
    const paleWall=new T.Color(0xe2dbbf), paleBase=new T.Color(0xe7ddc4), color=new T.Color();
    for(let i=0;i<pos.count;i++){
      // The latch is the origin. Only the underside grows, behind the shell.
      const z=pos.getZ(i);
      if(z<-.088) pos.setZ(i,z-1.9*Math.min(.0305,-.088-z));
      const pigment=color.fromBufferAttribute(colors,i).getHex();
      if(pigment===0xc1b796) colors.setXYZ(i,paleWall.r,paleWall.g,paleWall.b);
      if(pigment===0xc7bfa3) colors.setXYZ(i,paleBase.r,paleBase.g,paleBase.b);
    }
    dockLidGeometry.computeVertexNormals();
    dockLidGeometry.computeBoundingBox();dockLidGeometry.computeBoundingSphere();
  }
  lid.geometry=dockLidGeometry;
}
