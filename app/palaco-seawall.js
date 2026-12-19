import * as T from '../vendor/three.module.js';
import {seawallCapY,stillWaterY} from './canal-levels.js';
import { Model } from './world.js';
import survey from '../data/atlas/palaco-seawall.json' with {type:'json'};

// Each rail station stores the water-facing and land-facing edges in atlas
// east/north metres. Both edges lie on dry ground. The only exposed material
// is the photographed pale cap and its plain retaining face.
function wallGeometry(wall,groundAt) {
  const model = new Model();
  const face = (points,tint=wall.color) => model.face(wall.drySide > 0 ? points : points.reverse(), tint);
  function row([x,s,innerX,innerS]){
    const dx=innerX-x,ds=innerS-s,length=Math.hypot(dx,ds);
    const rearX=innerX+1.6*dx/length,rearS=innerS+1.6*ds/length;
    return {
      outer:[x,seawallCapY,-s], inner:[innerX,seawallCapY,-innerS],
      toe:[x,stillWaterY-.30,-s], heel:[innerX,stillWaterY-.30,-innerS],
      lawn:[rearX,groundAt(rearX,rearS)+.012,-rearS],
    };
  }
  let a = row(wall.rails[0]);
  face([a.toe, a.outer, a.inner, a.heel]);
  for (const station of wall.rails.slice(1)) {
    const b = row(station);
    face([a.outer, b.outer, b.inner, a.inner]);
    face([a.toe, b.toe, b.outer, a.outer]);
    face([a.inner, b.inner, b.lawn, a.lawn],0x889168);
    a = b;
  }
  face([a.toe, a.heel, a.inner, a.outer]);
  return model.geometry();
}

// Each complete run fits in one streaming tile (checked against the chart).
// The caller supplies the existing furniture material and tile disposal list.
export function addPalacoSeawalls(courseId, ix, iz, tileSize, group, include, paint, owned, groundAt) {
  if (courseId !== survey.course) return;
  for (const wall of survey.walls) {
    const [x,s] = wall.rails[0];
    if (Math.floor(x/tileSize) !== ix || Math.floor(s/tileSize) !== iz) continue;
    const geometry = wallGeometry(wall,groundAt);
    const mesh = new T.Mesh(geometry, paint);
    mesh.name = 'Palaco seawall ' + wall.parcelOID;
    group.add(mesh);
    include(mesh);
    owned.push(geometry);
  }
}
