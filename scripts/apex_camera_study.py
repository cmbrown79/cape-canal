"""Photograph the fixed, ridden apex from surveyed banks without rebuilding the scene."""
import json
import sys
from pathlib import Path
from PIL import Image, ImageDraw

def study(b,root):
    root.mkdir(parents=True,exist_ok=True)
    locations=Path(sys.argv[3]) if len(sys.argv)>3 else Path('cook/captures/r18/apex-candidate-geometry.json')
    candidates=json.loads(locations.read_text())
    b.open('ride.html?shot=E5',1280,720)
    b.js("""(async()=>{
      const {PerspectiveCamera}=await import('./vendor/three.module.js');
      const proto=PerspectiveCamera.prototype,normal=proto.updateProjectionMatrix;
      window.revertStudy=()=>{proto.updateProjectionMatrix=normal};
      proto.updateProjectionMatrix=function(){
        const c=window.cameraStudy;
        if(c && Object.hasOwn(this.userData,'carveBias')){
          this.position.set(c.eye[0],c.eye[1],-c.lip-c.eye[2]);
          this.lookAt(c.look[0],c.look[1],-c.lip-c.look[2]);this.fov=c.fov;
        }
        return normal.call(this);
      };
    })()""")
    lip=b.js("rideTelemetry('ride3').objects.find(o=>o.required).lipS")
    board=Image.new('RGB',(960,294*((len(candidates)+1)//2)))
    draw=ImageDraw.Draw(board)
    try:
        for i,q in enumerate(candidates):
            q['lip']=lip
            b.js('window.cameraStudy='+json.dumps(q)+';new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
            path=root/('eye-'+str(i)+'.png');b.capture(path)
            with Image.open(path) as source:
                im=source.convert('RGB');im.thumbnail((480,270))
            col=i%2*480;row=i//2*294
            board.paste(im,(col,row));draw.text((col+5,row+270),str(i)+'  '+str(q['eye']),fill='white')
        board.save(root/'eyes.jpg',quality=90)
        (root/'locations.json').write_text(json.dumps(candidates,indent=2))
        assert not b.errors,b.errors
    finally:
        b.js('window.revertStudy()')

def scout(b,root,front=False):
    """Select bank positions by the actual lip, wet toe and replayed touchdown."""
    b.open('ride.html?shot=E5',1280,720)
    candidates=b.js("""(async()=>{
      const T=await import('./vendor/three.module.js');
      const proto=T.Mesh.prototype, original=proto.onBeforeRender;
      const owned=Object.hasOwn(proto,'onBeforeRender');
      function restore(){if(owned)proto.onBeforeRender=original;else delete proto.onBeforeRender;}
      const scene=await new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>{restore();reject(Error('No rendered main scene'));},7000);
        proto.onBeforeRender=function(renderer,scene,camera,...args){
          original.call(this,renderer,scene,camera,...args);
          if(!renderer.getRenderTarget() && scene.getObjectByName('Player')){
            clearTimeout(timeout);restore();resolve(scene);
          }
        };
      });
      const front=FRONT;
      const d=rideTelemetry('ride3').objects.find(o=>o.required),state=rideTelemetry();
      const land=JSON.parse(document.documentElement.dataset.jumpFraming).touchdown;
      const pt=(x,y,s)=>new T.Vector3(x,y,-s);
      const wet=pt(land.x,land.y,land.s),half=d.width/2;
      const lip=[-1,1].map(q=>pt(d.x+q*half,d.height,d.lipS));
      const feet=[-.72,0,.72].map(q=>pt(d.x+q*half,.14,d.s+.5));
      const player=scene.getObjectByName('Player');
      const box=new T.Box3().setFromObject(player,true);
      const scan=pt(0,0,0),ray=new T.Raycaster(),cam=new T.PerspectiveCamera(65,16/9,.1,3000);
      const corners=[];
      for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])
        for(const z of [box.min.z,box.max.z])corners.push(new T.Vector3(x,y,z));
      const obstacles=['Dry street crossing','Asphalt wearing course','Broomed concrete and aggregate repairs',
        'Galvanized crossing pipework','Roadside ground',d.id+' wake wedge'].map(n=>scene.getObjectByName(n)).filter(Boolean);
      const view=(p,margin)=>{scan.copy(p).project(cam);return scan.z<1 && scan.z>-1 && Math.abs(scan.x)<margin && Math.abs(scan.y)<margin};
      const sight=p=>{ray.set(cam.position,scan.copy(p).sub(cam.position).normalize());ray.far=cam.position.distanceTo(p)-.16;
        return !ray.intersectObjects(obstacles,false).length;};
      const list=[],axis=new T.Vector3(),along=new T.Vector3(),params=new T.Vector3();
      for(let x=-25;x<=35;x+=2)for(let ds=-15;ds<=33;ds+=2)for(const y of [4.7,6.2,7.7,9.2,10.7,12.2]){
        if(Math.abs(x-state.x)<6 && Math.abs(ds+d.lipS-state.s)<8)continue;
        cam.position.set(x,y,-ds-d.lipS);
        if(front && ds+d.lipS-state.s<3)continue;
        for(const toe of feet)for(const weight of front?[.65,.85,1,1.2]:[1]){
          axis.copy(wet).sub(cam.position);axis.y=0;axis.normalize().multiplyScalar(weight);
          along.copy(toe).sub(cam.position);along.y=0;along.normalize();
          axis.add(along).normalize();
          const distance=cam.position.distanceTo(player.position);
          params.copy(cam.position).addScaledVector(axis,distance);
          params.y=state.y-.8;
          cam.lookAt(params);cam.updateMatrixWorld();
          if(!view(wet,.98)||!view(toe,.98)||!lip.every(p=>view(p,.98)))continue;
          const landingX=scan.copy(wet).project(cam).x;
          let top=-1,bottom=1,left=1,right=-1;
          for(const p of corners){
            scan.copy(p).project(cam);
            top=Math.max(top,scan.y);bottom=Math.min(bottom,scan.y);
            left=Math.min(left,scan.x);right=Math.max(right,scan.x);
          }
          const projected=(top-bottom)/2;
          if(projected<.19||projected>.65||top>.95||bottom<-.95)continue;
          if(front && (left<-.93 || right>.93))continue;
          const toes=feet.filter(p=>view(p,.98)).length;
          const angle=axis.z;
          let score=1-3.4*Math.abs(projected-.35)+.025*toes+.065*Math.max(0,-angle)-.012*Math.abs(y-state.y);
          if(front)score-=.27*Math.abs((left+right)*.5)+.35*Math.abs(landingX);
          list.push({eye:[x,y,ds],look:[params.x,params.y,-params.z-d.lipS],fov:65,score,toes,projected,landingX,toe:toe.toArray()});
        }
      }
      list.sort((a,b)=>b.score-a.score);
      const selected=[];
      for(const p of list){
        const [x,y,s]=p.eye;
        if(selected.some(q=>Math.hypot(x-q.eye[0],s-q.eye[2],y-q.eye[1])<5.4))continue;
        cam.position.set(x,y,-d.lipS-s);
        if(!sight(wet) || !sight(new T.Vector3().fromArray(p.toe)))continue;
        selected.push(p);
        if(selected.length===8)break;
      }
      return selected;
    })()""".replace('FRONT',json.dumps(front)))
    root.mkdir(parents=True,exist_ok=True)
    path=root/'scouted.json'
    path.write_text(json.dumps(candidates,indent=2))
    if not candidates:raise RuntimeError('No sightline clears both ends')
    sys.argv[3:]=[str(path)]
    study(b,root)

def boots(b,root):
    """Project both actual boot meshes into the ordinary E5 camera."""
    root.mkdir(parents=True,exist_ok=True)
    b.open('ride.html?shot=E5',1440,810)
    result=b.js("""(async()=>{
      const T=await import('./vendor/three.module.js');
      const proto=T.Mesh.prototype,own=Object.hasOwn(proto,'onBeforeRender'),prior=proto.onBeforeRender;
      function restore(){if(own)proto.onBeforeRender=prior;else delete proto.onBeforeRender;}
      return new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>{restore();reject(Error('No camera sample'));},7000);
        proto.onBeforeRender=function(renderer,scene,camera,...args){
          prior.call(this,renderer,scene,camera,...args);
          const rider=scene.getObjectByName('Player');
          if(renderer.getRenderTarget()||!rider)return;
          clearTimeout(timeout);restore();
          const box=side=>{
            const foot=rider.getObjectByName('Foot '+side),v=new T.Vector3(),b=new T.Box2();
            foot.traverse(m=>{if(!m.isMesh)return;const p=m.geometry.attributes.position;
              for(let i=0;i<p.count;i++){
                v.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld).project(camera);
                b.expandByPoint({x:(v.x+1)*innerWidth/2,y:(1-v.y)*innerHeight/2});
              }
            });
            return b;
          };
          const a=box(-1),b=box(1),gap=axis=>Math.max(0,a.min[axis]-b.max[axis],b.min[axis]-a.max[axis]);
          const v=rideTelemetry(),r=rideTelemetry('ride3');
          resolve({rider:v.id,time:v.time,mode:r.trick?.kind,progress:r.trick?.progress,
            port:a,starboard:b,gapX:gap('x'),gapY:gap('y'),viewport:[innerWidth,innerHeight]});
        };
      });
    })()""")
    b.capture(root/'boots.png')
    (root/'boots.json').write_text(json.dumps(result,indent=2))
    assert result['mode']=='superman' and not b.errors
