// Bounds of the actual instanced pickup vertices at 80 m, using the normal
// full-speed, level chase camera. Lighting changes material read, not projection.
import assert from 'node:assert/strict';
import course from '../data/eureka.json' with {type:'json'};
import * as T from '../vendor/three.module.js';
import {createRace, raceChannelAt,FIXED_STEP} from '../app/race.js';
import {eurekaChaseRoom} from '../app/crossing-camera.js';
import {createRaceVisuals} from '../app/race-visuals.js';

const results=[];
const distance=80, width=1280, height=720, fov=73, chase=7.22+eurekaChaseRoom(100);
for (const light of ['day','night']) {
  const scene=new T.Scene(), race=createRace(course,'mick'), rider=race.state;
  scene.fog=new T.FogExp2(light==='night'?0x18263c:0x768680);
  const visuals=createRaceVisuals(scene,course,race);
  const camera=new T.PerspectiveCamera(fov,width/height,.08,1250);
  for(const kind of ['cafecito','citrus','stink']) {
    const item=rider.objects.find(o=>o.kind===kind && !o.deployed);
    rider.s=item.s-distance;rider.x=raceChannelAt(course,rider.s).center;
    rider.rival.s=rider.s;rider.rival.x=rider.x+7;
    race.step(FIXED_STEP,{}); // Resolve the known item before its first draw.
    let minWidth=Infinity,minHeight=Infinity;
    for(let pose=0;pose<8;pose++) {
      rider.time=rider.waveTime=18+pose*.50;
      visuals.update(rider,rider.time);
      const chaseRise=1.42;
      camera.position.set(rider.x,2.55+chaseRise,-rider.s+chase);
      camera.lookAt(rider.x,.65+chaseRise*.42,-rider.s-3);camera.updateMatrixWorld();
      const mesh=scene.getObjectByName('Display case'),matrix=new T.Matrix4();
      const bounds=new T.Box2(), point=new T.Vector3(), pos=mesh.geometry.attributes.position;
      // A batch can contain several live objects. Select the authored target.
      let found=false;
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,matrix);
        if(Math.abs(matrix.elements[14]+item.s)>.001 || Math.abs(matrix.elements[12]-item.x)>.001)continue;
        found=true;mesh.updateWorldMatrix(true,false);matrix.premultiply(mesh.matrixWorld);
        for(let j=0;j<pos.count;j++)if(mesh.geometry.attributes.panel.getX(j)!==0)bounds.expandByPoint(point.fromBufferAttribute(pos,j).applyMatrix4(matrix).project(camera));
        // Measure the acrylic itself. The feathered foil outside it cannot
        // count towards the distance target.
        assert.equal(mesh.material.transparent,true);
        assert.equal(mesh.material.depthWrite,false);
        break;
      }
      assert(found);
      minWidth=Math.min(minWidth,(bounds.max.x-bounds.min.x)*width/2);
      minHeight=Math.min(minHeight,(bounds.max.y-bounds.min.y)*height/2);
    }
    const instances=[];
    scene.traverse(m=>{if(m.isInstancedMesh&&m.visible&&['cafecito','stink','citrus','Display case'].includes(m.name))instances.push(m.name);});
    assert.deepEqual(instances,['Display case']);
    const round=n=>Number(n.toFixed(2));
    results.push({light,kind,minWidthPx:round(minWidth),minHeightPx:round(minHeight)});
    assert(minWidth>=.85*minHeight,'Case turned edge on');
    assert(minWidth>=11 && minHeight>=18,'Unresolved pickup at 80 m');
  }
  visuals.dispose();
}
console.log(JSON.stringify({distanceFromRiderM:distance,viewport:[width,height],chase,fov,poses:8,results},null,2));
