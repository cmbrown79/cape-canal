// Measurements are artist's staging. Rogel records a designation, an old plate,
// and bead strands; the account does not specify a kneeling pose or a witness.
import * as T from '../vendor/three.module.js';
import {Batch,v} from './cast-mesh.js';

export function lowerBody(skin,stringOfBeads){
  const b=new Batch();
  for(const s of [-1,1]){
    const down=s===1;
    const hip=[s*9,35.8,0],knee=down?[11.2,5.3,4.1]:[-24,34.4,25.6];
    const ankle=down?[12.4,5.6,-27.0]:[-29.7,5.9,36.72];
    b.limb(hip,knee,[[0,7.15,7.65],[.4,6.6,7.0],[.82,5.2,5.3],[1.0,4.8,4.9]],skin);
    b.limb(knee,ankle,[[0,4.7,4.65],[.25,5.1,5.2],[.7,4.3,4.1],[1,3.65,3.75]],skin);
    const [x,y,z]=knee;
    b.loft([[y-5.3,2.9,3.15,z,x],[y-3.5,4.5,4.6,z,x],[y+.7,5.1,5.05,z,x],[y+4.95,3.3,3.15,z,x]],skin,.36);
    const [ax,,az]=ankle,fore=down?-1:1;
    b.loft([[0,4.0,7.8,az+fore*3.6,ax],[1.9,4.4,8.4,az+fore*3.55,ax],
      [4.3,4.2,7.0,az+fore*2.7,ax],[6.7,3.35,3.8,az,ax]],skin,.36);
    const from=v(...knee),to=v(...ankle),axis=to.clone().sub(from).normalize();
    const zAxis=v(1,0,0).cross(axis).normalize(),xAxis=axis.clone().cross(zAxis).normalize();
    for(const [t,r] of [[.52,4.95],[.67,4.65]]){
      const center=from.clone().lerp(to,t);
      const points=Array.from({length:11},(_,i)=>{
        const turn=i*Math.PI/5;
        return center.clone().addScaledVector(xAxis,r*Math.cos(turn)).addScaledVector(zAxis,r*Math.sin(turn)).toArray();
      });
      stringOfBeads(b,points,.74);
    }
  }
  return b.mesh('Felipe, grounded knee and feet');
}
export function assembleRecipient(root,head,body,legs){
  const torso=new T.Group();torso.name='Recipient bow';
  body.position.y=-.67;head.position.y-=.67;
  torso.position.y=.358;
  torso.rotation.x=.24;
  torso.add(body,head);root.add(legs,torso);
}

// An anonymous figure observes the handover from floor level. Both empty
// hands rest on the shins. The figure carries no badge, beads or object.
export function observer(){
  const b=new Batch(),skin='#a87c58',face='#ad805e',hair='#40372e',wrap='#91846d';
  b.loft([[0,15,13,0],[6,22,16,-2],[19,23,15,-2],[25,18,13,-2]],wrap,.38);
  for(const s of [-1,1]){
    b.limb([s*13,13,0],[s*32,15,18],[[0,9.6,8.2],[.50,8.4,7.5],[1,6.1,6.25]],wrap);
    b.limb([s*32,15,18],[s*4,5.6,31-s*3],[[0,6.15,6.25],[.29,6.2,6.5],[1,4.3,4.2]],skin);
    b.loft([[.25,4.5,7.4,30-s*3,-s*1.1],[3.3,4.9,7.55,30-s*3,-s*1.1],[6.5,4.25,5.35,30-s*3,-s*1.1]],skin,.36);
  }
  b.loft([[18,17,11,-2],[30,18,11.9,-1],[48,20,12.5,1],[53,19.5,10.5,2],[57,10.2,7.2,2]],wrap,.36);
  for(const s of [-1,1]){
    b.limb([s*17,49,2],[s*23,29,8],[[0,6.1,6.8],[.36,6.7,6.4],[1,4.75,4.7]],wrap);
    b.limb([s*23,29,8],[s*17.5,16.8,22],[[0,4.7,4.7],[.27,5.1,4.7],[1,3.65,3.55]],skin);
    b.limb([s*17.5,16.8,22],[s*12,13.3,26],[[0,3.7,3.6],[.6,4.0,3.65],[1,3.2,1.8]],skin);
  }
  b.loft([[54,6.1,5.8,2],[60,6.6,6.5,3],[63,6.25,6.2,3]],skin);
  b.loft([[59,6.5,7.3,5],[62,9.5,9.8,4],[69,11,11.3,3.4],[78,11.2,11.2,2],[85,8.2,8.75,1.1]],face,.37);
  b.loft([[68,9.3,5.8,-3.7],[77,11.5,10.9,.5],[84.5,10.7,10.5,.35],[89,6.8,6.4,-1.4]],hair,.35);
  b.loft([[67,1.6,1.45,14.4],[69.1,2.35,2.45,14.55],[73.6,1.65,1.8,13.6]],skin);
  for(const s of [-1,1])b.rod([s*3.7,74.1,14.4],[s*7.4,74.6,13.6],1.0,1.0,hair);
  const m=b.mesh('Seated observer');m.position.set(1.55,0,.86);m.rotation.y=-2.01;m.scale.setScalar(1.16);
  return m;
}

// Fixed marks in figure-local metres. Reframe only when the angle or viewport
// changes, so the hand cannot pull the lens off either face during placement.
const courtViews={
  wide:{aim:[.22,1.25,.23],eye:[1.16,1.73,6.26],height:2.94,width:3.82},
  side:{aim:[-.37,1.37,.19],eye:[1.93,1.62,4.08],height:1.63,width:1.64}
};
export function positionCourtCamera(camera,figure,angle,width,height){
  const view=courtViews[angle],aspect=width/height;
  const halfHeight=Math.max(view.height,view.width/aspect)*.5;
  camera.top=halfHeight;camera.bottom=-halfHeight;
  camera.right=halfHeight*aspect;camera.left=-camera.right;
  camera.position.copy(figure.localToWorld(new T.Vector3(...view.eye)));
  camera.lookAt(figure.localToWorld(new T.Vector3(...view.aim)));
  camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
}
